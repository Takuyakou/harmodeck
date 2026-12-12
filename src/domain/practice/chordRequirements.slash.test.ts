import { describe, expect, it } from "vitest";
import { parseExtendedTextChordLabel } from "../extendedTextProgression";
import { buildPracticeChordRequirements } from "./chordRequirements";

const chord = (label: string) => {
  const parsed = parseExtendedTextChordLabel(label);
  if (!parsed) throw new Error(`cannot parse ${label}`);
  return parsed;
};

/**
 * V434-R1 H-36: a slash bass outside the chord tones belongs to the answer, and the four qualities with a
 * missing required tone must not pass on a bare triad.
 */
describe("V434-R1 H-36 practice chord requirements", () => {
  it("makes an outside slash bass required in strict and optional otherwise", () => {
    const strict = buildPracticeChordRequirements(chord("F/G"), "strict");
    expect(strict.allowedPitchClasses).toContain(7);
    expect(strict.requiredPitchClasses).toContain(7);
    const normal = buildPracticeChordRequirements(chord("F/G"), "normal");
    expect(normal.allowedPitchClasses).toContain(7);
    expect(normal.optionalPitchClasses).toContain(7);
    expect(normal.requiredPitchClasses).not.toContain(7);
  });

  it("requires the interval each of the four qualities is named for", () => {
    const required = (label: string) => buildPracticeChordRequirements(chord(label), "normal").requiredPitchClasses;
    expect(required("CmMaj7")).toContain(11);
    expect(required("G11")).toEqual(expect.arrayContaining([5, 0]));
    expect(required("Cadd13")).toContain(9);
    expect(required("C5")).toEqual(expect.arrayContaining([0, 7]));
  });
});
