import type * as Tone from "tone";
import { describe, expect, it } from "vitest";
import { createMonitorLevel, MONITOR_PEAK_LIMIT } from "./monitorLevel";

/** A one-channel buffer at 1000 Hz: 0.5 for the whole second. */
const buffer = (() => {
  const data = new Float32Array(1000).fill(0.5);
  return { sampleRate: 1000, numberOfChannels: 1, length: data.length, getChannelData: () => data } as unknown as AudioBuffer;
})();

/** Enough of a Tone.Gain to see where the level is booked to go. */
function fakeLevel() {
  const ramps: { value: number; time: number }[] = [];
  const gain = {
    getValueAtTime: () => ramps[ramps.length - 1]?.value ?? 1,
    cancelAndHoldAtTime: () => undefined,
    linearRampToValueAtTime: (value: number, time: number) => ramps.push({ value, time }),
  };
  return { ramps, level: { gain, immediate: () => 0 } as unknown as Tone.Gain };
}

describe("V433 B2 monitor level", () => {
  const bank = new Map([[0, new Map([[60, buffer]])]]);

  it("leaves a strike that stays under 0.9 alone", async () => {
    const { ramps, level } = fakeLevel();
    const monitor = createMonitorLevel("piano", bank, level, 1);
    monitor.attack(60, 0.1, 1);
    await Promise.resolve();
    expect(ramps).toEqual([]);
  });

  it("lowers a chord past 0.9 once, at its head, to under 0.9", async () => {
    const { ramps, level } = fakeLevel();
    const monitor = createMonitorLevel("piano", bank, level, 1.05);
    for (const midi of [60, 60, 60]) monitor.attack(midi, 0.1, 1);
    await Promise.resolve();
    expect(ramps).toHaveLength(1);
    expect(ramps[0]!.time).toBeCloseTo(0.103);
    expect(1.5 * 1.05 * ramps[0]!.value).toBeLessThan(MONITOR_PEAK_LIMIT);
  });

  it("counts a released note until its tail is gone", async () => {
    const { ramps, level } = fakeLevel();
    const monitor = createMonitorLevel("piano", bank, level, 1);
    monitor.attack(60, 0, 1);
    monitor.release(60, 0.05);
    monitor.attack(60, 0.06, 1);
    await Promise.resolve();
    // The first note is still in its release at 0.06: 0.5 (fading) + 0.5 passes 0.9.
    expect(ramps[ramps.length - 1]!.value).toBeLessThan(1);
  });
});
