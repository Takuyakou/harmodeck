import { localDateKey } from "../chordDojo/guidedCourse/review";
import { DRILL_RULES } from "./rules";
import type { DrillPackV1, DrillStage } from "./types";

/** What one lap left behind (the latest one is kept, for the card and the result screen). */
export interface DrillLapSummary {
  readonly stage: DrillStage;
  readonly at: string;
  readonly passed: boolean;
  readonly timingRatio: number;
  readonly pitchRatio: number;
  readonly meanDeviationMs: number;
  readonly sdMs: number;
  readonly misses: number;
  readonly extras: number;
}

export interface DrillProgress {
  /** The highest stage passed (0 = none). Stage s is open when s ≤ passedStage + 1. */
  readonly passedStage: 0 | DrillStage;
  /** Consecutive passed laps of `streakStage`. */
  readonly streak: number;
  readonly streakStage?: DrillStage;
  readonly clearedAt?: string;
  /** 「翌日に確かめる」: stage 5 passed once on a later day than the clear. */
  readonly checkedAt?: string;
  readonly lastPlayedAt?: string;
  readonly last?: DrillLapSummary;
}

export interface DrillEntry {
  readonly id: string;
  readonly pack: DrillPackV1;
  /** Set for the built-in samples (their id in SAMPLE_PACKS). */
  readonly sampleId?: string;
  readonly createdAt: string;
  readonly progress: DrillProgress;
}

export const EMPTY_PROGRESS: DrillProgress = { passedStage: 0, streak: 0 };

export type DrillListState = "open" | "active" | "tomorrow" | "clear";
export type DrillListFilter = "all" | "open" | "active" | "clear";
/** V420-REL 1-2c: the list order (the chosen one is kept in loop-vault:custom-drill-sort:v1). */
export type DrillSort = "played" | "created" | "name" | "progress";

export function isStageOpen(progress: DrillProgress, stage: DrillStage): boolean {
  return stage <= progress.passedStage + 1;
}

/** The stage a card opens on: the first one not passed yet (5 once cleared). */
export function nextStage(progress: DrillProgress): DrillStage {
  return Math.min(DRILL_RULES.stageCount, progress.passedStage + 1) as DrillStage;
}

export function drillListState(progress: DrillProgress, now: Date): DrillListState {
  if (progress.passedStage >= 5) {
    if (progress.checkedAt) return "clear";
    const cleared = localDateKey(progress.clearedAt);
    const today = localDateKey(now.toISOString());
    return cleared && today && today > cleared ? "tomorrow" : "clear";
  }
  return progress.passedStage > 0 || progress.lastPlayedAt ? "active" : "open";
}

export function matchesFilter(state: DrillListState, filter: DrillListFilter): boolean {
  if (filter === "all") return true;
  if (filter === "open") return state === "open";
  if (filter === "active") return state === "active" || state === "tomorrow";
  return state === "clear";
}

/** V420-REL 1-2c: the list order. Every order ends on the id, so the list never flickers. */
export function sortDrillEntriesBy(entries: readonly DrillEntry[], sort: DrillSort): DrillEntry[] {
  const list = [...entries];
  if (sort === "created") return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
  if (sort === "name") return list.sort((a, b) => a.pack.title.localeCompare(b.pack.title, "ja") || a.id.localeCompare(b.id));
  if (sort === "progress") {
    return list.sort((a, b) => b.progress.passedStage - a.progress.passedStage
      || (b.progress.lastPlayedAt ?? "").localeCompare(a.progress.lastPlayedAt ?? "")
      || b.createdAt.localeCompare(a.createdAt)
      || a.id.localeCompare(b.id));
  }
  return sortDrillEntries(list);
}

/** Last played first; never played after them, newest made first; then by id (stable). */
export function sortDrillEntries(entries: readonly DrillEntry[]): DrillEntry[] {
  return [...entries].sort((a, b) => {
    const left = a.progress.lastPlayedAt; const right = b.progress.lastPlayedAt;
    if (left && right) return right.localeCompare(left) || a.id.localeCompare(b.id);
    if (left) return -1;
    if (right) return 1;
    return b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id);
  });
}

export interface DrillListCounts { readonly all: number; readonly open: number; readonly active: number; readonly clear: number }

export function drillListCounts(entries: readonly DrillEntry[], now: Date): DrillListCounts {
  const states = entries.map((entry) => drillListState(entry.progress, now));
  return {
    all: entries.length,
    open: states.filter((state) => state === "open").length,
    active: states.filter((state) => matchesFilter(state, "active")).length,
    clear: states.filter((state) => state === "clear").length,
  };
}

/** Stage 1 (聴く) is passed by hearing the model to the end once. */
export function recordListened(progress: DrillProgress, at: string): DrillProgress {
  return { ...progress, passedStage: Math.max(progress.passedStage, 1) as DrillProgress["passedStage"], lastPlayedAt: at };
}

/**
 * One judged lap of an open stage (2–5). Two passed laps in a row pass the stage; passing stage 5 the first
 * time clears the pack; a passed stage-5 lap on a later day than the clear is the 「翌日に確かめる」.
 */
export function recordLap(progress: DrillProgress, summary: DrillLapSummary): DrillProgress {
  const stage = summary.stage;
  if (stage < 2 || !isStageOpen(progress, stage)) return progress;
  const streak = summary.passed ? (progress.streakStage === stage ? progress.streak : 0) + 1 : 0;
  let next: DrillProgress = { ...progress, streak, streakStage: stage, lastPlayedAt: summary.at, last: summary };
  if (streak >= DRILL_RULES.lapsToPass) {
    next = { ...next, streak: 0, passedStage: Math.max(progress.passedStage, stage) as DrillProgress["passedStage"] };
    if (stage === 5 && !progress.clearedAt) next = { ...next, clearedAt: summary.at };
  }
  if (summary.passed && stage === 5 && progress.clearedAt && !progress.checkedAt) {
    const cleared = localDateKey(progress.clearedAt); const today = localDateKey(summary.at);
    if (cleared && today && today > cleared) next = { ...next, checkedAt: summary.at };
  }
  return next;
}

/**
 * V420-CD-3: a passed stage-5 lap on a swapped progression only does the 「翌日に確かめる」 (requirements §3.3);
 * nothing else is recorded.
 */
export function recordSwappedCheck(progress: DrillProgress, summary: DrillLapSummary): DrillProgress {
  if (summary.stage === 5 && summary.passed && progress.clearedAt && !progress.checkedAt) {
    const cleared = localDateKey(progress.clearedAt);
    const today = localDateKey(summary.at);
    if (cleared && today && today > cleared) return { ...progress, checkedAt: summary.at, lastPlayedAt: summary.at };
  }
  return progress;
}

export type LapOutcome = "lap" | "stage-passed" | "cleared" | "checked";/**
 * What a recorded lap meant (for the band under the stage row): the stage passed, the pack cleared for the
 * first time, the 「翌日に確かめる」 done, or just a lap. `before` is the progress the lap was recorded on.
 */
export function lapOutcome(before: DrillProgress, after: DrillProgress, summary: DrillLapSummary): LapOutcome {
  if (after.checkedAt && !before.checkedAt) return "checked";
  if (after.clearedAt && !before.clearedAt) return "cleared";
  const streak = summary.passed ? (before.streakStage === summary.stage ? before.streak : 0) + 1 : 0;
  return isStageOpen(before, summary.stage) && summary.stage >= 2 && streak >= DRILL_RULES.lapsToPass ? "stage-passed" : "lap";
}
