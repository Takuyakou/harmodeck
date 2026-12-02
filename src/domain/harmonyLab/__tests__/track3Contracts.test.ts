import { describe, expect, it } from "vitest";
import { allTrack3Drills, getDrillSpec, getTrack3Units } from "../curriculum/track3";
import { createVoiceLeadingSession, judgeVoiceLeading, noteOn, startCard } from "../voiceLeadingJudge";
import type { HarmonyKey, HarmonyStepSpec } from "../types";

const pc = (value: number) => ((value % 12) + 12) % 12;
const notesOf = (unitId: string, drillId: string, key: HarmonyKey = 0) =>
  getDrillSpec(unitId, drillId, key)!.steps.map((step) => step.expectedVoicing);
const pcsOf = (step: HarmonyStepSpec) => new Set(step.expectedVoicing.map(pc));

describe("P27-03 Track 3: Units 9–12 and 16 drills", () => {
  it("keeps the design order, the track, and the drill counts", () => {
    const units = getTrack3Units();
    expect(units.map((unit) => unit.unitId)).toEqual([
      "suspensions-and-lydian", "modulation-techniques", "seven-modes", "modal-triads-and-blending",
    ]);
    expect(units.every((unit) => unit.trackId === "T3")).toBe(true);
    expect(units.map((unit) => unit.drills.length)).toEqual([3, 5, 4, 4]);
    expect(allTrack3Drills()).toHaveLength(16);
    expect(units.map((unit) => unit.drills.map((drill) => drill.drillId))).toEqual([
      ["sus4-resolve", "sus2-flow", "lydian-maj7sharp11"],
      ["pivot-modulation", "direct-modulation", "dim7-branch-1", "dim7-branch-2", "ii-v-sequence"],
      ["mode-lydian-mixolydian", "mode-dorian", "mode-phrygian", "mode-locrian"],
      ["two-triad-pedal", "blend-major-mixolydian", "blend-major-lydian", "blend-dorian-aeolian"],
    ]);
  });

  it("gives every unit an A/B summary and every drill 3 recommended keys", () => {
    for (const unit of getTrack3Units()) expect(unit.abSummary, unit.unitId).not.toBe("");
    for (const drill of allTrack3Drills()) {
      const spec = getDrillSpec(drill.unitId, drill.drillId)!;
      expect(spec.defaultKeys.length, drill.drillId).toBe(3);
      expect(spec.tonality, drill.drillId).toBe("major");
      expect(spec.steps.some((step) => step.motionBadge !== undefined), drill.drillId).toBe(true);
      for (const step of spec.steps) {
        expect(step.expectedVoicing, `${drill.drillId} ${step.degreeLabel}`).toHaveLength(4);
        expect(step.lhNotes.length + step.rhNotes.length).toBe(4);
        expect(step.requiredBassPc, `${drill.drillId} ${step.degreeLabel}`).toBe(pc(step.expectedVoicing[0]!));
        const allowed = new Set([...step.requiredPcs, ...step.optionalPcs]);
        for (const note of step.expectedVoicing) expect(allowed.has(pc(note))).toBe(true);
        for (const note of step.expectedVoicing) expect(step.forbiddenPcs).not.toContain(pc(note));
      }
    }
  });
});

