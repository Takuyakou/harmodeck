import type { Gain } from "tone";

/**
 * The tools for letting a sound out without a click. A sound that is cut off in the middle of its wave is heard as a click;
 * a sound whose output gain is brought to zero over a few milliseconds, and only then thrown away, is not.
 * (Shared by the Voicing Loop's audition and the preview audio.)
 */

/** How long the outgoing bank of an audition takes to fade, and how late the incoming one starts. */
export const AUDITION_FADE_SECONDS = 0.012;
export const AUDITION_ATTACK_SECONDS = 0.005;
/** How long a faded audition bank is kept before it is thrown away. */
export const AUDITION_RETIRE_MS = 24;

/** How long a preview that is stopped takes to fade out, and how long its instrument is kept (it is thrown away by a timer, so that it is thrown away even if the audio clock has stopped). */
export const PREVIEW_STOP_FADE_SECONDS = 0.03;
export const PREVIEW_STOP_RETIRE_MS = 80;
/** How many instruments may be fading out at once: a burst of stops throws the oldest away at once. */
export const MAX_FADING_INSTRUMENTS = 4;

/**
 * V431z §1 (fixture builds only): every re-scheduled fade is written down, with the audio time it was booked for, so
 * a step in the recording can be lined up with the fade that caused it (`window.__lvFadeTrace`).
 */
function traceFade(entry: Record<string, number>): void {
  if (typeof window === "undefined") return;
  const scope = window as typeof window & { __lvFadeTrace?: Record<string, unknown>[] };
  if (scope.__lvFadeTrace === undefined) {
    // The fixture build says so; a production build never reads this.
    if (!(import.meta as { env?: Record<string, string> }).env || (import.meta as { env: Record<string, string> }).env.VITE_P527_E2E_FIXTURE !== "1") return;
    scope.__lvFadeTrace = [];
  }
  scope.__lvFadeTrace.push(entry);
}

/** V431z2 §1: which parameter a booking is on, so two bookings that meet at one instant can be found. */
const gainIds = new WeakMap<object, number>();
let nextGainId = 0;
function gainIdOf(gain: object): number {
  const known = gainIds.get(gain);
  if (known !== undefined) return known;
  nextGainId += 1;
  gainIds.set(gain, nextGainId);
  return nextGainId;
}

/** V431z2 §1 (fixture builds only): one entry for a ramp that is booked on a gain, with its own id. */
export function traceGainRamp(gain: object, start: number, end: number, value: 0 | 1, kind: "ramp" | "hold"): void {
  traceFade({ at: start, end, to: value, gain: gainIdOf(gain), kind: kind === "hold" ? 1 : 0 });
}

/**
 * Hold the gain where it is at `start` and forget what was booked from then on. `cancelAndHoldAtTime` is the one
 * made for this: cancelling a ramp that is already running with `cancelScheduledValues` puts the value back to where
 * the ramp started, and the jump that makes is heard as a click (V431z §1).
 *
 * Returns false when the parameter has no `cancelAndHoldAtTime` (an old path), so the caller can fall back.
 */
export function holdGainAt(gain: Gain["gain"], start: number): boolean {
  const holding = (gain as unknown as { cancelAndHoldAtTime?: (time: number) => void }).cancelAndHoldAtTime;
  if (typeof holding !== "function") return false;
  holding.call(gain, start);
  return true;
}

/**
 * Preserve the current value while retriggering; never jump a sounding gain to zero.
 *
 * V431z §1: when a fade is replaced by another one, the value is held with `cancelAndHoldAtTime` and the new ramp
 * starts from there — no reading-and-putting-back, and no jump back to where the running ramp began.
 */
export function rampOutputGain(output: Gain, value: 0 | 1, start: number, end: number, cancel = false): void {
  const gain = output.gain;
  traceGainRamp(gain, start, end, value, cancel ? "hold" : "ramp");
  if (cancel && holdGainAt(gain, start)) {
    gain.linearRampToValueAtTime(value, end);
    return;
  }
  // Old path: no `cancelAndHoldAtTime` on this parameter.
  const held = gain.getValueAtTime(start);
  if (cancel) gain.cancelScheduledValues(start);
  gain.setValueAtTime(held, start);
  gain.linearRampToValueAtTime(value, end);
}
