import { extendedTextSaveData, type TextSaveVoicings } from "./extendedTextSave";
import { textAttackPlacements } from "./textAttackSplits";
import { inferImportKey } from "./importKeyResolution";
import { readSettingLine, rechordAliasesWide } from "./textNormalize";
import { EXTENDED_TEXT_LIMITS } from "./extendedTextBudgets";
import {
  asExtendedTextResult,
  parseUnifiedText,
  unifiedDiagnosticMessage,
  type UnifiedTextResult,
} from "./textUnified";

/**
 * V433 U20: the batch layer above the one text grammar.
 *
 * A chart whose lines include a `---` separator is read as several progressions at once. This module
 * only splits the text, reads each block with `parseUnifiedText` exactly as the single intake does, and
 * builds the same save data the single save builds. It never reads a progression itself.
 */
export const TEXT_BATCH_LIMITS = Object.freeze({
  /** The author's question (500 songs at once) leaves room for twice that. */
  maxBlocks: 1000,
  /** The whole input while split; the single intake keeps its own 65,536. */
  maxInputLength: 1_048_576,
  /** A dropped `.txt` / `.md` file. */
  maxFileBytes: 1_048_576,
  /** Blocks read between two paints. */
  chunkSize: 50,
});

export const TEXT_BATCH_LIMIT_MESSAGE = "一度に入れられるのは 1000 件・1 MiB までです。";

/** The separator: a line that is nothing but three or more hyphens (spaces around it ignored). */
const SEPARATOR = /^-{3,}$/;

/** A setting line's head (`Key:`, `キー：`, `BPM =`, `Time Signature:`, `拍子:` …). */
const SETTING_HEAD = /^#?\s*(key|キー|調|bpm|tempo|テンポ|time\s+signature|time|meter|拍子)\s*[:：=]\s*([^]*)$/i;

