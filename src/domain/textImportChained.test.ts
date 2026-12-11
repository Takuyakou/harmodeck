import { describe, expect, it } from "vitest";
import { parseTextBatchBlock, splitTextProgressionBlocks } from "./textBatch";

/**
 * V433 FIX6: the rechord spellings on a bar's second and later chords, and the spellings left after FIX5. They are
 * read in the batch layer, which retries a block the plain grammar refused — a block that read before keeps its own
 * reading (the golden guards that).
 */
function labelsOf(block: string): string[] {
  const split = splitTextProgressionBlocks(`${block}\n---\n| C |`);
  const entry = parseTextBatchBlock(split.blocks[0]!, { beat: "4/4" });
  expect(entry.state, `${block}: ${entry.message ?? ""}`).toBe("ready");
  return entry.parsed?.spans.map((span) => span.chord.label) ?? [];
}

describe("V433 FIX6 the second and later chords of a bar", () => {
  it.each([
    ["| GDφ |", ["G", "Dm7b5"]],
    ["| AmDm-5 |", ["Am", "Ddim"]],
    ["| E7+9E7-9 |", ["E7+9", "E7(b9)"]],
    ["| GBm7omit5 |", ["G", "Bm7(omit5)"]],
    ["| FmGmAbAm-5 |", ["Fm", "Gm", "Ab", "Adim"]],
  ])("reads %s", (block, labels) => {
    expect(labelsOf(block)).toEqual(labels);
  });

  it("keeps a block that read before exactly as it read", () => {
    const before = parseTextBatchBlock(splitTextProgressionBlocks("| Gadd13 | G7(9) |\n---\n| C |").blocks[0]!, { beat: "4/4" });
    expect(before.state).toBe("ready");
    expect(before.parsed?.spans.map((span) => span.chord.label)).toEqual(["Gadd13", "G7(9)"]);
  });
});

describe("V433 FIX6 the remaining spellings", () => {
  it.each([
    ["| C7b9add13 |", "C7b9(13)"],
    ["| C#m7-5(11) |", "C#m7b5(11)"],
    ["| AΔ9 |", "Amaj9"],
    ["| A△9 |", "Amaj9"],
    ["| C#7(+9) |", "C#7(#9)"],
    ["| Bbm7(+9) |", "Bbm7(#9)"],
    ["| C7(+5) |", "C7(#5)"],
    ["| Am7(+5) |", "Am7(#5)"],
  ])("reads %s as %s", (block, label) => {
    expect(labelsOf(block)).toEqual([label]);
  });

  it("still refuses what the grammar cannot hold, and says why", () => {
    for (const block of ["| FM7-5 |", "| CM7-5 |", "| GbM7-5 |", "| Am9(-5) |", "| Emdim |", "| G#dim-7 |"]) {
      const entry = parseTextBatchBlock(splitTextProgressionBlocks(`${block}\n---\n| C |`).blocks[0]!, { beat: "4/4" });
      expect(entry.state, block).toBe("error");
      expect(entry.message ?? "").toMatch(/コードとして読めません|まだ扱えません/);
    }
  });
});

describe("V433 FIX6 the leading = after a setting line", () => {
  it("reads a block whose first chord line follows a `# key` setting", () => {
    const text = "# key = Ab\n===A\n| C | G |";
    const entry = parseTextBatchBlock(splitTextProgressionBlocks(`${text}\n---\n| C |`).blocks[0]!, { beat: "4/4" });
    expect(entry.state).toBe("ready");
    expect(entry.block.text).toContain("___A");
  });
});
