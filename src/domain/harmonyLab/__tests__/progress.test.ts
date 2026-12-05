import { describe, expect, it } from "vitest";
import { allHarmonyDrills, getDrillSpec, getHarmonyUnit } from "../curriculum/allUnits";
import {
  CHECK_SIZE, MAX_MISSES, REVEAL_AFTER_MISSES, SECOND_KEY_ROTATION, STALE_DAYS, TEST_KEY_TIE_ORDER,
  applyLap, checkQueue, chooseTestKey, createMissTracker, delayTestAvailableAt, delayTestOpen, drillPhase, drillState,
  drillStateText, freePracticedToday, isMissCandidate, lapPassed, nextLocalDayStart, sameDayKeys, todayQueue, trackMiss,
  unitState, type MissTracker,
} from "../progress";
import { emptyHarmonyLabFile, type HarmonyKey, type HarmonyLabDrillRecord, type HarmonyLabFile } from "../types";

const KEYS: readonly HarmonyKey[] = Array.from({ length: 12 }, (_, index) => index as HarmonyKey);
const record = (overrides: Partial<HarmonyLabDrillRecord> = {}): HarmonyLabDrillRecord => ({
  guidedDoneKeys: [], recallDoneKeys: [], passes: [], ...overrides,
});
const fileWith = (units: Readonly<Record<string, Readonly<Record<string, HarmonyLabDrillRecord>>>>): HarmonyLabFile => ({
  ...emptyHarmonyLabFile(),
  units: Object.fromEntries(Object.entries(units).map(([unitId, drills]) => [unitId, { drills }])),
});
const DRILL = allHarmonyDrills()[0]!;
const KEYS2 = sameDayKeys(DRILL.unitId, DRILL.drillId);
const pass = (key: HarmonyKey, kind: "same-day" | "delay" | "review" | "check", at: string) => ({ key, kind, at });

describe("V420 1-3 sameDayKeys", () => {
  it("gives every one of the 64 drills two different keys: its own first key and the rotating second key", () => {
    const all = allHarmonyDrills();
    expect(all).toHaveLength(64);
    all.forEach((drill, index) => {
      const keys = sameDayKeys(drill.unitId, drill.drillId);
      expect(keys[0], `${drill.unitId}/${drill.drillId} first`).toBe(drill.defaultKeys[0] ?? 0);
      expect(keys[1], `${drill.unitId}/${drill.drillId} second`).toBe(SECOND_KEY_ROTATION[index % 6]);
      expect(keys[0], `${drill.unitId}/${drill.drillId} different`).not.toBe(keys[1]);
    });
  });

  it("rotates the second key in curriculum order (E♭ A A♭ E D♭ B)", () => {
    expect(SECOND_KEY_ROTATION).toEqual([3, 9, 8, 4, 1, 11]);
    const all = allHarmonyDrills();
    expect(all.slice(0, 7).map((drill) => sameDayKeys(drill.unitId, drill.drillId)[1])).toEqual([3, 9, 8, 4, 1, 11, 3]);
  });
});

