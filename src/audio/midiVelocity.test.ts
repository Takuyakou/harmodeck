import { describe, expect, it } from "vitest";
import { midiVelocityGain } from "./midiVelocity";

describe("midiVelocityGain", () => {
  it("keeps a normal strike at the old 0.68 and the ends where the instruction puts them", () => {
    expect(midiVelocityGain(80)).toBeCloseTo(0.68, 2);
    expect(midiVelocityGain(127)).toBe(1);
    expect(midiVelocityGain(1)).toBe(0.08);
  });

  it("follows (v / 127) ^ 0.83 between them", () => {
    expect(midiVelocityGain(64)).toBeCloseTo(0.566, 3);
    expect(midiVelocityGain(100)).toBeCloseTo(0.820, 3);
  });

  it("holds the ends for values outside 1..127 and for a non-finite one", () => {
    expect(midiVelocityGain(0)).toBe(0.08);
    expect(midiVelocityGain(500)).toBe(1);
    expect(midiVelocityGain(Number.NaN)).toBe(0.08);
  });
});
