import { describe, expect, it } from "vitest";
import { labelFromSymbol, makeChordSymbol, parseChordLabel, parseTextChordLabel } from "./chords";
import { voiceChordForPreview } from "./chordVoicing";

describe("chord symbols", () => {
  it("builds a display label from structured chord data", () => {
    expect(labelFromSymbol(makeChordSymbol(0, "min7", [], 7))).toBe("Cm7/G");
  });

  it("parses common chord labels into pitch-class based symbols", () => {
    expect(parseChordLabel("F#m7b5")).toMatchObject({
      root: 6,
      quality: "min7b5",
      tensions: [],
      label: "F#m7b5",
    });
  });

  it("returns null for labels outside the supported vocabulary", () => {
    expect(parseChordLabel("Hmaj7")).toBeNull();
  });

  it("parses extended qualities before separating explicit tensions", () => {
    expect(parseChordLabel("Cmaj9")).toMatchObject({ quality: "maj9", tensions: [] });
    expect(parseChordLabel("C7b9")).toMatchObject({ quality: "dom7", tensions: ["b9"] });
  });

  it("keeps lowercase minor seventh and ninth labels distinct from major labels", () => {
    expect(parseChordLabel("Dm7")).toMatchObject({ quality: "min7", label: "Dm7" });
    expect(parseChordLabel("Dm9")).toMatchObject({ quality: "min9", label: "Dm9" });
    expect(parseChordLabel("DM7")).toMatchObject({ quality: "maj7", label: "Dmaj7" });
    expect(parseChordLabel("DM9")).toMatchObject({ quality: "maj9", label: "Dmaj9" });
  });

  it("accepts case-insensitive long major suffixes without treating short lowercase m as major", () => {
    expect(parseChordLabel("DMAJ7")).toMatchObject({ quality: "maj7", label: "Dmaj7" });
    expect(parseChordLabel("DMaj7")).toMatchObject({ quality: "maj7", label: "Dmaj7" });
    expect(parseChordLabel("DMAJ9")).toMatchObject({ quality: "maj9", label: "Dmaj9" });
    expect(parseChordLabel("DMaj9")).toMatchObject({ quality: "maj9", label: "Dmaj9" });
    expect(parseChordLabel("Dm7")).toMatchObject({ quality: "min7" });
    expect(parseChordLabel("Dm9")).toMatchObject({ quality: "min9" });
  });
});
describe("V420-REL 1-8: add9 / add11 / add13 in the text path", () => {
  it("reads the added tension without folding it into the quality", () => {
    expect(parseTextChordLabel("Gm7(add11)")).toMatchObject({ quality: "min7", tensions: ["11"], label: "Gm7(add11)" });
    expect(parseTextChordLabel("Gm(add11)")).toMatchObject({ quality: "min", tensions: ["11"], label: "Gm(add11)" });
    expect(parseTextChordLabel("Gmadd11")).toMatchObject({ quality: "min", tensions: ["11"], label: "Gmadd11" });
    expect(parseTextChordLabel("Cadd11")).toMatchObject({ quality: "maj", tensions: ["11"], label: "Cadd11" });
    expect(parseTextChordLabel("Cmaj7(add9)")).toMatchObject({ quality: "maj7", tensions: ["9"], label: "Cmaj7(add9)" });
    expect(parseTextChordLabel("C7(add13)")).toMatchObject({ quality: "dom7", tensions: ["13"], label: "C7(add13)" });
    expect(parseTextChordLabel("Cmaj7(add13)")).toMatchObject({ quality: "maj7", tensions: ["13"] });
  });

  it("keeps the ordinary parenthesis folding and the qualities that already existed", () => {
    expect(parseTextChordLabel("Gm7(11)")).toMatchObject({ quality: "min11", label: "Gm11" });
    expect(parseTextChordLabel("Cadd9")).toMatchObject({ quality: "add9" });
    expect(parseTextChordLabel("Cadd13")).toMatchObject({ quality: "add13" });
    // A mixed parenthesis: the added 11 is kept, the plain 13 is folded as before.
    expect(parseTextChordLabel("Gm7(add11, 13)")).toMatchObject({ quality: "min7", tensions: ["11", "13"] });
  });

  it("still refuses an added tension it cannot read", () => {
    expect(parseTextChordLabel("Gm7(add12)")).toBeNull();
  });

  it("leaves the legacy (MIDI) parser exactly as it was", () => {
    expect(parseChordLabel("Gm7(add11)")).toBeNull();
    expect(parseChordLabel("Cadd11")).toBeNull();
    expect(parseChordLabel("Cmaj7(add9)")).toBeNull();
    expect(parseChordLabel("C7(add13)")).toBeNull();
  });

  it("never sounds the 9th of Gm7(add11) (the 11 is not a 9)", () => {
    const chord = parseTextChordLabel("Gm7(add11)")!;
    const pitchClasses = new Set(voiceChordForPreview(chord).notes.map((note) => ((note % 12) + 12) % 12));
    expect(pitchClasses.has(9)).toBe(false);
    // G・Bb・D・F and the added C (11); the 9 (A) is never there.
    expect([...pitchClasses].sort((left, right) => left - right)).toEqual([0, 2, 5, 7, 10]);
  });
});