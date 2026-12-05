import { z } from "zod";
import { parseExtendedTextChordLabel, parseExtendedTextProgression } from "../extendedTextProgression";
import { normalizeScoreSource } from "../textScoreTokenizer";
import { CHORD_SPELLING_HINT, SLOT_LABEL, readDrillChart, type DrillIssue, type ReadChart } from "./chart";
import { keyPrefersFlats, keyScale, noteName, parseDrillKey, parseNoteName, parseVoicingNotes, type DrillKey } from "./notes";
import { DRILL_RULES } from "./rules";
import { drillVoicings, rightHandSets } from "./voicing";
import type { CompingPackV1, DrillKind, DrillPackV1, ProgressionImportV1, SequencePackV1, SlotsPerBeat } from "./types";
import { chordMatchSets, notesMatchChord } from "../voicingShapes";

// ---- the schemas (Zod .strict(): unknown fields are refused) ----

const text = (max: number) => z.string().trim().min(1).max(max);
const base = {
  schemaVersion: z.literal(1),
  title: text(60),
  goal: text(120),
  focus: text(120),
  tags: z.array(text(24)).max(6).optional(),
  key: z.string().min(1).max(4),
  timeSignature: z.enum(["4/4", "3/4"]),
  bpm: z.number().int().min(DRILL_RULES.minBpm).max(DRILL_RULES.maxBpm),
  slotsPerBeat: z.union([z.literal(2), z.literal(3), z.literal(4)]),
  swing: z.number().min(0).max(DRILL_RULES.maxSwing).optional(),
  chart: z.string().min(1).max(400),
};

export const compingPackSchema = z.object({
  ...base,
  kind: z.literal("comping"),
  voicing: z.object({ shape: z.enum(["shell", "rootless", "triad", "quartal"]), tension: z.boolean().optional() }).strict().optional(),
  voicings: z.array(z.string().max(60)).min(1).max(64).optional(),
  pattern: z.object({
    rh: z.array(z.string().max(80)).min(1).max(2),
    lh: z.array(z.string().max(80)).min(1).max(2).optional(),
  }).strict(),
}).strict();

export const sequencePackSchema = z.object({
  ...base,
  kind: z.literal("sequence"),
  hand: z.enum(["rh", "lh"]),
  lines: z.array(z.string().max(200)).min(DRILL_RULES.minBars).max(DRILL_RULES.maxBars),
}).strict();

export const drillPackSchema = z.discriminatedUnion("kind", [compingPackSchema, sequencePackSchema]);

export const progressionImportSchema = z.object({
  schemaVersion: z.literal(1),
  kind: z.literal("progression"),
  title: text(60),
  key: z.string().min(1).max(4),
  timeSignature: z.enum(["4/4", "3/4"]),
  bpm: z.number().int().min(DRILL_RULES.minBpm).max(DRILL_RULES.maxBpm),
  chart: z.string().min(1).max(4000),
  memo: z.string().trim().max(400).optional(),
}).strict();

// ---- 1. taking the JSON out of a pasted reply ----

export type ExtractResult = { ok: true; value: unknown; jsonText: string } | { ok: false; error: DrillIssue };

