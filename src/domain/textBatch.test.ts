import { describe, expect, it } from "vitest";
import { EXTENDED_TEXT_LIMITS } from "./extendedTextBudgets";
import {
  parseTextBatchBlock,
  parseTextBatchBlocks,
  readMarkdownHeading,
  readTextBatchSettings,
  removeTextBatchBlocks,
  splitStackedSettings,
  splitTextProgressionBlocks,
  stripBatchCommentLines,
  textBatchSaveDraft,
  textFromDroppedFile,
  TEXT_BATCH_LIMIT_MESSAGE,
  TEXT_BATCH_LIMITS,
} from "./textBatch";
import { decodeTextFile, joinDroppedTextFiles, orderDroppedTextFiles, textAfterDrop } from "./textFileDecode";
import { parseUnifiedText, unifiedDiagnosticMessage } from "./textUnified";
import { normalizeTextScore } from "./textNormalize";

/** V433 U20: the separator line has no meaning in today's reading, so `---` could be the switch. */
describe("V433 U20 the separator", () => {
  it("has no meaning in today's reading (a skipped line, no bar, not a heading or a setting)", () => {
    const parsed = parseUnifiedText("---");
    expect(parsed.canConvert).toBe(false);
    expect(parsed.bars).toHaveLength(0);
    expect(parsed.spans).toHaveLength(0);
    const normalized = normalizeTextScore("---");
    expect(normalized.lines[0]?.kind).toBe("skipped");
    expect(normalized.lines[0]?.kind).not.toBe("heading");
    expect(normalized.lines[0]?.kind).not.toBe("setting");
    expect(normalized.headings).toHaveLength(0);
  });

  it("turns the input into a batch only when a --- line is there", () => {
    expect(splitTextProgressionBlocks("| C | G |").hasSeparator).toBe(false);
    expect(splitTextProgressionBlocks("| C | G |\n---\n| Am | F |").hasSeparator).toBe(true);
  });
});

describe("V433 U20 splitting", () => {
  const example = [
    "# 夜の 2-5-1",
    "Key: C  BPM: 92",
    "| Dm9 | G13 | Cmaj9 | Cmaj9 |",
    "---",
    "# 切ないやつ",
    "Key: Am",
    "| Fmaj7 | E7 | Am9 | C7 |",
    "---",
    "| C | Am | F | G |",
  ].join("\n");

  it("splits the design's example into three blocks with their names", () => {
    const split = splitTextProgressionBlocks(example);
    expect(split.blocks).toHaveLength(3);
    expect(split.blocks.map((block) => block.name)).toEqual(["夜の 2-5-1", "切ないやつ", undefined]);
    expect(split.blocks.map((block) => block.startLine)).toEqual([1, 5, 9]);
    // V433 FIX4: the name line is the block's name, but `#` lines are no longer handed to the one grammar.
    expect(split.blocks[0]!.text).toBe("Key: C\nBPM: 92\n| Dm9 | G13 | Cmaj9 | Cmaj9 |");
    // The block's characters in the whole input select exactly that block.
    expect(example.slice(split.blocks[1]!.start, split.blocks[1]!.end)).toBe("# 切ないやつ\nKey: Am\n| Fmaj7 | E7 | Am9 | C7 |");
  });

  it("counts no empty block and ignores the blank lines around a separator", () => {
    const split = splitTextProgressionBlocks("| C |\n\n---\n  \n---\n\n| G |\n");
    expect(split.blocks).toHaveLength(2);
    expect(split.emptyCount).toBe(1);
    expect(split.blocks.map((block) => block.text)).toEqual(["| C |", "| G |"]);
  });

  it("stops the whole read at 1,000 blocks", () => {
    const many = Array.from({ length: TEXT_BATCH_LIMITS.maxBlocks + 1 }, (_value, index) => `| C${index % 12} |`).join("\n---\n");
    expect(splitTextProgressionBlocks(many).tooManyBlocks).toBe(true);
    const exact = Array.from({ length: TEXT_BATCH_LIMITS.maxBlocks }, (_value, index) => `| C${index % 12} |`).join("\n---\n");
    expect(splitTextProgressionBlocks(exact).tooManyBlocks).toBe(false);
  });

  it("stops the whole read above 1 MiB", () => {
    const long = `${"| C |\n".repeat(1)}${"x".repeat(TEXT_BATCH_LIMITS.maxInputLength)}\n---\n| G |`;
    expect(splitTextProgressionBlocks(long).tooLong).toBe(true);
  });

  it("keeps a single intake single (no separator, one block, not a batch)", () => {
    const split = splitTextProgressionBlocks("# Key: C major\n| C | G |");
    expect(split.hasSeparator).toBe(false);
    expect(split.blocks).toHaveLength(1);
  });
});