describe("V420 1-3 chooseTestKey", () => {
  it("never picks a key the drill already passed", () => {
    const drill = allHarmonyDrills()[10]!;
    const file = fileWith({ [drill.unitId]: { [drill.drillId]: record({ passes: [pass(6, "same-day", "2026-12-01T10:00:00+09:00"), pass(1, "delay", "2026-12-02T10:00:00+09:00")] }) } });
    const key = chooseTestKey(file, drill.unitId, drill.drillId);
    expect([6, 1]).not.toContain(key);
    expect(KEYS).toContain(key);
  });

  it("prefers the key with the fewest passes across the whole file", () => {
    const [first, second] = allHarmonyDrills();
    const file = fileWith({
      [first!.unitId]: {
        [first!.drillId]: record({ passes: [pass(6, "same-day", "2026-12-01T10:00:00+09:00")] }),
        [second!.drillId]: record({ passes: [pass(6, "same-day", "2026-12-01T10:00:00+09:00")] }),
      },
    });
    expect(chooseTestKey(file, first!.unitId, first!.drillId)).toBe(1);
  });

  it("breaks a tie by the circle-of-fifths order from F♯ to D♭", () => {
    const drill = allHarmonyDrills()[15]!;
    const empty = fileWith({ [drill.unitId]: { [drill.drillId]: record() } });
    expect(chooseTestKey(empty, drill.unitId, drill.drillId)).toBe(TEST_KEY_TIE_ORDER[0]);
    expect(TEST_KEY_TIE_ORDER.slice(0, 3)).toEqual([6, 1, 11]);
    const one = fileWith({ [drill.unitId]: { [drill.drillId]: record({ passes: [pass(6, "same-day", "2026-12-01T10:00:00+09:00")] }) } });
    expect(chooseTestKey(one, drill.unitId, drill.drillId)).toBe(1);
    const two = fileWith({ [drill.unitId]: { [drill.drillId]: record({ passes: [pass(6, "same-day", "2026-12-01T10:00:00+09:00"), pass(1, "same-day", "2026-12-01T10:00:00+09:00")] }) } });
    expect(chooseTestKey(two, drill.unitId, drill.drillId)).toBe(11);
  });

  it("chooses from all 12 keys when every key was already passed", () => {
    const drill = allHarmonyDrills()[20]!;
    const file = fileWith({ [drill.unitId]: { [drill.drillId]: record({ passes: KEYS.map((key) => pass(key, "same-day", "2026-12-01T10:00:00+09:00")) }) } });
    expect(KEYS).toContain(chooseTestKey(file, drill.unitId, drill.drillId));
    expect(chooseTestKey(file, drill.unitId, drill.drillId)).toBe(6);
  });
});

describe("V420 1-3 the delay test's clock", () => {
  const withDelay = (sameDayCompletedAt: string): HarmonyLabDrillRecord => record({
    passes: [pass(KEYS2[0], "same-day", sameDayCompletedAt), pass(KEYS2[1], "same-day", sameDayCompletedAt)],
    sameDayCompletedAt, delayFrom: sameDayCompletedAt, delayKey: 6,
  });
  const stateAt = (rec: HarmonyLabDrillRecord, iso: string) => drillState(rec, Date.parse(iso), KEYS2);

  it("waits until the next local day and 12 hours (20:00 → next day 08:00)", () => {
    const rec = withDelay("2026-12-03T20:00:00+09:00");
    expect(stateAt(rec, "2026-12-04T07:59:00+09:00")).toMatchObject({ id: "delay-waiting" });
    expect(stateAt(rec, "2026-12-04T08:00:00+09:00")).toEqual({ id: "delay-ready", key: 6 });
    expect(delayTestOpen(rec, Date.parse("2026-12-04T08:00:00+09:00"))).toBe(true);
  });

  it("waits out the rest of the same day, then opens at the next midnight (01:00 → next day 00:00)", () => {
    const rec = withDelay("2026-12-03T01:00:00+09:00");
    expect(stateAt(rec, "2026-12-03T13:00:00+09:00").id).toBe("delay-waiting");
    expect(stateAt(rec, "2026-12-04T00:00:00+09:00")).toEqual({ id: "delay-ready", key: 6 });
    expect(delayTestAvailableAt(rec)).toBe(new Date("2026-12-04T00:00:00+09:00").toISOString());
  });

  it("stays shut when the clock moved backwards", () => {
    const rec = withDelay("2026-12-03T20:00:00+09:00");
    expect(stateAt(rec, "2026-12-03T19:00:00+09:00").id).toBe("delay-waiting");
    expect(delayTestOpen(rec, Date.parse("2026-12-03T19:00:00+09:00"))).toBe(false);
  });
});

