import { describe, expect, it } from "vitest";
import { makeChordSymbol } from "../chords";
import { beatsToTicks, progressionToMidiModel } from ".";

/**
 * V434-R1 H-26 / M-13: the SMF writer must not receive a tempo, meter or tick the format cannot carry.
 */
const event = {
  chord: makeChordSymbol(0, "maj"),
  startBeats: 0,
  durationBeats: 4,
  voicing: { midiNotes: [60, 64, 67], source: "generated" as const },
};
const input = (bpm: number, timeSignature = { numerator: 4, denominator: 4 }) => ({
  bpm,
  timeSignature,
  events: [event],
});

describe("V434-R1 H-26 the tempo and meter the file can carry", () => {
  it("refuses a tempo below 20 or above 999", () => {
    expect(() => progressionToMidiModel(input(3))).toThrow();
    expect(() => progressionToMidiModel(input(1_000))).toThrow();
    expect(() => progressionToMidiModel(input(120))).not.toThrow();
  });

  it("refuses a meter byte the denominator cannot express", () => {
    expect(() => progressionToMidiModel(input(120, { numerator: 4, denominator: 2 ** 32 + 1 }))).toThrow();
    expect(() => progressionToMidiModel(input(120, { numerator: 300, denominator: 4 }))).toThrow();
    expect(() => progressionToMidiModel(input(120, { numerator: 4, denominator: 128 }))).not.toThrow();
  });
});

describe("V434-R1 M-13 the tick range", () => {
  it("refuses a negative or over-28-bit position", () => {
    expect(() => beatsToTicks(-1)).toThrow();
    expect(() => beatsToTicks(0x0fffffff / 480)).not.toThrow();
    expect(() => beatsToTicks(0x0fffffff / 480 + 1)).toThrow();
    expect(() => beatsToTicks(Number.NaN)).toThrow();
  });
});
