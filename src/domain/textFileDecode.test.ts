import { describe, expect, it } from "vitest";
import { TEXT_BATCH_LIMITS } from "./textBatch";
import { EXTENDED_TEXT_LIMITS } from "./extendedTextBudgets";
import { splitTextProgressionBlocks } from "./textBatch";
import { textInputLimitOf } from "./textFileDecode";

/**
 * V434-R1 M-16: a Markdown batch has no `---` separator, but it is still a batch. Its 1 MiB limit must be used
 * before 65,536 characters, or a normal long Markdown file is refused on drop.
 */
describe("V434-R1 M-16 the Markdown batch's input limit", () => {
  it("gives a Markdown batch the 1 MiB limit", () => {
    const markdown = `## 前半\n\`\`\`\n${"| C | G |\n".repeat(1)}\`\`\`\n## 後半\n\`\`\`\n| F | C |\n\`\`\``;
    expect(splitTextProgressionBlocks(markdown).hasMarkdown).toBe(true);
    expect(textInputLimitOf(markdown)).toBe(TEXT_BATCH_LIMITS.maxInputLength);
  });

  it("keeps the single intake's limit for a plain chart", () => {
    expect(textInputLimitOf("| C | G |\n| F | C |")).toBe(EXTENDED_TEXT_LIMITS.maxInputCodeUnits);
  });
});
