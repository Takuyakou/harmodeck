import { describe, expect, it } from "vitest";
import { EMPTY_PROGRESS, drillListCounts, lapOutcome, drillListState, isStageOpen, matchesFilter, nextStage, recordLap, recordListened, recordSwappedCheck, sortDrillEntries, sortDrillEntriesBy, type DrillEntry, type DrillLapSummary, type DrillProgress } from "./progress";
import { SAMPLE_PACKS } from "./samples";
import type { DrillStage } from "./types";

const lapAt = (stage: DrillStage, passed: boolean, at: string): DrillLapSummary => ({ stage, at, passed, timingRatio: passed ? 0.9 : 0.5, pitchRatio: 1, meanDeviationMs: 10, sdMs: 20, misses: 0, extras: 0 });
const day1 = "2026-12-03T10:00:00.000Z";
const day2 = "2026-12-04T10:00:00.000Z";

describe("stages", () => {
  it("open in order: listening passes stage 1; two passed laps in a row pass each judged stage", () => {
    let progress: DrillProgress = EMPTY_PROGRESS;
    expect(isStageOpen(progress, 2)).toBe(false);
    expect(recordLap(progress, lapAt(2, true, day1))).toBe(progress);
    progress = recordListened(progress, day1);
    expect(nextStage(progress)).toBe(2);
    progress = recordLap(progress, lapAt(2, true, day1));
    progress = recordLap(progress, lapAt(2, false, day1));
    progress = recordLap(progress, lapAt(2, true, day1));
    expect(progress.passedStage).toBe(1);
    progress = recordLap(progress, lapAt(2, true, day1));
    expect(progress).toMatchObject({ passedStage: 2, streak: 0 });
    for (const stage of [3, 4, 5] as const) {
      progress = recordLap(recordLap(progress, lapAt(stage, true, day1)), lapAt(stage, true, day1));
    }
    expect(progress).toMatchObject({ passedStage: 5, clearedAt: day1 });
    expect(nextStage(progress)).toBe(5);
  });

  it("a passed stage-5 lap on a later day is the 「翌日に確かめる」", () => {
    const cleared: DrillProgress = { passedStage: 5, streak: 0, clearedAt: day1, lastPlayedAt: day1 };
    expect(recordLap(cleared, lapAt(5, true, day1)).checkedAt).toBeUndefined();
    expect(recordLap(cleared, lapAt(5, false, day2)).checkedAt).toBeUndefined();
    expect(recordLap(cleared, lapAt(5, true, day2)).checkedAt).toBe(day2);
  });
});

describe("lapOutcome", () => {
  it("names what a lap meant", () => {
    const open: DrillProgress = { passedStage: 1, streak: 1, streakStage: 2 };
    const pass = lapAt(2, true, day1);
    expect(lapOutcome(open, recordLap(open, pass), pass)).toBe("stage-passed");
    expect(lapOutcome({ ...open, streak: 0 }, recordLap({ ...open, streak: 0 }, pass), pass)).toBe("lap");
    const five: DrillProgress = { passedStage: 4, streak: 1, streakStage: 5 };
    const fivePass = lapAt(5, true, day1);
    expect(lapOutcome(five, recordLap(five, fivePass), fivePass)).toBe("cleared");
    const cleared: DrillProgress = { passedStage: 5, streak: 0, clearedAt: day1 };
    const later = lapAt(5, true, day2);
    expect(lapOutcome(cleared, recordLap(cleared, later), later)).toBe("checked");
    // A passed stage played again: two passes in a row still read as passing it.
    const replay: DrillProgress = { passedStage: 4, streak: 1, streakStage: 3 };
    const three = lapAt(3, true, day1);
    expect(lapOutcome(replay, recordLap(replay, three), three)).toBe("stage-passed");
  });
});

describe("the list", () => {
  const now = new Date(day2);
  it("names each card's state", () => {
    expect(drillListState(EMPTY_PROGRESS, now)).toBe("open");
    expect(drillListState(recordListened(EMPTY_PROGRESS, day1), now)).toBe("active");
    expect(drillListState({ passedStage: 5, streak: 0, clearedAt: day2 }, now)).toBe("clear");
    expect(drillListState({ passedStage: 5, streak: 0, clearedAt: day1 }, now)).toBe("tomorrow");
    expect(drillListState({ passedStage: 5, streak: 0, clearedAt: day1, checkedAt: day2 }, now)).toBe("clear");
  });

  it("sorts by last played, then the unplayed newest first; counts the filters", () => {
    const pack = SAMPLE_PACKS[0]!.pack;
    const entry = (id: string, createdAt: string, progress: DrillProgress): DrillEntry => ({ id, pack, createdAt, progress });
    const entries = [
      entry("a", day1, EMPTY_PROGRESS),
      entry("b", day2, EMPTY_PROGRESS),
      entry("c", day1, { ...EMPTY_PROGRESS, passedStage: 2, lastPlayedAt: "2026-12-03T12:00:00.000Z" }),
      entry("d", day1, { passedStage: 5, streak: 0, clearedAt: day1, lastPlayedAt: day2 }),
      entry("e", day1, { passedStage: 5, streak: 0, clearedAt: day2, lastPlayedAt: "2026-12-04T09:00:00.000Z" }),
    ];
    expect(sortDrillEntries(entries).map((item) => item.id)).toEqual(["d", "e", "c", "b", "a"]);
    expect(drillListCounts(entries, now)).toEqual({ all: 5, open: 2, active: 2, clear: 1 });
    // V420-REL 1-2c: 未着手 is its own filter, and the three orders beside the default one.
    expect(entries.filter((item) => matchesFilter(drillListState(item.progress, now), "open")).map((item) => item.id))
      .toEqual(entries.filter((item) => drillListState(item.progress, now) === "open").map((item) => item.id));
    expect(matchesFilter("open", "open")).toBe(true);
    expect(matchesFilter("open", "active")).toBe(false);
    expect(matchesFilter("active", "active")).toBe(true);
    expect(matchesFilter("tomorrow", "active")).toBe(true);
    expect(sortDrillEntriesBy(entries, "name").map((item) => item.id)).toHaveLength(5);
    const created = sortDrillEntriesBy(entries, "created");
    expect(created.map((item) => item.createdAt)).toEqual([...created].map((item) => item.createdAt).sort().reverse());
    expect(new Set(created.map((item) => item.id))).toEqual(new Set(entries.map((item) => item.id)));
    const byProgress = sortDrillEntriesBy(entries, "progress");
    expect(byProgress.map((item) => item.progress.passedStage)).toEqual([...byProgress].map((item) => item.progress.passedStage).sort((left, right) => right - left));
    expect(byProgress[0]!.progress.passedStage).toBe(5);
  });
});

describe("recordSwappedCheck (V420-CD-3)", () => {
  const cleared = { ...EMPTY_PROGRESS, passedStage: 5 as const, clearedAt: day1, lastPlayedAt: day1 };

  it("writes the next-day check when stage 5 passes on a later day", () => {
    const next = recordSwappedCheck(cleared, lapAt(5, true, day2));
    expect(next.checkedAt).toBe(day2);
    expect(next.lastPlayedAt).toBe(day2);
    expect(next.passedStage).toBe(5);
  });

  it("leaves the same day alone", () => {
    expect(recordSwappedCheck(cleared, lapAt(5, true, day1))).toBe(cleared);
  });

  it("leaves a failed lap alone", () => {
    expect(recordSwappedCheck(cleared, lapAt(5, false, day2))).toBe(cleared);
  });
});