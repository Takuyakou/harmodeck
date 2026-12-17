/** V420: the forced learning flow's rules. No React, no browser globals. */
import { delayEligibility, localDateKey, nextDelayAvailableAt } from "../chordDojo/guidedCourse/review";
import { allHarmonyDrills } from "./curriculum/allUnits";
import type {
  HarmonyDrillMeta, HarmonyKey, HarmonyLabDrillRecord, HarmonyLabFile, HarmonyMode, HarmonyPass, HarmonyPhase, HarmonyStepSpec, HarmonyUnitMeta,
} from "./types";
import { SETTLE_MS, type VoiceLeadingStatus } from "./voiceLeadingJudge";

/** 当日 2 キー目: 小課題の並び順に、この 6 つを回す。 */
export const SECOND_KEY_ROTATION: readonly HarmonyKey[] = [3, 9, 8, 4, 1, 11]; // E♭ A A♭ E D♭ B
/** 後日テスト・腕試しのキー選びで、数が同じ時の順（5度圏で C から遠い順）。 */
export const TEST_KEY_TIE_ORDER: readonly HarmonyKey[] = [6, 1, 11, 8, 4, 3, 9, 10, 2, 5, 7, 0];
export const MAX_MISSES = 2;           // 1 周で許す外しの数
export const REVEAL_AFTER_MISSES = 2;  // 同じカードでこの数外すと、そのカードの見本を出す
export const STALE_DAYS = 8;           // 習得済みの「復習どき」
export const CHECK_SIZE = 5;           // 腕試しの問題数

export interface HarmonyQueueItem { readonly unitId: string; readonly drillId: string; readonly key: HarmonyKey; }
export interface HarmonyQueueResult extends HarmonyQueueItem { readonly passed: boolean; }
export interface HarmonyQueue {
  readonly kind: "today" | "check";
  readonly items: readonly HarmonyQueueItem[];
  readonly index: number;
  readonly results: readonly HarmonyQueueResult[];
}

export type HarmonyDrillState =
  | { readonly id: "open" }
  | { readonly id: "active"; readonly done: number; readonly goal: 2 }
  | { readonly id: "delay-waiting"; readonly availableAt: string }
  | { readonly id: "delay-ready"; readonly key: HarmonyKey }
  | { readonly id: "review"; readonly key: HarmonyKey }
  | { readonly id: "mastered"; readonly checkedAt: string; readonly stale: boolean };

const drillsInOrder = (): readonly HarmonyDrillMeta[] => allHarmonyDrills();
const recordOf = (file: HarmonyLabFile, unitId: string, drillId: string) => file.units[unitId]?.drills[drillId];
const passesOf = (record: HarmonyLabDrillRecord | undefined): readonly HarmonyPass[] => record?.passes ?? [];

export function sameDayKeys(unitId: string, drillId: string): readonly [HarmonyKey, HarmonyKey] {
  const all = drillsInOrder();
  const index = Math.max(0, all.findIndex((drill) => drill.unitId === unitId && drill.drillId === drillId));
  const first = all[index]?.defaultKeys[0] ?? 0;
  return [first, SECOND_KEY_ROTATION[index % SECOND_KEY_ROTATION.length]!];
}

export function chooseTestKey(file: HarmonyLabFile, unitId: string, drillId: string): HarmonyKey {
  const own = new Set(passesOf(recordOf(file, unitId, drillId)).map((pass) => pass.key));
  const candidates = TEST_KEY_TIE_ORDER.filter((key) => !own.has(key));
  const pool = candidates.length ? candidates : TEST_KEY_TIE_ORDER;
  const counts = new Map<number, number>();
  for (const unit of Object.values(file.units)) for (const record of Object.values(unit.drills)) for (const pass of passesOf(record)) counts.set(pass.key, (counts.get(pass.key) ?? 0) + 1);
  let best = pool[0]!;
  for (const key of pool) if ((counts.get(key) ?? 0) < (counts.get(best) ?? 0)) best = key;
  return best;
}

/** 端末の時刻で、その日の次の日の 0:00（ISO 文字列）。 */
export function nextLocalDayStart(iso: string): string {
  const date = new Date(Date.parse(iso));
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1, 0, 0, 0, 0).toISOString();
}

/** その日に自由練習していれば true（時計が戻って freePracticedAt より前なら、それも true）。 */
export function freePracticedToday(record: HarmonyLabDrillRecord | undefined, nowMs: number): boolean {
  if (!record?.freePracticedAt) return false;
  return localDateKey(record.freePracticedAt) === localDateKey(new Date(nowMs).toISOString()) || nowMs < Date.parse(record.freePracticedAt);
}

/** 後日テストを受けられるか: delayEligibility(delayFrom, now).eligible && !freePracticedToday(record, nowMs) */
export function delayTestOpen(record: HarmonyLabDrillRecord, nowMs: number): boolean {
  return delayEligibility(record.delayFrom, new Date(nowMs).toISOString()).eligible && !freePracticedToday(record, nowMs);
}