/** The reply as pasted: words before and after, a ```json fence or none. The first `{ … }` is read. */
export function extractPastedJson(raw: string): ExtractResult {
  const source = raw.replace(/^\uFEFF/, "");
  if (!source.trim()) return { ok: false, error: { path: "貼った文", message: "空です。AI の返事を貼ってください" } };
  if (source.length > DRILL_RULES.maxPasteChars) {
    return { ok: false, error: { path: "貼った文", message: `長すぎます（${DRILL_RULES.maxPasteChars.toLocaleString("ja-JP")} 文字まで）` } };
  }
  const fenced = /```(?:json|JSON)?\s*\n([\s\S]*?)```/.exec(source);
  const region = fenced ? fenced[1]! : source;
  const start = region.indexOf("{");
  if (start < 0) return { ok: false, error: { path: "貼った文", message: "JSON（{ で始まる所）が見つかりません" } };
  let depth = 0; let inString = false; let escaped = false; let end = -1;
  for (let index = start; index < region.length; index += 1) {
    const ch = region[index]!;
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === "\"") inString = false;
      continue;
    }
    if (ch === "\"") inString = true;
    else if (ch === "{") depth += 1;
    else if (ch === "}") { depth -= 1; if (depth === 0) { end = index; break; } }
  }
  if (end < 0) return { ok: false, error: { path: "貼った文", message: "JSON が途中で切れています（最後の } がありません）。返事を全部コピーしてください" } };
  const jsonText = region.slice(start, end + 1);
  // The usual LLM slips that are not JSON: curly quotes and trailing commas.
  const cleaned = jsonText.replace(/[“”]/g, "\"").replace(/,(\s*[}\]])/g, "$1");
  try {
    return { ok: true, value: JSON.parse(cleaned), jsonText };
  } catch {
    return { ok: false, error: { path: "貼った文", message: "JSON として読めません（コメントや、閉じていない \" がないか）" } };
  }
}

// ---- 2. Zod issues in plain Japanese ----

function pathOf(path: readonly PropertyKey[]): string {
  return path.reduce<string>((out, part) => typeof part === "number" ? `${out}[${part}]` : out ? `${out}.${String(part)}` : String(part), "") || "全体";
}

export function zodIssues(error: z.ZodError): DrillIssue[] {
  return error.issues.slice(0, 12).map((issue): DrillIssue => {
    const path = pathOf(issue.path);
    switch (issue.code) {
      case "unrecognized_keys": return { path, message: `知らない項目 ${issue.keys.join("・")} があります。消してください` };
      case "invalid_type": return { path, message: issue.input === undefined ? "必要です" : `型が違います（${issue.expected} にしてください）` };
      case "too_small": return { path, message: issue.origin === "string" ? "空にはできません" : issue.origin === "array" ? `${String(issue.minimum)} 個以上にしてください` : `${String(issue.minimum)} 以上にしてください` };
      case "too_big": return { path, message: issue.origin === "string" ? `${String(issue.maximum)} 文字までにしてください` : issue.origin === "array" ? `${String(issue.maximum)} 個までにしてください` : `${String(issue.maximum)} 以下にしてください` };
      case "invalid_value": return { path, message: `使える値は ${issue.values.map((value) => JSON.stringify(value)).join("・")} です` };
      case "invalid_union": return { path, message: path === "slotsPerBeat" ? "2・3・4 のどれかにしてください" : "形が違います" };
      default: return { path, message: "形が違います" };
    }
  });
}

// ---- 3. the pack's own rules ----

export type PasteReadResult =
  | { ok: true; kind: DrillKind; pack: DrillPackV1; chart: ReadChart; warnings: readonly DrillIssue[]; jsonText: string }
  | { ok: true; kind: "progression"; progression: ProgressionImportV1; chart: ReadChart; jsonText: string }
  | { ok: false; errors: readonly DrillIssue[]; jsonText?: string };

const KIND_NAME: Readonly<Record<DrillKind | "progression", string>> = { comping: "バッキング", sequence: "単音ライン", progression: "コード進行" };

/** The 1 小節 cells of a pattern: spaces and | are only for reading. */
export function patternCells(row: string): string[] {
  return [...row.replace(/[\s|]/g, "")];
}

export function lineTokens(row: string): string[] {
  return row.replace(/\|/g, " ").trim().split(/\s+/).filter(Boolean);
}

export function maxBpmFor(slotsPerBeat: SlotsPerBeat): number {
  return Math.min(DRILL_RULES.maxBpm, Math.floor(60_000 / (DRILL_RULES.minSlotMs * slotsPerBeat)));
}