describe("V420 1-3 applyLap: the same-day block", () => {
  it("records one same-day pass per key and completes the block with the second key", () => {
    const day = "2026-12-03T20:00:00+09:00";
    const first = applyLap(emptyHarmonyLabFile(), { ...DRILL, phase: "same-day-recall", key: KEYS2[0], mode: "recall", passed: true, completedAt: day });
    const firstRecord = first.units[DRILL.unitId]!.drills[DRILL.drillId]!;
    expect(firstRecord.passes).toEqual([pass(KEYS2[0], "same-day", day)]);
    expect(firstRecord.sameDayCompletedAt).toBeUndefined();
    expect(drillState(firstRecord, Date.parse(day), KEYS2)).toMatchObject({ id: "active", done: 1 });

    const second = applyLap(first, { ...DRILL, phase: "same-day-recall", key: KEYS2[1], mode: "recall", passed: true, completedAt: day });
    const secondRecord = second.units[DRILL.unitId]!.drills[DRILL.drillId]!;
    expect(secondRecord.passes.map((entry) => entry.kind)).toEqual(["same-day", "same-day"]);
    expect(secondRecord.sameDayCompletedAt).toBe(day);
    expect(secondRecord.delayFrom).toBe(day);
    expect(secondRecord.delayKey).toBeDefined();
    expect(secondRecord.delayKey).not.toBe(KEYS2[0]);
    expect(secondRecord.delayKey).not.toBe(KEYS2[1]);
  });

  it("does not record a failed same-day lap and does not open the delay test early", () => {
    const failed = applyLap(emptyHarmonyLabFile(), { ...DRILL, phase: "same-day-recall", key: KEYS2[0], mode: "recall", passed: false, completedAt: "2026-12-03T20:00:00+09:00" });
    expect(failed.units[DRILL.unitId]!.drills[DRILL.drillId]!.passes).toEqual([]);
    const early = applyLap(failed, { ...DRILL, phase: "delay", key: 6, mode: "recall", passed: true, completedAt: "2026-12-04T09:00:00+09:00" });
    expect(early.units[DRILL.unitId]!.drills[DRILL.drillId]!.passes).toEqual([]);
    expect(early.units[DRILL.unitId]!.drills[DRILL.drillId]!.masteredAt).toBeUndefined();
  });

  it("does not change passes for a guide lap", () => {
    const guided = applyLap(emptyHarmonyLabFile(), { ...DRILL, phase: "same-day-guide", key: KEYS2[0], mode: "guided", passed: true, completedAt: "2026-12-03T20:00:00+09:00" });
    expect(guided.units[DRILL.unitId]!.drills[DRILL.drillId]!.passes).toEqual([]);
    expect(guided.lastResume).toMatchObject({ unitId: DRILL.unitId, drillId: DRILL.drillId, key: KEYS2[0], mode: "guided" });
  });
});

describe("V420 1-3 applyLap: delay, review and check", () => {
  const sameDay = "2026-12-03T20:00:00+09:00";
  const testAt = "2026-12-04T08:00:00+09:00";
  const completed = (): HarmonyLabFile => {
    const first = applyLap(emptyHarmonyLabFile(), { ...DRILL, phase: "same-day-recall", key: KEYS2[0], mode: "recall", passed: true, completedAt: sameDay });
    return applyLap(first, { ...DRILL, phase: "same-day-recall", key: KEYS2[1], mode: "recall", passed: true, completedAt: sameDay });
  };
  const drillRecord = (file: HarmonyLabFile) => file.units[DRILL.unitId]!.drills[DRILL.drillId]!;

  it("a passed delay test masters the drill", () => {
    const file = completed();
    const delayKey = drillRecord(file).delayKey!;
    const next = applyLap(file, { ...DRILL, phase: "delay", key: delayKey, mode: "recall", passed: true, completedAt: testAt });
    const rec = drillRecord(next);
    expect(rec.masteredAt).toBe(testAt);
    expect(rec.checkedAt).toBe(testAt);
    expect(rec.delayFrom).toBeUndefined();
    expect(rec.delayKey).toBeUndefined();
    expect(rec.passes.map((entry) => entry.kind)).toContain("delay");
    expect(drillState(rec, Date.parse(testAt), KEYS2).id).toBe("mastered");
  });

  it("a failed delay test goes to review; the on-the-spot review lap does not master it", () => {
    const file = completed();
    const delayKey = drillRecord(file).delayKey!;
    const failed = applyLap(file, { ...DRILL, phase: "delay", key: delayKey, mode: "recall", passed: false, completedAt: testAt });
    expect(drillRecord(failed).review).toEqual({ key: delayKey, since: testAt });
    expect(drillRecord(failed).masteredAt).toBeUndefined();
    expect(drillState(drillRecord(failed), Date.parse(testAt), KEYS2).id).toBe("review");

    const reviewed = applyLap(failed, { ...DRILL, phase: "review-recall", key: delayKey, mode: "recall", passed: true, completedAt: "2026-12-04T08:20:00+09:00" });
    expect(drillRecord(reviewed).review).toBeUndefined();
    expect(drillRecord(reviewed).masteredAt).toBeUndefined();
    expect(drillRecord(reviewed).delayFrom).toBe("2026-12-04T08:20:00+09:00");
    expect(drillState(drillRecord(reviewed), Date.parse("2026-12-04T21:00:00+09:00"), KEYS2).id).toBe("delay-waiting");

    const nextDay = applyLap(reviewed, { ...DRILL, phase: "delay", key: drillRecord(reviewed).delayKey!, mode: "recall", passed: true, completedAt: "2026-12-05T09:00:00+09:00" });
    expect(drillState(drillRecord(nextDay), Date.parse("2026-12-05T09:00:00+09:00"), KEYS2).id).toBe("mastered");
  });

  it("a failed check lap drops a mastered drill to review", () => {
    const file = completed();
    const delayKey = drillRecord(file).delayKey!;
    const mastered = applyLap(file, { ...DRILL, phase: "delay", key: delayKey, mode: "recall", passed: true, completedAt: testAt });
    const checked = applyLap(mastered, { ...DRILL, phase: "check", key: 4, mode: "recall", passed: false, completedAt: "2026-12-10T09:00:00+09:00" });
    expect(drillRecord(checked).review).toEqual({ key: 4, since: "2026-12-10T09:00:00+09:00" });
    expect(drillState(drillRecord(checked), Date.parse("2026-12-10T09:00:00+09:00"), KEYS2).id).toBe("review");
  });
});