describe("V433 U20 settings and names", () => {
  it("splits the settings stacked on one line", () => {
    expect(splitStackedSettings("Key: C  BPM: 92")).toEqual(["Key: C", "BPM: 92"]);
    expect(splitStackedSettings("Key: C / BPM: 92")).toEqual(["Key: C", "BPM: 92"]);
    expect(splitStackedSettings("キー：C　テンポ：92")).toEqual(["キー：C", "テンポ：92"]);
    expect(splitStackedSettings("| Key: C |")).toEqual(["| Key: C |"]);
    expect(splitStackedSettings("Time Signature: 4/4")).toEqual(["Time Signature: 4/4"]);
  });

  it("reads the block's own key and BPM, and a `#Key = Dm` line is not a name", () => {
    const split = splitTextProgressionBlocks("#Key = Dm\n# BPM: 92\n| Dm7 | G7 |");
    expect(split.blocks[0]!.name).toBeUndefined();
    expect(readTextBatchSettings(split.blocks[0]!).settings).toEqual({ key: "D minor", bpm: 92 });
    const entry = parseTextBatchBlock(split.blocks[0]!, { beat: "4/4" });
    expect(entry.state).toBe("ready");
    expect(entry.key).toBe("D minor");
    expect(entry.keyFromScreen).toBe(false);
    expect(entry.bpm).toBe(92);
    expect(entry.bpmFromScreen).toBe(false);
    expect(entry.name).not.toBe("Key = Dm");
  });

  it("makes an unreadable value the block's error, in the single intake's own words", () => {
    const key = parseTextBatchBlock(splitTextProgressionBlocks("Key: X\n| C |")!.blocks[0]!, { beat: "4/4" });
    expect(key.state).toBe("error");
    expect(key.message).toBe(unifiedDiagnosticMessage("INVALID_KEY", "X"));
    const bpm = parseTextBatchBlock(splitTextProgressionBlocks("BPM: 999\n| C |")!.blocks[0]!, { beat: "4/4" });
    expect(bpm.state).toBe("error");
    expect(bpm.message).toBe(unifiedDiagnosticMessage("UNSUPPORTED_BPM", ""));
    const meter = parseTextBatchBlock(splitTextProgressionBlocks("拍子: 7/3\n| C |")!.blocks[0]!, { beat: "4/4" });
    expect(meter.state).toBe("error");
    expect(meter.message).toBe(unifiedDiagnosticMessage("UNSUPPORTED_METER", "7/3"));
  });

  it("lets the block's BPM and meter win over the screen, and fills only what it does not write", () => {
    const spread = splitTextProgressionBlocks("BPM: 92\nTime Signature: 3/4\n| C | G |");
    const own = parseTextBatchBlock(spread.blocks[0]!, { beat: "4/4", bpm: 120 });
    expect(own.bpm).toBe(92);
    expect(own.bpmFromScreen).toBe(false);
    expect(own.meter).toBe("3/4");
    expect(own.meterFromScreen).toBe(false);
    expect(own.parsed?.beatsPerBar).toBe(3);
    const screen = parseTextBatchBlock(splitTextProgressionBlocks("| C | G |").blocks[0]!, { beat: "4/4", bpm: 120 });
    expect(screen.bpm).toBe(120);
    expect(screen.bpmFromScreen).toBe(true);
    expect(screen.meter).toBe("4/4");
    expect(screen.meterFromScreen).toBe(true);
  });

  it("reads a block exactly as the single intake reads the same text", () => {
    const blocks = splitTextProgressionBlocks(
      "# 夜の 2-5-1\nKey: C  BPM: 92\n| Dm9 | G13 | Cmaj9 | Cmaj9 |\n---\n| C | Am | F | G |",
    ).blocks;
    for (const block of blocks) {
      const entry = parseTextBatchBlock(block, { beat: "4/4" });
      const single = parseUnifiedText(block.text, {
        beat: "4/4",
        ...(entry.bpm === undefined ? {} : { bpm: entry.bpm }),
        ...(block.name === undefined || entry.key === undefined ? {} : { key: entry.key, confirmed: true }),
      });
      expect(entry.state).toBe(single.canConvert ? "ready" : "error");
      if (entry.state === "ready") {
        expect(entry.bars).toBe(single.bars.length);
        expect(entry.parsed?.spans.length).toBe(single.spans.length);
      }
    }
  });
});

