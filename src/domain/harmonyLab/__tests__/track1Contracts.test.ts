import { describe, expect, it } from "vitest";
import { allHarmonyDrills } from "../curriculum/allUnits";
import { HARMONY_LAB_UNIT_SLUGS, unitNumber } from "../curriculum/catalog";
import { allTrack1Drills, getDrillSpec, getTrack1Units } from "../curriculum/track1";
import { HARMONY_LAB_UNIT_SLUGS as RE_EXPORTED_SLUGS } from "../curriculum/unit2Phase1a";
import { formatNoteNameWithOctave, harmonyKeyName } from "../spelling";
import {
  createVoiceLeadingSession, judgeVoiceLeading, noteOn, startCard,
} from "../voiceLeadingJudge";
import type { HarmonyKey, HarmonyStepSpec } from "../types";

const pc = (value: number) => ((value % 12) + 12) % 12;
const notesOf = (spec: ReturnType<typeof getDrillSpec>) => spec!.steps.map((step) => step.expectedVoicing);

describe("P27-02 canonical 19-unit slugs", () => {
  it("keeps the design's order and numbers", () => {
    expect(HARMONY_LAB_UNIT_SLUGS).toHaveLength(19);
    expect(RE_EXPORTED_SLUGS).toBe(HARMONY_LAB_UNIT_SLUGS);
    expect(unitNumber("triad-foundation")).toBe(1);
    expect(unitNumber("dominant-seventh")).toBe(2);
    expect(unitNumber("voice-leading-principles")).toBe(3);
    expect(unitNumber("minor-scales-in-practice")).toBe(4);
    expect(unitNumber("borrowed-chords")).toBe(7);
    expect(unitNumber("diatonic-7th-cycle")).toBe(8);
    expect(unitNumber("tritone-substitution")).toBe(16);
    expect(unitNumber("chromatic-tension-scales")).toBe(17);
    expect(unitNumber("pedal-and-line-cliche")).toBe(18);
    expect(unitNumber("passing-diminished")).toBe(19);
  });

  it("has Track 1's four units and 16 drills", () => {
    const units = getTrack1Units();
    expect(units.map((unit) => unit.unitId)).toEqual(["triad-foundation", "dominant-seventh", "voice-leading-principles", "minor-scales-in-practice"]);
    expect(units.map((unit) => unit.drills.length)).toEqual([3, 6, 3, 4]);
    expect(allTrack1Drills()).toHaveLength(16);
  });
});

describe("P27-02 Track 1: 16 drills × 12 keys pass the strict guide", () => {
  it("passes every step in all 192 combinations", () => {
    for (const drill of allTrack1Drills()) {
      for (let key = 0; key < 12; key += 1) {
        const spec = getDrillSpec(drill.unitId, drill.drillId, key as HarmonyKey)!;
        const session = createVoiceLeadingSession();
        for (const step of spec.steps) {
          startCard(session, []);
          for (const note of step.expectedVoicing) noteOn(session, note);
          const result = judgeVoiceLeading(session, step, step.expectedVoicing, "voice-leading", 1_000, { keyPc: key as HarmonyKey, tonality: spec.tonality });
          expect(result.advance, `${drill.unitId}/${drill.drillId} key ${key} ${step.degreeLabel}`).toBe(true);
          expect(result.status, `${drill.unitId}/${drill.drillId} key ${key} ${step.degreeLabel}`).toBe("pass");
        }
      }
    }
  });

  it("every V7 step omits its 5th (a forbidden pitch class)", () => {
    for (const drill of allTrack1Drills()) {
      const spec = getDrillSpec(drill.unitId, drill.drillId)!;
      for (const step of spec.steps.filter((entry) => entry.degreeLabel.includes("V7"))) {
        expect(step.forbiddenPcs.length, `${drill.drillId} ${step.degreeLabel}`).toBeGreaterThan(0);
      }
    }
  });

  it("Unit 2 resolves its 7th by -1 (major) or -2 (minor) semitones in all keys", () => {
    for (const drill of allTrack1Drills().filter((entry) => entry.unitId === "dominant-seventh")) {
      const minor = drill.tonality === "minor";
      for (let key = 0; key < 12; key += 1) {
        const steps = getDrillSpec(drill.unitId, drill.drillId, key as HarmonyKey)!.steps;
        const seventh = steps[1]!.expectedVoicing.find((note) => pc(note) === (key + 5) % 12)!;
        const third = steps[2]!.expectedVoicing.find((note) => pc(note) === (key + (minor ? 3 : 4)) % 12)!;
        expect(seventh - third, `${drill.drillId} key ${key}`).toBe(minor ? 2 : 1);
      }
    }
  });
});