describe("V420 1-3 free practice on the day", () => {
  const sameDay = "2026-12-03T20:00:00+09:00";
  const completed = (): HarmonyLabFile => {
    const first = applyLap(emptyHarmonyLabFile(), { ...DRILL, phase: "same-day-recall", key: KEYS2[0], mode: "recall", passed: true, completedAt: sameDay });
    return applyLap(first, { ...DRILL, phase: "same-day-recall", key: KEYS2[1], mode: "recall", passed: true, completedAt: sameDay });
  };
  const drillRecord = (file: HarmonyLabFile) => file.units[DRILL.unitId]!.drills[DRILL.drillId]!;
  const stateAt = (file: HarmonyLabFile, iso: string) => drillState(drillRecord(file), Date.parse(iso), KEYS2);

  it("keeps the delay test's waiting time: practising on the next morning moves it to the day after", () => {
    const practised = applyLap(completed(), { ...DRILL, phase: "free", key: KEYS2[0], mode: "guided", passed: true, completedAt: "2026-12-04T07:00:00+09:00" });
    expect(drillRecord(practised).freePracticedAt).toBe("2026-12-04T07:00:00+09:00");
    expect(drillRecord(practised).delayFrom).toBe(sameDay);
    const waiting = stateAt(practised, "2026-12-04T09:00:00+09:00");
    expect(waiting).toMatchObject({ id: "delay-waiting" });
    expect(delayTestAvailableAt(drillRecord(practised))).toBe(nextLocalDayStart("2026-12-04T07:00:00+09:00"));
    expect(stateAt(practised, "2026-12-05T00:00:00+09:00")).toMatchObject({ id: "delay-ready" });
  });

  it("does not block the next day when the free practice was on the same evening as the pass", () => {
    const practised = applyLap(completed(), { ...DRILL, phase: "free", key: KEYS2[0], mode: "guided", passed: true, completedAt: "2026-12-03T23:00:00+09:00" });
    expect(stateAt(practised, "2026-12-04T08:00:00+09:00")).toMatchObject({ id: "delay-ready" });
  });

  it("does not take a delay or a check lap on a day free-practised, but the next day works", () => {
    const practised = applyLap(completed(), { ...DRILL, phase: "free", key: KEYS2[0], mode: "guided", passed: true, completedAt: "2026-12-04T07:00:00+09:00" });
    const delayKey = drillRecord(practised).delayKey!;
    const blocked = applyLap(practised, { ...DRILL, phase: "delay", key: delayKey, mode: "recall", passed: true, completedAt: "2026-12-04T09:00:00+09:00" });
    expect(drillRecord(blocked).passes.filter((entry) => entry.kind === "delay")).toEqual([]);
    expect(drillRecord(blocked).masteredAt).toBeUndefined();
    expect(freePracticedToday(drillRecord(practised), Date.parse("2026-12-04T09:00:00+09:00"))).toBe(true);
    expect(freePracticedToday(drillRecord(practised), Date.parse("2026-12-05T09:00:00+09:00"))).toBe(false);
    const nextDay = applyLap(blocked, { ...DRILL, phase: "delay", key: delayKey, mode: "recall", passed: true, completedAt: "2026-12-05T09:00:00+09:00" });
    expect(drillRecord(nextDay).masteredAt).toBe("2026-12-05T09:00:00+09:00");
  });

  it("keeps a mastered drill out of the check queue on a free-practice day, and takes no check lap", () => {
    const file = completed();
    const delayKey = drillRecord(file).delayKey!;
    const mastered = applyLap(file, { ...DRILL, phase: "delay", key: delayKey, mode: "recall", passed: true, completedAt: "2026-12-04T08:00:00+09:00" });
    expect(checkQueue(mastered, Date.parse("2026-12-10T09:00:00+09:00")).map((item) => item.drillId)).toContain(DRILL.drillId);
    const practised = applyLap(mastered, { ...DRILL, phase: "free", key: KEYS2[0], mode: "guided", passed: true, completedAt: "2026-12-10T07:00:00+09:00" });
    expect(checkQueue(practised, Date.parse("2026-12-10T09:00:00+09:00"))).toEqual([]);
    const checked = applyLap(practised, { ...DRILL, phase: "check", key: 4, mode: "recall", passed: true, completedAt: "2026-12-10T09:00:00+09:00" });
    expect(drillRecord(checked).passes.filter((entry) => entry.kind === "check")).toEqual([]);
    expect(checkQueue(practised, Date.parse("2026-12-11T09:00:00+09:00")).length).toBe(1);
    expect(checkQueue(practised, Date.parse("2026-12-11T09:00:00+09:00"))[0]!.drillId).toBe(DRILL.drillId);
  });

  it("lists only a drill that is ready, oldest delay first", () => {
    const created = completed();
    expect(todayQueue(created, Date.parse("2026-12-04T08:00:00+09:00"))).toEqual([{ unitId: DRILL.unitId, drillId: DRILL.drillId, key: drillRecord(created).delayKey }]);
    expect(todayQueue(created, Date.parse("2026-12-04T07:00:00+09:00"))).toEqual([]);
  });

  it("takes the first 5 mastered drills for the check run, oldest check first", () => {
    const drills = allHarmonyDrills().slice(0, 7);
    const units: Record<string, Record<string, HarmonyLabDrillRecord>> = {};
    drills.forEach((drill, index) => {
      units[drill.unitId] = {
        ...(units[drill.unitId] ?? {}),
        [drill.drillId]: record({ passes: [pass(0, "delay", `2026-12-0${index + 1}T09:00:00+09:00`)], masteredAt: `2026-12-0${index + 1}T09:00:00+09:00` }),
      };
    });
    const queue = checkQueue(fileWith(units), Date.parse("2026-12-20T09:00:00+09:00"));
    expect(queue).toHaveLength(CHECK_SIZE);
    expect(queue.map((item) => item.drillId)).toEqual(drills.slice(0, CHECK_SIZE).map((drill) => drill.drillId));
  });
});

