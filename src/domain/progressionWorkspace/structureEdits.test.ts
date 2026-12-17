import { describe, expect, it } from "vitest";
import { parseTextChordLabel } from "../chords";
import { commitEdit, redo, startHistory, undo } from "../correction/history";
import { moveBoundary } from "../correction/cardEdits";
import { extendedTextSaveData } from "../extendedTextSave";
import { parseExtendedTextProgression } from "../extendedTextProgression";
import type { SavedProgressionBlock } from "../types";
import { insertProgressionChord, reorderProgressionChords } from "./structureEdits";
import { progressionChanges, progressionToWorkspace, usedNotes, workspaceToProgression } from "./progressionWorkspace";

function block(linked = true): SavedProgressionBlock {
  return {
    id: "edited", summaryText: "Original heading", tags: ["kept"], memo: "old memo", capturedAt: "2026-01-01T00:00:00.000Z",
    bpm: 113, timeSignature: "3/4", analyzerVersion: "fixture", startBar: 2, endBar: 4, lengthBars: 3,
    ...(linked ? { sourceAssetId: "source-file", sourceStartBeat: 3, sourceEndBeat: 12, sourceFingerprint: "original" } : {}),
    chords: [
      { bar: 2, beat: 1, durationBeats: 3, name: "Cmaj7" },
      { bar: 3, beat: 1, durationBeats: 1.25, name: "Dm7" },
      { bar: 3, beat: 2.25, durationBeats: 3.75, name: "G7" },
    ].map(({ name, ...position }, i) => ({
      ...position, eventId: `stable-${i}`, chord: parseTextChordLabel(name)!, alternatives: [], confidence: 0.8, warnings: [`keep-${i}`],
    })),
  };
}
const coords = (model: ReturnType<typeof progressionToWorkspace>) => model.cards.map(card => [card.bar, card.beat, card.duration]);

