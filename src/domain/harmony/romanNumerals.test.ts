import { describe, expect, it } from "vitest";
import { makeChordSymbol } from "../chords";
import { romanNumeralHint } from "./romanNumerals";

describe("romanNumeralHint", () => {
  it("maps common chords relative to a major key", () => {
    expect(romanNumeralHint(makeChordSymbol(0, "maj"), "C")).toMatchObject({ label: "I" });
    expect(romanNumeralHint(makeChordSymbol(2, "min"), "C")).toMatchObject({ label: "ii" });
    expect(romanNumeralHint(makeChordSymbol(7, "dom7"), "C")).toMatchObject({ label: "V7" });
    expect(romanNumeralHint(makeChordSymbol(8, "maj"), "C")).toMatchObject({ label: "bVI" });
  });

  it("includes bass information for a slash chord", () => {
    expect(romanNumeralHint(makeChordSymbol(9, "six", [], 1), "F#")).toMatchObject({
      label: "bIII",
      detail: "bass C#",
    });
  });

  it("does not infer a degree without a usable key", () => {
    expect(romanNumeralHint(makeChordSymbol(0, "maj"), undefined)).toBeUndefined();
  });

  it("V433 review #4: counts every semitone in a minor key (A minor)", () => {
    expect(romanNumeralHint(makeChordSymbol(9, "min"), "Am")).toMatchObject({ label: "i" });
    expect(romanNumeralHint(makeChordSymbol(2, "min"), "Am")).toMatchObject({ label: "iv" });
    expect(romanNumeralHint(makeChordSymbol(4, "dom7"), "Am")).toMatchObject({ label: "V7" });
    expect(romanNumeralHint(makeChordSymbol(5, "maj"), "Am")).toMatchObject({ label: "VI" });
    expect(romanNumeralHint(makeChordSymbol(7, "maj"), "Am")).toMatchObject({ label: "VII" });
    expect(romanNumeralHint(makeChordSymbol(0, "maj"), "Am")).toMatchObject({ label: "III" });
  });

  it("V433 review #37: reads CM as C major", () => {
    expect(romanNumeralHint(makeChordSymbol(9, "min"), "CM")).toMatchObject({ label: "vi" });
  });
});
