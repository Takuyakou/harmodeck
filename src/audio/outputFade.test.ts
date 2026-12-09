import { describe, expect, it, vi } from "vitest";
import {
  AUDITION_ATTACK_SECONDS, AUDITION_FADE_SECONDS, AUDITION_RETIRE_MS, MAX_FADING_INSTRUMENTS, PREVIEW_STOP_FADE_SECONDS, PREVIEW_STOP_RETIRE_MS, holdGainAt, rampOutputGain,
} from "./outputFade";

const gainOf = (held: number, holds = true) => ({
  gain: {
    ...(holds ? { cancelAndHoldAtTime: vi.fn() } : {}),
    getValueAtTime: vi.fn(() => held),
    cancelScheduledValues: vi.fn(),
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
  },
}) as never;

type FakedGain = {
  gain: Record<string, ReturnType<typeof vi.fn>> & { cancelAndHoldAtTime?: ReturnType<typeof vi.fn> };
};

/**
 * V431z §1: the automation a Web Audio parameter runs, as the browser draws it.
 *
 * `linearRampToValueAtTime` goes from the value the parameter has at the previous event; `cancelScheduledValues(t)`
 * drops every event from `t` and puts the value back to the event before (so a ramp that is running at `t` jumps
 * back to where it started — the click); `cancelAndHoldAtTime(t)` drops the same events but keeps the value the
 * ramp has reached at `t`.
 */
function makeParam(initial: number) {
  let events: Array<{ kind: "set" | "ramp"; value: number; at: number }> = [{ kind: "set", value: initial, at: 0 }];
  const valueAt = (time: number): number => {
    let previous = events[0]!;
    for (const event of events) {
      if (event.at < time) { previous = event; continue; }
      if (event.kind === "set") return event.at === time ? event.value : previous.value;
      return previous.value + (event.value - previous.value) * ((time - previous.at) / (event.at - previous.at));
    }
    return previous.value;
  };
  return {
    valueAt,
    setValueAtTime: (value: number, at: number) => { events.push({ kind: "set", value, at }); },
    linearRampToValueAtTime: (value: number, at: number) => { events.push({ kind: "ramp", value, at }); },
    cancelScheduledValues: (at: number) => { events = events.filter((event) => event.at < at); },
    cancelAndHoldAtTime: (at: number) => {
      const held = valueAt(at);
      events = [...events.filter((event) => event.at < at), { kind: "set", value: held, at }];
    },
    getValueAtTime: (at: number) => valueAt(at),
  };
}

describe("output fade tools", () => {
  it("keep the numbers the Voicing Loop's audition has always used (12 ms down, 5 ms up, 24 ms before it is thrown away)", () => {
    expect(AUDITION_FADE_SECONDS).toBe(0.012);
    expect(AUDITION_ATTACK_SECONDS).toBe(0.005);
    expect(AUDITION_RETIRE_MS).toBe(24);
  });

  it("give a stopped preview 30 ms to fade, 80 ms before it is thrown away, and at most four fading at once", () => {
    expect(PREVIEW_STOP_FADE_SECONDS).toBe(0.03);
    expect(PREVIEW_STOP_RETIRE_MS).toBe(80);
    expect(MAX_FADING_INSTRUMENTS).toBe(4);
    // the instrument is thrown away after the fade has finished
    expect(PREVIEW_STOP_RETIRE_MS / 1000).toBeGreaterThan(PREVIEW_STOP_FADE_SECONDS);
  });

  it("rampOutputGain holds the value where it is when a fade replaces a running one (V431z §1)", () => {
    const output = gainOf(1);
    rampOutputGain(output, 1, 2, 2.005, true);
    const { gain } = output as unknown as FakedGain;
    // The new shape: the value is held, not read back and put in place (which jumps for a render quantum).
    expect(gain.cancelAndHoldAtTime).toHaveBeenCalledWith(2);
    expect(gain.cancelScheduledValues).not.toHaveBeenCalled();
    expect(gain.getValueAtTime).not.toHaveBeenCalled();
    expect(gain.setValueAtTime).not.toHaveBeenCalled();
    expect(gain.linearRampToValueAtTime).toHaveBeenCalledWith(1, 2.005);
  });

  it("rampOutputGain starts from the value the gain has at that moment (never a jump), then ramps to the target", () => {
    const output = gainOf(0.6);
    rampOutputGain(output, 0, 1, 1.03);
    const { gain } = output as unknown as FakedGain;
    expect(gain.getValueAtTime).toHaveBeenCalledWith(1);
    expect(gain.setValueAtTime).toHaveBeenCalledWith(0.6, 1);
    expect(gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 1.03);
    expect(gain.cancelScheduledValues).not.toHaveBeenCalled();
  });

  it("falls back to the old shape on a parameter that cannot hold a value", () => {
    const output = gainOf(1, false);
    rampOutputGain(output, 1, 2, 2.005, true);
    const { gain } = output as unknown as FakedGain;
    expect(gain.cancelScheduledValues).toHaveBeenCalledWith(2);
    expect(gain.setValueAtTime).toHaveBeenCalledWith(1, 2);
    expect(holdGainAt(({ gain: { getValueAtTime: () => 1 } } as never) as never, 2)).toBe(false);
  });

  it("keeps the value a running ramp has reached when it is held, and puts it back when it is cancelled (V431z §1: the click)", () => {
    // 1 -> 0 over 1 s; at 0.5 s the value is 0.5.
    const held = makeParam(0);
    held.setValueAtTime(1, 0);
    held.linearRampToValueAtTime(0, 1);
    expect(held.valueAt(0.5)).toBeCloseTo(0.5, 6);
    // The new shape: hold at 0.5 s, then ramp to 0 over the next second from 0.5.
    held.cancelAndHoldAtTime(0.5);
    expect(held.valueAt(0.5)).toBeCloseTo(0.5, 6);
    held.linearRampToValueAtTime(0, 1.5);
    expect(held.valueAt(0.5001)).toBeCloseTo(0.5, 4);
    expect(held.valueAt(1)).toBeCloseTo(0.25, 2);

    // The old shape: the cancel puts the value back to where the ramp started (1), and the next sample jumps.
    const jumped = makeParam(0);
    jumped.setValueAtTime(1, 0);
    jumped.linearRampToValueAtTime(0, 1);
    expect(jumped.valueAt(0.499)).toBeCloseTo(0.501, 3);
    jumped.cancelScheduledValues(0.5);
    expect(jumped.valueAt(0.5)).toBe(1);
  });
});
