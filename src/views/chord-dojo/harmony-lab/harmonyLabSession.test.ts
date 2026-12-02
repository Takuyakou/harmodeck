import { describe, expect, it } from "vitest";
import { allHarmonyDrills, getAllUnits, getDrillSpec } from "../../../domain/harmonyLab/curriculum/allUnits";
import type { HarmonyKey, HarmonyStepSpec } from "../../../domain/harmonyLab/types";
import type { ChordQuality, Tension } from "../../../domain/types";
import { chordSymbolOfStep, isCarryRelease } from "./harmonyLabSession";

/**
 * P27-03 §4-2: every unit, every small task and every key the UI can open must draw through `chordSymbolOfStep`
 * without an unknown quality. The 6/9 family is the regression the design calls out: its slash is part of the suffix.
 */

const KEYS: readonly HarmonyKey[] = Array.from({ length: 12 }, (_, index) => index as HarmonyKey);
const QUALITIES: readonly ChordQuality[] = [
  "maj", "min", "dim", "aug", "maj7", "min7", "dom7", "min7b5", "dim7",
  "maj9", "min9", "dom9", "min11", "dom13", "sus2", "sus4", "dom7sus4",
  "add9", "add13", "six", "min6", "sixNine", "minMaj7", "power", "dom11",
];
const TENSIONS: readonly Tension[] = ["9", "b9", "#9", "11", "#11", "13", "b13", "#5"];
const PICKS = (step: HarmonyStepSpec) => [step];

describe("V410-01 carry notes between cards", () => {
  it("treats only the previous card's still-held keys as a release", () => {
    const carry = new Set([60, 64, 67]);
    expect(isCarryRelease([], carry)).toBe(false);
    expect(isCarryRelease([60, 64], carry)).toBe(true);
    expect(isCarryRelease([60, 64, 67], carry)).toBe(true);
    expect(isCarryRelease([60, 64, 72], carry)).toBe(false);
    carry.delete(64);
    expect(isCarryRelease([60, 64], carry)).toBe(false);
    expect(isCarryRelease([60, 67], carry)).toBe(true);
  });
});

