import { describe, expect, it } from "vitest";
import { allHarmonyDrills, getDrillSpec } from "../curriculum/allUnits";
import type { HarmonyKey, HarmonyStepSpec } from "../types";

/**
 * P27-03-fix-2 F1: every chord of all 56 small tasks in all 12 keys keeps its register. A chord whose lowest note
 * would fall below 40 lifts only the left hand by an octave, so the bass stays in 40..62, the left hand never reaches
 * the right hand, and the top stays at or below 88. The A/B examples follow the same rule.
 */
const KEYS: readonly HarmonyKey[] = Array.from({ length: 12 }, (_, index) => index as HarmonyKey);

interface Located {
  readonly where: string;
  readonly step: HarmonyStepSpec;
}

function everyChord(unitId: string, drillId: string, key: HarmonyKey): Located[] {
  const spec = getDrillSpec(unitId, drillId, key)!;
  return [
    ...spec.steps.map((step, index) => ({ where: `${unitId}/${drillId} ${key} step ${index}`, step })),
    ...spec.examples.flatMap((example) => example.steps.map((step, index) => ({
      where: `${unitId}/${drillId} ${key} example ${example.id} ${index}`,
      step,
    }))),
  ];
}

describe("P27-03-fix-2 F1: chord register in every drill and key", () => {
  it("keeps every chord (examples included) in 40..62 / split hands / top ≤ 88", () => {
    const drills = allHarmonyDrills();
    expect(drills).toHaveLength(56);
    let checked = 0;
    for (const drill of drills) {
      for (const key of KEYS) {
        for (const { where, step } of everyChord(drill.unitId, drill.drillId, key)) {
          const notes = step.expectedVoicing;
          const bass = notes[0]!;
          expect(bass, `${where}: bass ${bass}`).toBeGreaterThanOrEqual(40);
          expect(bass, `${where}: bass ${bass}`).toBeLessThanOrEqual(62);
          expect(Math.max(...notes), `${where}: top`).toBeLessThanOrEqual(88);
          if (step.rhNotes.length > 0) {
            expect(Math.max(...step.lhNotes), `${where}: left hand below the right hand`)
              .toBeLessThan(Math.min(...step.rhNotes));
          }
          expect(notes, `${where}: ascending`).toEqual([...notes].sort((left, right) => left - right));
          checked += 1;
        }
      }
    }
    expect(checked).toBeGreaterThan(56 * 12);
  });

  it("reaches the bass 40..62 rule from both sides (a lifted G and an unlifted F)", () => {
    const g = getDrillSpec("dominant-seventh", "major-form1", 7)!;
    const f = getDrillSpec("dominant-seventh", "major-form1", 5)!;
    expect(g.steps[1]!.expectedVoicing[0]).toBe(50);
    expect(f.steps[1]!.expectedVoicing[0]).toBe(48);
  });
});

describe("P27-03-fix-2 F1: design §7.5 Unit 2 literals", () => {
  it("keeps G major-form1 V7 = [50,62,66,72] and F♯ major-form1 V7 = [49,61,65,71]", () => {
    const g = getDrillSpec("dominant-seventh", "major-form1", 7)!;
    const fs = getDrillSpec("dominant-seventh", "major-form1", 6)!;
    expect(g.steps[1]!.expectedVoicing).toEqual([50, 62, 66, 72]);
    expect(fs.steps[1]!.expectedVoicing).toEqual([49, 61, 65, 71]);
    expect(g.steps.map((step) => step.expectedVoicing)).toEqual([[43, 62, 67, 71], [50, 62, 66, 72], [43, 62, 67, 71]]);
    expect(fs.steps.map((step) => step.expectedVoicing)).toEqual([[42, 61, 66, 70], [49, 61, 65, 71], [42, 61, 66, 70]]);
  });
});
