import { describe, expect, it } from "vitest";
import { getAllUnits, allHarmonyDrills, getDrillSpec, getHarmonyUnit } from "../curriculum/allUnits";
import { type HarmonyKey } from "../types";
import { drillRecordOf, parseHarmonyLab } from "../records";
import { createVoiceLeadingSession, judgeVoiceLeading, noteOn, startCard } from "../voiceLeadingJudge";
import { isCarryRelease } from "../../../views/chord-dojo/harmony-lab/harmonyLabSession";

const KEYS: readonly HarmonyKey[] = Array.from({ length: 12 }, (_, index) => index as HarmonyKey);
const basses = (unitId: string, drillId: string, key: HarmonyKey, example?: "A" | "B") => {
  const spec = getDrillSpec(unitId, drillId, key)!;
  const steps = example ? spec.examples.find((entry) => entry.id === example)!.steps : spec.steps;
  return steps.map((step) => step.expectedVoicing[0]!);
};
const diffs = (values: readonly number[]) => values.slice(1).map((value, index) => value - values[index]!);

describe("V410-01 Harmony Lab additions", () => {
  it("has 19 units and 64 drills, with Track 2 at six units and 18 drills", () => {
    expect(getAllUnits()).toHaveLength(19);
    expect(allHarmonyDrills()).toHaveLength(64);
    expect(getAllUnits().map((unit) => unit.unitId).slice(-2)).toEqual(["pedal-and-line-cliche", "passing-diminished"]);
    expect(getHarmonyUnit("triad-inversions")!.drills).toHaveLength(4);
  });

  it("keeps the canon's descending bass in every key, with a 40..62 envelope", () => {
    for (const key of KEYS) {
      const bass = basses("triad-inversions", "canon-descending-bass", key);
      expect(diffs(bass.slice(0, 7)), `key ${key}`).toEqual([-1, -2, -2, -2, -1, -2]);
      expect(Math.min(...bass), `key ${key} low`).toBeGreaterThanOrEqual(40);
      expect(Math.max(...bass), `key ${key} high`).toBeLessThanOrEqual(62);
      const exampleBass = basses("triad-inversions", "canon-descending-bass", key, "B");
      expect(Math.min(...exampleBass), `key ${key} B low`).toBeGreaterThanOrEqual(40);
      expect(Math.max(...exampleBass), `key ${key} B high`).toBeLessThanOrEqual(62);
    }
  });

  it("keeps the pedals' bass still and the tonic pedal's right hand identical between A and B", () => {
    for (const key of KEYS) {
      expect(new Set(basses("pedal-and-line-cliche", "tonic-pedal", key))).toEqual(new Set([basses("pedal-and-line-cliche", "tonic-pedal", key)[0]]));
      expect(basses("pedal-and-line-cliche", "dominant-pedal", key).slice(0, 2)).toEqual(
        Array(2).fill(basses("pedal-and-line-cliche", "dominant-pedal", key)[0]),
      );
      expect(new Set(basses("passing-diminished", "common-tone-dim7", key)).size).toBe(1);

      const tonic = getDrillSpec("pedal-and-line-cliche", "tonic-pedal", key)!;
      const a = tonic.examples.find((example) => example.id === "A")!.steps;
      const b = tonic.examples.find((example) => example.id === "B")!.steps;
      expect(a.map((step) => step.rhNotes), `key ${key}`).toEqual(b.map((step) => step.rhNotes));
      // A's left hand moves; B's stays on the tonic.
      expect(new Set(a.map((step) => step.lhNotes[0]))).not.toEqual(new Set(b.map((step) => step.lhNotes[0])));
    }
  });

  it("moves the passing dim7 bass by exactly one semitone", () => {
    for (const key of KEYS) {
      expect(diffs(basses("passing-diminished", "ascending-dim7", key)), `key ${key}`).toEqual([1, 1]);
      expect(diffs(basses("passing-diminished", "descending-dim7", key)), `key ${key}`).toEqual([-1, -1]);
    }
  });

  it("moves one inner voice by semitones through the line clichés", () => {
    for (const key of KEYS) {
      const minor = getDrillSpec("pedal-and-line-cliche", "minor-line-cliche", key)!.steps;
      const minorVoice = minor.map((step) => step.expectedVoicing[step.expectedVoicing.length - 1]!);
      expect(diffs(minorVoice), `minor key ${key}`).toEqual([-1, -1, -1]);
      expect(new Set(minor.map((step) => step.expectedVoicing[0])).size, `minor bass key ${key}`).toBe(1);

      const major = getDrillSpec("pedal-and-line-cliche", "major-line-cliche", key)!.steps;
      const majorVoice = major.map((step) => step.expectedVoicing[step.expectedVoicing.length - 1]!);
      expect(diffs(majorVoice), `major key ${key}`).toEqual([1, 1, 1, -1]);
    }
  });

  it("keeps an old Unit 5 record (three drills) and shows the new fourth as untouched", () => {
    const v1 = {
      app: "loopvault-harmony-lab",
      fileVersion: 1,
      version: 1,
      contentVersion: 1,
      revision: 1,
      units: {
        "triad-inversions": {
          drills: {
            "first-inversion": { guidedDoneKeys: [0, 7], recallDoneKeys: [0] },
            "second-inversion-cadential": { guidedDoneKeys: [0], recallDoneKeys: [] },
            "pedal-plagal": { guidedDoneKeys: [], recallDoneKeys: [] },
          },
        },
      },
      circleOfFifthsKeys: {},
    };
    const parsed = parseHarmonyLab(JSON.stringify(v1));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.file.fileVersion).toBe(2);
    expect(getHarmonyUnit("triad-inversions")!.drills).toHaveLength(4);
    expect(drillRecordOf(parsed.file, "triad-inversions", "canon-descending-bass")).toBeUndefined();
    expect(drillRecordOf(parsed.file, "triad-inversions", "first-inversion")!.guidedDoneKeys).toEqual([0, 7]);
    expect(drillRecordOf(parsed.file, "triad-inversions", "first-inversion")!.passes).toEqual([]);
    expect(drillRecordOf(parsed.file, "triad-inversions", "second-inversion-cadential")!.guidedDoneKeys).toEqual([0]);
  });

  it("holds the pedal while only the previous card's keys remain, then judges the new card", () => {
    const spec = getDrillSpec("pedal-and-line-cliche", "tonic-pedal", 0)!;
    const first = spec.steps[0]!;
    const second = spec.steps[1]!;
    const carry = new Set(first.expectedVoicing);
    expect(isCarryRelease([...second.lhNotes], carry)).toBe(true);
    expect(isCarryRelease([...second.expectedVoicing], carry)).toBe(false);

    const session = createVoiceLeadingSession();
    startCard(session, []);
    for (const note of second.expectedVoicing) noteOn(session, note);
    const result = judgeVoiceLeading(session, second, second.expectedVoicing, "voice-leading", 1_000, { keyPc: 0, tonality: "major" });
    expect(result.advance).toBe(true);
    expect(result.status).toBe("pass");
  });
});
