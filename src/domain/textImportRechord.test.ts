import { describe, expect, it } from "vitest";
import { parseExtendedTextProgression } from "./extendedTextProgression";
import { parseTextBatchBlocks, splitTextProgressionBlocks } from "./textBatch";
import { parseUnifiedText } from "./textUnified";

/**
 * V433 FIX5: the rechord spellings the intake now reads, each mapped onto a shape that was already readable.
 * The golden test (`textImportGolden.test.ts`) guards the other side: every input read before still reads the same.
 */

function labelsOf(input: string): string[] {
  const parsed = parseUnifiedText(`| ${input} |`, { beat: "4/4" });
  expect(parsed.state, `${input}: ${parsed.diagnostics.map((issue) => issue.message).join(" / ")}`).toBe("VALID");
  return parsed.spans.map((span) => span.chord.label);
}

describe("V433 FIX5 §1 the chord spellings", () => {
  it.each([
    ["Gφ", "Gm7b5"],
    ["C#φ/D#", "C#m7b5/D#"],
    ["B♭Φ", "Bbm7b5"],
    ["Gø", "Gm7b5"],
    ["Am-5", "Adim"],
    ["Am♭5", "Adim"],
    ["Amb5", "Adim"],
    ["Am(-5)", "Adim"],
    ["Am(b5)", "Adim"],
    ["Bm7(-5)", "Bm7b5"],
    ["Bm7(b5)", "Bm7(b5)"],
    ["F7-5", "F7-5"],
    ["C#7-9", "C#7(b9)"],
    ["C#7-13", "C#7(b13)"],
    ["F#M9+11", "F#M9(#11)"],
    ["C7aug5", "C7(#5)"],
    ["CMa7", "Cmaj7"],
    ["Cmaj7add9", "CM9"],
    ["Cm7add9", "Cm9"],
    ["Csus2add9", "Csus2"],
    ["Cadd2", "Cadd9"],
    ["Csus47", "C7sus4"],
    ["Comit3/E", "C(omit3)/E"],
    ["Bm7omit5", "Bm7(omit5)"],
    ["G#m7omit5(11)", "G#m7(omit5,11)"],
    ["G7(b9)(13)", "G7(b9,13)"],
    ["Gm7(9)(11)", "Gm7(9,11)"],
    ["D7+5-9", "D7(#5,b9)"],
    ["C#7-9-13", "C#7(b9,b13)"],
  ])("reads %s as %s", (input, label) => {
    expect(labelsOf(input)).toEqual([label]);
  });

  it("keeps what the grammar still cannot hold as an error, with the not-yet sentence", () => {
    for (const input of ["B-5", "C(-5)", "Bomit1", "B7(b11)", "Csus4add9", "B7+5-9-13", "FM7-5", "Fmaj7-5"]) {
      const parsed = parseUnifiedText(`| ${input} |`, { beat: "4/4" });
      expect(parsed.state, input).toBe("INVALID");
      expect(parsed.diagnostics.every((issue) => issue.severity === "ERROR")).toBe(true);
    }
  });
});

describe("V433 FIX5 §2 bars of 5 to 16 equal parts", () => {
  it.each([5, 7, 9, 10, 11, 13, 14, 16])("reads a bar of %i parts and keeps the bar's length", (parts) => {
    const tokens = ["C", "Dm", "Em", "F", "G", "Am", "Bdim", "C", "Dm", "Em", "F", "G", "Am", "Bdim", "C", "Dm"].slice(0, parts);
    const parsed = parseExtendedTextProgression(`| ${tokens.join(" ")} |`);
    expect(parsed.state).toBe("VALID");
    const slots = parsed.slots;
    expect(slots).toHaveLength(parts);
    const total = slots.reduce((sum, slot) => sum + slot.durationTicks, 0);
    expect(total).toBe(3_840);
    const ticks = slots.map((slot) => slot.durationTicks);
    expect(Math.max(...ticks) - Math.min(...ticks)).toBeLessThanOrEqual(1);
  });

  it("keeps the front-weighted four-beat rule for three parts", () => {
    const parsed = parseExtendedTextProgression("| C Dm Em |");
    expect(parsed.slots.map((slot) => slot.durationTicks)).toEqual([1_920, 960, 960]);
  });
});

describe("V433 FIX5 §6 full-width marks", () => {
  it("reads ＝ ％ ＿ （ ） ＋ － − as their half-width marks", () => {
    expect(labelsOf("Ｃ（ｏｍｉｔ５）")).toEqual(["C(omit5)"]);
    expect(labelsOf("Ｃ＋")).toEqual(["C+"]);
    expect(labelsOf("Ｃ－７")).toEqual(["Cm7"]);
  });
});

describe("V433 FIX5 §4 a block's leading = and %", () => {
  it("reads a first bar that opens with a hold or a repeat", () => {
    const input = "===A\n| C | G |\n---\n| % C | F |";
    const entries = parseTextBatchBlocks(splitTextProgressionBlocks(input).blocks, { beat: "4/4" });
    expect(entries.map((entry) => entry.state)).toEqual(["ready", "ready"]);
    expect(entries[0]!.block.text.startsWith("___A")).toBe(true);
    expect(entries[1]!.block.text).toContain("_ C");
  });

  it("does not touch a hold after a rest (C _ = stays the grammar's error)", () => {
    const input = "| C _ = |\n---\n| C |";
    const entries = parseTextBatchBlocks(splitTextProgressionBlocks(input).blocks, { beat: "4/4" });
    expect(entries[0]!.state).toBe("error");
  });

  it("reads a rechord heading's # note without a chord error", () => {
    const input = "## No.1 2020/01/01: song\n\n```\n# VIsus4 => VI で終了\n| C | G |\n```\n\n## No.2 2020/01/02: other\n\n```\n| Dm | G |\n```\n";
    const split = splitTextProgressionBlocks(input);
    expect(split.hasMarkdown).toBe(true);
    const entries = parseTextBatchBlocks(split.blocks, { beat: "4/4" });
    expect(entries[0]!.state).toBe("ready");
  });
});
