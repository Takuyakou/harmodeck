import type { HarmonyKey, HarmonyMode } from "../../../domain/harmonyLab/types";

/**
 * FLOW-01: what the Harmony Lab stage offers the moment a lap is cleared, so practice keeps moving without a decision:
 * ガイド in each goal key → 見本なし (記憶) in each goal key → the next small task.
 * - `key`: the same mode in the next key that is still open (the countdown may open it by itself).
 * - `mode`: ガイド is done in enough keys, so the same drill opens 見本なし (also by the countdown).
 * - `retry`: this 記憶 lap looked at the answer, so it was not recorded: once more with the answer hidden.
 * - `drill`: both goals are met; the next small task waits for the player (it never opens by itself: a new task
 *   starts with listening).
 * - `done`: the last small task of the curriculum is mastered.
 */
export type FlowStep =
  | { readonly kind: "key"; readonly key: HarmonyKey; readonly mode: HarmonyMode }
  | { readonly kind: "mode"; readonly key: HarmonyKey; readonly mode: "recall" }
  | { readonly kind: "retry" }
  | { readonly kind: "drill" }
  | { readonly kind: "done" };

/** The order keys are offered in once the recommended ones are used up: the circle of fifths, both ways from C. */
const FIFTHS_ORDER: readonly HarmonyKey[] = [0, 7, 5, 2, 10, 9, 3, 4, 8, 11, 1, 6];

export interface FlowInput {
  readonly mode: HarmonyMode;
  readonly key: HarmonyKey;
  /** The drill's recommended keys (the mastery goal is as many keys as these; 3 when there are none). */
  readonly recommended: readonly HarmonyKey[];
  /** Keys already recorded, this lap included when it was recorded. */
  readonly guidedDone: readonly HarmonyKey[];
  readonly recallDone: readonly HarmonyKey[];
  /** This 記憶 lap showed the answer (it is not recorded). */
  readonly assisted: boolean;
  readonly hasNextDrill: boolean;
}

export function flowGoal(recommended: readonly HarmonyKey[]): number {
  return recommended.length || 3;
}

function nextOpenKey(input: FlowInput, done: readonly HarmonyKey[]): HarmonyKey | undefined {
  const taken = new Set<HarmonyKey>([...done, input.key]);
  return [...input.recommended, ...FIFTHS_ORDER].find((key) => !taken.has(key));
}

export function nextFlowStep(input: FlowInput): FlowStep {
  const goal = flowGoal(input.recommended);
  if (input.mode === "guided") {
    if (input.guidedDone.length < goal) {
      const key = nextOpenKey(input, input.guidedDone);
      if (key !== undefined) return { kind: "key", key, mode: "guided" };
    }
    if (input.recallDone.length >= goal) return input.hasNextDrill ? { kind: "drill" } : { kind: "done" };
    const recallKey = [...input.recommended, ...FIFTHS_ORDER].find((key) => !input.recallDone.includes(key)) ?? input.key;
    return { kind: "mode", key: recallKey, mode: "recall" };
  }
  if (input.assisted) return { kind: "retry" };
  if (input.recallDone.length < goal) {
    const key = nextOpenKey(input, input.recallDone);
    if (key !== undefined) return { kind: "key", key, mode: "recall" };
  }
  return input.hasNextDrill ? { kind: "drill" } : { kind: "done" };
}

// ---- 連続 (the streak of chords passed without a miss); kept while the app is open, across keys and drills ----------
const streak = { now: 0, best: 0 };
export function flowStreak(): number { return streak.now; }
export function flowStreakHit(): number {
  streak.now += 1;
  streak.best = Math.max(streak.best, streak.now);
  return streak.now;
}
export function flowStreakMiss(): void { streak.now = 0; }
export function resetFlowStreakForTests(): void { streak.now = 0; streak.best = 0; }
/** The streaks worth a word: 5, 10, then every 10. */
export function streakMilestone(value: number): boolean {
  return value === 5 || (value >= 10 && value % 10 === 0);
}

// ---- 自動で次へ (remembered on this device) --------------------------------------------------------------------------
export const HARMONY_FLOW_PREFS_KEY = "loop-vault:harmony-lab-flow:v1";
/** How long the cleared lap is shown before the next key opens by itself (ms). */
export const FLOW_AUTO_MS = 2600;

export function readFlowAuto(storage?: Pick<Storage, "getItem">): boolean {
  try {
    const raw = (storage ?? window.localStorage).getItem(HARMONY_FLOW_PREFS_KEY);
    if (!raw) return true;
    const value = JSON.parse(raw) as { auto?: unknown };
    return value.auto !== false;
  } catch {
    return true;
  }
}
export function writeFlowAuto(auto: boolean, storage?: Pick<Storage, "setItem">): void {
  try { (storage ?? window.localStorage).setItem(HARMONY_FLOW_PREFS_KEY, JSON.stringify({ auto })); } catch { /* the choice lasts for this screen only */ }
}
