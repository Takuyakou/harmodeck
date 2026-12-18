import { describe, expect, it } from "vitest";
import { createTenTriadSession } from "../../../domain/harmonyLab/tenTriads";
import { createLoop24Session, LOOP24_POSITIONS } from "../../../domain/harmonyLab/loop24";
import { loopModel, modelNotes, triadModel, type WarmupModel } from "./warmupModelPlayback";

const base = createTenTriadSession({ key: 0, mode: "arpeggio", repeats: 1, hand: "both", sessionId: "model" });
const loop = createLoop24Session({ mode: "learn", keyIndex: 0, hand: "both", sessionId: "model" });

function checkTiming(model: WarmupModel, bpm: number, interval: number) {
  const notes = modelNotes(model, bpm);
  let n = 0;
  for (const [i, step] of model.steps.entries()) {
    for (const pitch of step.pitches) {
      const note = notes[n++]!;
      expect(note.pitch).toBe(pitch);
      expect(note.startBeat).toBeCloseTo(i * interval);
      const next = model.steps[i + 1];
      if (!next) expect(note.durationBeats).toBe(1);
      else expect((interval - note.durationBeats) * 60000 / bpm).toBeCloseTo(next.pitches.includes(pitch) ? 20 : 0);
    }
  }
  expect(n).toBe(notes.length);
}

describe("warm-up model", () => {
  for (const hand of ["both", "left", "right"] as const) {
    const first = hand === "both" ? [36, 60] : hand === "left" ? [48] : [60];
    it(hand + " plays each triad up and down once or twice", () => {
      for (const repeats of [1, 2] as const) {
        const model = triadModel({ ...base, hand, repeats });
        expect(model.steps).toHaveLength(60 * repeats);
        expect(model.steps.slice(0, 6).map(s => s.pitches)).toEqual([0, 4, 7, 12, 7, 4].map(d => first.map(p => p + d)));
        expect(model.steps[6 * repeats]!.card).toBe(1);
        checkTiming(model, 120, 1 / 3);
      }
    });
    it(hand + " sustains chords for two beats except repeated keys and the last beat", () => {
      const model = triadModel({ ...base, hand, mode: "chord" });
      expect(model.steps).toHaveLength(10);
      expect(model.steps[0]!.pitches).toEqual([...new Set(first.flatMap(p => [p, p + 4, p + 7, p + 12]))]);
      checkTiming(model, 60, 2);
      checkTiming(model, 120, 2);
    });
    it(hand + " plays eight four-note cards", () => {
      const first = hand === "both" ? [48, 60] : hand === "left" ? [48] : [60];
      const model = loopModel({ ...loop, hand });
      expect(model.steps).toHaveLength(32);
      expect(model.steps.slice(0, 4).map(s => s.pitches)).toEqual([0, 2, 4, 0].map(d => first.map(p => p + d)));
      checkTiming(model, 120, 1 / 4);
    });
  }

  it("uses the selected hand in swapped positions", () => {
    const keyIndex = LOOP24_POSITIONS.findIndex(p => p.swapped);
    const session = createLoop24Session({ mode: "loop", keyIndex, hand: "right", sessionId: "swap" });
    expect(loopModel(session).steps[0]!.pitches).toEqual([session.position.rightMidi]);
  });

  it("previews the selected card with the same mode, repeats and hand as the full model", () => {
    for (const hand of ["both", "left", "right"] as const) {
      for (const mode of ["arpeggio", "chord"] as const) {
        for (const repeats of [1, 2] as const) {
          const session = { ...base, mode, repeats, hand };
          const card = triadModel(session, 2);
          expect(card.steps).toHaveLength(mode === "chord" ? 1 : 6 * repeats);
          expect(card.steps).toEqual(triadModel(session).steps.filter(step => step.card === 2));
          checkTiming(card, 60, mode === "chord" ? 2 : 1 / 3);
        }
      }
    }
    expect(loopModel(loop, 4).steps.map(s => s.card)).toEqual([4, 4, 4, 4]);
  });

  it("continues the current step when the tempo changes", () => {
    for (const model of [loopModel(loop), triadModel(base), triadModel({ ...base, mode: "chord" })]) {
      const before = modelNotes(model, 120);
      const after = modelNotes(model, 60, 3);
      expect(after.filter(n => n.startBeat === 0).map(n => n.pitch)).toEqual(model.steps[3]!.pitches);
      expect(after.map(n => n.pitch)).toEqual(before.filter(n => n.startBeat >= 3 * model.interval).map(n => n.pitch));
      checkTiming({ ...model, steps: model.steps.slice(3) }, 60, model.interval);
    }
  });
});

it("uses the player's locked octaves for the model and card preview", () => {
  const locked = { ...base, lhAnchor: 48, rhAnchor: 72 };
  expect(triadModel(locked).steps[0]!.pitches).toEqual([48, 72]);
  expect(triadModel(locked, 0).steps[1]!.pitches).toEqual([52, 76]);
});
