import { describe, expect, it } from "vitest";
import { createLiveNoteState, heldNotes, toNoteKey } from "../../liveMidi/noteState";
import { unit2StepsFor } from "../transpose";
import {
  createVoiceLeadingSession, judgeVoiceLeading, noteOff, noteOn, startCard,
} from "../voiceLeadingJudge";
import type { HarmonyStepSpec } from "../types";

const step = (overrides: Partial<HarmonyStepSpec> = {}): HarmonyStepSpec => ({
  degreeLabel: "IV",
  chordSymbol: "F",
  lhNotes: [53],
  rhNotes: [69],
  requiredPcs: [5, 9],
  optionalPcs: [],
  forbiddenPcs: [],
  requiredBassPc: 5,
  expectedVoicing: [53, 69],
  noteNames: ["F3", "A4"],
  voiceMotions: [],
  voiceHintOnMismatch: "共通音を残してみましょう",
  ...overrides,
});

describe("P27-01 voice-leading judge and legato machine", () => {
  it("forgives the delayed release (100ms) and passes once without a re-strike", () => {
    const session = createVoiceLeadingSession();
    startCard(session, [48]); // C3 from the previous I is still physically held
    noteOn(session, 53);
    noteOn(session, 69);
    const settling = judgeVoiceLeading(session, step(), [48, 53, 69], "voice-leading", 100);
    expect(settling.status).toBe("settling");
    expect(settling.advance).toBe(false);
    noteOff(session, 48);
    const passed = judgeVoiceLeading(session, step(), [53, 69], "voice-leading", 110);
    expect(passed.status).toBe("pass");
    expect(passed.advance).toBe(true);
  });

  it("warns about C3 after 220ms and names that one note", () => {
    const session = createVoiceLeadingSession();
    startCard(session, [48]);
    noteOn(session, 53);
    noteOn(session, 69);
    noteOn(session, 72);
    expect(judgeVoiceLeading(session, step(), [48, 53, 69], "voice-leading", 0).status).toBe("settling");
    const result = judgeVoiceLeading(session, step(), [48, 53, 69], "voice-leading", 230);
    expect(result.status).toBe("wrong");
    expect(result.message).toContain("C3");
  });

  it("requires a fresh strike for the same chord held over", () => {
    const repeated = step({ requiresFreshStrike: true, expectedVoicing: [48, 67, 72, 76], requiredPcs: [0, 4, 7], requiredBassPc: 0 });
    const session = createVoiceLeadingSession();
    startCard(session, [48, 67, 72, 76]);
    expect(judgeVoiceLeading(session, repeated, [48, 67, 72, 76], "voice-leading", 10).status).toBe("waiting");
    noteOn(session, 48);
    noteOn(session, 67);
    noteOn(session, 72);
    noteOn(session, 76);
    expect(judgeVoiceLeading(session, repeated, [48, 67, 72, 76], "voice-leading", 20).status).toBe("pass");
  });

  it("never judges from the sustain pedal (only heldNotes is the input)", () => {
    const state = createLiveNoteState();
    state.held.set(toNoteKey(0, 60), { count: 1, startedAt: 1 } as never);
    state.sustained.add(toNoteKey(0, 64));
    expect(heldNotes(state)).toEqual([60]);
    const session = createVoiceLeadingSession();
    startCard(session, []);
    noteOn(session, 60);
    const result = judgeVoiceLeading(session, step({ chordSymbol: "C", lhNotes: [60], rhNotes: [], requiredPcs: [0], requiredBassPc: 0, expectedVoicing: [60] }), heldNotes(state), "voice-leading", 10);
    expect(result.status).toBe("pass");
  });

  it("rejects a new wrong bass, a forbidden 5th, a changed octave and ±24 semitones", () => {
    const i = unit2StepsFor(0, "major")[0]!;
    const wrongBass = judgeVoiceLeading(createVoiceLeadingSession(), i, [43, 67, 72, 76], "voice-leading", 10);
    expect(wrongBass.status).toBe("wrong");
    expect(wrongBass.message).toContain("最低音");
    const v7 = unit2StepsFor(0, "major")[1]!;
    const forbidden = judgeVoiceLeading(createVoiceLeadingSession(), v7, [43, 67, 71, 74], "voice-leading", 10);
    expect(forbidden.status).toBe("wrong");
    expect(forbidden.message).toContain("第5音");
    const session = createVoiceLeadingSession();
    startCard(session, []);
    for (const note of i.expectedVoicing) noteOn(session, note);
    expect(judgeVoiceLeading(session, i, i.expectedVoicing, "voice-leading", 10).status).toBe("pass");
    const shifted = i.expectedVoicing.map((note) => note - 12);
    const octave = judgeVoiceLeading(session, i, shifted, "voice-leading", 20);
    expect(octave.status).toBe("voice-hint");
    const tooFar = i.expectedVoicing.map((note) => note - 24);
    expect(judgeVoiceLeading(session, i, tooFar, "voice-leading", 30).status).toBe("voice-hint");
  });

  it("stops on the card for 声部どおり and advances with a hint for コード一致", () => {
    const i = unit2StepsFor(0, "major")[0]!;
    const wrongVoicing = [48, 64, 67, 72];
    const strict = judgeVoiceLeading(createVoiceLeadingSession(), i, wrongVoicing, "voice-leading", 10);
    expect(strict).toMatchObject({ status: "voice-hint", advance: false });
    const loose = judgeVoiceLeading(createVoiceLeadingSession(), i, wrongVoicing, "chord-match", 10);
    expect(loose).toMatchObject({ status: "pass-with-hint", advance: true });
    expect(loose.hint).toBe(i.voiceHintOnMismatch);
  });

  // V434-R1 H-34: releasing every key ends the grace period; the next chord gets its own 220 ms.
  it("starts a fresh excess-note grace period after all keys are released", () => {
    const session = createVoiceLeadingSession();
    startCard(session, [48]);
    noteOn(session, 53);
    noteOn(session, 69);
    expect(judgeVoiceLeading(session, step(), [48, 53, 69], "voice-leading", 100).status).toBe("settling");
    expect(judgeVoiceLeading(session, step(), [], "voice-leading", 700).status).toBe("waiting");
    expect(session.extraSettlingStartMs).toBeUndefined();
    expect(judgeVoiceLeading(session, step(), [48, 53, 69], "voice-leading", 800).status).toBe("settling");
  });
});
