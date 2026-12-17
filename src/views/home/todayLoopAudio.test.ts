import { describe, expect, it } from "vitest";
import type { ChordTimelineItem, SavedProgressionBlock } from "../../domain/types";
import { buildProgressionMidi } from "../../domain/midiExport";
import { normalizedChordKey } from "../../domain/voicing";
import { todayLoopRequest } from "./todayLoopAudio";
import { transposeTodayLoop } from "./todayLoopTransposition";

const slash = { root: 0, quality: "maj7" as const, tensions: [], bass: 7, label: "Cmaj7/G" };
function event(id: string, bar: number, beat: number, durationBeats: number, midiNotes: number[]): ChordTimelineItem {
  return {
    eventId: id, bar, beat, durationBeats, chord: slash, confidence: 1, alternatives: [], warnings: [],
    voicingMemory: { playbackChoice: "CUSTOM", practiceVoicingOverride: {
      schemaVersion: 1, source: "manual", representation: "simultaneous-voicing", midiNotes,
      capturedForChordKey: normalizedChordKey(slash),
    } },
  };
}
const block: SavedProgressionBlock = {
  id: "synthetic", summaryText: "home test", capturedAt: "2026-12-14T00:00:00Z", analyzerVersion: "test",
  tags: [], timeSignature: "3/4", bpm: 94, detectedKey: "C major",
  chords: [event("a", 3, 2, 2.5, [43, 60, 64, 67, 71]), event("b", 4, 2, 1, [55, 60, 64, 67, 71])],
};

function notes(value: SavedProgressionBlock, offset = 0) {
  const plan = todayLoopRequest(value, 80, "electric-piano", offset);
  expect(plan).toMatchObject({ type: "notes", dynamicTempo: true, bpm: 80 });
  if (plan.type !== "notes") throw new Error("Expected note request");
  return plan.notes;
}

describe("R6 Home audition and temporary transposition", () => {
  it("keeps 3/4 timing, saved slash voicings and the exact fraction when it resumes", () => {
    expect(notes(block).filter(note => note.pitch === 60)).toMatchObject([
      { startBeat: 0, durationBeats: 2.5 },
      { startBeat: 3, durationBeats: 1 },
    ]);
    expect(notes(block, 1.25).filter(note => note.pitch === 60)).toMatchObject([
      { startBeat: 0, durationBeats: 1.25 }, { startBeat: 1.75, durationBeats: 1 },
    ]);
    expect(notes(block, 3)).toHaveLength(5);
    expect(notes(block, 4)).toHaveLength(0);
  });

  it("defers an overlapping release until both occurrences of a pitch end", () => {
    const overlapping = { ...block, chords: [
      event("a", 3, 2, 4, [43, 60, 64, 67, 71]), event("b", 4, 2, 2, [55, 60, 64, 67, 71]),
    ] };
    expect(notes(overlapping).filter(note => note.pitch === 60)).toMatchObject([{ startBeat: 0, durationBeats: 5 }]);
  });

  it("moves slash bass, voicings and exported pitches together without writing the original", () => {
    const before = JSON.stringify(block);
    const view = transposeTodayLoop(block, 0, 2, "major");
    if (!view) throw new Error("ordinary transposition must be available");
    expect(view.detectedKey).toBe("D major");
    expect(view.chords[0]?.chord).toMatchObject({ root: 2, bass: 9, label: "Dmaj7/A" });
    expect(notes(view).filter(note => note.startBeat === 0).map(note => note.pitch)).toEqual([45, 62, 66, 69, 73]);
    expect(buildProgressionMidi(view).events[0]?.midiNotes).toEqual([45, 62, 66, 69, 73]);
    expect(buildProgressionMidi(view).bpm).toBe(94);
    expect(JSON.stringify(block)).toBe(before);
    expect(transposeTodayLoop(block, 0, 0, "major")).toBe(block);
  });
});
