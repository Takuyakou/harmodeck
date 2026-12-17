import { describe, expect, it } from "vitest";
import { emptyMaster } from "../../domain/master251/model";
import { DEFAULT_MASTER251_PREFS } from "../../domain/master251/loopPrefs";
import { targetForMasterRange, withMasterRangeProgress } from "../../domain/master251/register";
import { homeMasterResume } from "./homeMasterResume";

describe("R6 Home Master resume", () => {
  it("counts only learned keys for the chosen form and register and previews exact pitches without changing the file", () => {
    const at = "2026-12-12T00:00:00.000Z";
    const original = emptyMaster();
    original.cells["A:0"]!.learnedAt = at;
    const lower = emptyMaster();
    lower.cells["B:11"]!.learnedAt = at;
    lower.cells["B:5"]!.learnedAt = at;
    lower.cells["A:1"]!.learnedAt = at;
    const stored = withMasterRangeProgress(original, "octave-down", lower);
    const before = structuredClone(stored);
    const resume = homeMasterResume({
      kind: "master", id: "master251", key: 11, at,
      master: { tab: "grab", form: "B", range: "octave-down", routeId: "single" },
    }, stored, { ...DEFAULT_MASTER251_PREFS, bpm: 105 })!;
    expect(resume.learned).toBe(2);
    expect(resume.keyName).toBe("B");
    const preview = resume.makePreview("electric-piano");
    if (preview.type !== "timeline") throw Error("Expected a real timeline");
    expect(preview.timeline.map(c => [c.bar,c.beat,c.durationBeats])).toEqual([[1,1,2],[1,3,2],[2,1,4]]);
    expect(Object.values(preview.explicitMidiNotesByEventId ?? {})).toEqual(targetForMasterRange("B:11", "octave-down").chords.map(c => c.notes));
    expect(preview).toMatchObject({ bpm: 105, sound: "electric-piano" });
    expect(stored).toEqual(before);
  });

  it("does not invent a saved count or expose Master audition for another exercise", () => {
    const at = "2026-12-12T00:00:00.000Z";
    expect(homeMasterResume({ kind: "ear", id: "a", at }, undefined, DEFAULT_MASTER251_PREFS)).toBeUndefined();
    const resume = homeMasterResume({ kind: "master", id: "master251", at, master: { form: "A", kind: "learning" } }, undefined, DEFAULT_MASTER251_PREFS);
    expect(resume?.learned).toBe(0);
  });
});
