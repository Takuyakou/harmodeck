import { COF_ORDER, cofKeyFreshness } from "../../../domain/harmonyLab/circleOfFifths";
import type { CircleOfFifthsKeyRecord, HarmonyKey } from "../../../domain/harmonyLab/types";

function localDateKey(date: Date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/** V440: the keys already cleared today (local date of `lastPracticedAt`). */
export function cofTodayClearKeys(
  records: Readonly<Record<string, CircleOfFifthsKeyRecord>>,
  today: string = localDateKey(),
): Set<HarmonyKey> {
  return new Set(COF_ORDER.filter((key) => {
    const at = records[String(key)]?.lastPracticedAt;
    return at !== undefined && localDateKey(new Date(at)) === today;
  }));
}

/** V440: the next key the 5度圏 warm-up offers: clockwise, the first key not cleared today. */
export function nextCofTodayKey(
  key: HarmonyKey,
  records: Readonly<Record<string, CircleOfFifthsKeyRecord>>,
  today: string = localDateKey(),
): { readonly key: HarmonyKey; readonly due: boolean } {
  const cleared = cofTodayClearKeys(records, today);
  const at = COF_ORDER.indexOf(key);
  for (let step = 1; step < 12; step += 1) {
    const candidate = COF_ORDER[(at + step) % 12]!;
    if (!cleared.has(candidate)) return { key: candidate, due: true };
  }
  return { key: COF_ORDER[(at + 1) % 12]!, due: false };
}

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
