/**
 * P27-01: where a key's tonic and dominant basses sit. A leaf module on purpose — both the transposer and the
 * curriculum builder read it, and the builder must not import the catalogue (which imports every track) back.
 */
import type { HarmonyKey } from "./types";

export const TONIC_BASS_C = 48;

/** The lowest tonic in 42..53 (C3 48, G2 43, F3 53, F♯2 42, …). */
export function bassForTonic(tonicPc: HarmonyKey): number {
  return 42 + ((tonicPc - 42) % 12 + 12) % 12;
}

/** The lowest dominant root in 43..54 (C: G2 43, G: D3 50, F: C3 48, F♯: C♯3 49). */
export function bassForDominant(dominantPc: HarmonyKey): number {
  return 43 + ((dominantPc - 43) % 12 + 12) % 12;
}
