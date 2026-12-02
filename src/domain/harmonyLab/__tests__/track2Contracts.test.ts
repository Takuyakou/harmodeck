import { describe, expect, it } from "vitest";
import { allTrack2Drills, getDrillSpec, getTrack2Units } from "../curriculum/track2";
import { toStep, type RawStep } from "../curriculum/builder";
import { createVoiceLeadingSession, judgeVoiceLeading, noteOn, startCard } from "../voiceLeadingJudge";
import type { HarmonyKey } from "../types";

const pc = (value: number) => ((value % 12) + 12) % 12;
const notesOf = (unitId: string, drillId: string, key: HarmonyKey = 0) =>
  getDrillSpec(unitId, drillId, key)!.steps.map((step) => step.expectedVoicing);

describe("P27-03 Track 2: Units 5–8, 18–19 and 18 drills", () => {
  it("keeps the design order, the track, and the drill counts", () => {
    const units = getTrack2Units();
    expect(units.map((unit) => unit.unitId)).toEqual([
      "triad-inversions", "passing-chords", "borrowed-chords", "diatonic-7th-cycle",
      "pedal-and-line-cliche", "passing-diminished",
    ]);
    expect(units.every((unit) => unit.trackId === "T2")).toBe(true);
    expect(units.map((unit) => unit.drills.length)).toEqual([4, 3, 2, 2, 4, 3]);
    expect(allTrack2Drills()).toHaveLength(18);
    expect(units.map((unit) => unit.drills.map((drill) => drill.drillId))).toEqual([
      ["first-inversion", "second-inversion-cadential", "pedal-plagal", "canon-descending-bass"],
      ["passing-hold-top", "passing-move-top", "chromatic-dim-shape"],
      ["borrowed-iv", "borrowed-bvi-bvii"],
      ["remaining-sevenths", "cycle-8chords"],
      ["tonic-pedal", "dominant-pedal", "minor-line-cliche", "major-line-cliche"],
      ["ascending-dim7", "descending-dim7", "common-tone-dim7"],
    ]);
  });

  it("gives every unit an A/B summary and every drill 3 recommended keys", () => {
    for (const unit of getTrack2Units()) expect(unit.abSummary, unit.unitId).not.toBe("");
    for (const drill of allTrack2Drills()) {
      const spec = getDrillSpec(drill.unitId, drill.drillId)!;
      expect(spec.defaultKeys.length, drill.drillId).toBe(3);
      expect(spec.tonality, drill.drillId).toBe(drill.drillId === "minor-line-cliche" ? "minor" : "major");
    }
  });

  it("keeps every step a four-voice shape with the bass on its required pitch class", () => {
    for (const drill of allTrack2Drills()) {
      const spec = getDrillSpec(drill.unitId, drill.drillId)!;
      for (const step of spec.steps) {
        expect(step.expectedVoicing, `${drill.drillId} ${step.degreeLabel}`).toHaveLength(4);
        expect(step.lhNotes.length + step.rhNotes.length).toBe(4);
        expect(step.lhNotes).toHaveLength(1);
        expect(step.requiredBassPc, `${drill.drillId} ${step.degreeLabel}`).toBe(pc(step.expectedVoicing[0]!));
        // The voiced pitch classes are all allowed: required ∪ optional never loses a sounding note.
        const allowed = new Set([...step.requiredPcs, ...step.optionalPcs]);
        for (const note of step.expectedVoicing) expect(allowed.has(pc(note))).toBe(true);
        for (const note of step.expectedVoicing) expect(step.forbiddenPcs).not.toContain(pc(note));
      }
      expect(spec.steps.some((step) => step.motionBadge !== undefined), drill.drillId).toBe(true);
    }
  });
});