/** 受けられるようになる時刻: nextDelayAvailableAt(delayFrom) と、freePracticedAt があれば nextLocalDayStart(freePracticedAt) の、遅い方。 */
export function delayTestAvailableAt(record: HarmonyLabDrillRecord): string {
  const base = nextDelayAvailableAt(record.delayFrom ?? "") ?? record.delayFrom ?? "";
  if (!record.freePracticedAt) return base;
  const afterFree = nextLocalDayStart(record.freePracticedAt);
  return Date.parse(afterFree) > Date.parse(base) ? afterFree : base;
}

export function drillState(record: HarmonyLabDrillRecord | undefined, nowMs: number, keys: readonly [HarmonyKey, HarmonyKey]): HarmonyDrillState {
  if (record?.review) return { id: "review", key: record.review.key };
  if (record?.delayFrom) {
    return delayTestOpen(record, nowMs)
      ? { id: "delay-ready", key: record.delayKey ?? keys[0] }
      : { id: "delay-waiting", availableAt: delayTestAvailableAt(record) };
  }
  if (record?.masteredAt) {
    const checkedAt = record.checkedAt ?? record.masteredAt;
    return { id: "mastered", checkedAt, stale: Math.floor((nowMs - Date.parse(checkedAt)) / 86_400_000) >= STALE_DAYS };
  }
  const done = keys.filter((key) => passesOf(record).some((pass) => pass.kind === "same-day" && pass.key === key)).length;
  return done > 0 ? { id: "active", done, goal: 2 } : { id: "open" };
}

export function drillPhase(state: HarmonyDrillState, keys: readonly [HarmonyKey, HarmonyKey], record: HarmonyLabDrillRecord | undefined): { phase: HarmonyPhase; key: HarmonyKey } {
  switch (state.id) {
    case "open": return { phase: "same-day-guide", key: keys[0] };
    case "active": {
      const firstDone = passesOf(record).some((pass) => pass.kind === "same-day" && pass.key === keys[0]);
      return firstDone ? { phase: "same-day-recall", key: keys[1] } : { phase: "same-day-guide", key: keys[0] };
    }
    case "delay-ready": return { phase: "delay", key: state.key };
    case "review": return { phase: "review-guide", key: state.key };
    default: return { phase: "free", key: record?.lastKey ?? keys[0] };
  }
}

export function unitState(file: HarmonyLabFile | undefined, unit: HarmonyUnitMeta, nowMs: number): HarmonyDrillState["id"] {
  const ids = unit.drills.map((drill) => drillState(file ? recordOf(file, unit.unitId, drill.drillId) : undefined, nowMs, sameDayKeys(unit.unitId, drill.drillId)).id);
  if (ids.includes("review")) return "review";
  if (ids.includes("delay-ready")) return "delay-ready";
  if (ids.includes("active")) return "active";
  if (ids.includes("delay-waiting")) return "delay-waiting";
  if (ids.length > 0 && ids.every((id) => id === "mastered")) return "mastered";
  if (ids.includes("mastered")) return "active";
  return "open";
}

export function todayQueue(file: HarmonyLabFile | undefined, nowMs: number): readonly HarmonyQueueItem[] {
  if (!file) return [];
  return drillsInOrder().flatMap((drill, order) => {
    const record = recordOf(file, drill.unitId, drill.drillId);
    const state = drillState(record, nowMs, sameDayKeys(drill.unitId, drill.drillId));
    return state.id === "delay-ready" ? [{ unitId: drill.unitId, drillId: drill.drillId, key: state.key, from: record?.delayFrom ?? "", order }] : [];
  }).sort((left, right) => Date.parse(left.from) - Date.parse(right.from) || left.order - right.order)
    .map(({ unitId, drillId, key }) => ({ unitId, drillId, key }));
}

export function checkQueue(file: HarmonyLabFile | undefined, nowMs: number, size: number = CHECK_SIZE): readonly HarmonyQueueItem[] {
  if (!file) return [];
  return drillsInOrder().flatMap((drill, order) => {
    const record = recordOf(file, drill.unitId, drill.drillId);
    const state = drillState(record, nowMs, sameDayKeys(drill.unitId, drill.drillId));
    return state.id === "mastered" && !freePracticedToday(record, nowMs) ? [{ drill, order, checkedAt: state.checkedAt }] : [];
  }).sort((left, right) => Date.parse(left.checkedAt) - Date.parse(right.checkedAt) || left.order - right.order)
    .slice(0, size)
    .map(({ drill }) => ({ unitId: drill.unitId, drillId: drill.drillId, key: chooseTestKey(file, drill.unitId, drill.drillId) }));
}

export const lapPassed = (input: { readonly assisted: boolean; readonly revealedCards: number; readonly misses: number }): boolean =>
  !input.assisted && input.revealedCards === 0 && input.misses <= MAX_MISSES;

/**
 * 1-3-10: the one status word of a drill (map, home and the stage's head all say the same).
 * `nowMs` is taken so every read of a state uses the same clock; the stale flag itself is decided by `drillState`.
 */