/** The same head, anywhere a line may carry a second setting (`Key: C  BPM: 92`, `Key: C / BPM: 92`). */
const SETTING_HEAD_ANYWHERE = /(?:#\s*)?(?:key|キー|調|bpm|tempo|テンポ|time\s+signature|time|meter|拍子)\s*[:：=]/gi;

/** The meters the screen offers (`1/4`–`12/4`); a block's own `拍子:` must be one of them. */
const SUPPORTED_METER = /^(?:[1-9]|1[0-2])\/4$/;

export interface TextBatchBlock {
  /** 0-based, in the order it was written. */
  readonly index: number;
  /** The block's first character in the whole input (its first non-blank line). */
  readonly start: number;
  /** Just past the block's last character (its last non-blank line, without its newline). */
  readonly end: number;
  /** 1-based line of the block's first non-blank line in the whole input. */
  readonly startLine: number;
  /** 1-based line of the block's last non-blank line in the whole input. */
  readonly endLine: number;
  /** V434-R1 H-29: a Markdown block's whole section (its heading and fence), 1-based; absent for `---` blocks. */
  readonly sectionStartLine?: number;
  readonly sectionEndLine?: number;
  /** What `parseUnifiedText` reads (stacked settings are split into one line each). */
  readonly text: string;
  /** The block's `#` name, when it has one (`#` and the spaces around it taken off, 80 characters). */
  readonly name?: string;
  /** V433 FIX4: where the progression came from (a Markdown export's 投稿者・投稿日・いいね). */
  readonly memo?: string;
  /** V433 FIX4: the likes the export wrote, when it wrote one. */
  readonly likes?: number;
}

export interface TextBatchSplit {
  /** True when the input carries at least one `---` line (the batch intake's own switch). */
  readonly hasSeparator: boolean;
  /**
   * V433 FIX4: a Markdown export — two or more `## ` headings and a fenced code block — is a batch even
   * without a `---` line (every heading starts one progression).
   */
  readonly hasMarkdown: boolean;
  /** V433 FIX4: Markdown sections with no fenced code (not counted as blocks). */
  readonly skippedNoCode: number;
  readonly blocks: readonly TextBatchBlock[];
  /** Blank blocks a separator left behind; they are not counted and not read. */
  readonly emptyCount: number;
  readonly tooManyBlocks: boolean;
  readonly tooLong: boolean;
}

export interface TextBatchSettings {
  readonly key?: string;
  readonly bpm?: number;
  readonly meter?: string;
}

/** A setting line whose value could not be read: the block is an error, with the single intake's words. */
export interface TextBatchSettingIssue {
  readonly reasonCode: "INVALID_KEY" | "UNSUPPORTED_BPM" | "UNSUPPORTED_METER";
  readonly token: string;
  readonly message: string;
  /** 1-based line in the whole input. */
  readonly line: number;
}

export interface TextBatchParseOptions {
  /** The screen's meter field (used only when the block writes none). */
  readonly beat: string;
  /** The screen's BPM field (used only when the block writes none). */
  readonly bpm?: number;
  /** The screen's key choice; `manual` carries the key. */
  readonly keyMode?: "auto" | "manual" | "unset";
  readonly key?: string;
  readonly readAsCode?: readonly string[];
}

export interface TextBatchEntry {
  readonly block: TextBatchBlock;
  /** The `#` name, else the same automatic name a single save would give the progression. */
  readonly name: string;
  readonly ownName?: string;
  readonly state: "ready" | "error";
  /** The key the row shows and the save uses: the block's own first, then the screen's. */
  readonly key?: string;
  /** True when the key came from the screen (or its automatic rule), not from the block. */
  readonly keyFromScreen: boolean;
  readonly bpm?: number;
  readonly bpmFromScreen: boolean;
  readonly meter?: string;
  readonly meterFromScreen: boolean;
  /** The number of bars read; 0 for an error block. */
  readonly bars: number;
  /** `| Dm9 | G13 | Cmaj9 |`, shortened when long. */
  readonly chordsText: string;
  /** The one sentence an error row shows (the single intake's own words). */
  readonly message?: string;
  /** 1-based line in the whole input the error points at. */
  readonly messageLine?: number;
  /** The block as the one grammar read it; absent for an error block. */
  readonly parsed?: UnifiedTextResult;
  /** V433 FIX4: the Markdown export's provenance line, kept as the saved progression's memo. */
  readonly memo?: string;
  /** V433 FIX4: the export's likes, for the list's filter. */
  readonly likes?: number;
}

/** The save shape the store's `createIdeaFromTextProgression` accepts, built from one read block. */
export interface TextBatchSaveDraft {
  readonly title: string;
  readonly summaryText: string;
  readonly chords: ReturnType<typeof extendedTextSaveData>["chords"];
  readonly scoreLengthBeats: number;
  readonly beatsPerBar: number;
  readonly textSource: ReturnType<typeof extendedTextSaveData>["textSource"];
  readonly bpm?: number;
  readonly confirmedKey?: string;
  readonly resolvedKey?: string;
  readonly nextAction?: string;
  readonly userEdited?: boolean;
  readonly userVerified?: boolean;
}

interface SourceLine {
  readonly text: string;
  readonly start: number;
  /** 1-based. */
  readonly line: number;
}

function sourceLinesOf(input: string): SourceLine[] {
  const lines: SourceLine[] = [];
  let start = 0;
  for (let index = 0; ; index += 1) {
    const newline = input.indexOf("\n", start);
    const end = newline < 0 ? input.length : newline;
    lines.push({ text: input.slice(start, end), start, line: index + 1 });
    if (newline < 0) break;
    start = newline + 1;
  }
  return lines;
}

/** Where each setting head starts in one line (`Key: C  BPM: 92` has two). */
function settingHeads(line: string): number[] {
  const heads: number[] = [];
  SETTING_HEAD_ANYWHERE.lastIndex = 0;
  for (let match = SETTING_HEAD_ANYWHERE.exec(line); match !== null; match = SETTING_HEAD_ANYWHERE.exec(line)) {
    const at = match.index;
    if (match[0].length === 0) {
      SETTING_HEAD_ANYWHERE.lastIndex += 1;
      continue;
    }
    // A keyword inside a code name (`Bm7b5: …`) is not a setting; the head starts a line or a word.
    if (at === 0 || /[\s/／]$/u.test(line.slice(0, at))) heads.push(at);
  }
  return heads;
}

/**
 * V433 U20: `Key: C  BPM: 92` / `Key: C / BPM: 92` become one setting line each, so the one grammar's
 * own setting reader sees them. A line whose first head is not at its start is left alone (it is code).
 */
export function splitStackedSettings(raw: string): string[] {
  const heads = settingHeads(raw);
  if (heads.length <= 1 || heads[0] !== 0) return [raw];
  const parts: string[] = [];
  for (let index = 0; index < heads.length; index += 1) {
    const from = heads[index]!;
    const to = index + 1 < heads.length ? heads[index + 1]! : raw.length;
    const part = raw.slice(from, to).replace(/[\s/／]+$/u, "").trim();
    if (part !== "") parts.push(part);
  }
  return parts.length > 0 ? parts : [raw];
}

/** The `#` name of one line: `#`, the spaces around it and the 80-character limit taken off. */
function nameOf(line: string): string | undefined {
  const trimmed = line.trim();
  if (!trimmed.startsWith("#")) return undefined;
  const name = trimmed.replace(/^#+/u, "").trim().slice(0, 80);
  return name === "" ? undefined : name;
}

/**
 * V433 FIX5 §4: a block's first bar (or the first bar after a `<`) may open with `=` / `%` — rechord writes a hold
 * or a repeat there although nothing has sounded yet. The batch layer turns those leading marks into `_` (a rest)
 * before the one grammar sees the block; the single intake keeps its own reading (still an error there).
 */
export function neutralizeLeadingControls(text: string): string {
  const lines = text.split("\n");
  let armed = true;
  return lines.map((line) => {
    const trimmed = line.trim();
    if (trimmed === "<") {
      armed = true;
      return line;
    }
    let out = line;
    if (armed) {
      const match = /^(\s*\|?\s*)([=%]+)(?=[^=%]|$)/.exec(out);
      if (match !== null) {
        out = `${match[1]}${"_".repeat(match[2]!.length)}${out.slice(match[1].length + match[2]!.length)}`;
      }
      // A setting line (`# key = Ab`) is not a chord: the first bar may still follow it.
      if (trimmed !== "" && readSettingLine(trimmed) === undefined) armed = false;
    }
    return out;
  }).join("\n");
}

/**
 * V433 FIX4: a `#` / `＃` line inside a batch block is a comment (a section name, a note), not a chord — except a
 * setting line (`#Key=E`, `# BPM: 92`, …), which the one grammar still has to read. The single intake is not
 * changed; only the batch layer drops the lines before `parseUnifiedText` sees them.
 */
export function stripBatchCommentLines(text: string): string {
  return text
    .split("\n")
    .filter((line) => {
      const trimmed = line.trim();
      if (!trimmed.startsWith("#") && !trimmed.startsWith("＃")) return true;
      return readSettingLine(trimmed) !== undefined;
    })
    .join("\n");
}

/** V433 FIX4: `## No.19501 2018/06/13: 夕方っぽいやつ` — the number, the date and the title. */
const MARKDOWN_HEADING = /^##\s+(.*)$/u;
const RECHORD_TITLE = /^No\.\s*(\d+)\s*(?:(\d{4}\/\d{2}\/\d{2})\s*[:：]\s*)?(.*)$/u;
const META_AUTHOR = /^-\s*投稿者\s*[:：]\s*(.+)$/u;
const META_DATE = /^-\s*投稿日\s*[:：]\s*(.+)$/u;
const META_LIKES = /いいね数\s*[:：]\s*(\d+)/u;

interface MarkdownSection {
  readonly heading: string;
  /** V434-R1 H-29: the 1-based line of the heading itself (the section's first line). */
  readonly headingLine: number;
  readonly lines: SourceLine[];
}

/** V433 FIX4: the sections of a Markdown export, one per `## ` heading; text before the first heading is dropped. */
function markdownSections(lines: readonly SourceLine[]): MarkdownSection[] | undefined {
  const headings = lines.filter((line) => MARKDOWN_HEADING.test(line.text.trim()));
  const fenced = lines.some((line) => line.text.trim().startsWith("```"));
  if (headings.length < 2 || !fenced) return undefined;
  const sections: MarkdownSection[] = [];
  let current: MarkdownSection | undefined;
  for (const line of lines) {
    const match = MARKDOWN_HEADING.exec(line.text.trim());
    if (match !== null) {
      if (current !== undefined) sections.push(current);
      current = { heading: (match[1] ?? "").trim(), headingLine: line.line, lines: [] };
      continue;
    }
    current?.lines.push(line);
  }
  if (current !== undefined) sections.push(current);
  return sections;
}

/** V433 FIX4: the code inside one section's fences (several fences are joined in order). */
function fencedCode(section: MarkdownSection): SourceLine[] {
  const code: SourceLine[] = [];
  let inside = false;
  for (const line of section.lines) {
    const trimmed = line.text.trim();
    if (trimmed.startsWith("```")) {
      inside = !inside;
      continue;
    }
    if (inside) code.push(line);
  }
  return code;
}

/** V433 FIX4: the heading's name and the provenance line a rechord export carries. */
export function readMarkdownHeading(heading: string, metaLines: readonly string[]): {
  readonly name: string;
  readonly memo?: string;
  readonly likes?: number;
} {
  const title = RECHORD_TITLE.exec(heading);
  const author = metaLines.map((line) => META_AUTHOR.exec(line)).find((match) => match !== null)?.[1]?.trim();
  const date = metaLines.map((line) => META_DATE.exec(line)).find((match) => match !== null)?.[1]?.trim();
  const likes = metaLines.map((line) => META_LIKES.exec(line)).find((match) => match !== null)?.[1];
  const number = title?.[1];
  const name = (title?.[3]?.trim() ?? heading).slice(0, 80);
  const parts: string[] = [];
  if (number !== undefined) parts.push(`rechord No.${number}`);
  if (author !== undefined && author !== "") parts.push(`投稿者: ${author}`);
  if (date !== undefined && date !== "") parts.push(`投稿日: ${date}`);
  if (likes !== undefined) parts.push(`いいね ${Number(likes)}`);
  return {
    name,
    ...(parts.length === 0 ? {} : { memo: parts.join(" ・ ") }),
    ...(likes === undefined ? {} : { likes: Number(likes) }),
  };
}

/** V433 FIX4: read every section of a Markdown export; a section with no code is skipped and counted. */
function markdownSplit(input: string, lines: readonly SourceLine[]): TextBatchSplit | undefined {
  const sections = markdownSections(lines);
  if (sections === undefined) return undefined;
  const blocks: TextBatchBlock[] = [];
  let skippedNoCode = 0;
  for (const section of sections) {
    const code = fencedCode(section);
    const text = neutralizeLeadingControls(stripBatchCommentLines(code.map((line) => line.text).join("\n"))).trim();
    if (text === "") {
      skippedNoCode += 1;
      continue;
    }
    const metaLines = section.lines
      .filter((line) => !line.text.trim().startsWith("```"))
      .map((line) => line.text.trim());
    const { name, memo, likes } = readMarkdownHeading(section.heading, metaLines);
    const firstLine = code[0]!;
    const lastLine = code[code.length - 1]!;
    blocks.push({
      index: blocks.length,
      start: firstLine.start,
      end: lastLine.start + lastLine.text.length,
      startLine: firstLine.line,
      endLine: lastLine.line,
      sectionStartLine: section.headingLine,
      sectionEndLine: section.lines[section.lines.length - 1]?.line ?? lastLine.line,
      text,
      ...(name === "" ? {} : { name }),
      ...(memo === undefined ? {} : { memo }),
      ...(likes === undefined ? {} : { likes }),
    });
  }
  return {
    hasSeparator: false,
    hasMarkdown: true,
    skippedNoCode,
    blocks,
    emptyCount: 0,
    tooManyBlocks: blocks.length > TEXT_BATCH_LIMITS.maxBlocks,
    tooLong: input.length > TEXT_BATCH_LIMITS.maxInputLength,
  };
}

/**
 * V433 U20: split the input at every `---` line. Blank lines around a separator belong to no block, and a
 * block with no non-blank line is skipped without being counted.
 * V433 FIX4: a Markdown export (2+ `## ` headings and a fence) is split by its headings instead, and every
 * block loses its `#` comment lines either way.
 */
export function splitTextProgressionBlocks(input: string): TextBatchSplit {
  const lines = sourceLinesOf(input);
  const markdown = markdownSplit(input, lines);
  if (markdown !== undefined) return markdown;
  let hasSeparator = false;
  const rawBlocks: SourceLine[][] = [];
  let current: SourceLine[] = [];
  for (const line of lines) {
    if (SEPARATOR.test(line.text.trim())) {
      hasSeparator = true;
      rawBlocks.push(current);
      current = [];
      continue;
    }
    current.push(line);
  }
  rawBlocks.push(current);

  const blocks: TextBatchBlock[] = [];
  let emptyCount = 0;
  for (const raw of rawBlocks) {
    let first = 0;
    let last = raw.length - 1;
    while (first <= last && (raw[first]?.text.trim() ?? "") === "") first += 1;
    while (last >= first && (raw[last]?.text.trim() ?? "") === "") last -= 1;
    if (first > last) {
      emptyCount += 1;
      continue;
    }
    const content = raw.slice(first, last + 1);
    const firstLine = content[0]!;
    const lastLine = content[content.length - 1]!;
    // Stacked settings are split before the one grammar sees them; the line numbers stay the block's own.
    // V433 FIX4: `#` comment lines are dropped here too (settings survive).
    const text = neutralizeLeadingControls(stripBatchCommentLines(content.flatMap((line) => splitStackedSettings(line.text)).join("\n")));
    // The name is the first `#` line that is not a setting (`#Key = Dm`, `# BPM: 92` are settings).
    let name: string | undefined;
    for (const line of content) {
      const trimmed = line.text.trim();
      if (!trimmed.startsWith("#")) continue;
      if (readSettingLine(trimmed) !== undefined) continue;
      if (SETTING_HEAD.test(trimmed)) continue;
      name = nameOf(trimmed);
      if (name !== undefined) break;
    }
    blocks.push({
      index: blocks.length,
      start: firstLine.start,
      end: lastLine.start + lastLine.text.length,
      startLine: firstLine.line,
      endLine: lastLine.line,
      text,
      ...(name === undefined ? {} : { name }),
    });
  }

  return {
    hasSeparator,
    hasMarkdown: false,
    skippedNoCode: 0,
    blocks,
    emptyCount,
    tooManyBlocks: blocks.length > TEXT_BATCH_LIMITS.maxBlocks,
    tooLong: input.length > TEXT_BATCH_LIMITS.maxInputLength,
  };
}

function settingKindOf(trimmed: string): "key" | "bpm" | "meter" | undefined {
  const match = SETTING_HEAD.exec(trimmed);
  if (match === null) return undefined;
  const head = (match[1] ?? "").toLowerCase().replace(/\s+/gu, " ");
  if (head === "key" || head === "キー" || head === "調") return "key";
  if (head === "bpm" || head === "tempo" || head === "テンポ") return "bpm";
  return "meter";
}

/**
 * V433 U20: the block's own settings, read by the same `readSettingLine` the single intake uses.
 * A setting line whose value cannot be read is the block's error (the one intake skips it silently).
 */
export function readTextBatchSettings(block: TextBatchBlock): {
  readonly settings: TextBatchSettings;
  readonly issues: readonly TextBatchSettingIssue[];
} {
  const settings: { key?: string; bpm?: number; meter?: string } = {};
  const issues: TextBatchSettingIssue[] = [];
  const lines = block.text.split("\n");
  lines.forEach((text, index) => {
    const trimmed = text.trim();
    const kind = settingKindOf(trimmed);
    if (kind === undefined) return;
    const read = readSettingLine(trimmed);
    const line = block.startLine + index;
    if (read === undefined) {
      const value = (SETTING_HEAD.exec(trimmed)?.[2] ?? "").trim();
      if (kind === "key") {
        issues.push({ reasonCode: "INVALID_KEY", token: value, message: unifiedDiagnosticMessage("INVALID_KEY", value), line });
      } else if (kind === "bpm") {
        issues.push({ reasonCode: "UNSUPPORTED_BPM", token: value, message: unifiedDiagnosticMessage("UNSUPPORTED_BPM", value), line });
      } else {
        issues.push({ reasonCode: "UNSUPPORTED_METER", token: value, message: unifiedDiagnosticMessage("UNSUPPORTED_METER", value), line });
      }
      return;
    }
    if (read.bpm !== undefined && (read.bpm < 30 || read.bpm > 240)) {
      issues.push({ reasonCode: "UNSUPPORTED_BPM", token: String(read.bpm), message: unifiedDiagnosticMessage("UNSUPPORTED_BPM", String(read.bpm)), line });
      return;
    }
    if (read.meter !== undefined && !SUPPORTED_METER.test(read.meter)) {
      issues.push({ reasonCode: "UNSUPPORTED_METER", token: read.meter, message: unifiedDiagnosticMessage("UNSUPPORTED_METER", read.meter), line });
      return;
    }
    if (read.key !== undefined && settings.key === undefined) settings.key = read.key;
    if (read.bpm !== undefined && settings.bpm === undefined) settings.bpm = read.bpm;
    if (read.meter !== undefined && settings.meter === undefined) settings.meter = read.meter;
  });
  return { settings, issues };
}

/** The row's `| Dm9 | G13 | Cmaj9 |` line (long charts are shortened). */
function chordsTextOf(parsed: UnifiedTextResult, maximum = 64): string {
  const text = `| ${parsed.bars.map((bar) => bar.join(" ")).join(" | ")} |`;
  return text.length > maximum ? `${text.slice(0, maximum - 1)}…` : text;
}

/** The same automatic name a single save gives the progression (the first four chord labels). */
function automaticNameOf(parsed: UnifiedTextResult): string {
  const places = textAttackPlacements(parsed.spans);
  const labels = places.slice(0, 4).map((place) => place.chord.label);
  const suffix = places.length > labels.length ? " ..." : "";
  return `${labels.join(" / ")}${suffix}`.trim().slice(0, 80);
}

/**
 * V433 U20: read one block with the one grammar. The block's own settings are the first choice for the
 * key, the BPM and the meter; the screen's fields fill only what the block does not write.
 */
export function parseTextBatchBlock(block: TextBatchBlock, options: TextBatchParseOptions): TextBatchEntry {
  const { settings, issues } = readTextBatchSettings(block);
  const bpm = settings.bpm ?? options.bpm;
  const meter = settings.meter ?? options.beat;
  const keyMode = options.keyMode ?? "auto";
  const screenKey = keyMode === "manual" ? options.key : undefined;
  const readKey = settings.key ?? screenKey;
  const base = {
    block,
    ...(block.name === undefined ? {} : { ownName: block.name }),
    ...(block.memo === undefined ? {} : { memo: block.memo }),
    ...(block.likes === undefined ? {} : { likes: block.likes }),
    bpm,
    bpmFromScreen: settings.bpm === undefined && options.bpm !== undefined,
    meter,
    meterFromScreen: settings.meter === undefined,
  };
  if (issues.length > 0) {
    const issue = issues[0]!;
    return {
      ...base,
      name: block.name ?? "",
      state: "error",
      ...(readKey === undefined ? {} : { key: readKey }),
      keyFromScreen: settings.key === undefined,
      bars: 0,
      chordsText: "",
      message: issue.message,
      messageLine: issue.line,
    };
  }
  // A block the meter or BPM of which the parser would refuse is the parser's own error, not this layer's.
  // V433 FIX6: the plain reading comes first and stands on its own; only a block it refuses is read again with the
  // rechord aliases at every chord head (so every block that read before keeps exactly the same reading).
  const readOptions = {
    beat: meter,
    ...(bpm === undefined ? {} : { bpm }),
    ...(readKey === undefined ? {} : { key: readKey, confirmed: true }),
    ...(options.readAsCode === undefined || options.readAsCode.length === 0 ? {} : { readAsCode: options.readAsCode }),
  };
  const plain = parseUnifiedText(block.text, readOptions);
  // V5.0.1 review D5-H02: a block over the input limit is refused anyway; the wide aliases grow quadratically on it.
  const aliasedText = plain.canConvert || block.text.length > EXTENDED_TEXT_LIMITS.maxInputCodeUnits
    ? block.text
    : rechordAliasesWide(block.text);
  const parsed = plain.canConvert || aliasedText === block.text ? plain : parseUnifiedText(aliasedText, readOptions);
  const keyDecision = readKey !== undefined
    ? { key: readKey, fromScreen: settings.key === undefined }
    : (() => {
        const decision = inferImportKey(
          parsed.spans.map((span) => span.chord),
          parsed.spans.map((span) => span.durationBeats),
        );
        const key = keyMode === "unset" ? undefined : decision.key;
        return { key, fromScreen: true };
      })();
  const name = block.name ?? automaticNameOf(parsed);
  const error = parsed.diagnostics.find((diagnostic) => diagnostic.severity === "ERROR");
  if (!parsed.canConvert || error !== undefined) {
    return {
      ...base,
      name,
      state: "error",
      ...(keyDecision.key === undefined ? {} : { key: keyDecision.key }),
      keyFromScreen: keyDecision.fromScreen,
      bars: 0,
      chordsText: "",
      message: error?.message ?? unifiedDiagnosticMessage("INPUT_LIMIT", ""),
      messageLine: block.startLine + (error === undefined ? 0 : error.line - 1),
    };
  }
  return {
    ...base,
    name,
    state: "ready",
    ...(keyDecision.key === undefined ? {} : { key: keyDecision.key }),
    keyFromScreen: keyDecision.fromScreen,
    bars: parsed.bars.length,
    chordsText: chordsTextOf(parsed),
    parsed,
  };
}

/** Read every block in order (the screen reads them in chunks; the tests read them at once). */
export function parseTextBatchBlocks(
  blocks: readonly TextBatchBlock[],
  options: TextBatchParseOptions,
): TextBatchEntry[] {
  return blocks.map((block) => parseTextBatchBlock(block, options));
}

/**
 * V433 U20: the save data of one read block — the same shape and the same generator the single save uses.
 */
export function textBatchSaveDraft(
  entry: TextBatchEntry,
  options: { readonly nextAction?: string; readonly voicings?: TextSaveVoicings } = {},
): TextBatchSaveDraft | undefined {
  if (entry.state !== "ready" || entry.parsed === undefined) return undefined;
  const data = extendedTextSaveData(asExtendedTextResult(entry.parsed), options.voicings);
  return {
    ...data,
    // V433 FIX4: the Markdown export's provenance rides in the same memo the Deck's preview shows.
    summaryText: entry.memo === undefined ? data.summaryText : `${data.summaryText}\n${entry.memo}`,
    title: entry.ownName ?? data.title,
    ...(entry.bpm === undefined ? {} : { bpm: entry.bpm }),
    ...(entry.key === undefined ? {} : { resolvedKey: entry.key }),
    nextAction: options.nextAction ?? "",
    userEdited: false,
    userVerified: true,
  };
}

/**
 * V433 U20: the input without the blocks that were saved (the separators between what is left are tidied
 * to one before each block and none at the ends). A block that failed stays.
 */
export function removeTextBatchBlocks(
  input: string,
  blocks: readonly TextBatchBlock[],
): string {
  if (blocks.length === 0) return input;
  // V434-R1 H-29: a Markdown block owns its whole section (heading and fence). Removing only its code lines
  // left an empty section behind and added `---` lines that broke the next read.
  const markdown = splitTextProgressionBlocks(input).hasMarkdown;
  const lines = input.split("\n");
  const remove = new Set<number>();
  for (const block of blocks) {
    const start = markdown ? block.sectionStartLine ?? block.startLine : block.startLine;
    const end = markdown ? block.sectionEndLine ?? block.endLine : block.endLine;
    for (let line = start; line <= end; line += 1) remove.add(line);
  }
  // Keep what is left as blocks again: a removed block or a separator ends the block being kept.
  const groups: string[] = [];
  let current: string[] = [];
  const flush = () => {
    while (current.length > 0 && (current[0] ?? "").trim() === "") current.shift();
    while (current.length > 0 && (current[current.length - 1] ?? "").trim() === "") current.pop();
    if (current.length > 0) groups.push(current.join("\n"));
    current = [];
  };
  for (let index = 0; index < lines.length; index += 1) {
    const lineNumber = index + 1;
    const line = lines[index] ?? "";
    if (remove.has(lineNumber) || SEPARATOR.test(line.trim())) {
      flush();
      continue;
    }
    current.push(line);
  }
  flush();
  // The Markdown sections keep their own headings, so no `---` is needed (and adding one changed the batch).
  return groups.join(markdown ? "\n\n" : "\n---\n");
}

/** The text a file drop puts into the input: the file's own text, with the block's name when it has none. */
export function textFromDroppedFile(fileName: string, content: string): string {
  const cleaned = stripYamlFrontMatter(content).replace(/^\uFEFF/u, "");
  const blocks = splitTextProgressionBlocks(cleaned);
  const sole = blocks.blocks.length === 1 ? blocks.blocks[0] : undefined;
  if (sole !== undefined && sole.name === undefined && sole.text.trim() !== "") {
    const name = fileName.replace(/\.(?:txt|md)$/i, "").trim();
    return name === "" ? cleaned : `# ${name}\n${cleaned.replace(/^\s+/u, "")}`;
  }
  return cleaned;
}

/**
 * V433 U20: a `.md` head written as a YAML front matter — line 1 is `---`, and every line up to the next
 * `---` is `key: value` — is not part of the chart.
 */
export function stripYamlFrontMatter(content: string): string {
  const lines = content.split("\n");
  if ((lines[0] ?? "").trim() !== "---") return content;
  let end = -1;
  for (let index = 1; index < lines.length; index += 1) {
    if ((lines[index] ?? "").trim() === "---") {
      end = index;
      break;
    }
  }
  if (end < 0) return content;
  for (let index = 1; index < end; index += 1) {
    if (!/^\s*[A-Za-z0-9_-]+\s*:\s*[^]*$/u.test(lines[index] ?? "")) return content;
  }
  return lines.slice(end + 1).join("\n").replace(/^\n+/u, "");
}