describe("P27-03 Track 2: 18 drills × 12 keys pass the strict guide (216)", () => {
  it("passes every step in all 216 combinations", () => {
    let combinations = 0;
    for (const drill of allTrack2Drills()) {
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
    expect(combinations).toBe(216);
  });
});

describe("P27-03 Track 2 hand-written literals", () => {
  it("Unit 5 in C: the inversions keep the written bass", () => {
    expect(notesOf("triad-inversions", "first-inversion")).toEqual([[48, 64, 67, 72], [52, 60, 67, 72], [53, 60, 65, 69]]);
    const first = getDrillSpec("triad-inversions", "first-inversion", 0)!;
    expect(first.steps.map((step) => step.chordSymbol)).toEqual(["C", "C/E", "F"]);
    expect(first.steps.map((step) => step.requiredBassPc)).toEqual([0, 4, 5]);

    expect(notesOf("triad-inversions", "second-inversion-cadential")).toEqual([
      [48, 67, 72, 76], [43, 67, 72, 76], [43, 67, 71, 77], [48, 67, 72, 76],
    ]);
    const second = getDrillSpec("triad-inversions", "second-inversion-cadential", 0)!;
    expect(second.steps.map((step) => step.chordSymbol)).toEqual(["C", "C/G", "G7", "C"]);
    expect(second.steps[2]!.forbiddenPcs).toContain(2);
    expect(second.steps[2]!.requiresFreshStrike).toBe(true);

    expect(notesOf("triad-inversions", "pedal-plagal")).toEqual([[48, 67, 72, 76], [48, 69, 72, 77], [48, 67, 72, 76]]);
    expect(getDrillSpec("triad-inversions", "pedal-plagal", 0)!.steps.map((step) => step.chordSymbol)).toEqual(["C", "F/C", "C"]);
  });

  it("Unit 5 refuses a wrong bass even when every required pitch class is held", () => {
    const session = createVoiceLeadingSession();
    const spec = getDrillSpec("triad-inversions", "first-inversion", 0)!;
    const wrongBass = [48, 60, 67, 72]; // C bass under a C/E: the third is there, the bass is not E
    startCard(session, []);
    for (const note of wrongBass) noteOn(session, note);
    const result = judgeVoiceLeading(session, spec.steps[1]!, wrongBass, "voice-leading", 1_000, { keyPc: 0, tonality: "major" });
    expect(result.advance).toBe(false);
    expect(result.status).toBe("wrong");
    expect(result.message).toContain("最低音");

    const second = getDrillSpec("triad-inversions", "second-inversion-cadential", 0)!;
    const cOverG = second.steps[1]!;
    const wrongSecondInversion = [48, 67, 72, 76]; // the plain I under a C/G
    const session2 = createVoiceLeadingSession();
    startCard(session2, []);
    for (const note of wrongSecondInversion) noteOn(session2, note);
    const rejected = judgeVoiceLeading(session2, cOverG, wrongSecondInversion, "voice-leading", 1_000, { keyPc: 0, tonality: "major" });
    expect(rejected.advance).toBe(false);
    expect(rejected.status).toBe("wrong");
  });

  it("Unit 6 in C: hold / move / chromatic dim7 shapes", () => {
    expect(notesOf("passing-chords", "passing-hold-top")).toEqual([[53, 65, 69, 72], [45, 65, 69, 72], [50, 65, 69, 74]]);
    expect(notesOf("passing-chords", "passing-move-top")).toEqual([[53, 69, 72, 77], [52, 67, 72, 76], [50, 65, 69, 74]]);
    expect(notesOf("passing-chords", "chromatic-dim-shape")).toEqual([[50, 65, 69, 74], [51, 66, 69, 72], [52, 64, 67, 71]]);
    const dim = getDrillSpec("passing-chords", "chromatic-dim-shape", 0)!;
    expect(dim.steps[1]!.chordSymbol).toBe("D♯dim7");
    expect(dim.steps[1]!.requiredPcs).toEqual([3, 6, 9, 0]);
    expect(dim.steps[1]!.requiredBassPc).toBe(3);
    expect(dim.steps[1]!.voiceHintOnMismatch).toContain("Unit 8");
    // The shape keeps its written sharp in every key (F major's ♯ii is G♯, not A♭).
    expect(getDrillSpec("passing-chords", "chromatic-dim-shape", 5)!.steps[1]!.chordSymbol).toBe("G♯dim7");
  });

  it("Unit 7 borrows only iv / ♭VI / ♭VII — no modal blending", () => {
    const unit = getTrack2Units().find((entry) => entry.unitId === "borrowed-chords")!;
    expect(unit.drills.map((drill) => drill.drillId)).toEqual(["borrowed-iv", "borrowed-bvi-bvii"]);
    expect(unit.drills.some((drill) => drill.drillId.includes("blend"))).toBe(false);
    expect(allTrack2Drills().some((drill) => drill.drillId.startsWith("blend-"))).toBe(false);

    expect(notesOf("borrowed-chords", "borrowed-iv")).toEqual([
      [48, 67, 72, 76], [53, 69, 72, 77], [53, 68, 72, 77], [48, 67, 72, 76],
    ]);
    const iv = getDrillSpec("borrowed-chords", "borrowed-iv", 0)!;
    expect(iv.steps[2]!.chordSymbol).toBe("Fm");
    expect(iv.steps[2]!.expectedVoicing[1]! - iv.steps[1]!.expectedVoicing[1]!).toBe(-1); // A4 → A♭4

    expect(notesOf("borrowed-chords", "borrowed-bvi-bvii")).toEqual([
      [48, 67, 72, 76], [44, 68, 72, 75], [46, 65, 70, 74], [48, 67, 72, 76],
    ]);
    const borrowed = getDrillSpec("borrowed-chords", "borrowed-bvi-bvii", 0)!;
    expect(borrowed.steps.map((step) => step.chordSymbol)).toEqual(["C", "A♭", "B♭", "C"]);
    expect(borrowed.steps[1]!.requiredPcs).toEqual([8, 0, 3]);
    expect(borrowed.steps[2]!.requiredPcs).toEqual([10, 2, 5]);
    expect(borrowed.steps[1]!.requiredBassPc).toBe(8);
    expect(borrowed.steps[2]!.requiredBassPc).toBe(10);

    // ♭2 (1), ♯4 (6) and the major 7th (11) never appear: the unit never borrows beyond ♭6 / ♭7.
    const used = new Set<number>();
    for (const drill of unit.drills) for (const step of getDrillSpec(unit.unitId, drill.drillId, 0)!.steps) for (const note of step.expectedVoicing) used.add(pc(note));
    expect([...used].sort((left, right) => left - right)).toEqual([0, 2, 3, 4, 5, 7, 8, 9, 10]);
  });

  it("Unit 8 in C: the remaining 7ths and the §7.5 Fmaj7 → Bø7 link", () => {
    expect(notesOf("diatonic-7th-cycle", "remaining-sevenths")).toEqual([[48, 63, 67, 71], [48, 63, 66, 69], [48, 64, 68, 71]]);
    const remaining = getDrillSpec("diatonic-7th-cycle", "remaining-sevenths", 0)!;
    expect(remaining.steps.map((step) => step.chordSymbol)).toEqual(["Cm(maj7)", "Cdim7", "Cmaj7♯5"]);
    expect(remaining.steps.every((step) => step.requiresFreshStrike === true)).toBe(true);

    const cycle = notesOf("diatonic-7th-cycle", "cycle-8chords");
    expect(cycle).toEqual([
      [48, 64, 67, 71],
      [53, 64, 65, 69],
      [47, 62, 65, 69],
      [52, 62, 64, 67],
      [45, 60, 64, 67],
      [50, 60, 62, 65],
      [43, 59, 62, 65],
      [48, 59, 60, 64],
    ]);
    const spec = getDrillSpec("diatonic-7th-cycle", "cycle-8chords", 0)!;
    const incompleteIv = spec.steps[1]!;
    const completeVii = spec.steps[2]!;
    expect(incompleteIv.requiredPcs).toEqual([5, 9, 4]);
    expect(incompleteIv.forbiddenPcs).toContain(0); // no C: the 5th is omitted
    expect(incompleteIv.expectedVoicing).not.toContain(60);
    expect(completeVii.requiredPcs).toEqual([11, 2, 5, 9]);
    expect(completeVii.expectedVoicing[2]).toBe(incompleteIv.expectedVoicing[2]); // F4 held (the ♭5)
    expect(completeVii.expectedVoicing[1]! - incompleteIv.expectedVoicing[1]!).toBe(-2); // E4 → D4
    expect(pc(completeVii.expectedVoicing[0]! - incompleteIv.expectedVoicing[0]!)).toBe(6); // roots +6
    expect(spec.steps.map((step) => step.chordSymbol)).toEqual(["Cmaj7", "Fmaj7", "Bø7", "Em7", "Am7", "Dm7", "G7", "Cmaj7"]);
  });
});

describe("P27-03 shared curriculum builder", () => {
  it("splits a five-note step by lhCount and derives the required pitch classes", () => {
    const raw: RawStep = { degreeLabel: "I", notes: [48, 55, 64, 67, 72], lhCount: 2, rootPc: 0, suffix: "", hint: "テスト" };
    const step = toStep(raw, 0, "major", 0);
    expect(step.lhNotes).toEqual([48, 55]);
    expect(step.rhNotes).toEqual([64, 67, 72]);
    expect(step.expectedVoicing).toEqual([48, 55, 64, 67, 72]);
    expect(step.requiredPcs).toEqual([0, 7, 4]);
    expect(step.optionalPcs).toEqual([]);
    expect(step.requiredBassPc).toBe(0);
  });

  it("keeps a sounded but unrequired note as optionalPcs (I6's 5th)", () => {
    const six = toStep({ degreeLabel: "I6", notes: [48, 64, 67, 69], rootPc: 0, suffix: "6", requiredPcs: [0, 4, 9], hint: "テスト" }, 0, "major", 0);
    expect(six.chordSymbol).toBe("C6");
    expect(six.requiredPcs).toEqual([0, 4, 9]);
    expect(six.optionalPcs).toEqual([7]);
    expect(six.expectedVoicing).toEqual([48, 64, 67, 69]);
  });

  it("pins a chromatic root's accidental with rootSpellHint", () => {
    const dim: RawStep = { degreeLabel: "♯iidim7", notes: [51, 66, 69, 72], rootPc: 3, suffix: "dim7", rootSpellHint: "sharp", hint: "テスト" };
    expect(toStep(dim, 0, "major", 0).chordSymbol).toBe("D♯dim7");
    expect(toStep(dim, 5, "major", 5).chordSymbol).toBe("G♯dim7");
    const flat: RawStep = { degreeLabel: "♭II7♯9", notes: [49, 65, 71, 76], rootPc: 1, suffix: "7♯9", rootSpellHint: "flat", hint: "テスト" };
    expect(toStep(flat, 0, "major", 0).chordSymbol).toBe("D♭7♯9");
    expect(toStep(flat, 7, "major", -5).chordSymbol).toBe("A♭7♯9");
  });

  it("generates motionBadge in every key from one base-key motion", () => {
    const resolve: RawStep = { degreeLabel: "V7", notes: [43, 67, 71, 77], rootPc: 7, suffix: "7", motion: { kind: "resolve", fromMidi: 77, toMidi: 76 }, hint: "テスト" };
    expect(toStep(resolve, 0, "major", 0).motionBadge).toBe("F5 ↓ E5");
    expect(toStep(resolve, 7, "major", -5).motionBadge).toBe("C5 ↓ B4");
    expect(toStep(resolve, 0, "major", 0).motionKind).toBe("resolve");

    const common: RawStep = { degreeLabel: "V", notes: [43, 67, 71, 74], rootPc: 7, suffix: "", motion: { kind: "common", fromMidi: 67, toMidi: 67 }, hint: "テスト" };
    expect(toStep(common, 0, "major", 0).motionBadge).toBe("共通音 G4");
    expect(toStep(common, 7, "major", -5).motionBadge).toBe("共通音 D4");
    expect(toStep(common, 0, "major", 0).motionKind).toBe("common");

    const contrary: RawStep = { degreeLabel: "♭VI", notes: [53, 68, 72, 77], rootPc: 5, suffix: "m", motion: { kind: "contrary", fromMidi: 69, toMidi: 68 }, hint: "テスト" };
    expect(toStep(contrary, 0, "major", 0).motionBadge).toBe("A4 → A♭4");
    expect(toStep(contrary, 5, "major", 5).motionBadge).toBe("D5 → D♭5");
    expect(toStep(contrary, 0, "major", 0).motionKind).toBe("contrary");

    const staticLabel: RawStep = { degreeLabel: "I/5", notes: [43, 67, 72, 76], rootPc: 0, suffix: "", motionLabel: "上声固定", motionKind: "common", hint: "テスト" };
    expect(toStep(staticLabel, 0, "major", 0).motionBadge).toBe("上声固定");
    expect(toStep(staticLabel, 0, "major", 0).motionKind).toBe("common");
  });
});