describe("V420 1-3 lapPassed", () => {
  it("passes two misses and fails three", () => {
    expect(MAX_MISSES).toBe(2);
    expect(lapPassed({ assisted: false, revealedCards: 0, misses: 2 })).toBe(true);
    expect(lapPassed({ assisted: false, revealedCards: 0, misses: 3 })).toBe(false);
  });
  it("fails a lap that looked at the answer or showed a card's model", () => {
    expect(lapPassed({ assisted: true, revealedCards: 0, misses: 0 })).toBe(false);
    expect(lapPassed({ assisted: false, revealedCards: 1, misses: 0 })).toBe(false);
    expect(REVEAL_AFTER_MISSES).toBe(2);
  });
});

describe("V420 1-3 the miss counter", () => {
  const step = getDrillSpec(DRILL.unitId, DRILL.drillId, KEYS2[0])!.steps[0]!;
  const wrong = "wrong" as const;
  const hint = "voice-hint" as const;
  const carry = new Set<number>();
  const full = [...step.expectedVoicing];
  const short = full.slice(0, Math.max(1, full.length - 1));
  const allowedPcs = new Set([...step.requiredPcs, ...step.optionalPcs]);
  const extraMidi = 60 + Array.from({ length: 12 }, (_, pc) => pc).find((pc) => !allowedPcs.has(pc))!;
  const extra = [...full, extraMidi];

  it("does not count a part-played chord, even when the judge is not happy yet", () => {
    expect(isMissCandidate(step, short, carry, wrong)).toBe(false);
    expect(isMissCandidate(step, full, carry, "settling")).toBe(false);
    expect(isMissCandidate(step, full, carry, "pass")).toBe(false);
  });

  it("counts an extra sound straight away, and a wrong voicing once the whole chord is held", () => {
    expect(isMissCandidate(step, extra, carry, "waiting")).toBe(true);
    expect(isMissCandidate(step, full, carry, wrong)).toBe(true);
    expect(isMissCandidate(step, full, carry, hint)).toBe(true);
  });

  it("does not count the previous card's closing notes (the carry)", () => {
    const carried = new Set([extraMidi]);
    expect(isMissCandidate(step, extra, carried, "waiting")).toBe(false);
  });

  it("counts once after 220ms, not again while the keys stay down, then again after a release", () => {
    const tracker: MissTracker = createMissTracker();
    expect(trackMiss(tracker, true, full.length, 1_000)).toBe(false);
    expect(trackMiss(tracker, true, full.length, 1_219)).toBe(false);
    expect(trackMiss(tracker, true, full.length, 1_220)).toBe(true);
    expect(trackMiss(tracker, true, full.length, 2_000)).toBe(false);
    expect(trackMiss(tracker, false, 0, 2_100)).toBe(false);
    expect(trackMiss(tracker, true, full.length, 3_000)).toBe(false);
    expect(trackMiss(tracker, true, full.length, 3_220)).toBe(true);
  });

  it("starts counting again after every key is released", () => {
    const tracker = createMissTracker();
    expect(trackMiss(tracker, true, full.length, 1_000)).toBe(false);
    expect(trackMiss(tracker, true, full.length, 1_220)).toBe(true);
    expect(trackMiss(tracker, true, full.length, 2_000)).toBe(false);
    expect(trackMiss(tracker, false, 0, 2_100)).toBe(false);
    expect(trackMiss(tracker, true, full.length, 3_000)).toBe(false);
    expect(trackMiss(tracker, true, full.length, 3_220)).toBe(true);
  });
});

