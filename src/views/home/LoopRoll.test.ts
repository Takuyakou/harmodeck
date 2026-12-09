import { describe, expect, it } from "vitest";
import { voiceChordForPreview } from "../../domain/chordVoicing";
import { parseChordLabel, parseTextChordLabel } from "../../domain/chords";
import type { ChordTimelineItem, SavedProgressionBlock } from "../../domain/types";
import { resolveTimelineVoicings } from "../../domain/voicing";
import { loopRollNotes, loopRollPosition } from "./LoopRoll";

const item = (label: string, bar: number, beat = 1, durationBeats = 4): ChordTimelineItem => ({
  bar, beat, durationBeats, confidence: 1, alternatives: [], warnings: [], eventId: `e${bar}:${beat}`,
  chord: parseChordLabel(label)!,
});

const block = (chords: ChordTimelineItem[]): SavedProgressionBlock =>
  ({ id: "b", chords, textSource: undefined } as unknown as SavedProgressionBlock);

describe("loopRollNotes (P23-09b)", () => {
  const chords = [item("Dm7", 1), item("G7", 2), item("Cmaj7", 3)];

  it("Q2/C2: one note per sounding note, the same notes ▶ plays", () => {
    const voicings = resolveTimelineVoicings(chords, false);
    const notes = loopRollNotes(block(chords), 8);
    const expected = chords.reduce((sum, chord) => sum + new Set(voicings[chord.eventId!]).size, 0);
    expect(expected).toBeGreaterThan(0);
    expect(notes).toHaveLength(expected);
    for (const [index, chord] of chords.entries()) {
      expect(notes.filter((note) => note.chord === index).map((note) => note.pitch).sort((a, b) => a - b))
        .toEqual([...new Set(voicings[chord.eventId!])].sort((a, b) => a - b));
    }
  });

  it("Q3/C3: the highest note is at the top (0), the lowest at the bottom (1)", () => {
    const notes = loopRollNotes(block(chords), 8);
    const high = Math.max(...notes.map((note) => note.pitch));
    const low = Math.min(...notes.map((note) => note.pitch));
    for (const note of notes) {
      if (note.pitch === high) expect(note.y).toBe(0);
      if (note.pitch === low) expect(note.y).toBe(1);
      expect(note.y).toBeGreaterThanOrEqual(0);
      expect(note.y).toBeLessThanOrEqual(1);
    }
  });

  it("Q8: no notes only for an empty progression", () => {
    expect(loopRollNotes(block([]), 8)).toEqual([]);
  });

  it("C12d: a text progression without event ids draws the same notes ▶ plays for each chord", () => {
    const labels = ["C9", "B7(♯9)", "Em9", "D♭7(♯9)"];
    const text = labels.map((label, index): ChordTimelineItem => ({
      bar: index + 1,
      beat: 1,
      durationBeats: 4,
      confidence: 1,
      alternatives: [],
      warnings: [],
      chord: parseTextChordLabel(label)!,
    }));
    expect(text.every((chord) => chord.eventId === undefined)).toBe(true);
    const notes = loopRollNotes(block(text), 8);
    for (const [index, chord] of text.entries()) {
      expect(notes.filter((note) => note.chord === index).map((note) => note.pitch).sort((a, b) => a - b))
        .toEqual([...new Set(voiceChordForPreview(chord.chord).notes)].sort((a, b) => a - b));
    }
    expect(notes.length).toBeGreaterThan(0);
  });

  it("C12d: a text N.C. without an event id draws nothing", () => {
    const { eventId: _unused, ...withoutId } = item("C", 1);
    const noChord: ChordTimelineItem = { ...withoutId, chord: { root: 0, quality: "maj", tensions: [], label: "N.C." } };
    expect(loopRollNotes(block([noChord]), 8)).toEqual([]);
  });

  it("only the chords shown as boxes (the first `limit`) are drawn", () => {
    const many = Array.from({ length: 10 }, (_, index) => item("C", index + 1));
    expect(Math.max(...loopRollNotes(block(many), 8).map((note) => note.chord))).toBe(7);
  });

  // V420-UI-3: a note held into the next chord runs across the gap between the cells.
  it("joins a note that stays into the next chord", () => {
    const held = [item("C", 1), item("C", 2), item("B7", 3)];
    const notes = loopRollNotes(block(held), 8);
    const first = notes.filter((note) => note.chord === 0);
    expect(first.length).toBeGreaterThan(0);
    expect(first.every((note) => note.tieRight)).toBe(true);
    expect(first.every((note) => note.tieLeft)).toBe(false);
    expect(notes.filter((note) => note.chord === 1).every((note) => note.tieLeft)).toBe(true);
    // The last chord (B7) shares no pitch with C, so nothing is joined there.
    expect(notes.filter((note) => note.chord === 2).every((note) => !note.tieLeft && !note.tieRight)).toBe(true);
  });

  it("does not join across a gap between the chords", () => {
    const spaced = [item("C", 1, 1, 2), item("C", 2, 1, 4)];
    const notes = loopRollNotes(block(spaced), 8);
    expect(notes.every((note) => !note.tieRight && !note.tieLeft)).toBe(true);
  });
});

