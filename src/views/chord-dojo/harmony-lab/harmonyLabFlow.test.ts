import { describe, expect, it } from "vitest";
import {
  flowGoal, flowStreak, flowStreakHit, flowStreakMiss, nextFlowStep, readFlowAuto, resetFlowStreakForTests, streakMilestone, writeFlowAuto,
  type FlowInput,
} from "./harmonyLabFlow";

const base: FlowInput = { mode: "guided", key: 0, recommended: [0, 7, 5], guidedDone: [], recallDone: [], assisted: false, hasNextDrill: true };

describe("FLOW-01 what comes after a cleared lap", () => {
  it("ガイド walks the recommended keys, then opens 記憶, then the next small task", () => {
    expect(nextFlowStep({ ...base, guidedDone: [0] })).toEqual({ kind: "key", key: 7, mode: "guided" });
    expect(nextFlowStep({ ...base, key: 7, guidedDone: [0, 7] })).toEqual({ kind: "key", key: 5, mode: "guided" });
    expect(nextFlowStep({ ...base, key: 5, guidedDone: [0, 7, 5] })).toEqual({ kind: "mode", key: 0, mode: "recall" });
    expect(nextFlowStep({ ...base, mode: "recall", recallDone: [0] })).toEqual({ kind: "key", key: 7, mode: "recall" });
    expect(nextFlowStep({ ...base, mode: "recall", key: 5, recallDone: [0, 7, 5] })).toEqual({ kind: "drill" });
    expect(nextFlowStep({ ...base, mode: "recall", key: 5, recallDone: [0, 7, 5], hasNextDrill: false })).toEqual({ kind: "done" });
  });
  it("keys outside the recommended ones count, and the next key is never the one just played", () => {
    expect(nextFlowStep({ ...base, key: 2, guidedDone: [2] })).toEqual({ kind: "key", key: 0, mode: "guided" });
    expect(nextFlowStep({ ...base, key: 0, guidedDone: [7, 5] })).toEqual({ kind: "key", key: 2, mode: "guided" });
    expect(nextFlowStep({ ...base, key: 9, guidedDone: [2, 4, 9] })).toEqual({ kind: "mode", key: 0, mode: "recall" });
  });
  it("a 記憶 lap that looked at the answer is played once more; ガイド after both goals goes on", () => {
    expect(nextFlowStep({ ...base, mode: "recall", assisted: true, recallDone: [] })).toEqual({ kind: "retry" });
    expect(nextFlowStep({ ...base, guidedDone: [0, 7, 5], recallDone: [0, 7, 5] })).toEqual({ kind: "drill" });
    expect(nextFlowStep({ ...base, key: 5, guidedDone: [0, 7, 5], recallDone: [0] })).toEqual({ kind: "mode", key: 7, mode: "recall" });
  });
  it("the goal is the number of recommended keys, 3 without any", () => {
    expect(flowGoal([0, 7, 5])).toBe(3);
    expect(flowGoal([])).toBe(3);
    expect(nextFlowStep({ ...base, recommended: [], guidedDone: [0] })).toEqual({ kind: "key", key: 7, mode: "guided" });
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