export function drillStateText(state: HarmonyDrillState, _nowMs: number): string {
  switch (state.id) {
    case "open": return "未着手";
    case "active": return `当日 ${state.done}/2 キー`;
    case "delay-waiting": return "後日確認待ち";
    case "delay-ready": return "後日確認できます";
    case "review": return "復習中";
    default: return state.stale ? "習得済み · 復習どき" : "習得済み";
  }
}

export interface MissTracker { since?: number; counted: boolean }
export const createMissTracker = (): MissTracker => ({ counted: false });
const pc = (midi: number) => ((midi % 12) + 12) % 12;

/** その時の押さえ方が「外し」の候補か。 */
export function isMissCandidate(step: HarmonyStepSpec, held: readonly number[], carry: ReadonlySet<number>, status: VoiceLeadingStatus): boolean {
  const allowed = new Set([...step.requiredPcs, ...step.optionalPcs]);
  if (held.some((midi) => !allowed.has(pc(midi)) && !carry.has(midi))) return true;
  if (held.length < step.expectedVoicing.length) return false;
  return status === "wrong" || status === "voice-hint";
}

/** 候補が SETTLE_MS 続いた時に、1 回だけ true を返す。全部の鍵盤を離すと、次を数えられるようになる。 */
export function trackMiss(tracker: MissTracker, candidate: boolean, heldCount: number, nowMs: number): boolean {
  if (heldCount === 0) { delete tracker.since; tracker.counted = false; return false; }
  if (!candidate) { delete tracker.since; return false; }
  if (tracker.counted) return false;
  tracker.since ??= nowMs;
  if (nowMs - tracker.since >= SETTLE_MS) { tracker.counted = true; return true; }
  return false;
}

export interface HarmonyLapInput {
  readonly unitId: string; readonly drillId: string;
  readonly phase: HarmonyPhase; readonly key: HarmonyKey; readonly mode: HarmonyMode;
  readonly passed: boolean;   // lapPassed の結果（ガイド・自由練習は何でもよい）
  readonly completedAt?: string;
}

export function applyLap(file: HarmonyLabFile, input: HarmonyLapInput): HarmonyLabFile {
  const at = input.completedAt ?? new Date().toISOString();
  const nowMs = Date.parse(at);
  const unit = file.units[input.unitId] ?? { drills: {} };
  const existing: HarmonyLabDrillRecord = unit.drills[input.drillId] ?? { guidedDoneKeys: [], recallDoneKeys: [], passes: [] };
  const keys = sameDayKeys(input.unitId, input.drillId);
  const record: { -readonly [K in keyof HarmonyLabDrillRecord]: HarmonyLabDrillRecord[K] } = {
    ...existing, passes: [...passesOf(existing)], lastKey: input.key, lastMode: input.mode, lastPracticedAt: at,
  };
  const withRecord = (): HarmonyLabFile => ({
    ...file,
    units: { ...file.units, [input.unitId]: { drills: { ...unit.drills, [input.drillId]: record } } },
    lastResume: { unitId: input.unitId, drillId: input.drillId, key: input.key, mode: input.mode, at },
  });
  const addPass = (kind: HarmonyPass["kind"]) => { record.passes = [...record.passes, { key: input.key, at, kind }]; };
  switch (input.phase) {
    case "same-day-guide":
      // Show the completed model lap on the stage rail without awarding a recall pass.
      if (input.passed && !record.guidedDoneKeys.includes(input.key)) {
        record.guidedDoneKeys = [...record.guidedDoneKeys, input.key];
      }
      break;
    case "same-day-recall":
      if (!input.passed) break;
      if (keys.includes(input.key) && !record.passes.some((pass) => pass.kind === "same-day" && pass.key === input.key)) addPass("same-day");
      if (!record.sameDayCompletedAt && keys.every((key) => record.passes.some((pass) => pass.kind === "same-day" && pass.key === key))) {
        record.sameDayCompletedAt = at;
        record.delayFrom = at;
        record.delayKey = chooseTestKey(withRecord(), input.unitId, input.drillId);
      }
      break;
    case "delay":
      if (!existing.delayFrom || existing.delayKey !== input.key || !delayTestOpen(existing, nowMs)) break;
      delete record.delayFrom; delete record.delayKey;
      if (input.passed) { addPass("delay"); record.masteredAt = record.masteredAt ?? at; record.checkedAt = at; }
      else record.review = { key: input.key, since: at };
      break;
    case "review-recall":
      if (!input.passed || !existing.review || existing.review.key !== input.key) break;
      addPass("review");
      delete record.review;
      record.delayFrom = at;
      record.delayKey = chooseTestKey(withRecord(), input.unitId, input.drillId);
      break;
    case "check":
      if (drillState(existing, nowMs, keys).id !== "mastered" || freePracticedToday(existing, nowMs)) break;
      if (input.passed) { addPass("check"); record.checkedAt = at; }
      else record.review = { key: input.key, since: at };
      break;
    case "free":
      record.freePracticedAt = at;
      break;
    default:
      break;
  }
  return withRecord();
}
