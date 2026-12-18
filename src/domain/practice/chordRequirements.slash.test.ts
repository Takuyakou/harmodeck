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

describe("V5.0.1 review D4-H01 written omissions", () => {
  it("never requires a tone the chord writes as omitted, so the chord can be played", () => {
    for (const label of ["C(omit3)", "C7(omit3)", "Cm7b5(omit5)", "Cdim(omit5)", "Caug(omit5)", "Cdim7(omit5)"]) {
      for (const leniency of ["easy", "normal", "strict"] as const) {
        const requirement = buildPracticeChordRequirements(chord(label), leniency);
        for (const pitchClass of requirement.requiredPitchClasses) {
          expect(requirement.allowedPitchClasses, `${label} ${leniency}`).toContain(pitchClass);
        }
      }
    }
    expect(buildPracticeChordRequirements(chord("C(omit3)"), "normal").requiredPitchClasses).not.toContain(4);
  });
});
