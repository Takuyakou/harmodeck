/** P27-01: one source for the transposed chord data. All keys come from the same interval rules. */
import { getDrillSpec } from "./curriculum/allUnits";
import type { HarmonyKey, HarmonyStepSpec, HarmonyTonality } from "./types";

export { bassForDominant, bassForTonic, TONIC_BASS_C } from "./keys";

/**
 * Unit 2 形 1: I → V7(5度省略) → I, major and natural minor. P27-03-fix-2 F1: one source again — the drill's own
 * `getDrillSpec` steps (which lift a left hand below 40 by an octave) instead of a second copy of the intervals.
 */
export function unit2StepsFor(keyPc: HarmonyKey, tonality: HarmonyTonality = "major"): HarmonyStepSpec[] {
  const spec = getDrillSpec("dominant-seventh", tonality === "minor" ? "minor-form1" : "major-form1", keyPc);
  return [...(spec?.steps ?? [])];
}
