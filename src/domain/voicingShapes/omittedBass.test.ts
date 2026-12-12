import { describe, expect, it } from "vitest";
import { parseExtendedTextChordLabel } from "../extendedTextProgression";
import { chordMatchSets, notesMatchChord } from ".";

/**
 * V434-R1 H-35: `C(omit3)/E` omits E as a chord tone but still asks for E in the bass; the omission must not
 * delete the bass from the allowed set.
 */
describe("V434-R1 H-35 a slash bass that is also omitted", () => {
  it("still matches when the bass is the omitted note", () => {
    const chord = parseExtendedTextChordLabel("C(omit3)/E")!;
    const sets = chordMatchSets(chord);
    expect(sets.bass).toBe(4);
    expect(notesMatchChord(sets, [64, 67, 72])).toBe(true);
  });
});
