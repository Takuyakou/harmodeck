import { describe, expect, it } from "vitest";
import { parseTextBatchBlocks, removeTextBatchBlocks, splitTextProgressionBlocks, parseTextBatchBlock } from "./textBatch";

/**
 * V434-R1 H-29: saving one block of a Markdown batch must leave the other sections as they were written
 * (their headings and fences) and must not add `---` lines.
 */
const MARKDOWN = [
  "## 曲A",
  "",
  "```",
  "| C | G |",
  "```",
  "",
  "## 曲B",
  "",
  "```",
  "| Am | F |",
  "```",
  "",
  "## 曲C",
  "",
  "```",
  "| Dm | G |",
  "```",
].join("\n");

describe("V434-R1 H-29 removing one Markdown block", () => {
  it("removes the whole section, keeps the others and adds no ---", () => {
    const blocks = splitTextProgressionBlocks(MARKDOWN).blocks;
    expect(blocks).toHaveLength(3);
    const rest = removeTextBatchBlocks(MARKDOWN, [blocks[1]!]);
    expect(rest).not.toContain("---");
    expect(rest).not.toContain("曲B");
    expect(parseTextBatchBlocks(splitTextProgressionBlocks(rest).blocks, { beat: "4/4" })).toHaveLength(2);
    const entries = splitTextProgressionBlocks(rest).blocks.map((block) => parseTextBatchBlock(block, { beat: "4/4" }));
    expect(entries.map((entry) => entry.ownName)).toEqual(["曲A", "曲C"]);
  });
});