describe("V420 1-3 drillStateText", () => {
  const now = Date.parse("2026-12-03T20:00:00+09:00");
  it("speaks the six states with one word each", () => {
    expect(drillStateText({ id: "open" }, now)).toBe("未着手");
    expect(drillStateText({ id: "active", done: 1, goal: 2 }, now)).toBe("当日 1/2 キー");
    expect(drillStateText({ id: "delay-waiting", availableAt: "2026-12-04T08:00:00+09:00" }, now)).toBe("後日確認待ち");
    expect(drillStateText({ id: "delay-ready", key: 6 }, now)).toBe("後日確認できます");
    expect(drillStateText({ id: "review", key: 6 }, now)).toBe("復習中");
    expect(drillStateText({ id: "mastered", checkedAt: "2026-12-03T10:00:00+09:00", stale: false }, now)).toBe("習得済み");
    expect(drillStateText({ id: "mastered", checkedAt: "2026-11-01T10:00:00+09:00", stale: true }, now)).toBe("習得済み · 復習どき");
  });

  it("marks a mastered drill stale after 8 days", () => {
    const rec = record({ passes: [pass(0, "delay", "2026-12-01T09:00:00+09:00")], masteredAt: "2026-12-01T09:00:00+09:00", checkedAt: "2026-12-01T09:00:00+09:00" });
    expect(STALE_DAYS).toBe(8);
    expect(drillState(rec, Date.parse("2026-12-08T09:00:00+09:00"), KEYS2)).toMatchObject({ id: "mastered", stale: false });
    expect(drillState(rec, Date.parse("2026-12-09T09:00:00+09:00"), KEYS2)).toMatchObject({ id: "mastered", stale: true });
  });
});

