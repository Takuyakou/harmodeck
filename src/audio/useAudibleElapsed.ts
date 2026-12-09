import { useRef } from "react";
import { audibleAudioTime } from "./audibleClock";

/**
 * V431h: how long the sound of a playback has been reaching the ear.
 *
 * The first note is booked at an AudioContext time (`PreviewStartInfo.audioStartTime`); the screen must hold
 * still until that moment, then count the context time the output is really at (`audibleAudioTime`), not the
 * scheduler's `Tone.now()` (which carries the 100ms lookahead) and not the press time.
 *
 * V431o: the start time is always the one the caller captured for its own playback. The old late read of the
 * last preview's info is gone: that global belongs to whichever screen started last.
 */
export interface AudibleElapsed {
  /** Milliseconds since the first note reached the ear; 0 while it has not. */
  readonly ms: number;
  /** False only while a known first-note time is still ahead (the line waits where it is). */
  readonly sounding: boolean;
}

function performanceNow(): number {
  return globalThis.performance?.now() ?? Date.now();
}

/**
 * The elapsed time for `startedAt` (the playback's `startedAt`) and the first note's context time.
 * Without a usable audio clock (a fake clock in a test) this falls back to `performance.now() - startedAt`,
 * which is exactly what the screens counted before V431h.
 */
export function audibleElapsedAt(startedAt?: number, audioStartTime?: number): AudibleElapsed {
  if (startedAt === undefined) return { ms: 0, sounding: false };
  const fallback = (): AudibleElapsed => ({ ms: Math.max(0, performanceNow() - startedAt), sounding: true });
  if (audioStartTime === undefined) return fallback();
  const audioNow = audibleAudioTime();
  // 0 is what `audibleAudioTime` returns when there is no real AudioContext (the fake-clock tests).
  if (!(audioNow > 0)) return fallback();
  if (audioNow < audioStartTime) return { ms: 0, sounding: false };
  return { ms: Math.max(0, (audioNow - audioStartTime) * 1000), sounding: true };
}

/**
 * A stable clock for a component's animation frame: call it every frame, never while rendering a style.
 * `audioStartTime` is the playback's own booking time, captured when that playback started.
 */
export function useAudibleElapsed(startedAt?: number, audioStartTime?: number): () => AudibleElapsed {
  const latest = useRef({ startedAt, audioStartTime });
  latest.current = { startedAt, audioStartTime };
  const clock = useRef(() => audibleElapsedAt(latest.current.startedAt, latest.current.audioStartTime));
  return clock.current;
}
