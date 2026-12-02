import { describe, expect, it } from "vitest";
import { getAllUnits, getDrillSpec } from "../../../domain/harmonyLab/curriculum/allUnits";
import type { HarmonyKey } from "../../../domain/harmonyLab/types";
import { harmonyStepFunctions } from "./harmonyLabSession";

const kinds = (unitId: string, drillId: string, key = 0) => {
  const spec = getDrillSpec(unitId, drillId, key as HarmonyKey)!;
  return harmonyStepFunctions(spec.steps, key, spec.tonality).map((fn) => `${fn.kind || "-"}${fn.borrowedDominant ? "*" : ""}`);
};

describe("CARD-01 the cards' functions are read from the chords", () => {
  it("reads the basic drills as the app does everywhere", () => {
    expect(kinds("triad-foundation", "i-iv-v-i")).toEqual(["T", "SD", "D", "T"]);
    expect(kinds("dominant-seventh", "minor-form1")).toEqual(["T", "D", "T"]);
    expect(kinds("borrowed-chords", "borrowed-iv")).toEqual(["T", "SD", "SDm", "T"]);
    expect(kinds("triad-inversions", "first-inversion")).toEqual(["T", "T", "SD"]);
    expect(kinds("passing-chords", "chromatic-dim-shape")).toEqual(["SD", "D*", "T"]);
  });
  it("reads a modulation's chords in the key they belong to", () => {
    expect(kinds("modulation-techniques", "direct-modulation")).toEqual(["T", "D", "T", "T", "D", "T"]);
    expect(kinds("modulation-techniques", "pivot-modulation")).toEqual(["T", "T", "D", "T"]);
    expect(kinds("sus4-sharp9-and-secondary", "secondary-dominant-v-of-v")).toEqual(["T", "D*", "D", "T"]);
  });
  it("is the same in all twelve keys, for every drill", () => {
    for (const unit of getAllUnits()) for (const drill of unit.drills) {
      const inC = kinds(unit.unitId, drill.drillId, 0);
      for (let key = 1; key < 12; key += 1) expect(kinds(unit.unitId, drill.drillId, key), `${drill.drillId} in ${key}`).toEqual(inC);
    }
  });
});
