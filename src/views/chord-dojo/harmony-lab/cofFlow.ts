import { COF_ORDER, cofKeyFreshness } from "../../../domain/harmonyLab/circleOfFifths";
import type { CircleOfFifthsKeyRecord, HarmonyKey } from "../../../domain/harmonyLab/types";

/**
 * WARM-01: the key the warm-up goes on to after a finished pass: clockwise round the wheel to the next key that is
 * not fresh (never practised, or 8 days and more ago). `due` is false when all the other keys are fresh: the wheel
 * is done for this week, so the next key is only offered and never opens by itself.
 */
export function nextCofKey(key: HarmonyKey, records: Readonly<Record<string, CircleOfFifthsKeyRecord>>, now: number = Date.now()): { readonly key: HarmonyKey; readonly due: boolean } {
  const at = COF_ORDER.indexOf(key);
  for (let step = 1; step < 12; step += 1) {
    const candidate = COF_ORDER[(at + step) % 12]!;
    if (cofKeyFreshness(records[String(candidate)], now) !== "fresh") return { key: candidate, due: true };
  }
  return { key: COF_ORDER[(at + 1) % 12]!, due: false };
}