describe("V433 U20 save and the input after a save", () => {
  it("builds the same save shape the single save builds", () => {
    const block = splitTextProgressionBlocks("# 名前\nKey: C\nBPM: 92\n| Cmaj7 | Am7 |").blocks[0]!;
    const entry = parseTextBatchBlock(block, { beat: "4/4" });
    const draft = textBatchSaveDraft(entry, { nextAction: "次" });
    expect(draft?.title).toBe("名前");
    expect(draft?.bpm).toBe(92);
    expect(draft?.nextAction).toBe("次");
    expect(draft?.beatsPerBar).toBe(4);
    expect(draft?.chords.map((chord) => chord.chord.label)).toEqual(["Cmaj7", "Am7"]);
    expect(draft?.confirmedKey).toBe("C major");
  });

  it("removes only the saved blocks and keeps the separators tidy", () => {
    const input = "# A\n| C |\n---\n# B\n| Am |\n---\n# C\n| F |";
    const split = splitTextProgressionBlocks(input);
    const kept = removeTextBatchBlocks(input, [split.blocks[1]!]);
    expect(kept).toBe("# A\n| C |\n---\n# C\n| F |");
    expect(removeTextBatchBlocks(input, split.blocks)).toBe("");
  });
});

describe("V433 U20 the author's 500", () => {
  function fiveHundred(): string {
    return Array.from({ length: 500 }, (_value, index) => [
      `# 曲 ${index + 1}`,
      `Key: ${["C", "Am", "Dm", "G"][index % 4]}`,
      `BPM: ${60 + (index % 120)}`,
      Array.from({ length: 8 + (index % 9) }, (_bar, bar) => `| ${["C", "Am", "F", "G", "Dm7", "Em7", "Cmaj7", "Fmaj7"][(index + bar) % 8]} `).join("") + "|",
    ].join("\n")).join("\n---\n");
  }

  it("reads 500 named blocks with their own key and BPM", () => {
    const split = splitTextProgressionBlocks(fiveHundred());
    expect(split.blocks).toHaveLength(500);
    const entries = parseTextBatchBlocks(split.blocks, { beat: "4/4" });
    expect(entries).toHaveLength(500);
    expect(entries.every((entry) => entry.state === "ready")).toBe(true);
    expect(entries[0]!.name).toBe("曲 1");
    expect(entries[0]!.key).toBe("C major");
    expect(entries[0]!.bars).toBeGreaterThanOrEqual(8);
    expect(entries[499]!.bpm).toBe(60 + (499 % 120));
  });
});

