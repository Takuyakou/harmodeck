import { describe, expect, it } from "vitest";
import { allTrack4Drills, getDrillSpec, getTrack4Units } from "../curriculum/track4";
import { formatNoteNameWithOctave } from "../spelling";
import { createVoiceLeadingSession, judgeVoiceLeading, noteOn, startCard } from "../voiceLeadingJudge";
import type { HarmonyKey } from "../types";

const pc = (value: number) => ((value % 12) + 12) % 12;
const notesOf = (unitId: string, drillId: string, key: HarmonyKey = 0) =>
  getDrillSpec(unitId, drillId, key)!.steps.map((step) => step.expectedVoicing);
const top = (notes: readonly number[]) => notes[notes.length - 1]!;

describe("P27-03 Track 4: Units 13–17 and 14 drills", () => {
  it("keeps the design order, the track, and the drill counts", () => {
    const units = getTrack4Units();
    expect(units.map((unit) => unit.unitId)).toEqual([
      "jazz-tonic-voicings", "dominant-tensions", "sus4-sharp9-and-secondary", "tritone-substitution", "chromatic-tension-scales",
    ]);
    expect(units.every((unit) => unit.trackId === "T4")).toBe(true);
    expect(units.map((unit) => unit.drills.length)).toEqual([3, 3, 3, 2, 3]);
    expect(allTrack4Drills()).toHaveLength(14);
    expect(units.map((unit) => unit.drills.map((drill) => drill.drillId))).toEqual([
      ["tonic-six", "minor-melodic-six", "quartal-six-nine"],
      ["major-9-13", "minor-b9-b13", "chromatic-loop-ii-v"],
      ["nine-sus4-polychord", "sharp9-to-b9", "secondary-dominant-v-of-v"],
      ["tritone-tension-pairs", "tritone-ii-bii7-i"],
      ["diminished-scale-v7", "altered-two-triads", "whole-tone-v7aug"],
    ]);
  });

  it("gives every unit an A/B summary and every drill 3 recommended keys", () => {
    for (const unit of getTrack4Units()) expect(unit.abSummary, unit.unitId).not.toBe("");
    for (const drill of allTrack4Drills()) {
      const spec = getDrillSpec(drill.unitId, drill.drillId)!;
      expect(spec.defaultKeys.length, drill.drillId).toBe(3);
      expect(spec.tonality, drill.drillId).toBe("major");
      expect(spec.steps.some((step) => step.motionBadge !== undefined), drill.drillId).toBe(true);
      for (const step of spec.steps) {
        // P27-03-fix-2 F6: a tension chord may carry five or six voices (one left hand, the rest right).
        expect(step.expectedVoicing.length, `${drill.drillId} ${step.degreeLabel}`).toBeGreaterThanOrEqual(4);
        expect(step.expectedVoicing.length, `${drill.drillId} ${step.degreeLabel}`).toBeLessThanOrEqual(6);
        expect(step.lhNotes.length + step.rhNotes.length).toBe(step.expectedVoicing.length);
        expect(step.requiredBassPc, `${drill.drillId} ${step.degreeLabel}`).toBe(pc(step.expectedVoicing[0]!));
        const allowed = new Set([...step.requiredPcs, ...step.optionalPcs]);
        for (const note of step.expectedVoicing) expect(allowed.has(pc(note))).toBe(true);
        for (const note of step.expectedVoicing) expect(step.forbiddenPcs).not.toContain(pc(note));
      }
    }
  });
});

describe("P27-03 Track 4: 14 drills × 12 keys pass the strict guide (168)", () => {
  it("passes every step in all 168 combinations", () => {
    let combinations = 0;
    for (const drill of allTrack4Drills()) {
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
        combinations += 1;
      }
    }
    expect(combinations).toBe(168);
  });
});

