import type { AudioToPerformance } from "../earPractice/earClock";

/**
 * V420-CD one clock: everything is compared in epoch milliseconds (`performance.timeOrigin + performance.now()`),
 * the clock of a MIDI note's `receivedAtMs` (stamped in Rust when the note arrived).
 * An audio time becomes a heard epoch time through the median offset of `getOutputTimestamp()` plus the output
 * latency (earClock). What stays constant (device latency, the tap habit) is taken off by the calibration.
 */
export function contextToEpochMs(mapping: AudioToPerformance, contextSeconds: number, timeOrigin: number): number {
  return timeOrigin + mapping.toPerformanceMs(contextSeconds);
}

/** A note's epoch time: Rust's stamp when there is one, else when the page got the batch, else now. */
export function noteEpochMs(event: { readonly receivedAtMs?: number }, batch: { readonly frontendReceivedAtMs?: number }, now: () => number): number {
  return event.receivedAtMs ?? batch.frontendReceivedAtMs ?? now();
}
