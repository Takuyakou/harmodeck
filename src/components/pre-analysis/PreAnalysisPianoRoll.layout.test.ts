import { describe, expect, it } from "vitest";
import { pianoRollLayout, pitchRangeNotes, visibleNotes } from "./PreAnalysisPianoRoll";
import type { AnalysisSession, AnalysisSessionVoice, PreAnalysisNote } from "../../domain/midi/preAnalysis/types";

function voice(id: string, extra: Partial<AnalysisSessionVoice> = {}): AnalysisSessionVoice {
  // Only the fields the layout reads are needed here; the rest of the record is not used by this test.
  return { id, sourceId: "s", isDrum: false, displayName: id, visible: true, ...extra } as unknown as AnalysisSessionVoice;
}

function note(voiceId: string, pitch: number): PreAnalysisNote {
  return { sourceId: "s", voiceId, trackIndex: 0, channel: 0, pitch, velocity: 90, startBeat: 0, durationBeats: 1 } as PreAnalysisNote;
}

function session(voices: AnalysisSessionVoice[], notes: PreAnalysisNote[]): AnalysisSession {
  return {
    id: "session",
    masterSourceId: "s",
    sources: [{ id: "s", displayName: "s.mid", bytes: new Uint8Array(), visible: true, muted: false }],
    voices,
    notes,
    controlChanges: [],
    preset: "auto",
    warnings: [],
  } as unknown as AnalysisSession;
}

describe("V411-02 §5-1: the pitch range comes from the song, not from the 👁", () => {
  it("keeps minPitch, maxPitch and rowHeight when a part is hidden", () => {
    const chords = voice("chords");
    const melody = voice("melody");
    const before = session([chords, melody], [note("chords", 48), note("melody", 84)]);
    const layout = pianoRollLayout(before, 320);

    const after = {
      ...before,
      voices: before.voices.map((entry) => (entry.id === "chords" ? { ...entry, visible: false } : entry)),
    };
    expect(visibleNotes(after).every((entry) => entry.voiceId === "melody")).toBe(true);
    expect(pianoRollLayout(after, 320)).toEqual(layout);
  });

  it("leaves the drums out of the range, and uses all the notes when the song is drums only", () => {
    const drums = voice("drums", { isDrum: true });
    const melody = voice("melody");
    const song = session([drums, melody], [note("drums", 36), note("melody", 72)]);
    expect(pitchRangeNotes(song).map((entry) => entry.pitch)).toEqual([72]);

    const drumOnly = session([drums], [note("drums", 36)]);
    expect(pitchRangeNotes(drumOnly).map((entry) => entry.pitch)).toEqual([36]);
  });
});

describe("V411-02 §5-3-4: the vertical zoom", () => {
  const song = session([voice("chords")], [note("chords", 48), note("chords", 72)]);

  it("gives the same layout as before at 1", () => {
    const plain = pianoRollLayout(song, 320);
    expect(pianoRollLayout(song, 320, 1)).toEqual(plain);
  });

  it("grows the rows with the scale and stops at 32px", () => {
    const plain = pianoRollLayout(song, 320);
    const oneAndHalf = pianoRollLayout(song, 320, 1.5);
    expect(oneAndHalf.rowHeight).toBeGreaterThan(plain.rowHeight);
    expect(oneAndHalf.rowHeight).toBeLessThanOrEqual(32);
    expect(pianoRollLayout(song, 320, 3).rowHeight).toBeLessThanOrEqual(32);
    const tiny = pianoRollLayout(song, 80, 3);
    expect(tiny.rowHeight).toBeLessThanOrEqual(32);
    expect(tiny.rowHeight).toBeGreaterThanOrEqual(6);
  });
});