describe("V420 1-3 drillPhase", () => {
  it("follows the state: guide, recall, delay, review, free", () => {
    expect(drillPhase({ id: "open" }, KEYS2, undefined)).toEqual({ phase: "same-day-guide", key: KEYS2[0] });
    expect(drillPhase({ id: "active", done: 1, goal: 2 }, KEYS2, record({ passes: [pass(KEYS2[0], "same-day", "2026-12-03T20:00:00+09:00")] })))
      .toEqual({ phase: "same-day-recall", key: KEYS2[1] });
    expect(drillPhase({ id: "active", done: 1, goal: 2 }, KEYS2, record({ passes: [pass(KEYS2[1], "same-day", "2026-12-03T20:00:00+09:00")] })))
      .toEqual({ phase: "same-day-guide", key: KEYS2[0] });
    expect(drillPhase({ id: "delay-ready", key: 6 }, KEYS2, undefined)).toEqual({ phase: "delay", key: 6 });
    expect(drillPhase({ id: "review", key: 6 }, KEYS2, undefined)).toEqual({ phase: "review-guide", key: 6 });
    expect(drillPhase({ id: "delay-waiting", availableAt: "2026-12-04T08:00:00+09:00" }, KEYS2, record({ lastKey: 4 }))).toEqual({ phase: "free", key: 4 });
    expect(drillPhase({ id: "mastered", checkedAt: "2026-12-01T09:00:00+09:00", stale: false }, KEYS2, undefined)).toEqual({ phase: "free", key: KEYS2[0] });
  });
});

describe("V420 1-3 unitState", () => {
  const unit = getHarmonyUnit("dominant-seventh")!;
  const now = Date.parse("2026-12-10T09:00:00+09:00");
  const ready = { delayFrom: "2026-12-01T09:00:00+09:00", delayKey: 6 as HarmonyKey };
  const fileFor = (records: Readonly<Record<string, HarmonyLabDrillRecord>>) => fileWith({ [unit.unitId]: records });
  const one = (overrides: Partial<HarmonyLabDrillRecord>) => ({ [unit.drills[0]!.drillId]: record(overrides) });

  it("puts review first, then a ready delay test, then active work", () => {
    expect(unitState(fileFor({ ...one({ review: { key: 6, since: "2026-12-09T09:00:00+09:00" } }), [unit.drills[1]!.drillId]: record(ready) }), unit, now)).toBe("review");
    expect(unitState(fileFor({ ...one({}), [unit.drills[1]!.drillId]: record(ready), [unit.drills[2]!.drillId]: record({ passes: [pass(KEYS2[0], "same-day", "2026-12-09T09:00:00+09:00")] }) }), unit, now)).toBe("delay-ready");
    expect(unitState(fileFor(one({ passes: [pass(KEYS2[0], "same-day", "2026-12-09T09:00:00+09:00")] })), unit, now)).toBe("active");
  });

  it("says delayed-waiting when nobody is ready, mastered only when every drill is, and open when empty", () => {
    expect(unitState(fileFor({ ...one({}), [unit.drills[1]!.drillId]: record({ delayFrom: "2026-12-10T08:00:00+09:00", delayKey: 6 }) }), unit, now)).toBe("delay-waiting");
    expect(unitState(fileFor(one({})), unit, now)).toBe("open");
    const allMastered = Object.fromEntries(unit.drills.map((drill) => [drill.drillId, record({ passes: [pass(0, "delay", "2026-12-01T09:00:00+09:00")], masteredAt: "2026-12-01T09:00:00+09:00" })]));
    expect(unitState(fileFor(allMastered), unit, now)).toBe("mastered");
    const partly = { ...allMastered, [unit.drills[0]!.drillId]: record({}) };
    expect(unitState(fileFor(partly), unit, now)).toBe("active");
    const mixed = { ...allMastered, [unit.drills[0]!.drillId]: record({ passes: [pass(KEYS2[0], "same-day", "2026-12-09T09:00:00+09:00")] }) };
    expect(unitState(fileFor(mixed), unit, now)).toBe("active");
  });
});