function commonIssues(pack: DrillPackV1): DrillIssue[] {
  const issues: DrillIssue[] = [];
  if (!parseDrillKey(pack.key)) issues.push({ path: "key", message: `「${pack.key}」は読めません（C・Eb・F#・Am のように）` });
  if (pack.slotsPerBeat === 3 && pack.swing !== undefined && pack.swing > 0) issues.push({ path: "swing", message: "slotsPerBeat が 3（3連）の時は書けません" });
  const maxBpm = maxBpmFor(pack.slotsPerBeat);
  if (pack.bpm > maxBpm) issues.push({ path: "bpm", message: `${SLOT_LABEL[pack.slotsPerBeat]}では ${maxBpm} 以下にしてください（1 マスが ${DRILL_RULES.minSlotMs}ms より短くなります）` });
  return issues;
}

function compingIssues(pack: CompingPackV1, chart: ReadChart): DrillIssue[] {
  const issues: DrillIssue[] = [];
  const meter = `${pack.timeSignature}・${SLOT_LABEL[pack.slotsPerBeat]}`;
  const check = (hand: "rh" | "lh", rows: readonly string[], allowed: string) => {
    rows.forEach((row, index) => {
      const cells = patternCells(row);
      const bad = [...new Set(cells.filter((cell) => !allowed.includes(cell)))];
      if (bad.length) issues.push({ path: `pattern.${hand}[${index}]`, message: `使えない記号 ${bad.map((cell) => `「${cell}」`).join("")} があります（使えるのは ${[...allowed].join(" ")}）` });
      if (cells.length !== chart.slotsPerBar) issues.push({ path: `pattern.${hand}[${index}]`, message: `${meter}では ${chart.slotsPerBar} マス必要ですが、${cells.length} マスです` });
    });
  };
  check("rh", pack.pattern.rh, "X>P~.");
  if (pack.pattern.lh) {
    check("lh", pack.pattern.lh, "B5~.");
    if (pack.pattern.lh.length !== pack.pattern.rh.length) issues.push({ path: "pattern.lh", message: `rh と同じ ${pack.pattern.rh.length} 個にしてください（今は ${pack.pattern.lh.length} 個）` });
  }
  if (!pack.pattern.rh.some((row) => /[X>P]/.test(row))) issues.push({ path: "pattern.rh", message: "打つマス（X）が 1 つもありません" });
  if (pack.voicings) issues.push(...writtenVoicingIssues(pack, chart));
  if (!issues.length) {
    const voicings = drillVoicings(chart.chords, pack.voicing);
    chart.chords.forEach((entry, index) => {
      if (!voicings[index]!.rh.length) issues.push({ path: `chart の ${Math.floor(entry.startSlot / chart.slotsPerBar) + 1} 小節目`, message: `${entry.label} は押さえ方を作れません（使える書き方: ${CHORD_SPELLING_HINT}）` });
    });
  }
  return issues;
}

const PC_NAMES_SHARP = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const PC_NAMES_FLAT = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];

/** Sharps only in the sharp keys (G D A E B F♯ majors and their minors); C / Am and the flat keys spell with flats. */
function pitchClassNames(key: DrillKey | undefined): readonly string[] {
  const sharpMajors = new Set([7, 2, 9, 4, 11, 6]);
  return key && sharpMajors.has(key.minor ? (key.tonic + 3) % 12 : key.tonic) ? PC_NAMES_SHARP : PC_NAMES_FLAT;
}

/** Why written notes do not make the chord (the comping and the progression share this sentence). */
function chordMatchMessage(label: string, sets: ReturnType<typeof rightHandSets>, notes: readonly number[], names: readonly string[]): string {
  const pcs = new Set(notes.map((note) => ((note % 12) + 12) % 12));
  const outside = [...pcs].filter((pc) => !sets.allowed.has(pc) && !sets.tones.has(pc)).map((pc) => names[pc]!);
  const missing = [...sets.required].filter((pc) => !pcs.has(pc)).map((pc) => names[pc]!);
  const parts = [
    ...(outside.length ? [`コードに無い音 ${outside.join("・")}`] : []),
    ...(missing.length ? [`無いと ${label} に聞こえない音 ${missing.join("・")}`] : []),
  ];
  return `${label} の音になっていません（${parts.join("、") || "音の組み合わせが合いません"}）`;
}