describe("P27-03 chordSymbolOfStep over all 19 units", () => {
  const units = getAllUnits();
  const drills = allHarmonyDrills();

  it("covers all 19 units and all 64 small tasks", () => {
    expect(units).toHaveLength(19);
    expect(drills).toHaveLength(64);
    expect(new Set(units.map((unit) => unit.trackId)).size).toBe(4);
    for (const unit of units) expect(unit.abSummary.length, `${unit.unitId} has an A/B summary`).toBeGreaterThan(0);
  });

  it("parses every generated step of every drill in every key without error", () => {
    let stepCount = 0;
    for (const drill of drills) {
      for (const key of KEYS) {
        const spec = getDrillSpec(drill.unitId, drill.drillId, key);
        expect(spec, `${drill.unitId}:${drill.drillId} at key ${key}`).toBeTruthy();
        expect(spec!.steps.length).toBeGreaterThan(0);
        const steps = [...spec!.steps, ...spec!.examples.flatMap((example) => example.steps)];
        for (const step of steps.flatMap(PICKS)) {
          stepCount += 1;
          const chord = chordSymbolOfStep(step);
          expect(QUALITIES, `${step.chordSymbol} has a known quality`).toContain(chord.quality);
          for (const tension of chord.tensions) expect(TENSIONS).toContain(tension);
          expect(chord.root).toBeGreaterThanOrEqual(0);
          expect(chord.root).toBeLessThanOrEqual(11);
          expect(chord.label).toBe(step.chordSymbol);
          if (chord.bass !== undefined) {
            expect(chord.bass).toBeGreaterThanOrEqual(0);
            expect(chord.bass).toBeLessThanOrEqual(11);
          }
        }
      }
    }
    expect(stepCount).toBeGreaterThan(2000);
  });

  it("keeps 6/9 and m6/9 whole: no bogus slash bass of 9", () => {
    const sixNine = chordSymbolOfStep({ ...getDrillSpec("jazz-tonic-voicings", "quartal-six-nine", 0)!.steps[2]!, chordSymbol: "C6/9" });
    expect(sixNine).toMatchObject({ root: 0, quality: "sixNine" });
    expect(sixNine.bass).toBeUndefined();
    const minorSixNine = chordSymbolOfStep({ ...getDrillSpec("dominant-tensions", "minor-b9-b13", 0)!.steps[2]!, chordSymbol: "Cm6/9" });
    expect(minorSixNine).toMatchObject({ root: 0, quality: "min6" });
    expect(minorSixNine.tensions).toEqual(["9"]);
    expect(minorSixNine.bass).toBeUndefined();
    // The real curriculum steps agree, whatever key they are transposed to.
    for (const key of KEYS) {
      const spec = getDrillSpec("jazz-tonic-voicings", "quartal-six-nine", key)!;
      const last = spec.steps[spec.steps.length - 1]!;
      expect(last.chordSymbol.endsWith("6/9")).toBe(true);
      expect(chordSymbolOfStep(last).bass).toBeUndefined();
      const minor = getDrillSpec("dominant-tensions", "minor-b9-b13", key)!.steps[2]!;
      expect(minor.chordSymbol.endsWith("m6/9")).toBe(true);
      expect(chordSymbolOfStep(minor).bass).toBeUndefined();
    }
  });

  it("still reads a real slash chord as its bass note", () => {
    const second = getDrillSpec("triad-inversions", "second-inversion-cadential", 0)!.steps;
    const cOverG = second.find((step) => step.chordSymbol === "C/G");
    expect(cOverG).toBeTruthy();
    expect(chordSymbolOfStep(cOverG!)).toMatchObject({ root: 0, quality: "maj", bass: 7 });
    const first = getDrillSpec("triad-inversions", "first-inversion", 0)!.steps;
    const cOverE = first.find((step) => step.chordSymbol === "C/E");
    expect(chordSymbolOfStep(cOverE!)).toMatchObject({ root: 0, quality: "maj", bass: 4 });
    // A flat key keeps its own spelling and its slash bass (`B♭/F` at key F).
    const fOverC = getDrillSpec("triad-foundation", "i-iv-v-i", 5)!.examples[0]!.steps.find((step) => step.chordSymbol.includes("/"));
    expect(fOverC).toBeTruthy();
    expect(fOverC!.chordSymbol).toBe("B♭/F");
    expect(chordSymbolOfStep(fOverC!)).toMatchObject({ root: 10, quality: "maj", bass: 5 });
  });

  it("maps every suffix the four tracks write to a real quality", () => {
    // The whole written-vocabulary list from design §4-2, one symbol each.
    const symbols = [
      "Cmaj7♯11", "C6", "Cm6", "C6/9", "Cm6/9", "Csus2", "Csus4", "G9sus4", "G7♭9", "G7♯9",
      "G7♭13", "G7♯9♭13", "G7alt", "G7♯5", "G9♯5", "G9", "G13", "G13♭9", "Cm9", "Cmaj9",
      "Cmaj7♯5", "Bø7", "Cdim7", "Cm(maj7)", "G7", "Cm7", "Cmaj7", "Cm", "Cmaj", "C",
    ];
    const qualities = new Set<string>();
    for (const symbol of symbols) {
      const chord = chordSymbolOfStep({ chordSymbol: symbol } as HarmonyStepSpec);
      expect(QUALITIES, symbol).toContain(chord.quality);
      for (const tension of chord.tensions) expect(TENSIONS).toContain(tension);
      expect(chord.label).toBe(symbol);
      qualities.add(chord.quality);
    }
    expect(qualities.size).toBeGreaterThanOrEqual(14);
  });
});