describe("P27-02 hand-written literals", () => {
  it("Unit 1 i-iv-v-i in C and the pedal A / moving B upper voices", () => {
    const spec = getDrillSpec("triad-foundation", "i-iv-v-i", 0)!;
    expect(notesOf(spec)).toEqual([
      [48, 67, 72, 76], [53, 69, 72, 77], [55, 67, 71, 74], [48, 67, 72, 76],
    ]);
    const [a, b] = spec.examples;
    expect(a!.steps.map((step) => step.expectedVoicing.slice(1))).toEqual(b!.steps.map((step) => step.expectedVoicing.slice(1)));
    expect(a!.steps.map((step) => step.rhNotes)).toEqual([
      [67, 72, 76], [69, 72, 77], [67, 71, 74], [67, 72, 76],
    ]);
    expect(a!.steps.every((step) => step.requiredBassPc === 0)).toBe(true);
    expect(b!.steps.map((step) => step.expectedVoicing[0])).toEqual([48, 53, 55, 48]);
  });

  it("P27-03-fix-2 F2: i-iv-v-i is contrary in all 12 keys (IV→V bass +2, every upper voice down)", () => {
    const c = getDrillSpec("triad-foundation", "i-iv-v-i", 0)!;
    expect(notesOf(c)).toEqual([[48, 67, 72, 76], [53, 69, 72, 77], [55, 67, 71, 74], [48, 67, 72, 76]]);
    for (let key = 0; key < 12; key += 1) {
      const spec = getDrillSpec("triad-foundation", "i-iv-v-i", key as HarmonyKey)!;
      const iv = spec.steps[1]!;
      const v = spec.steps[2]!;
      expect(v.expectedVoicing[0]! - iv.expectedVoicing[0]!, `key ${key} bass +2`).toBe(2);
      for (let voice = 1; voice < 4; voice += 1) {
        expect(v.expectedVoicing[voice]!, `key ${key} voice ${voice} down`).toBeLessThan(iv.expectedVoicing[voice]!);
      }
    }
    const exampleB = c.examples.find((example) => example.id === "B")!;
    expect(exampleB.steps.map((step) => step.expectedVoicing)).toEqual([
      [48, 67, 72, 76], [53, 69, 72, 77], [55, 67, 71, 74], [48, 67, 72, 76],
    ]);
    const exampleA = c.examples.find((example) => example.id === "A")!;
    // V434-R1 H-31: the pedal example keeps C3 under IV and V.
    expect(exampleA.steps.map((step) => step.expectedVoicing[0])).toEqual([48, 48, 48, 48]);
  });

  it("Unit 2 forms 2/3 (major) and form 2 (minor) resolve as written", () => {
    const major2 = getDrillSpec("dominant-seventh", "major-form2", 0)!;
    expect(notesOf(major2)).toEqual([[48, 60, 64, 67], [43, 59, 65, 67], [48, 60, 64, 67]]);
    expect(major2.steps[1]!.expectedVoicing.find((note) => pc(note) === 5)! - major2.steps[2]!.expectedVoicing.find((note) => pc(note) === 4)!).toBe(1);
    const major3 = getDrillSpec("dominant-seventh", "major-form3", 0)!;
    expect(notesOf(major3)).toEqual([[48, 64, 67, 72], [43, 65, 67, 71], [48, 64, 67, 72]]);
    const minor2 = getDrillSpec("dominant-seventh", "minor-form2", 0)!;
    expect(notesOf(minor2)).toEqual([[48, 60, 63, 67], [43, 59, 65, 67], [48, 60, 63, 67]]);
    expect(minor2.steps[1]!.expectedVoicing.find((note) => pc(note) === 5)! - minor2.steps[2]!.expectedVoicing.find((note) => pc(note) === 3)!).toBe(2);
  });

  it("Unit 3 nine-chord-flow in C and its V→V7 fresh strike", () => {
    const spec = getDrillSpec("voice-leading-principles", "nine-chord-flow", 0)!;
    expect(notesOf(spec)).toEqual([
      [48, 67, 72, 76], [52, 67, 71, 76], [53, 69, 72, 77], [48, 67, 72, 76], [45, 69, 72, 76],
      [50, 69, 74, 77], [43, 67, 71, 74], [43, 67, 71, 77], [48, 67, 72, 76],
    ]);
    expect(spec.steps[7]!.requiresFreshStrike).toBe(true);
    const session = createVoiceLeadingSession();
    const v = spec.steps[6]!;
    const v7 = spec.steps[7]!;
    startCard(session, []);
    for (const note of v.expectedVoicing) noteOn(session, note);
    expect(judgeVoiceLeading(session, v, v.expectedVoicing, "voice-leading", 10).advance).toBe(true);
    startCard(session, v.expectedVoicing);
    expect(judgeVoiceLeading(session, v7, v.expectedVoicing, "voice-leading", 20).status).toBe("waiting");
    for (const note of v7.expectedVoicing) noteOn(session, note);
    expect(judgeVoiceLeading(session, v7, v7.expectedVoicing, "voice-leading", 30).status).toBe("pass");
  });

  it("Unit 4 harmonic / melodic in Am and the mixed line in Cm use the right spellings", () => {
    const harmonic = getDrillSpec("minor-scales-in-practice", "harmonic-minor", 9)!;
    expect(notesOf(harmonic)).toEqual([[45, 64, 69, 72], [50, 65, 69, 74], [52, 64, 68, 74], [45, 64, 69, 72]]);
    expect(harmonic.steps[2]!.expectedVoicing).toContain(68); // G♯4
    const melodic = getDrillSpec("minor-scales-in-practice", "melodic-minor", 9)!;
    expect(melodic.steps[1]!.expectedVoicing).toContain(66); // F♯4
    expect(melodic.steps[2]!.expectedVoicing).toContain(68); // G♯4
    const mixed = getDrillSpec("minor-scales-in-practice", "mixed-minor-line", 0)!;
    expect(notesOf(mixed)).toEqual([[48, 67, 72, 75], [46, 65, 70, 74], [56, 63, 68, 72], [55, 67, 71, 77], [48, 67, 72, 75]]);
    expect(mixed.steps.map((step) => step.chordSymbol)).toEqual(["Cm", "B♭", "A♭", "G7", "Cm"]);
    expect(formatNoteNameWithOctave(46, { keyPc: 0, tonality: "minor" })).toBe("B♭2");
    expect(formatNoteNameWithOctave(56, { keyPc: 0, tonality: "minor" })).toBe("A♭3");
    expect(formatNoteNameWithOctave(71, { keyPc: 0, tonality: "minor" })).toBe("B4");
    expect(JSON.stringify(mixed)).not.toContain("G♯");
  });

  it("marks all 16 drills' recommended keys and keeps every step a 4-voice shape", () => {
    for (const drill of allTrack1Drills()) {
      const spec = getDrillSpec(drill.unitId, drill.drillId)!;
      expect(spec.defaultKeys.length).toBe(3);
      for (const step of spec.steps as readonly HarmonyStepSpec[]) {
        expect(step.expectedVoicing).toHaveLength(4);
        expect(step.lhNotes).toHaveLength(1);
        expect(step.rhNotes).toHaveLength(3);
      }
    }
  });
});

