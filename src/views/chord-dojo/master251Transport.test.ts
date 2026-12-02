import { describe, expect, it } from "vitest";
import { master251DojoChords, master251ReferenceInput, MASTER251_BEATS_PER_KEY, MASTER251_CHORD_BEATS } from "./master251Transport";

const FOURTH = [0, 5, 10, 3, 8, 1, 6, 11, 4, 9, 2, 7];

describe("P29-01 the 2-5-1 transport plan", () => {
  it("makes 36 chords of 96 beats for the twelve-key route, each key ii/V/I = 2/2/4", () => {
    const chords = master251DojoChords("A", FOURTH, "original");
    expect(chords).toHaveLength(36);
    expect(chords.reduce((sum, chord) => sum + chord.beats, 0)).toBe(FOURTH.length * MASTER251_BEATS_PER_KEY);
    for (let key = 0; key < FOURTH.length; key += 1) {
      expect(chords.slice(key * 3, key * 3 + 3).map((chord) => chord.beats)).toEqual([...MASTER251_CHORD_BEATS]);
    }
    expect(chords.slice(0, 3).map((chord) => chord.chord.label)).toEqual(["Dm9", "G13", "Cmaj13"]);
    // A one-octave-lower cell keeps the same names and moves only the notes.
    expect(chords[0]!.notes[0]! - master251DojoChords("A", FOURTH, "octave-down")[0]!.notes[0]!).toBe(12);
  });

  it("builds every cell of every form and range from the canonical answer", () => {
    for (const form of ["A", "B", "C", "D"] as const) {
      for (const range of ["original", "octave-down"] as const) {
        const chords = master251DojoChords(form, FOURTH, range);
        expect(chords).toHaveLength(36);
        expect(chords.every((chord) => chord.notes.length > 0 && chord.chord.root >= 0)).toBe(true);
      }
    }
  });

  it("maps the two sound switches to the four reference parts", () => {
    expect(master251ReferenceInput(true, false)).toEqual({ referenceSoundEnabled: true, referencePart: "bass" });
    expect(master251ReferenceInput(false, true)).toEqual({ referenceSoundEnabled: true, referencePart: "upper" });
    expect(master251ReferenceInput(true, true)).toEqual({ referenceSoundEnabled: true, referencePart: "all" });
    expect(master251ReferenceInput(false, false)).toEqual({ referenceSoundEnabled: false, referencePart: "all" });
  });
});