describe("R6 saved progression structural edits", () => {
  it("adds a voiced slash chord from the linked slot tail without changing the next beat or source bounds", () => {
    const base = block();
    const original = structuredClone(base);
    const model = progressionToWorkspace(base);
    const edit = insertProgressionChord(base, model, "stable-0", "Fmaj7/A", 1.25);
    expect(edit.changed).toBe(true);
    expect(coords(edit.model)).toEqual([[2, 1, 1.75], [2, 2.75, 1.25], [3, 1, 1.25], [3, 2.25, 3.75]]);
    const newCard = edit.model.cards[1]!;
    expect(newCard.timelineIndex).toBe(-1);
    expect(usedNotes(edit.model, newCard.id).map(n => n % 12).sort((a, b) => a - b)).toEqual([0, 4, 5, 9]);
    expect(usedNotes(edit.model, newCard.id)[0]! % 12).toBe(9);
    const saved = workspaceToProgression(base, edit.model);
    expect(saved).toMatchObject({ sourceAssetId: "source-file", sourceStartBeat: 3, sourceEndBeat: 12, endBar: 4, lengthBars: 3, timeSignature: "3/4" });
    expect(saved.chords[1]).toMatchObject({ eventId: newCard.id, warnings: [], confidence: 1, voicingMemory: { playbackChoice: "CUSTOM" } });
    expect(saved.chords[2]).toEqual(base.chords[1]);
    expect(base).toEqual(original);
    expect(progressionChanges(base, edit.model)).not.toHaveProperty("sourceEndBeat");
  });

  it("uses explicit duration for an unlinked insertion, preserves downstream durations, and leaves a one-beat rest silent", () => {
    const base = block(false);
    const model = progressionToWorkspace(base);
    const edit = insertProgressionChord(base, model, "stable-0", "N.C.", 1);
    expect(edit.changed).toBe(true);
    expect(coords(edit.model)).toEqual([[2, 1, 3], [3, 1, 1], [3, 2, 1.25], [3, 3.25, 3.75]]);
    expect(edit.model.totalBeats).toBe(model.totalBeats + 1);
    expect(edit.model.notes.some(note => note.cardId === edit.model.cards[1]!.id)).toBe(false);
    expect(workspaceToProgression(base, edit.model).chords[1]).not.toHaveProperty("voicingMemory");
    expect(workspaceToProgression(base, edit.model).timeSignature).toBe("3/4");
  });

  it("moves an unequal-length span, retains event voicings/metadata, and round-trips one undo/redo", () => {
    const base = block();
    const source = { schemaVersion: 1, source: "midi-extracted", representation: "simultaneous-voicing",
      midiNotes: [43, 59, 62, 65], capturedForChordKey: "7:dom7:-:-", userVerified: true } as const;
    base.chords[2]!.voicingMemory = { playbackChoice: "SOURCE", sourceVoicing: { ...source, midiNotes: [...source.midiNotes] } };
    const model = progressionToWorkspace(base);
    const edit = reorderProgressionChords(base, model, "stable-2", "stable-0");
    expect(edit.changed).toBe(true);
    expect(coords(edit.model)).toEqual([[2, 1, 3.75], [3, 1.75, 3], [4, 1.75, 1.25]]);
    expect(edit.model.totalBeats).toBe(model.totalBeats);
    expect(usedNotes(edit.model, "stable-2")).toEqual(usedNotes(model, "stable-2"));
    expect(usedNotes(moveBoundary(edit.model, "stable-2", 6).model, "stable-2")).toEqual(usedNotes(model, "stable-2"));
    const saved = workspaceToProgression(base, edit.model);
    expect(saved.chords.map(card => card.eventId)).toEqual(["stable-2", "stable-0", "stable-1"]);
    expect(saved.chords[0]).toMatchObject({ warnings: ["keep-2"], confidence: 0.8, voicingMemory: base.chords[2]!.voicingMemory });
    const history = commitEdit(startHistory(model), edit);
    expect(history.past).toHaveLength(1);
    expect(undo(history).present).toBe(model);
    expect(redo(undo(history)).present).toBe(edit.model);
  });

  it("preserves a fractional quarter-note meter and rejects unresolved raw-text reattacks without rewriting the text", () => {
    const odd = block();
    odd.timeSignature = "5/8";
    odd.chords = odd.chords.map((card, i) => ({ ...card, bar: i + 1, beat: 1, durationBeats: 2.5 }));
    const moved = reorderProgressionChords(odd, progressionToWorkspace(odd), "stable-0", "stable-2");
    expect(moved.changed).toBe(true);
    expect(coords(moved.model)).toEqual([[1, 1, 2.5], [2, 1, 2.5], [3, 1, 2.5]]);
    expect(workspaceToProgression(odd, moved.model).timeSignature).toBe("5/8");

    const raw = extendedTextSaveData(parseExtendedTextProgression("| C % | Dm7 | G7 |"));
    const saved = { ...block(false), timeSignature: "4/4", sourceEndBeat: raw.scoreLengthBeats, textSource: raw.textSource,
      chords: [{ ...raw.chords[0]!, durationBeats: 4 }, ...raw.chords.slice(2)] };
    const started = progressionToWorkspace(saved);
    const result = reorderProgressionChords(saved, started, started.cards[0]!.id, started.cards[1]!.id);
    expect(result.model).toBe(started);
    expect(result.message).toContain("またぎ音");
    expect(saved.textSource.rawText).toBe(raw.textSource.rawText);
  });

  it("refuses a gap, malformed chord, protected minimum, and an imported note that crosses a boundary atomically", () => {
    const base = block();
    const model = progressionToWorkspace(base);
    const gapped = { ...model, cards: model.cards.map((card, i) => i === 1 ? { ...card, start: card.start + .5, beat: card.beat + .5 } : card) };
    expect(reorderProgressionChords(base, gapped, "stable-0", "stable-1").model).toBe(gapped);
    expect(insertProgressionChord(base, gapped, "stable-0", "Am7", 1).model).toBe(gapped);
    expect(insertProgressionChord(base, model, "stable-0", "not a chord", 1).model).toBe(model);
    expect(insertProgressionChord(base, model, "stable-1", "Am7", 1).model).toBe(model);
    const held = { ...model, notes: model.notes.map((note, i) => i === 0 ? { ...note, continuesFromBefore: true } : note) };
    expect(reorderProgressionChords(base, held, "stable-0", "stable-1").model).toBe(held);
    expect(insertProgressionChord(base, held, "stable-0", "Am7", 1).model).toBe(held);
  });
});
