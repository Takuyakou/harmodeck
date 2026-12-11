import { describe, expect, it } from "vitest";
import { makeChordSymbol } from "../chords";
import type { SavedProgressionBlock } from "../types";
import { degreeOf, degreeSequence, matchProgression, normalizeQuery } from "./degrees";

function block(key: string, roots: number[], qualities: Array<Parameters<typeof makeChordSymbol>[1]>): SavedProgressionBlock {
  return {
    id: "block", summaryText: "Turnaround", detectedKey: key, tags: ["warm"], capturedAt: "2026-01-01T00:00:00.000Z", analyzerVersion: "test",
    chords: roots.map((root, index) => ({ bar: index + 1, beat: 1, durationBeats: 4, chord: makeChordSymbol(root, qualities[index]), confidence: 1, alternatives: [], warnings: [] })),
  };
}

describe("degrees", () => {
  it("formats major, minor, borrowed flat-seven, and slash degrees", () => {
    expect(degreeOf(makeChordSymbol(5, "maj7"), "C")?.label).toBe("IVmaj7");
    expect(degreeOf(makeChordSymbol(9, "min7"), "C")?.label).toBe("vi7");
    expect(degreeOf(makeChordSymbol(10, "dom9"), "C")?.label).toBe("♭VII9");
    expect(degreeOf(makeChordSymbol(7, "dom7", [], 11), "C")?.label).toBe("V7/3rd");
    expect(degreeOf(makeChordSymbol(9, "min"), "Am")?.label).toBe("i");
  });

  it("searches number sequences across transposed progressions", () => {
    const c = block("C", [5, 7, 4, 9], ["maj", "dom7", "min", "min"]);
    const d = block("D", [7, 9, 6, 11], ["maj", "dom7", "min", "min"]);
    const query = normalizeQuery("4-5-3-6");
    expect(query.kind).toBe("degree");
    expect(matchProgression(c, query)).toBe(true);
    expect(matchProgression(d, query)).toBe(true);
    expect(degreeSequence(c)).toEqual(["IV", "V7", "iii", "vi"]);
  });

  it("matches roman queries as a partial sequence and real chord labels directly", () => {
    const value = block("C", [0, 5, 7, 4, 9], ["maj", "maj7", "dom7", "min", "min"]);
    const roman = normalizeQuery("IV-V-iii-vi");
    const chord = normalizeQuery("Fmaj7");
    expect(matchProgression(value, roman)).toBe(true);
    expect(matchProgression(value, chord)).toBe(true);
  });
});

describe("V433 review #25 and #37", () => {
  it("reads ii7 as a minor seventh on degree 2, and V7 as a dominant", async () => {
    const { normalizeQuery } = await import("./degrees");
    expect(normalizeQuery("ii7 V7 I")).toEqual({ kind: "degree", terms: [
      { degree: 2, quality: "min7" }, { degree: 5, quality: "dom7" }, { degree: 1, quality: "major" },
    ] });
  });

  it("keeps words that only start like a numeral as text", async () => {
    const { normalizeQuery } = await import("./degrees");
    for (const word of ["in", "is", "it", "vim", "iv-ish"]) expect(normalizeQuery(word).kind).not.toBe("degree");
  });

  it("finds ii7 V7 I in a saved progression", async () => {
    const { matchProgression, normalizeQuery } = await import("./degrees");
    const { makeChordSymbol } = await import("../chords");
    const block = { detectedKey: "C", chords: [makeChordSymbol(2, "min7"), makeChordSymbol(7, "dom7"), makeChordSymbol(0, "maj7")]
      .map((chord, index) => ({ bar: index + 1, beat: 1, durationBeats: 4, chord, confidence: 1, alternatives: [], warnings: [] })) };
    expect(matchProgression(block as never, normalizeQuery("ii7 V7 I"))).toBe(true);
  });

  it("isDiatonicRoot: A minor's F, C, G and the raised G# are in the key; Bb is not", async () => {
    const { isDiatonicRoot } = await import("./degrees");
    const { makeChordSymbol } = await import("../chords");
    for (const root of [9, 11, 0, 2, 4, 5, 7, 8]) expect(isDiatonicRoot(makeChordSymbol(root, "maj"), "Am")).toBe(true);
    expect(isDiatonicRoot(makeChordSymbol(10, "maj"), "Am")).toBe(false);
    expect(isDiatonicRoot(makeChordSymbol(8, "maj"), "C")).toBe(false);
    expect(isDiatonicRoot(makeChordSymbol(0, "maj"), undefined)).toBeUndefined();
  });

  it("reads the key CM as C major and Cb as B", async () => {
    const { degreeOf } = await import("./degrees");
    const { makeChordSymbol } = await import("../chords");
    expect(degreeOf(makeChordSymbol(9, "min"), "CM")?.label).toBe("vi");
    expect(degreeOf(makeChordSymbol(11, "maj"), "Cb")?.label).toBe("I");
  });
});