/** V420-UI-1: the right hands the pack wrote — one per chord, C3–C6, 2–6 notes, and the chord's notes (the slash bass is the left hand's). */
function writtenVoicingIssues(pack: CompingPackV1, chart: ReadChart): DrillIssue[] {
  const written = pack.voicings ?? [];
  if (written.length !== chart.chords.length) {
    return [{ path: "voicings", message: `chart のコードは ${chart.chords.length} 個（${chart.chords.map((entry) => entry.label).join(" ")}）ですが、${written.length} 個です。コード 1 つに 1 つ、出てくる順に書いてください` }];
  }
  const key = parseDrillKey(pack.key);
  const names = pitchClassNames(key);
  const issues: DrillIssue[] = [];
  written.forEach((text, index) => {
    const entry = chart.chords[index]!;
    const path = `voicings[${index}]（${entry.label}）`;
    const notes = parseVoicingNotes(text);
    if (!notes) { issues.push({ path, message: `「${text}」を読めません（"A3 C4 E4 G4" のように、音名を空白で区切って）` }); return; }
    if (notes.length < 2 || notes.length > 6) { issues.push({ path, message: `2〜6 音にしてください（今は ${notes.length} 音）` }); return; }
    if (notes[0]! < 48 || notes[notes.length - 1]! > 84) { issues.push({ path, message: "C3〜C6 の間で書いてください（左手のベースは書かない）" }); return; }
    const sets = rightHandSets(entry.chord);
    if (notesMatchChord(sets, notes)) return;
    issues.push({ path, message: chordMatchMessage(entry.label, sets, notes, names) });
  });
  return issues;
}

// ---- V420-REL 1-2 f: the `{ … }` after each chord of a progression ----

/** The written chords of a progression chart and the `{ … }` they carry. */
export interface ProgressionVoicings {
  /** The chart the drill reader sees: the braces are gone, so every other character keeps its offset. */
  readonly masked: string;
  /** The chart as the create screen shows it (the braces are gone). */
  readonly plain: string;
  /** The `{ … }` of one chord, keyed by the offset in `masked` where that chord's name ends. */
  readonly braces: ReadonlyMap<number, string>;
}

/**
 * V420-REL 1-2 f: a chord's `{ }` follows its name (spaces or tabs may sit between); `%` `=` `_` carry none, and a
 * `{ }` that does not follow a chord is left alone for the chart reader to report.
 */
export function readProgressionVoicings(chart: string): ProgressionVoicings {
  const braces = new Map<number, string>();
  let masked = "";
  let plain = "";
  let index = 0;
  while (index < chart.length) {
    const open = chart.indexOf("{", index);
    if (open < 0) { masked += chart.slice(index); plain += chart.slice(index); break; }
    const close = chart.indexOf("}", open + 1);
    if (close < 0 || chart.slice(open + 1, close).includes("{")) {
      masked += chart.slice(index, open + 1);
      plain += chart.slice(index, open + 1);
      index = open + 1;
      continue;
    }
    // The word just before `{`: spaces or tabs may sit between the chord and its braces, but not a bar line or a line break.
    let wordEnd = open;
    while (wordEnd > index && (chart[wordEnd - 1] === " " || chart[wordEnd - 1] === "\t")) wordEnd -= 1;
    let wordStart = wordEnd;
    while (wordStart > index && !" \t|\r\n".includes(chart[wordStart - 1]!)) wordStart -= 1;
    const word = chart.slice(wordStart, wordEnd);
    const prefix = chart.slice(index, wordStart);
    if (!word || !parseExtendedTextChordLabel(word)) {
      masked += chart.slice(index, close + 1);
      plain += chart.slice(index, close + 1);
    } else {
      masked += prefix + word;
      plain += prefix + word;
      braces.set(masked.length, chart.slice(open + 1, close));
    }
    index = close + 1;
  }
  return { masked, plain, braces };
}

