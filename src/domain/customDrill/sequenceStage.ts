/** V420-CD-4: the single-line (sequence) stages — the moved key and stage 2's lap summary. */
import { selfPacedPassed, type SelfPacedState } from "./judge";
import type { DrillLapSummary } from "./progress";
import { parseDrillKey } from "./notes";

/** Major roots, by pitch class. */
const MAJOR_ROOTS = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"] as const;
/** Minor roots, by pitch class. */
const MINOR_ROOTS = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "G#", "A", "Bb", "B"] as const;

/** The key moved by `semitones`: major roots C Db D Eb E F Gb G Ab A Bb B, minor roots C C# D Eb E F F# G G# A Bb B (+ "m"). */
export function shiftedDrillKey(key: string, semitones: number): string {
  const parsed = parseDrillKey(key);
  if (!parsed) return key;
  const tonic = ((parsed.tonic + Math.round(semitones)) % 12 + 12) % 12;
  return parsed.minor ? `${MINOR_ROOTS[tonic]}m` : MAJOR_ROOTS[tonic];
}

/** Stage 2's first note (the walk starts here again on every lap). */
export const SELF_PACED_START: SelfPacedState = { position: 0, wrong: 0, done: false };

/** sequence stage 2 as a lap summary: timing 1, pitch = targets / (targets + wrong), extras = wrong. */
export function selfPacedSummary(state: SelfPacedState, targets: number, at: string): DrillLapSummary {
  const denominator = targets + state.wrong;
  return {
    stage: 2, at, passed: selfPacedPassed(state), timingRatio: 1,
    // V434-R1 M-22: a lap with no target and no wrong note used to be 0/0 (NaN).
    pitchRatio: denominator > 0 ? targets / denominator : 0,
    meanDeviationMs: 0, sdMs: 0, misses: 0, extras: state.wrong,
  };
}
