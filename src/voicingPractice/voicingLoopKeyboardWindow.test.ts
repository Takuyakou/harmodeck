import { describe, expect, it } from "vitest";
import { createPianoKeyboardGeometry } from "../components/music-keyboard/keyboardGeometry";
import { notesOutsideKeyboardRange } from "../components/music-keyboard/keyboardRange";
import { unifiedEvents } from "../components/capture/textUnifiedView";
import { extendedTextSaveData } from "../domain/extendedTextSave";
import {
  buildProgressionVoicingPracticeSnapshot,
  progressionPracticePlaybackNotes,
  resolveProgressionPracticeVoicings,
  type ProgressionPracticeVoicingResolution,
} from "../domain/progressionVoicingPractice";
import { createTextHandSnapshot } from "../domain/textCardSound";
import { asExtendedTextResult, parseUnifiedText } from "../domain/textUnified";
import { voicingLoopKeyboardWindow } from "./voicingLoopKeyboardWindow";

function guide(midiNotes: number[], referenceBassNote?: number): ProgressionPracticeVoicingResolution {
  return {
    status: "SUPPORTED", eventId: "guide",
    voicing: {
      origin: "saved", midiNotes, addedColorDegrees: [], notes: [],
      explanation: { source: "custom", omittedDegrees: [], addedDegrees: [] },
      ...(referenceBassNote === undefined ? {} : { referenceBassNote }),
    },
  };
}

describe("Voicing Loop's main guide keyboard window", () => {
  it("zooms once for the sequence, including bass, without leaking a range in Recall", () => {
    const events = [guide([37, 50]), guide([75], 21)];
    expect(voicingLoopKeyboardWindow(true, [events[0]!], true).range).toEqual({ minMidiNote: 24, maxMidiNote: 72 });
    expect(voicingLoopKeyboardWindow(true, events, true).range).toEqual({ minMidiNote: 12, maxMidiNote: 84 });
    expect(voicingLoopKeyboardWindow(false, events, true)).toEqual(voicingLoopKeyboardWindow(false));
    expect(voicingLoopKeyboardWindow(true, [guide([0, 127])], true).kind).toBe("expanded");
  });

  it("uses the unchanged 9–96 window for normal notes and for Recall", () => {
    const standard = { kind: "standard", range: { minMidiNote: 9, maxMidiNote: 96 } };
    expect(voicingLoopKeyboardWindow(true)).toEqual(standard);
    expect(voicingLoopKeyboardWindow(true, [guide([9, 48, 96])])).toEqual(standard);
    expect(voicingLoopKeyboardWindow(false, [guide([0, 127])])).toEqual(standard);
    expect(voicingLoopKeyboardWindow(true, [{ status: "UNAVAILABLE", eventId: "no-guide", reason: "selected-source-unavailable" }])).toEqual(standard);
  });

  it("shifts by the smallest amount in either direction without changing notes or MIDI bounds", () => {
    expect(voicingLoopKeyboardWindow(true, [guide([47, 97])]))
      .toEqual({ kind: "shifted", range: { minMidiNote: 10, maxMidiNote: 97 } });
    expect(voicingLoopKeyboardWindow(true, [guide([6, 49])]))
      .toEqual({ kind: "shifted", range: { minMidiNote: 6, maxMidiNote: 93 } });
    expect(voicingLoopKeyboardWindow(true, [guide([40, 127])]))
      .toEqual({ kind: "shifted", range: { minMidiNote: 40, maxMidiNote: 127 } });
  });

  it("includes independent guide bass in the complete sequence and expands only when it cannot fit in 88 keys", () => {
    const events = [guide([49, 50], 3), guide([81, 100])];
    const result = voicingLoopKeyboardWindow(true, events);
    expect(result).toEqual({ kind: "expanded", range: { minMidiNote: 3, maxMidiNote: 100 } });
    expect(createPianoKeyboardGeometry(result.range).keys).toHaveLength(98);
    expect(voicingLoopKeyboardWindow(true, [guide([89, 127], 0)]))
      .toEqual({ kind: "expanded", range: { minMidiNote: 0, maxMidiNote: 127 } });
    expect(voicingLoopKeyboardWindow(true, [guide([9, 36, 96], -17), guide([128, 1000, NaN])]).kind).toBe("standard");
  });

  it("covers literal valid text notes 100 and 108 across all cards while preserving actual playback pitches", () => {
    const input = "Key: C major\nBPM: 70\n| Dm7{D3 A3 C4 F4} | Cmaj7{C3 G3 B3 E7} | F7{F3 A3 Eb4 C8} |";
    const parsed = parseUnifiedText(input);
    expect(parsed.canConvert).toBe(true);
    const notesAt = new Map(parsed.normalized.voicings.map((voicing) => [voicing.rawStart, voicing.notes]));
    const bySpanStart = new Map(unifiedEvents(parsed).map((event) => [
      event.range.start, createTextHandSnapshot(event.chord, notesAt.get(event.range.start)!),
    ]));
    const saved = extendedTextSaveData(asExtendedTextResult(parsed), { bySpanStart });
    const built = buildProgressionVoicingPracticeSnapshot({
      sourceReference: { ideaId: "example", blockId: "high-keys" },
      selection: "saved",
      block: { ...saved, chords: [...saved.chords], id: "high-keys", bpm: 70, timeSignature: "4/4", lengthBars: 3, detectedKey: "C major",
        capturedAt: "2026-01-01T00:00:00.000Z", tags: [], analyzerVersion: "text-progression-v1" },
    });
    if (!built.ok) throw new Error(built.error.code);
    const plan = resolveProgressionPracticeVoicings(built.snapshot);
    const played = plan.events.map((event) => event.status === "SUPPORTED"
      ? progressionPracticePlaybackNotes(event.voicing) : []);
    expect(played).toEqual([[50, 57, 60, 65], [48, 55, 59, 100], [53, 57, 63, 108]]);
    const { range, kind } = voicingLoopKeyboardWindow(true, plan.events);
    expect({ range, kind }).toEqual({ kind: "shifted", range: { minMidiNote: 21, maxMidiNote: 108 } });
    const visualNotes = createPianoKeyboardGeometry(range).keys.map(({ note }) => note);
    expect(visualNotes).toHaveLength(88);
    expect(visualNotes).toEqual(expect.arrayContaining(played.flat()));
    expect(notesOutsideKeyboardRange(played.flat(), voicingLoopKeyboardWindow(false, plan.events).range).above)
      .toEqual([100, 108]);
    expect(plan.events.map((event) => event.status === "SUPPORTED" ? event.voicing.midiNotes : [])).toEqual(played);
  });
});