/** V420-REL 1-2 f: every chord of the chart carries `{ }` with 3–6 notes, C2–C6, its bass at the bottom and the chord's notes above. */
function progressionVoicingIssues(progression: ProgressionImportV1, voicings: ProgressionVoicings): DrillIssue[] {
  const parsed = parseExtendedTextProgression(voicings.masked, { beat: progression.timeSignature });
  const names = pitchClassNames(parseDrillKey(progression.key));
  const issues: DrillIssue[] = [];
  for (const slot of parsed.slots) {
    const label = slot.raw.trim();
    // `%` repeats, `=` holds and `_` rests: none of them needs a `{ }`.
    if (label === "%" || label === "=" || label === "_" || /^N\.C\.$/i.test(label)) continue;
    const chord = slot.chord;
    // An unreadable chord is the chart reader's to report.
    if (!chord) continue;
    const inner = voicings.braces.get(slot.span.end);
    if (inner === undefined) {
      issues.push({ path: "chart", message: `${label} の押さえ方がありません。コード名のすぐ後に { } で書いてください` });
      continue;
    }
    const tokens = inner.replace(/[,;]/g, " ").trim().split(/\s+/).filter(Boolean);
    const unreadable = tokens.find((token) => parseNoteName(normalizeScoreSource(token)) === undefined);
    if (unreadable !== undefined) {
      issues.push({ path: "chart", message: `${label} の { } の中の「${unreadable}」は読めません（F#4・Bb3 のように）` });
      continue;
    }
    const notes = tokens.map((token) => parseNoteName(normalizeScoreSource(token))!).sort((left, right) => left - right);
    if (notes.length < 3 || notes.length > 6) {
      issues.push({ path: "chart", message: `${label} の押さえ方は 3〜6 音にしてください（今は ${notes.length} 音）` });
      continue;
    }
    if (notes[0]! < 36 || notes[notes.length - 1]! > 84) {
      issues.push({ path: "chart", message: `${label} の押さえ方は C2〜C6 の間で書いてください` });
      continue;
    }
    const bassPc = ((chord.bass ?? chord.root) % 12 + 12) % 12;
    if (((notes[0]! % 12) + 12) % 12 !== bassPc) {
      issues.push({ path: "chart", message: `${label} の一番低い音は ${names[bassPc]!} にしてください` });
      continue;
    }
    // The lowest note is the left hand's bass: the rest must make the chord.
    const sets = rightHandSets(chord);
    const right = notes.slice(1);
    if (!notesMatchChord(sets, right)) issues.push({ path: "chart", message: chordMatchMessage(label, sets, right, names) });
  }
  return issues;
}

function sequenceIssues(pack: SequencePackV1, chart: ReadChart): { errors: DrillIssue[]; warnings: DrillIssue[] } {
  const errors: DrillIssue[] = [];
  const warnings: DrillIssue[] = [];
  if (pack.lines.length !== chart.bars) {
    errors.push({ path: "lines", message: `${chart.bars} 個必要ですが（chart が ${chart.bars} 小節）、${pack.lines.length} 個です` });
    return { errors, warnings };
  }
  const key = parseDrillKey(pack.key);
  const scale = key ? keyScale(key) : new Set<number>();
  const flats = key ? keyPrefersFlats(key) : false;
  let previous: { pitch: number; where: string } | undefined;
  let anyNote = false;
  pack.lines.forEach((row, bar) => {
    const tokens = lineTokens(row);
    if (tokens.length !== chart.slotsPerBar) {
      errors.push({ path: `lines[${bar}]`, message: `${chart.slotsPerBar} マス必要ですが、${tokens.length} 個です` });
      return;
    }
    tokens.forEach((token, slot) => {
      if (token === "~") return;
      if (token === ".") { previous = undefined; return; }
      const pitch = parseNoteName(token);
      const where = `lines[${bar}] の ${slot + 1} 個目`;
      if (pitch === undefined) {
        errors.push({ path: where, message: `「${token}」は読めません（F4・F#4・Bb4 の形で。A0〜C8）` });
        return;
      }
      anyNote = true;
      const absolute = bar * chart.slotsPerBar + slot;
      const chordEntry = [...chart.chords].reverse().find((entry) => entry.startSlot <= absolute) ?? chart.chords[0]!;
      const sets = chordMatchSets(chordEntry.chord);
      const pc = ((pitch % 12) + 12) % 12;
      if (!sets.allowed.has(pc) && !sets.tones.has(pc) && !scale.has(pc)) {
        warnings.push({ path: where, message: `${token} は ${chordEntry.label} の音でも、キーの音でもありません（経過音なら、そのままで構いません）` });
      }
      if (previous && Math.abs(pitch - previous.pitch) > 12) {
        warnings.push({ path: where, message: `前の音から 1 オクターブを超えて跳んでいます（${noteName(previous.pitch, flats)}→${token}）` });
      }
      previous = { pitch, where };
    });
  });
  if (!errors.length && !anyNote) errors.push({ path: "lines", message: "音が 1 つもありません" });
  return { errors, warnings };
}