describe("loopRollPosition (P23-09b Q5)", () => {
  const timeline = [item("C", 1, 1, 4), item("F", 2, 1, 2), item("G", 2, 3, 2)];

  it("follows the preview timing: chord and fraction through it", () => {
    expect(loopRollPosition(0, timeline, 8, 120)).toEqual({ chord: 0, fraction: 0 });
    expect(loopRollPosition(1_000, timeline, 8, 120)).toEqual({ chord: 0, fraction: 0.5 });
    expect(loopRollPosition(2_500, timeline, 8, 120)).toEqual({ chord: 1, fraction: 0.5 });
    expect(loopRollPosition(3_000, timeline, 8, 120)).toEqual({ chord: 2, fraction: 0 });
  });

  it("is undefined after the end, before the start and past the chords shown", () => {
    expect(loopRollPosition(4_000, timeline, 8, 120)).toBeUndefined();
    expect(loopRollPosition(-1, timeline, 8, 120)).toBeUndefined();
    expect(loopRollPosition(2_500, timeline, 1, 120)).toBeUndefined();
  });
});

describe("loopRollPosition through a gap (V431l)", () => {
  // C sounds bar 1 beats 1-2 (0..2), F starts bar 1 beat 4 (3): one beat of silence in between.
  // At 120 BPM one beat is 500 ms.
  const gapped = [item("Cmaj7", 1, 1, 2), item("Fmaj7", 1, 4, 2)];
  const at = (ms: number) => loopRollPosition(ms, gapped, 8, 120);

  it("keeps the line on the cell through the gap instead of hiding it", () => {
    expect(at(0)).toEqual({ chord: 0, fraction: 0 });
    // 500 ms = beat 1, halfway to the next head.
    expect(at(500)).toEqual({ chord: 0, fraction: 1 / 3 });
    // 1000 ms = beat 2, the chord's own end; the line is still on cell 0.
    expect(at(1_000)).toEqual({ chord: 0, fraction: 2 / 3 });
    // 1100 ms = beat 2.2, inside the gap.
    expect(at(1_100)).toEqual({ chord: 0, fraction: 0.7333333333333334 });
  });

  it("turns at the next head with fraction 0 and stops at the last chord's own end", () => {
    expect(at(1_500)).toEqual({ chord: 1, fraction: 0 });
    expect(at(2_000)).toEqual({ chord: 1, fraction: 0.5 });
    expect(at(2_500)).toBeUndefined();
  });
});

describe("loopRollPosition from a restarted chord (V431s D)", () => {
  // Four bars of 4/4; one chord per bar, each sounding one beat and then resting. At 60 BPM one beat is 1000 ms.
  const timeline = [item("Cmaj7", 1, 1, 1), item("Am7", 2, 1, 1), item("Fmaj7", 3, 1, 1), item("G7", 4, 1, 1)];

  it("counts the elapsed time from the chord the restart began at", () => {
    // The common BPM changed while chord 3 (index 2) sounded: the playback restarts at that chord's head.
    expect(loopRollPosition(0, timeline, 8, 60, 4, 2)).toEqual({ chord: 2, fraction: 0 });
    // 4000 ms = four beats = up to the next chord's head.
    expect(loopRollPosition(4_000, timeline, 8, 60, 4, 2)).toEqual({ chord: 3, fraction: 0 });
  });

  it("still starts at the first chord without a restart", () => {
    expect(loopRollPosition(0, timeline, 8, 60)).toEqual({ chord: 0, fraction: 0 });
  });
});
