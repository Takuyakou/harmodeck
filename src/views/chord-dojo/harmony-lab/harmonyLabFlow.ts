import type { HarmonyKey, HarmonyPhase } from "../../../domain/harmonyLab/types";
import type { HarmonyQueue } from "../../../domain/harmonyLab/progress";

/**
 * FLOW-01/V420: what the Harmony Lab stage offers the moment a lap is cleared, so practice keeps moving without a
 * decision — the stage decides the phase and the key, the player never picks them.
 * - `phase`: the next stage of this drill (1-2 キー目 → 見本なし, 後日テスト → 復習, …; the countdown may open it).
 * - `retry`: the same stage once more (a 見本なし lap that was not recorded).
 * - `queue-next`: the next question of 今日の確認 / 腕試し (the countdown may open it).
 * - `queue-end`: the last question of that run is done; its results are shown.
 * - `drill`: the next small task waits for the player (it never opens by itself: a new task starts with listening).
 * - `done`: the last small task of the curriculum is mastered.
 */
export type FlowStep =
  | { readonly kind: "phase"; readonly phase: HarmonyPhase; readonly key: HarmonyKey }
  | { readonly kind: "retry" }
  | { readonly kind: "queue-next" }
  | { readonly kind: "queue-end" }
  | { readonly kind: "drill" }
  | { readonly kind: "done" };

export interface FlowInput {
  readonly phase: HarmonyPhase; readonly key: HarmonyKey; readonly passed: boolean;
  readonly keys: readonly [HarmonyKey, HarmonyKey];
  readonly queue?: HarmonyQueue; readonly hasNextDrill: boolean;
}

export function nextFlowStep(input: FlowInput): FlowStep {
  const after = (): FlowStep => input.queue
    ? (input.queue.index + 1 < input.queue.items.length ? { kind: "queue-next" } : { kind: "queue-end" })
    : (input.hasNextDrill ? { kind: "drill" } : { kind: "done" });
  switch (input.phase) {
    case "same-day-guide": return { kind: "phase", phase: "same-day-recall", key: input.key };
    case "same-day-recall":
      if (!input.passed) return { kind: "retry" };
      return input.key === input.keys[0] ? { kind: "phase", phase: "same-day-recall", key: input.keys[1] } : after();
    case "delay": case "check":
      return input.passed ? after() : { kind: "phase", phase: "review-guide", key: input.key };
    case "review-guide": return { kind: "phase", phase: "review-recall", key: input.key };
    case "review-recall": return input.passed ? after() : { kind: "retry" };
    default: return { kind: "retry" };
  }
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
