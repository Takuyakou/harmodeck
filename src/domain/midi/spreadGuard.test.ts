import { describe, expect, it } from "vitest";
import { normaliseEvidence } from "./blockQuality";

/**
 * V434-R1 H-24 (deny patch): `Math.min(...scores)` throws around 100k arguments, while one MIDI intake can
 * carry 250k notes. The normaliser must work on the whole intake.
 */
describe("V434-R1 H-24 evidence normalisation at the intake size", () => {
  it("normalises 200,000 scores without a spread overflow", () => {
    const scores = Array.from({ length: 200_000 }, (_, index) => index % 100);
    const normalise = normaliseEvidence(scores);
    expect(normalise(0)).toBe(0);
    expect(normalise(99)).toBe(1);
  });
});
