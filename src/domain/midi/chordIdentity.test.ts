import { describe, expect, it } from "vitest";
import { chordSymbolsEqual } from "./correctionCost";
import { cloneChord } from "./manualDraft";

/**
 * V434-R1 M-18 (deny patch): the MIDI-side copies of the chord identity and copy must match the shared rule —
 * omissions/altered change the chord, and a copy owns its omissions array.
 */
const base = { root: 0, quality: "maj" as const, tensions: [], label: "C" };

describe("V434-R1 M-18 the MIDI chord identity", () => {
  it("sees an omission as a different chord", () => {
    expect(chordSymbolsEqual(base, { ...base, omissions: ["3"], label: "C(omit3)" })).toBe(false);
  });

  it("sees the written altered flag as a different chord", () => {
    expect(chordSymbolsEqual({ ...base, root: 7, quality: "dom7", label: "G7" }, {
      ...base, root: 7, quality: "dom7", altered: true, label: "G7alt",
    })).toBe(false);
  });

  it("treats a different omission order as the same chord", () => {
    expect(chordSymbolsEqual({ ...base, omissions: ["3", "5"] }, { ...base, omissions: ["5", "3"] })).toBe(true);
  });


  it("gives the MIDI copy its own omissions array", () => {
    const original = { ...base, omissions: ["3"] as ("3" | "5")[] };
    const copy = cloneChord(original);
    expect(copy.omissions).toEqual(["3"]);
    expect(copy.omissions).not.toBe(original.omissions);
  });
});
