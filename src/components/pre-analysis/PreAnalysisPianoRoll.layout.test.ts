import { describe, expect, it } from "vitest";
import { PIANO_ROLL_RULER, pianoRollLayout, pitchRangeNotes, usesCompactPreAnalysisPitchFit, visibleNotes } from "./PreAnalysisPianoRoll";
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

describe("R6 compact pitch fit", () => {
  const bass = voice("bass");
  const lead = voice("lead");
  const drums = voice("drums", { isDrum: true });
  const song = session([bass, lead, drums], [note(bass.id, 28), note(lead.id, 78), note(drums.id, 36)]);

  it("fits the actual wide playing register vertically without changing it when a part is hidden", () => {
    const viewportHeight = 299;
    const fitted = pianoRollLayout(song, viewportHeight, 1, true);
    expect(fitted).toMatchObject({ minPitch: 26, maxPitch: 80, rowHeight: 5, contentHeight: viewportHeight });
    expect(pianoRollLayout(song, viewportHeight).contentHeight).toBeGreaterThan(viewportHeight);
    expect(pianoRollLayout({ ...song, voices: [bass, { ...lead, visible: false }, drums] }, viewportHeight, 1, true)).toEqual(fitted);
    expect(pianoRollLayout(song, viewportHeight, 1.5, true).rowHeight).toBe(7);
    expect(pianoRollLayout(song, viewportHeight, 3, true).contentHeight).toBeGreaterThan(viewportHeight);
  });

  it("fits the quiet bass in a short Paper plot with more than one source without shrinking ordinary plots", () => {
    const notes = Array.from({ length: 8 }, (_value, bar) => ({
      ...note(bass.id, 36 + bar % 4), startBeat: bar * 4, durationBeats: 4,
    })).concat([note(lead.id, 67)]);
    const twoSources = session([bass, lead], notes);
    const viewport = 148;
    const fit = usesCompactPreAnalysisPitchFit("paper", 472, viewport, 2);
    expect(fit).toBe(true);
    const layout = pianoRollLayout(twoSources, viewport, 1, fit);
    expect(layout).toMatchObject({ rowHeight: 3, contentHeight: viewport });
    const fullyVisible = notes.filter(({ pitch }) => {
      const top = PIANO_ROLL_RULER + (layout.maxPitch - pitch) * layout.rowHeight;
      return top >= PIANO_ROLL_RULER && top + layout.rowHeight <= viewport;
    });
    expect(fullyVisible).toEqual(notes);
    expect(usesCompactPreAnalysisPitchFit("paper", 472, viewport, 1)).toBe(false);
    expect(usesCompactPreAnalysisPitchFit("paper", 690, viewport, 2)).toBe(false);
    expect(usesCompactPreAnalysisPitchFit("mono", 472, viewport, 2)).toBe(false);
    expect(pianoRollLayout(twoSources, viewport, 1.5, fit).contentHeight).toBeGreaterThan(viewport);
    expect(pitchRangeNotes(twoSources)).toEqual(notes);
  });

  it("uses measured room for a narrow Moss plot without shrinking the wide view or other skins", () => {
    expect(usesCompactPreAnalysisPitchFit("moss", 473, 299, 1)).toBe(true);
    expect(usesCompactPreAnalysisPitchFit("moss", 1000, 449, 1)).toBe(false);
    expect(usesCompactPreAnalysisPitchFit("moss", 473, 149, 1)).toBe(false);
    expect(usesCompactPreAnalysisPitchFit("moss", 473, 149, 2)).toBe(true);
    expect(usesCompactPreAnalysisPitchFit("rose", 473, 299, 1)).toBe(false);
  });

  it("keeps a readable floor and scrolls on an extreme song rather than collapsing note hit rows", () => {
    const extreme = session([bass, lead], [note(bass.id, 0), note(lead.id, 127)]);
    const fitted = pianoRollLayout(extreme, 220, 1, true);
    expect(fitted).toMatchObject({ minPitch: 0, maxPitch: 127, rowHeight: 3 });
    expect(fitted.contentHeight).toBeGreaterThan(220);
  });
});