describe("V433 U20 dropped files", () => {
  it("decodes UTF-8, a BOM and Shift_JIS, and refuses what is neither", () => {
    expect(decodeTextFile(new TextEncoder().encode("| C |"))).toEqual({ ok: true, text: "| C |" });
    const bom = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode("| C |")]);
    expect(decodeTextFile(bom)).toEqual({ ok: true, text: "| C |" });
    expect(decodeTextFile(new Uint8Array([0x83, 0x65, 0x83, 0x58, 0x83, 0x67]))).toEqual({ ok: true, text: "テスト" });
    expect(decodeTextFile(new Uint8Array([0x81])).ok).toBe(false);
  });

  it("refuses a file above 1 MiB", () => {
    const bytes = new Uint8Array(TEXT_BATCH_LIMITS.maxFileBytes + 1);
    expect(decodeTextFile(bytes)).toEqual({ ok: false, reason: "too-large" });
  });

  it("orders files by name with numbers inside", () => {
    expect(orderDroppedTextFiles([{ name: "10.txt" }, { name: "2.txt" }, { name: "1.txt" }]).map((file) => file.name))
      .toEqual(["1.txt", "2.txt", "10.txt"]);
    expect(joinDroppedTextFiles(["# A\n| C |", "# B\n| G |"])).toBe("# A\n| C |\n---\n# B\n| G |");
  });

  it("strips a Markdown front matter and keeps a --- in the body", () => {
    const md = "---\ntitle: 夜\nkey: C\n---\n# 夜\n| C |\n---\n| G |";
    const text = textFromDroppedFile("night.md", md);
    expect(text.startsWith("# 夜")).toBe(true);
    expect(text.split("\n").filter((line) => line.trim() === "---")).toHaveLength(1);
  });

  it("gives a file without a # name the file's own name", () => {
    expect(textFromDroppedFile("夜の 2-5-1.txt", "| Dm9 | G13 |")).toBe("# 夜の 2-5-1\n| Dm9 | G13 |");
    expect(textFromDroppedFile("named.txt", "# 名前\n| C |")).toBe("# 名前\n| C |");
  });

  it("puts the input back with a --- line between, and refuses past the limit", () => {
    expect(textAfterDrop("| C |", "| G |", "append")).toEqual({ ok: true, text: "| C |\n---\n| G |" });
    expect(textAfterDrop("| C |", "| G |", "replace")).toEqual({ ok: true, text: "| G |" });
    // A single intake keeps 65,536 characters; the same text split by a `---` line may reach 1 MiB.
    const singleTooLong = "| C |\n".repeat(Math.ceil(EXTENDED_TEXT_LIMITS.maxInputCodeUnits / 6) + 100);
    const refused = textAfterDrop("| C |", singleTooLong, "replace");
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.message).toContain("長すぎて入れられません");
    const batchTooLong = `${"x".repeat(TEXT_BATCH_LIMITS.maxInputLength)}\n---\n| C |`;
    expect(textAfterDrop("", batchTooLong, "replace").ok).toBe(false);
    expect(textAfterDrop("", "| C |", "append")).toEqual({ ok: true, text: "| C |" });
  });

  it("shows the limit sentence the screen shows", () => {
    expect(TEXT_BATCH_LIMIT_MESSAGE).toBe("一度に入れられるのは 1000 件・1 MiB までです。");
  });
});