/**
 * Reads a pasted LLM reply for the kind chosen on the create screen. Errors stop the save; warnings are only
 * shown (a sequence's outside notes and big leaps, requirements §1.5).
 */
export function readPastedPack(raw: string, expected: DrillKind | "progression"): PasteReadResult {
  const extracted = extractPastedJson(raw);
  if (!extracted.ok) return { ok: false, errors: [extracted.error] };
  const { value, jsonText } = extracted;
  const kind = typeof value === "object" && value !== null ? (value as { kind?: unknown }).kind : undefined;
  if (kind !== expected) {
    const got = typeof kind === "string" && kind in KIND_NAME ? `「${KIND_NAME[kind as DrillKind]}」（${kind}）` : JSON.stringify(kind ?? null);
    return { ok: false, jsonText, errors: [{ path: "kind", message: `"${expected}" にしてください（選んだ種類は${KIND_NAME[expected]}、返事は ${got}）` }] };
  }
  if (expected === "progression") {
    const parsed = progressionImportSchema.safeParse(value);
    if (!parsed.success) return { ok: false, jsonText, errors: zodIssues(parsed.error) };
    const progression = parsed.data as ProgressionImportV1;
    const errors: DrillIssue[] = [];
    if (!parseDrillKey(progression.key)) errors.push({ path: "key", message: `「${progression.key}」は読めません（C・Eb・F#・Am のように）` });
    // V420-REL 1-2 f: the chart the drill reads has no `{ }`; the braces are checked chord by chord.
    const voicings = readProgressionVoicings(progression.chart);
    const chart = readDrillChart(voicings.masked, progression.timeSignature, 4, { minBars: 1, maxBars: 64 });
    if (!chart.ok) return { ok: false, jsonText, errors: [...errors, ...chart.errors] };
    if (errors.length) return { ok: false, jsonText, errors };
    errors.push(...progressionVoicingIssues(progression, voicings));
    if (errors.length) return { ok: false, jsonText, errors };
    return { ok: true, kind: "progression", progression, chart, jsonText };
  }
  const parsed = drillPackSchema.safeParse(value);
  if (!parsed.success) return { ok: false, jsonText, errors: zodIssues(parsed.error) };
  const pack = parsed.data as DrillPackV1;
  const errors = commonIssues(pack);
  const chart = readDrillChart(pack.chart, pack.timeSignature, pack.slotsPerBeat, { minBars: DRILL_RULES.minBars, maxBars: DRILL_RULES.maxBars });
  if (!chart.ok) return { ok: false, jsonText, errors: [...errors, ...chart.errors] };
  if (pack.kind === "comping") {
    errors.push(...compingIssues(pack, chart));
    return errors.length ? { ok: false, jsonText, errors } : { ok: true, kind: "comping", pack, chart, warnings: [], jsonText };
  }
  const sequence = sequenceIssues(pack, chart);
  errors.push(...sequence.errors);
  return errors.length ? { ok: false, jsonText, errors } : { ok: true, kind: "sequence", pack, chart, warnings: sequence.warnings, jsonText };
}

/** A stored pack read back (already passed once): the same rules, without the paste extraction. */
export function readStoredPack(pack: DrillPackV1): ReadChart | undefined {
  const result = readPastedPack(JSON.stringify(pack), pack.kind);
  return result.ok ? result.chart : undefined;
}