describe("P27-03 Track 3: 16 drills × 12 keys pass the strict guide (192)", () => {
  it("passes every step in all 192 combinations", () => {
    let combinations = 0;
    for (const drill of allTrack3Drills()) {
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
    expect(combinations).toBe(192);
  });
});

describe("P27-03 Track 3 hand-written literals", () => {
  it("Unit 9 in C: sus4 delays the resolution and sus2 stays unresolved", () => {
    expect(notesOf("suspensions-and-lydian", "sus4-resolve")).toEqual([[43, 65, 67, 71], [48, 65, 67, 72], [48, 64, 67, 72]]);
    const sus4 = getDrillSpec("suspensions-and-lydian", "sus4-resolve", 0)!;
    expect(sus4.steps.map((step) => step.chordSymbol)).toEqual(["G7", "Csus4", "C"]);
    expect(sus4.steps[2]!.expectedVoicing[1]! - sus4.steps[1]!.expectedVoicing[1]!).toBe(-1); // F4 → E4
    expect(sus4.steps[2]!.motionBadge).toBe("F4 ↓ E4");
    expect(sus4.steps[0]!.forbiddenPcs).toContain(2);

    expect(notesOf("suspensions-and-lydian", "sus2-flow")).toEqual([[48, 62, 67, 72], [53, 65, 67, 72], [48, 62, 67, 72]]);
    expect(getDrillSpec("suspensions-and-lydian", "sus2-flow", 0)!.steps.map((step) => step.chordSymbol)).toEqual(["Csus2", "Fsus2", "Csus2"]);

    expect(notesOf("suspensions-and-lydian", "lydian-maj7sharp11")).toEqual([[53, 64, 69, 71], [48, 64, 66, 71]]);
    const lydian = getDrillSpec("suspensions-and-lydian", "lydian-maj7sharp11", 0)!;
    expect(lydian.steps.map((step) => step.chordSymbol)).toEqual(["Fmaj7♯11", "Cmaj7♯11"]);
    expect(lydian.steps[0]!.requiredPcs).toEqual([5, 9, 4, 11]);
    expect(lydian.steps[1]!.requiredPcs).toEqual([0, 4, 11, 6]);
  });

  it("Unit 10 in C: pivot, direct, ii-V and the four −1 semitone dim7 branches", () => {
    expect(notesOf("modulation-techniques", "pivot-modulation")).toEqual([
      [48, 64, 67, 72], [45, 64, 69, 72], [50, 62, 66, 72], [43, 62, 67, 71],
    ]);
    expect(getDrillSpec("modulation-techniques", "pivot-modulation", 0)!.steps.map((step) => step.chordSymbol)).toEqual(["C", "Am", "D7", "G"]);

    expect(notesOf("modulation-techniques", "direct-modulation")).toEqual([
      [48, 64, 67, 72], [43, 65, 67, 71], [48, 64, 67, 72], [49, 65, 68, 73], [44, 66, 68, 72], [49, 65, 68, 73],
    ]);
    expect(getDrillSpec("modulation-techniques", "direct-modulation", 0)!.steps.map((step) => step.chordSymbol)).toEqual(["C", "G7", "C", "D♭", "A♭7", "D♭"]);

    expect(notesOf("modulation-techniques", "ii-v-sequence")).toEqual([
      [50, 65, 69, 72], [43, 65, 67, 71], [48, 64, 67, 71], [48, 63, 67, 70], [53, 63, 65, 69], [46, 62, 65, 69],
    ]);
    expect(getDrillSpec("modulation-techniques", "ii-v-sequence", 0)!.steps.map((step) => step.chordSymbol)).toEqual(["Dm7", "G7", "Cmaj7", "Cm7", "F7", "B♭maj7"]);

    // Both dim7 drills: every branch lowers exactly one dim7 tone by a semitone to the next V7's root.
    const landings: string[] = [];
    const branchRoots: number[] = [];
    for (const drillId of ["dim7-branch-1", "dim7-branch-2"]) {
      const steps = getDrillSpec("modulation-techniques", drillId, 0)!.steps;
      for (let index = 0; index < steps.length; index += 1) {
        const dim7 = steps[index]!;
        if (!dim7.degreeLabel.includes("dim7")) continue;
        const dominant = steps[index + 1]!;
        const landing = steps[index + 2]!;
        const dim7Pcs = [...pcsOf(dim7)];
        const dominantPcs = pcsOf(dominant);
        const root = dominant.requiredBassPc!;
        expect(dominantPcs.has((root + 4) % 12), `${drillId} ${dominant.degreeLabel} は長3度を持つ V7`).toBe(true);
        // The tone that left the dim7 dropped by exactly one semitone and became the V7's root.
        const dropped = dim7Pcs.filter((value) => !dominantPcs.has(value));
        expect(dropped.length, `${drillId} ${dim7.degreeLabel}`).toBeGreaterThan(0);
        expect(dropped.some((value) => (value - 1 + 12) % 12 === root), `${drillId} ${dim7.degreeLabel} → ${dominant.degreeLabel}`).toBe(true);
        expect(landing.requiredBassPc).toBe((root + 5) % 12);
        branchRoots.push(root);
        landings.push(landing.chordSymbol);
      }
    }
    expect(landings).toEqual(["Am", "Cm", "E♭m", "F♯m"]);
    expect(branchRoots).toEqual([4, 7, 10, 1]); // E7 / G7 / B♭7 / C♯7
  });

  it("Unit 11 in C: each mode turns exactly one characteristic tone", () => {
    expect(notesOf("seven-modes", "mode-lydian-mixolydian")).toEqual([
      [48, 64, 67, 72], [48, 66, 69, 74], [48, 64, 67, 72], [46, 65, 70, 74], [48, 64, 67, 72],
    ]);
    expect(getDrillSpec("seven-modes", "mode-lydian-mixolydian", 0)!.steps.map((step) => step.chordSymbol)).toEqual(["C", "D/C", "C", "B♭", "C"]);

    expect(notesOf("seven-modes", "mode-dorian")).toEqual([[48, 63, 67, 72], [48, 65, 69, 72], [48, 63, 67, 72]]);
    expect(getDrillSpec("seven-modes", "mode-dorian", 0)!.steps.map((step) => step.chordSymbol)).toEqual(["Cm", "F/C", "Cm"]);

    expect(notesOf("seven-modes", "mode-phrygian")).toEqual([[48, 63, 67, 72], [49, 65, 68, 73], [48, 63, 67, 72]]);
    expect(getDrillSpec("seven-modes", "mode-phrygian", 0)!.steps.map((step) => step.chordSymbol)).toEqual(["Cm", "D♭", "Cm"]);

    expect(notesOf("seven-modes", "mode-locrian")).toEqual([[48, 63, 66, 70], [49, 65, 68, 72], [48, 63, 66, 70]]);
    expect(getDrillSpec("seven-modes", "mode-locrian", 0)!.steps.map((step) => step.chordSymbol)).toEqual(["Cø7", "D♭maj7", "Cø7"]);
  });

  it("Unit 12 in C: the pedal two-triad drill and the three one-note blends", () => {
    const unit = getTrack3Units().find((entry) => entry.unitId === "modal-triads-and-blending")!;
    expect(unit.drills.map((drill) => drill.drillId)).toEqual([
      "two-triad-pedal", "blend-major-mixolydian", "blend-major-lydian", "blend-dorian-aeolian",
    ]);
    expect(unit.drills.filter((drill) => drill.drillId.startsWith("blend-"))).toHaveLength(3);

    expect(notesOf("modal-triads-and-blending", "two-triad-pedal")).toEqual([
      [48, 64, 67, 72], [48, 65, 70, 74], [48, 64, 67, 72], [48, 66, 69, 74],
    ]);
    expect(getDrillSpec("modal-triads-and-blending", "two-triad-pedal", 0)!.steps.map((step) => step.chordSymbol)).toEqual(["C", "B♭/C", "C", "D/C"]);
    // The bass stays on C for every step of the pedal drill.
    expect(getDrillSpec("modal-triads-and-blending", "two-triad-pedal", 0)!.steps.every((step) => step.requiredBassPc === 0)).toBe(true);

    const blends: readonly { drillId: string; characteristic: number; absent: readonly number[] }[] = [
      { drillId: "blend-major-mixolydian", characteristic: 10, absent: [6, 8] }, // ♭7 borrowed; ♯4 / ♭6 absent
      { drillId: "blend-major-lydian", characteristic: 6, absent: [8, 10] }, // ♯4 borrowed; ♭6 / ♭7 absent
      { drillId: "blend-dorian-aeolian", characteristic: 8, absent: [6, 10] }, // ♭6 borrowed; ♯4 / ♭7 absent
    ];
    for (const blend of blends) {
      const spec = getDrillSpec("modal-triads-and-blending", blend.drillId, 0)!;
      const used = new Set<number>();
      for (const step of spec.steps) for (const note of step.expectedVoicing) used.add(pc(note));
      expect(used.has(blend.characteristic), `${blend.drillId} 特性音`).toBe(true);
      for (const absent of blend.absent) expect(used.has(absent), `${blend.drillId} 混用しない音`).toBe(false);
    }
    expect(getDrillSpec("modal-triads-and-blending", "blend-dorian-aeolian", 0)!.steps.map((step) => step.chordSymbol)).toEqual(["Cm", "F/C", "A♭", "Cm"]);
  });
});
