import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  applyMasterVolume,
  applyVolumeLevel,
  loadMasterVolume,
  masterVolumePercentToDb,
  masterVolumePercentToGain,
  normalizeMasterVolume,
  saveMasterVolume,
  VOLUME_RAMP_SECONDS,
} from "./masterVolume";

function memoryStorage(initial?: string) {
  let value = initial ?? null;
  return {
    getItem: () => value,
    setItem: (_key: string, next: string) => { value = next; },
  };
}

/**
 * V433 FIX1 §3: a fake bus that remembers what the volume path books. `immediate()` is the only clock, so a test can
 * make a second change land while the first ramp is still running.
 */
function fakeTarget(start = 1) {
  const calls: Array<{ kind: string; value?: number; time?: number }> = [];
  let nowSeconds = 0;
  let value = start;
  const gain = {
    get value() { return value; },
    set value(next: number) {
      value = next;
      calls.push({ kind: "assign", value: next });
    },
    cancelAndHoldAtTime: vi.fn((time: number) => {
      calls.push({ kind: "hold", time });
    }),
    cancelScheduledValues: vi.fn((time: number) => {
      calls.push({ kind: "cancel", time });
    }),
    setValueAtTime: vi.fn((next: number, time: number) => {
      value = next;
      calls.push({ kind: "set", value: next, time });
    }),
    getValueAtTime: vi.fn(() => value),
    linearRampToValueAtTime: vi.fn((next: number, time: number) => {
      calls.push({ kind: "ramp", value: next, time });
    }),
  };
  return {
    target: { gain, immediate: () => nowSeconds },
    calls,
    gain,
    setNow(next: number) { nowSeconds = next; },
    setValue(next: number) { value = next; },
  };
}

describe("master volume", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("normalizes values to an integer percentage", () => {
    expect(normalizeMasterVolume(-5)).toBe(0);
    expect(normalizeMasterVolume(45.6)).toBe(46);
    expect(normalizeMasterVolume(120)).toBe(100);
    expect(normalizeMasterVolume(Number.NaN)).toBe(100);
  });

  it("loads and persists the versioned local preference", () => {
    const storage = memoryStorage();
    expect(loadMasterVolume(storage)).toBe(100);
    saveMasterVolume(63, storage);
    expect(loadMasterVolume(storage)).toBe(63);
    expect(loadMasterVolume(memoryStorage("not-json"))).toBe(100);
  });

  it("maps percentage logarithmically, and 0 is real silence", () => {
    expect(masterVolumePercentToDb(100)).toBe(0);
    expect(masterVolumePercentToDb(50)).toBeCloseTo(-6.0206, 3);
    expect(masterVolumePercentToDb(0)).toBe(-60);
    expect(masterVolumePercentToGain(100)).toBe(1);
    expect(masterVolumePercentToGain(50)).toBeCloseTo(10 ** (-6.0206 / 20), 6);
    expect(masterVolumePercentToGain(0)).toBe(0);
  });

  it("ramps a change instead of setting the gain in one step", () => {
    const fake = fakeTarget();
    applyVolumeLevel(50, false, fake.target);

    expect(fake.gain.cancelAndHoldAtTime).toHaveBeenCalledWith(0);
    expect(fake.gain.linearRampToValueAtTime).toHaveBeenCalledWith(masterVolumePercentToGain(50), VOLUME_RAMP_SECONDS);
    // The old step (`gain.value = …`) is exactly what made the electric piano click.
    expect(fake.calls.some((call) => call.kind === "assign")).toBe(false);
  });

  it("holds and ramps again when a second change arrives while the first ramp runs", () => {
    const fake = fakeTarget();
    applyVolumeLevel(50, false, fake.target);
    fake.setNow(0.01);
    applyVolumeLevel(20, false, fake.target);

    // The running ramp is stopped where it is (0.01 s in), never cancelled back to where it started.
    expect(fake.gain.cancelAndHoldAtTime).toHaveBeenLastCalledWith(0.01);
    expect(fake.gain.cancelScheduledValues).not.toHaveBeenCalled();
    expect(fake.gain.setValueAtTime).not.toHaveBeenCalled();
    expect(fake.gain.linearRampToValueAtTime).toHaveBeenLastCalledWith(
      masterVolumePercentToGain(20),
      0.01 + VOLUME_RAMP_SECONDS,
    );
    const lastTwo = fake.calls.slice(-2).map((call) => call.kind);
    expect(lastTwo).toEqual(["hold", "ramp"]);
  });

  it("ramps to 0 as well (the knob at 0 and the mute both end in silence)", () => {
    const fake = fakeTarget();
    applyVolumeLevel(0, false, fake.target);
    expect(fake.gain.cancelAndHoldAtTime).toHaveBeenCalledWith(0);
    expect(fake.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, VOLUME_RAMP_SECONDS);
    expect(fake.calls.some((call) => call.kind === "assign")).toBe(false);
  });

  it("keeps the percentage through a mute, and ramps back to it on unmute", () => {
    const fake = fakeTarget(masterVolumePercentToGain(60));
    applyVolumeLevel(60, true, fake.target);
    expect(fake.gain.linearRampToValueAtTime).toHaveBeenLastCalledWith(0, VOLUME_RAMP_SECONDS);

    fake.setNow(0.05);
    applyVolumeLevel(60, false, fake.target);
    expect(fake.gain.linearRampToValueAtTime).toHaveBeenLastCalledWith(
      masterVolumePercentToGain(60),
      0.05 + VOLUME_RAMP_SECONDS,
    );
  });

  it("ends each ramp on the linear gain of the requested percentage", () => {
    for (const percent of [100, 75, 60, 33, 1]) {
      const fake = fakeTarget(0);
      applyMasterVolume(percent, fake.target);
      const ramp = fake.gain.linearRampToValueAtTime.mock.lastCall as unknown as [number, number];
      // The gain the ramp lands on is the requested percentage's dB.
      expect(20 * Math.log10(ramp[0]), `${percent}%`).toBeCloseTo(masterVolumePercentToDb(percent), 6);
    }
  });

  it("does not book a ramp when nothing changed", () => {
    const fake = fakeTarget();
    applyMasterVolume(100, fake.target);
    expect(fake.gain.linearRampToValueAtTime).not.toHaveBeenCalled();
  });
});