describe("V433 FIX4 the batch layer drops comment lines and reads Markdown exports", () => {
  it("drops `#` and `＃` lines but keeps the setting lines", () => {
    expect(stripBatchCommentLines("# サビ\nC|G|Am|F\n＃ メモ\n#Key=E\n# BPM: 92"))
      .toBe("C|G|Am|F\n#Key=E\n# BPM: 92");
  });

  it("does not hand a heading like `## No.20303 ZAKU II` or a `# VIsus4 => VI` note to the grammar", () => {
    const input = [
      "## No.1 2018/01/01: 見出しの曲",
      "",
      "```",
      "# VIsus4 => VI で終了",
      "| C | G | Am | F |",
      "```",
      "## No.2 2018/01/02: 二つ目",
      "",
      "```",
      "| Dm7 | G7 | Cmaj7 |",
      "```",
    ].join("\n");
    const split = splitTextProgressionBlocks(input);
    expect(split.hasMarkdown).toBe(true);
    expect(split.blocks).toHaveLength(2);
    expect(split.blocks[0]!.text).toBe("| C | G | Am | F |");
    const entry = parseTextBatchBlock(split.blocks[0]!, { beat: "4/4" });
    expect(entry.state).toBe("ready");
    expect(entry.message).toBeUndefined();
  });

  it("splits a Markdown export by its headings and reads only the fenced code", () => {
    const input = [
      "# a collection",
      "- 取得元: https://example.invalid/scores",
      "",
      "## No.19501 2018/06/13: 夕方っぽいやつ",
      "",
      "- 投稿者: かるぱねるら",
      "- 閲覧数: 26 / いいね数: 2",
      "- 投稿日: 2018-06-13",
      "",
      "```",
      "# イントロ",
      "| C | G | Am | F |",
      "```",
      "",
      "## No.19502 とあるループ",
      "",
      "- 投稿者: ミックスモダン",
      "- 閲覧数: 26 / いいね数: 7",
      "- 投稿日: 2018-06-14",
      "",
      "```",
      "| Dm7 | G7 | Cmaj7 | Cmaj7 |",
      "```",
      "",
      "## No.19503 コードが無い件",
      "",
      "- 投稿者: だれか",
      "",
    ].join("\n");
    const split = splitTextProgressionBlocks(input);
    expect(split.hasMarkdown).toBe(true);
    expect(split.hasSeparator).toBe(false);
    expect(split.blocks).toHaveLength(2);
    expect(split.skippedNoCode).toBe(1);
    expect(split.blocks[0]!.name).toBe("夕方っぽいやつ");
    expect(split.blocks[0]!.memo).toBe("rechord No.19501 ・ 投稿者: かるぱねるら ・ 投稿日: 2018-06-13 ・ いいね 2");
    expect(split.blocks[0]!.likes).toBe(2);
    expect(split.blocks[1]!.name).toBe("とあるループ");
    expect(split.blocks[1]!.likes).toBe(7);
    // Only the fences' lines reach the grammar: the `#` section name is gone, the chords stay.
    expect(split.blocks[0]!.text).toBe("| C | G | Am | F |");
    const entries = parseTextBatchBlocks(split.blocks, { beat: "4/4" });
    expect(entries.map((entry) => entry.state)).toEqual(["ready", "ready"]);
    expect(entries[0]!.likes).toBe(2);
    const draft = textBatchSaveDraft(entries[0]!);
    expect(draft?.title).toBe("夕方っぽいやつ");
    expect(draft?.summaryText.endsWith("rechord No.19501 ・ 投稿者: かるぱねるら ・ 投稿日: 2018-06-13 ・ いいね 2")).toBe(true);
  });

  it("reads the heading's number, date and title, and a heading without them keeps its words", () => {
    // The number goes into the memo even when the export wrote no other provenance.
    expect(readMarkdownHeading("No.20303 2018/06/13: ZAKU II", [])).toEqual({ name: "ZAKU II", memo: "rechord No.20303" });
    expect(readMarkdownHeading("ふつうの見出し", ["- 投稿者: 名無し"])).toEqual({
      name: "ふつうの見出し",
      memo: "投稿者: 名無し",
    });
    expect(readMarkdownHeading("No.20303 2018/06/13: ZAKU II", ["- 閲覧数: 1 / いいね数: 0"])).toEqual({
      name: "ZAKU II",
      memo: "rechord No.20303 ・ いいね 0",
      likes: 0,
    });
  });

  it("keeps the single intake unchanged: a heading alone is not a batch", () => {
    const split = splitTextProgressionBlocks("# メモ\n| C | G |");
    expect(split.hasMarkdown).toBe(false);
    expect(split.hasSeparator).toBe(false);
    // The single intake reads the input itself; the batch splitter (this layer) only prepares blocks for the
    // batch screen, and even there a lone `#` line is a comment.
    expect(split.blocks).toHaveLength(1);
    expect(split.blocks[0]!.text).toBe("| C | G |");
  });
});

describe("V5.0.1 review D5-H02 an over-limit batch block", () => {
  it("is refused without the quadratic wide-alias pass", () => {
    const text = "C7".repeat(EXTENDED_TEXT_LIMITS.maxInputCodeUnits);
    const block = splitTextProgressionBlocks(text)!.blocks[0]!;
    const started = performance.now();
    const entry = parseTextBatchBlock(block, { beat: "4/4" });
    expect(performance.now() - started).toBeLessThan(2_000);
    expect(entry.state).toBe("error");
  });
});