describe("P27-03-fix-2 F13: every minor small task recommends Cm, Am and Dm", () => {
  it("gives all eight minor drills [0, 9, 2]", () => {
    const minorDrills = allHarmonyDrills().filter((drill) => drill.tonality === "minor");
    expect(minorDrills.map((drill) => `${drill.unitId}/${drill.drillId}`)).toEqual([
      "dominant-seventh/minor-form1", "dominant-seventh/minor-form2", "dominant-seventh/minor-form3",
      "minor-scales-in-practice/natural-minor", "minor-scales-in-practice/harmonic-minor",
      "minor-scales-in-practice/melodic-minor", "minor-scales-in-practice/mixed-minor-line",
      "pedal-and-line-cliche/minor-line-cliche",
    ]);
    for (const drill of minorDrills) expect(drill.defaultKeys, drill.drillId).toEqual([0, 9, 2]);
  });

  it("writes the stage's おすすめ as Cm / Am / Dm", () => {
    for (const [unitId, drillId] of [["dominant-seventh", "minor-form1"], ["minor-scales-in-practice", "natural-minor"]] as const) {
      const spec = getDrillSpec(unitId, drillId, 0)!;
      expect(spec.defaultKeys.map((key) => harmonyKeyName(key, "minor")), drillId).toEqual(["Cm", "Am", "Dm"]);
    }
  });
});