describe("P27-03 Track 4 hand-written literals", () => {
  it("Unit 13 in C: 6 / m6 / 6-9 tonics keep their written voicings", () => {
    expect(notesOf("jazz-tonic-voicings", "tonic-six")).toEqual([[50, 65, 69, 72], [43, 65, 67, 71], [48, 64, 67, 69]]);
    const six = getDrillSpec("jazz-tonic-voicings", "tonic-six", 0)!;
    expect(six.steps.map((step) => step.chordSymbol)).toEqual(["Dm7", "G7", "C6"]);
    expect(six.steps[2]!.requiredPcs).toEqual([0, 4, 9]); // the long 6th is required
    expect(six.steps[2]!.optionalPcs).toEqual([7]); // the 5th is allowed but not required

    expect(notesOf("jazz-tonic-voicings", "minor-melodic-six")).toEqual([[50, 65, 68, 72], [43, 59, 65, 68], [48, 63, 67, 69]]);
    expect(getDrillSpec("jazz-tonic-voicings", "minor-melodic-six", 0)!.steps.map((step) => step.chordSymbol)).toEqual(["Dm7♭5", "G7♭9", "Cm6"]);
    // The m6 uses the melodic minor's long 6th (A), never the natural minor's ♭6 (A♭).
    expect(formatNoteNameWithOctave(69, { keyPc: 0, tonality: "major" })).toBe("A4");
    expect(formatNoteNameWithOctave(68, { keyPc: 0, tonality: "major" })).toBe("G♯4");

    expect(notesOf("jazz-tonic-voicings", "quartal-six-nine")).toEqual([[50, 64, 65, 72], [43, 65, 71, 76], [48, 64, 69, 74]]);
    expect(getDrillSpec("jazz-tonic-voicings", "quartal-six-nine", 0)!.steps.map((step) => step.chordSymbol)).toEqual(["Dm9", "G13", "C6/9"]);
    // E4-A4-D5 is a written stack of fourths.
    const quartal = getDrillSpec("jazz-tonic-voicings", "quartal-six-nine", 0)!.steps[2]!.rhNotes;
    expect(quartal).toEqual([64, 69, 74]);
    expect([quartal[1]! - quartal[0]!, quartal[2]! - quartal[1]!]).toEqual([5, 5]);
  });

  it("Unit 14 in C: the 9/13 pair, the ♭9/♭13 pair and the chromatic loop", () => {
    expect(notesOf("dominant-tensions", "major-9-13")).toEqual([[50, 64, 65, 72], [43, 65, 71, 76], [48, 64, 67, 71]]);
    expect(notesOf("dominant-tensions", "minor-b9-b13")).toEqual([[50, 65, 68, 72], [43, 65, 71, 75], [48, 63, 69, 74]]);
    expect(notesOf("dominant-tensions", "chromatic-loop-ii-v")).toEqual([
      [50, 64, 65, 72], [43, 65, 71, 76], [48, 64, 67, 71], [49, 63, 64, 71], [42, 64, 70, 75], [47, 63, 66, 70],
    ]);
    expect(getDrillSpec("dominant-tensions", "chromatic-loop-ii-v", 0)!.steps.map((step) => step.chordSymbol)).toEqual([
      "Dm9", "G13", "Cmaj7", "C♯m9", "F♯13", "Bmaj7",
    ]);
    // P27-03-fix-2 F5: the borrowed half is the key a semitone below (C → B), written with that key's letters.
    const loop = notesOf("dominant-tensions", "chromatic-loop-ii-v");
    expect(loop[3]![0]! - loop[0]![0]!).toBe(-1);
    expect(loop[5]![0]! - loop[3]![0]!).toBe(-2);
  });

  it("Unit 15 in C: 9sus4, and the 7♯9 → 7♭9 → i top line 70 → 68 → 67", () => {
    expect(notesOf("sus4-sharp9-and-secondary", "nine-sus4-polychord")).toEqual([[50, 65, 69, 72], [43, 65, 69, 72], [48, 64, 67, 71]]);
    expect(getDrillSpec("sus4-sharp9-and-secondary", "nine-sus4-polychord", 0)!.steps.map((step) => step.chordSymbol)).toEqual(["Dm7", "G9sus4", "Cmaj7"]);

    const sharp9 = getDrillSpec("sus4-sharp9-and-secondary", "sharp9-to-b9", 0)!;
    expect(sharp9.steps.map((step) => step.chordSymbol)).toEqual(["G7♯9", "G7♭9", "Cm"]);
    expect(notesOf("sus4-sharp9-and-secondary", "sharp9-to-b9")).toEqual([[43, 59, 65, 70], [43, 59, 65, 68], [48, 60, 63, 67]]);
    expect(sharp9.steps.map((step) => top(step.expectedVoicing))).toEqual([70, 68, 67]);
    for (let key = 0; key < 12; key += 1) {
      const tops = getDrillSpec("sus4-sharp9-and-secondary", "sharp9-to-b9", key as HarmonyKey)!.steps.map((step) => top(step.expectedVoicing));
      expect(tops[0]! - tops[1]!, `key ${key}`).toBe(2);
      expect(tops[1]! - tops[2]!, `key ${key}`).toBe(1);
    }
    expect(sharp9.steps[1]!.motionBadge).toBe("A♯4 ↓ A♭4");
    expect(sharp9.steps[2]!.motionBadge).toBe("A♭4 ↓ G4");

    expect(notesOf("sus4-sharp9-and-secondary", "secondary-dominant-v-of-v")).toEqual([[48, 64, 67, 72], [50, 62, 66, 72], [43, 65, 67, 71], [48, 64, 67, 72]]);
    expect(getDrillSpec("sus4-sharp9-and-secondary", "secondary-dominant-v-of-v", 0)!.steps.map((step) => step.chordSymbol)).toEqual(["C", "D7", "G7", "C"]);
  });

  it("Unit 16 in C: the upper three notes stay byte-identical under the tritone bass", () => {
    const pairs = getDrillSpec("tritone-substitution", "tritone-tension-pairs", 0)!;
    expect(pairs.steps.map((step) => step.chordSymbol)).toEqual(["G13", "D♭7♯9", "G7♭13", "D♭9"]);
    expect(notesOf("tritone-substitution", "tritone-tension-pairs")).toEqual([
      [43, 65, 71, 76], [49, 65, 71, 76], [43, 65, 71, 75], [49, 65, 71, 75],
    ]);
    expect(pairs.steps[1]!.expectedVoicing.slice(1)).toEqual([65, 71, 76]);
    expect(pairs.steps[0]!.expectedVoicing.slice(1)).toEqual([65, 71, 76]);
    expect(pairs.steps[3]!.expectedVoicing.slice(1)).toEqual([65, 71, 75]);
    expect(pairs.steps[2]!.expectedVoicing.slice(1)).toEqual([65, 71, 75]);
    expect(pairs.steps[1]!.expectedVoicing[0]! - pairs.steps[0]!.expectedVoicing[0]!).toBe(6);
    expect(pairs.steps[3]!.expectedVoicing[0]! - pairs.steps[2]!.expectedVoicing[0]!).toBe(6);
    expect(pairs.steps[1]!.lhNotes).toEqual([49]);
    expect(pairs.steps[1]!.rhNotes).toEqual([65, 71, 76]);

    expect(notesOf("tritone-substitution", "tritone-ii-bii7-i")).toEqual([[50, 65, 69, 72], [49, 65, 71, 75], [48, 64, 67, 71]]);
    expect(getDrillSpec("tritone-substitution", "tritone-ii-bii7-i", 0)!.steps.map((step) => step.chordSymbol)).toEqual(["Dm7", "D♭9", "Cmaj7"]);
    // The bass walks down chromatically 2 → ♭2 → 1.
    const basses = getDrillSpec("tritone-substitution", "tritone-ii-bii7-i", 0)!.steps.map((step) => step.requiredBassPc);
    expect(basses).toEqual([2, 1, 0]);
  });

  it("Unit 17 in C: the rebuilt dim7 colour and the altered two triads", () => {
    // P27-03-fix-2 F6a: the V13♭9 keeps the V7's 7th (F) and adds both a ♭9 and a 13.
    expect(notesOf("chromatic-tension-scales", "diminished-scale-v7")).toEqual([
      [43, 65, 67, 71, 74], [43, 65, 68, 71, 76], [48, 64, 67, 71, 76],
    ]);
    expect(getDrillSpec("chromatic-tension-scales", "diminished-scale-v7", 0)!.steps.map((step) => step.chordSymbol)).toEqual([
      "G7", "G13♭9", "Cmaj7",
    ]);
    const diminished = getDrillSpec("chromatic-tension-scales", "diminished-scale-v7", 0)!;
    expect(diminished.steps[1]!.requiredPcs).toEqual([7, 11, 5, 8, 4]);
    expect(diminished.steps[1]!.forbiddenPcs).toEqual([2, 9]);
    expect(diminished.steps.map((step) => step.motionBadge)).toEqual([undefined, "G4 ↑ A♭4", "A♭4 ↓ G4"]);

    // P27-03-fix-2 F6b: the 3rd and 7th stay while the upper triad moves E♭ → D♭.
    expect(notesOf("chromatic-tension-scales", "altered-two-triads")).toEqual([
      [43, 59, 63, 65, 67, 70], [43, 59, 61, 65, 68], [48, 57, 62, 64, 67],
    ]);
    const altered = getDrillSpec("chromatic-tension-scales", "altered-two-triads", 0)!;
    expect(altered.steps.map((step) => step.chordSymbol)).toEqual(["G7♯9♭13", "G7alt", "C6/9"]);
    expect(altered.steps.map((step) => step.noteNames.join(" "))).toEqual([
      "G2 B3 E♭4 F4 G4 B♭4", "G2 B3 D♭4 F4 A♭4", "C3 A3 D4 E4 G4",
    ]);
    expect(altered.examples[0]!.steps[0]!.expectedVoicing).toEqual([43, 59, 62, 65, 67]);

    expect(notesOf("chromatic-tension-scales", "whole-tone-v7aug")).toEqual([[43, 63, 65, 71], [48, 64, 67, 71]]);
    const wholeTone = getDrillSpec("chromatic-tension-scales", "whole-tone-v7aug", 0)!;
    expect(wholeTone.steps.map((step) => step.chordSymbol)).toEqual(["G7♯5", "Cmaj7"]);
    // P27-03-fix-2 F3: the "from" note now reads the previous chord's own spelling, so G7♯5's ♯5 is D♯4, not E♭4.
    expect(wholeTone.steps[1]!.motionBadge).toBe("D♯4 ↑ E4");
  });
});
