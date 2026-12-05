import { describe, expect, it } from "vitest";
import type { HarmonyQueue } from "../../../domain/harmonyLab/progress";
import {
  flowStreak, flowStreakHit, flowStreakMiss, nextFlowStep, readFlowAuto, resetFlowStreakForTests, streakMilestone, writeFlowAuto,
  type FlowInput,
} from "./harmonyLabFlow";

const base: FlowInput = { phase: "same-day-guide", key: 0, passed: true, keys: [0, 7], hasNextDrill: true };
const queue = (index: number): HarmonyQueue => ({
  kind: "today",
  items: [{ unitId: "dominant-seventh", drillId: "major-form1", key: 0 }, { unitId: "dominant-seventh", drillId: "major-form2", key: 3 }],
  index,
  results: [],
});

describe("V420 1-4 what comes after a lap", () => {
  it("same-day-guide moves to the same key without a model (a guide lap is never failed)", () => {
    expect(nextFlowStep(base)).toEqual({ kind: "phase", phase: "same-day-recall", key: 0 });
    expect(nextFlowStep({ ...base, passed: false })).toEqual({ kind: "phase", phase: "same-day-recall", key: 0 });
  });

  it("same-day-recall: 1 キー目 passes to 2 キー目, 2 キー目 goes on, a failure retries", () => {
    expect(nextFlowStep({ ...base, phase: "same-day-recall", key: 0 })).toEqual({ kind: "phase", phase: "same-day-recall", key: 7 });
    expect(nextFlowStep({ ...base, phase: "same-day-recall", key: 7 })).toEqual({ kind: "drill" });
    expect(nextFlowStep({ ...base, phase: "same-day-recall", key: 7, hasNextDrill: false })).toEqual({ kind: "done" });
    expect(nextFlowStep({ ...base, phase: "same-day-recall", key: 0, passed: false })).toEqual({ kind: "retry" });
    expect(nextFlowStep({ ...base, phase: "same-day-recall", key: 7, passed: false })).toEqual({ kind: "retry" });
  });

  it("delay and check: a pass goes on, a failure opens the review with a model", () => {
    for (const phase of ["delay", "check"] as const) {
      expect(nextFlowStep({ ...base, phase, key: 5 })).toEqual({ kind: "drill" });
      expect(nextFlowStep({ ...base, phase, key: 5, hasNextDrill: false })).toEqual({ kind: "done" });
      expect(nextFlowStep({ ...base, phase, key: 5, passed: false })).toEqual({ kind: "phase", phase: "review-guide", key: 5 });
    }
  });

  it("the review: guide then no-model in the same key, then on (or once more)", () => {
    expect(nextFlowStep({ ...base, phase: "review-guide", key: 5 })).toEqual({ kind: "phase", phase: "review-recall", key: 5 });
    expect(nextFlowStep({ ...base, phase: "review-guide", key: 5, passed: false })).toEqual({ kind: "phase", phase: "review-recall", key: 5 });
    expect(nextFlowStep({ ...base, phase: "review-recall", key: 5 })).toEqual({ kind: "drill" });
    expect(nextFlowStep({ ...base, phase: "review-recall", key: 5, passed: false })).toEqual({ kind: "retry" });
  });

  it("free practice always offers the same lap once more", () => {
    expect(nextFlowStep({ ...base, phase: "free", key: 3 })).toEqual({ kind: "retry" });
    expect(nextFlowStep({ ...base, phase: "free", key: 3, passed: false })).toEqual({ kind: "retry" });
  });

  it("a queue wins over the next drill: next question, then the end with the results", () => {
    expect(nextFlowStep({ ...base, phase: "delay", queue: queue(0) })).toEqual({ kind: "queue-next" });
    expect(nextFlowStep({ ...base, phase: "check", queue: queue(1) })).toEqual({ kind: "queue-end" });
    expect(nextFlowStep({ ...base, phase: "review-recall", key: 5, queue: queue(0) })).toEqual({ kind: "queue-next" });
    expect(nextFlowStep({ ...base, phase: "same-day-recall", key: 7, queue: queue(1) })).toEqual({ kind: "queue-end" });
    expect(nextFlowStep({ ...base, phase: "delay", queue: queue(0), hasNextDrill: false })).toEqual({ kind: "queue-next" });
  });

  it("a pass-less queue does not change the day's flow", () => {
    expect(nextFlowStep({ ...base, phase: "same-day-recall", key: 7, queue: undefined })).toEqual({ kind: "drill" });
  });
});

describe("FLOW-01 the streak and the remembered switch", () => {
  it("counts hits, starts again after a miss, and names 5, 10, 20 …", () => {
    resetFlowStreakForTests();
    expect(flowStreakHit()).toBe(1);
    expect(flowStreakHit()).toBe(2);
    flowStreakMiss();
    expect(flowStreak()).toBe(0);
    expect(flowStreakHit()).toBe(1);
    expect([4, 5, 9, 10, 15, 20, 30].map(streakMilestone)).toEqual([false, true, false, true, false, true, true]);
  });
  it("自動で次へ is on until it is switched off, and survives a broken value", () => {
    const map = new Map<string, string>();
    const storage = { getItem: (key: string) => map.get(key) ?? null, setItem: (key: string, value: string) => { map.set(key, value); } };
    expect(readFlowAuto(storage)).toBe(true);
    writeFlowAuto(false, storage);
    expect(readFlowAuto(storage)).toBe(false);
    writeFlowAuto(true, storage);
    expect(readFlowAuto(storage)).toBe(true);
    map.set("loop-vault:harmony-lab-flow:v1", "{broken");
    expect(readFlowAuto(storage)).toBe(true);
  });
});
