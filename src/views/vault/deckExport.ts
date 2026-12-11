/**
 * V433 U18: the Deck's 「書き出す」 makes a folder a person can carry to another app. The pure half lives here —
 * which progressions are written, in what order, the JSON, and the names inside the folder. The Tauri half
 * (choosing the destination, creating the new folder, writing the files) is `deckExportService.ts`.
 *
 * The chord times are the MIDI file's own: the chord order, `startBeat` and `durationBeats` come from the model
 * `buildProgressionMidi` builds (`progressionToMidiModel`), so the JSON and the `.mid` file never disagree.
 */
import { loopVaultBuildInfo } from "../../buildInfo";
import { pitchClassFromNoteToken, accidentalPreferenceForKey } from "../../domain/chords";
import { chordPitchClasses } from "../../domain/chordVoicing";
import { degreeOf } from "../../domain/harmony/degrees";
import { buildProgressionMidi } from "../../domain/midiExport";
import { beatsToTicks, savedProgressionToMidiInput } from "../../domain/midiExport/model";
import {
  PROGRESSION_MIDI_PPQ,
  type MidiExportChordEvent,
  type MidiExportVoicingSource,
  type ProgressionMidiExportResult,
} from "../../domain/midiExport/types";
import { canonicalManualTag, classifyProgression } from "../../domain/progressionClassification/mod";
import type {
  ChordQuality,
  ChordSymbol,
  ChordTimelineItem,
  SavedProgressionBlock,
  Tension,
  VaultFolder,
} from "../../domain/types";
import type { VaultRow } from "./vaultLibrary";

export const DECK_EXPORT_FORMAT = "harmodeck.progressions";
export const DECK_EXPORT_VERSION = 1;
export const DECK_EXPORT_JSON_FILE = "harmodeck-progressions.json";
export const DECK_EXPORT_UNCLASSIFIED_FOLDER = "未分類";
/** V433 U18 §4: a Windows file or folder name is at most 80 characters. */
export const DECK_EXPORT_MAX_SEGMENT_LENGTH = 80;

/** The parts of a Deck row the export needs (a `VaultRow`). */
export type DeckExportRow = Pick<VaultRow, "idea" | "block" | "name" | "folderId">;

export interface DeckExportInput {
  rows: readonly DeckExportRow[];
  folders: readonly VaultFolder[];
  /** For tests: the local time with offset the JSON header says. */
  exportedAt?: string;
  /** For tests: the app version the JSON header says; the running app's version by default. */
  appVersion?: string;
}

/** One file of the bundle; `contents` is the JSON text or the MIDI bytes as Base64 (V433 U18 §4). */
export interface DeckExportFile {
  relativePath: string;
  contents: string;
  encoding: "utf8" | "base64";
}

export interface DeckExportPlan {
  files: DeckExportFile[];
  json: string;
  /** How many progressions the JSON holds. */
  total: number;
  /** How many progressions have no MIDI file (the JSON says why). */
  midiSkipped: number;
}

export interface HarmodeckProgressionChordV1 {
  /** The position in the Deck's saved block (not the MIDI model's normalised one). */
  bar: number;
  beat: number;
  startBeat: number;
  durationBeats: number;
  label: string;
  root: number;
  rootName: string;
  quality: ChordQuality;
  tensions: Tension[];
  omissions: ("3" | "5")[];
  altered: boolean;
  bass: number | null;
  bassName: string | null;
  degree: string | null;
  pitchClasses: number[];
  voicing: number[] | null;
  voicingSource: MidiExportVoicingSource | null;
}

export interface HarmodeckProgressionV1 {
  id: string;
  name: string;
  folder: string | null;
  tags: string[];
  autoTags: string[];
  favorite: boolean;
  memo: string;
  key: string | null;
  bpm: number | null;
  timeSignature: string | null;
  lengthBars: number | null;
  line: string;
  midiFile: string | null;
  midiSkippedReason?: string;
  chords: HarmodeckProgressionChordV1[];
}

export interface HarmodeckProgressionsDocumentV1 {
  format: typeof DECK_EXPORT_FORMAT;
  version: typeof DECK_EXPORT_VERSION;
  exportedAt: string;
  app: { name: "HarmoDeck"; version: string };
  progressions: HarmodeckProgressionV1[];
}

/** The store calls the export needs: the Deck's own flush and the state it leaves behind. */
export interface DeckExportFlushDependencies {
  flush(): Promise<void>;
  getState(): { unsaved: boolean; error?: string };
}

export type DeckExportFlushResult = { ok: true } | { ok: false; message: string };

/**
 * V433 U18 §2-1: the same flush the Deck's own backup export does (V432-R #15). A change the flush could not
 * save stops the export before anything is written.
 */
export async function flushBeforeDeckExport(
  dependencies: DeckExportFlushDependencies,
): Promise<DeckExportFlushResult> {
  await dependencies.flush();
  const state = dependencies.getState();
  if (!state.unsaved) return { ok: true };
  const cause = state.error ? `（${state.error}）` : "";
  return { ok: false, message: `保存できていない変更があるため、書き出しを中止しました。${cause}` };
}

/** V433 U18 §3: a local time with its offset, as the JSON's `exportedAt` (2026-12-10T12:00:00+09:00). */
export function localIsoTimestamp(date: Date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  const offset = -date.getTimezoneOffset();
  const sign = offset >= 0 ? "+" : "-";
  const absolute = Math.abs(offset);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}${sign}${pad(Math.floor(absolute / 60))}:${pad(absolute % 60)}`;
}

/**
 * V433 U18 §4: a file or folder name Windows accepts. The characters it refuses and the control characters
 * become `_`, trailing spaces and dots go, the name stops at 80 characters, and a reserved device name gains a
 * trailing `_`.
 */
export function sanitizeExportSegment(value: string, fallback = "_"): string {
  const replaced = replaceWindowsInvalidCharacters(value);
  const limited = [...stripTrailingDotsAndSpaces(replaced)].slice(0, DECK_EXPORT_MAX_SEGMENT_LENGTH).join("");
  const base = stripTrailingDotsAndSpaces(limited) || fallback;
  const stem = base.split(".")[0] ?? "";
  return /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/.test(stem.toUpperCase())
    ? `${stem}_${base.slice(stem.length)}`
    : base;
}

const WINDOWS_INVALID_CHARACTERS = "<>:\"/\\|?*";

/** Windows refuses these characters, and keeps neither a control character nor a trailing space or dot. */
function replaceWindowsInvalidCharacters(value: string): string {
  let replaced = "";
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0;
    replaced += code <= 0x1f || code === 0x7f || WINDOWS_INVALID_CHARACTERS.includes(character) ? "_" : character;
  }
  return replaced;
}

/**
 * V433 U18 §4: the same name twice in one folder gets ` (2)`, ` (3)` … The comparison is case-insensitive
 * because Windows is. A name that already has the base's own 80 characters loses the tail rather than the number.
 */
export function uniqueExportName(base: string, taken: Set<string>): string {
  let candidate = base;
  for (let number = 2; taken.has(candidate.toLowerCase()); number += 1) {
    const suffix = ` (${number})`;
    const head = [...base].slice(0, Math.max(1, DECK_EXPORT_MAX_SEGMENT_LENGTH - suffix.length)).join("");
    candidate = `${stripTrailingDotsAndSpaces(head)}${suffix}`;
  }
  taken.add(candidate.toLowerCase());
  return candidate;
}

/** V433 U18 §4: the Base64 text a MIDI file travels in (an array of numbers would be three to four times bigger). */
export function encodeBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x2000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
}

export interface DeckExportGroup {
  folderId?: string;
  folderName: string | null;
  rows: DeckExportRow[];
}

/**
 * V433 U18 §1: the folders by name (`sortedFolders`), each folder's rows in `byFolder` order, 未分類 last.
 * A row pointing at a folder the Deck no longer has counts as 未分類, as the list does.
 */
export function groupRowsForExport(
  rows: readonly DeckExportRow[],
  folders: readonly VaultFolder[],
): DeckExportGroup[] {
  const known = new Set(folders.map((folder) => folder.id));
  const byFolder = new Map<string | undefined, DeckExportRow[]>();
  for (const row of rows) {
    const folderId = row.folderId && known.has(row.folderId) ? row.folderId : undefined;
    byFolder.set(folderId, [...(byFolder.get(folderId) ?? []), row]);
  }
  const groups: DeckExportGroup[] = [];
  const sortedFolders = [...folders].sort((left, right) => left.name.localeCompare(right.name, "ja"));
  for (const folder of sortedFolders) {
    const children = byFolder.get(folder.id);
    if (children?.length) groups.push({ folderId: folder.id, folderName: folder.name, rows: children });
  }
  const unclassified = byFolder.get(undefined);
  if (unclassified?.length) groups.push({ folderName: null, rows: unclassified });
  return groups;
}

/** V433 U18 §3: one chord of a progression, timed as the MIDI model times it. */
interface ExportTimedChord {
  saved: ChordTimelineItem;
  chord: ChordSymbol;
  startBeat: number;
  durationBeats: number;
  voicing: number[] | null;
  voicingSource: MidiExportVoicingSource | null;
}

interface ExportTiming {
  chords: ExportTimedChord[];
  midi?: ProgressionMidiExportResult;
  skippedReason?: string;
}

/**
 * V433 U18 §3: the MIDI model's chord order is by start beat, then by the saved event's own order. The saved
 * block's chords are put in that same order here, so model event `i` describes saved chord `i` — the structure
 * itself is read from the model's own chord object, never by its position in the saved array.
 */
function orderedMidiEvents(input: { events: readonly MidiExportChordEvent[] }) {
  return input.events
    .map((event, index) => ({ event, index }))
    .sort((left, right) => sortableBeat(left.event.startBeats) - sortableBeat(right.event.startBeats)
      || left.index - right.index);
}

function sortableBeat(value: number): number {
  return Number.isFinite(value) ? value : Number.MAX_SAFE_INTEGER;
}

function buildExportTiming(block: SavedProgressionBlock, ideaBpm: number | undefined): ExportTiming {
  const input = savedProgressionToMidiInput(block, { ideaBpm });
  const ordered = orderedMidiEvents(input);
  const firstStart = ordered.length ? sortableBeat(ordered[0]!.event.startBeats) : 0;
  let midi: ProgressionMidiExportResult | undefined;
  let skippedReason: string | undefined;
  try {
    midi = buildProgressionMidi(block, { ideaBpm });
  } catch (error) {
    skippedReason = error instanceof Error ? error.message : "MIDI を作れませんでした";
  }
  const chords = ordered.map(({ event, index }, position): ExportTimedChord => {
    const saved = block.chords[index]!;
    if (midi) {
      const normalized = midi.events[position]!;
      const notes = normalized.midiNotes;
      return {
        saved,
        chord: normalized.chord ?? saved.chord,
        startBeat: normalized.startTick / midi.ppq,
        durationBeats: normalized.durationTicks / midi.ppq,
        voicing: notes.length ? [...notes] : null,
        voicingSource: notes.length ? normalized.voicingSource ?? null : null,
      };
    }
    const startBeat = Number.isFinite(event.startBeats)
      ? beatsToTicks(event.startBeats - firstStart) / PROGRESSION_MIDI_PPQ
      : event.startBeats;
    const durationBeats = Number.isFinite(event.durationBeats)
      ? beatsToTicks(event.durationBeats) / PROGRESSION_MIDI_PPQ
      : event.durationBeats;
    const notes = [...new Set(event.voicing?.midiNotes ?? [])].sort((left, right) => left - right);
    return {
      saved,
      chord: saved.chord,
      startBeat,
      durationBeats,
      voicing: notes.length ? notes : null,
      voicingSource: notes.length ? event.voicing?.source ?? null : null,
    };
  });
  return { chords, ...(midi ? { midi } : {}), ...(skippedReason ? { skippedReason } : {}) };
}

/**
 * V433 U18 §3: `line` is the progression as one line of bars, from the Deck's own bar numbers. A bar with two
 * or more chord starts lists them with spaces, a bar that only continues the previous chord is `%`, and a bar
 * in which nothing sounds is `N.C.`.
 */
function progressionLine(block: SavedProgressionBlock, chords: readonly ExportTimedChord[]): string {
  if (!chords.length) return "";
  const perBar = beatsPerBarOf(block.timeSignature);
  const firstBar = block.startBar ?? Math.min(...chords.map((chord) => chord.saved.bar));
  const lastCoveredBar = Math.max(...chords.map((chord) => {
    const start = (chord.saved.bar - 1) * perBar + (chord.saved.beat - 1);
    return Math.ceil((start + chord.durationBeats) / perBar);
  }));
  const declaredLastBar = block.endBar
    ?? (block.lengthBars === undefined ? lastCoveredBar : firstBar + block.lengthBars - 1);
  const lastBar = Math.max(firstBar, lastCoveredBar, declaredLastBar);
  const cells: string[] = [];
  for (let bar = firstBar; bar <= lastBar; bar += 1) {
    const onsets = chords.filter((chord) => chord.saved.bar === bar);
    if (onsets.length) {
      cells.push(onsets.map((chord) => chord.chord.label).join(" "));
      continue;
    }
    const barStart = (bar - 1) * perBar;
    const sounding = chords.some((chord) => {
      const start = (chord.saved.bar - 1) * perBar + (chord.saved.beat - 1);
      return start < barStart + perBar - 1e-9 && start + chord.durationBeats > barStart + 1e-9;
    });
    cells.push(sounding ? "%" : "N.C.");
  }
  return `| ${cells.join(" | ")} |`;
}

function beatsPerBarOf(timeSignature: string | undefined): number {
  const match = /^(\d+)\/(\d+)$/.exec(timeSignature ?? "");
  if (!match) return 4;
  const numerator = Number(match[1]);
  const denominator = Number(match[2]);
  return numerator > 0 && denominator > 0 ? numerator * 4 / denominator : 4;
}

/**
 * V433 U18 §3: the two spellings the author sees must survive (`Bb7` stays `Bb`, `A#7` stays `A#`); when the
 * label cannot say it, the key's direction decides, and with no key the flat spelling is used.
 */
function chordRootName(chord: ChordSymbol, key: string | null): string {
  const match = /^([A-G](?:#|b)*)/.exec(asciiNoteText(chord.label));
  if (match && pitchClassFromNoteToken(match[1]!) === normalizePc(chord.root)) return match[1]!;
  return spellPitchClass(chord.root, key);
}

function chordBassName(chord: ChordSymbol, key: string | null): string | null {
  if (chord.bass === undefined) return null;
  const match = /([A-G](?:#|b)*)$/.exec(asciiNoteText(chord.label));
  if (match && pitchClassFromNoteToken(match[1]!) === normalizePc(chord.bass)) return match[1]!;
  return spellPitchClass(chord.bass, key);
}

function asciiNoteText(label: string): string {
  return label.replace(/♭/g, "b").replace(/♯/g, "#");
}

function spellPitchClass(pitchClass: number, key: string | null): string {
  const preference = accidentalPreferenceForKey(key ?? undefined) ?? "flat";
  return (preference === "sharp" ? SHARP_NOTE_NAMES : FLAT_NOTE_NAMES)[normalizePc(pitchClass)]!;
}

const SHARP_NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"] as const;
const FLAT_NOTE_NAMES = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"] as const;

/**
 * V433 U18 §3: an altered dominant has no fixed tone list in the app; the five colours its text audition uses
 * (root, 3, ♭7, ♯9, ♯5) stand in, so the JSON still describes the chord.
 */
const ALTERED_PITCH_INTERVALS = [0, 4, 10, 3, 8] as const;

function pitchClassesForExport(chord: ChordSymbol): number[] {
  const classes = chordPitchClasses(chord);
  if (classes.length || !chord.altered) return classes;
  return ALTERED_PITCH_INTERVALS.map((interval) => normalizePc(chord.root + interval));
}

/** V433 U18 §3: the auto tags the list shows, minus the ones the author set by hand and the suppressed ones. */
function autoTagsOf(block: SavedProgressionBlock, key: string | null): string[] {
  const classification = classifyProgression({ block, key: key ?? undefined });
  const manual = new Set(block.tags.map(canonicalManualTag));
  return [...new Set([
    ...classification.sourceTags,
    ...classification.featureTags,
    ...classification.useTags,
    ...classification.moodTags,
  ].map((tag) => tag.tagId))].filter((tagId) => !manual.has(tagId));
}

function buildProgressionEntry(
  row: DeckExportRow,
  folderName: string | null,
  midiFile: string | null,
  timing: ExportTiming,
): HarmodeckProgressionV1 {
  const { idea, block } = row;
  const key = block.detectedKey ?? idea.key ?? null;
  const chords = timing.chords.map((timed) => ({
    bar: timed.saved.bar,
    beat: timed.saved.beat,
    startBeat: timed.startBeat,
    durationBeats: timed.durationBeats,
    label: timed.chord.label,
    root: timed.chord.root,
    rootName: chordRootName(timed.chord, key),
    quality: timed.chord.quality,
    tensions: [...timed.chord.tensions],
    omissions: [...(timed.chord.omissions ?? [])],
    altered: timed.chord.altered === true,
    bass: timed.chord.bass ?? null,
    bassName: chordBassName(timed.chord, key),
    degree: degreeOf(timed.chord, key ?? undefined)?.label ?? null,
    pitchClasses: pitchClassesForExport(timed.chord),
    voicing: timed.voicing,
    voicingSource: timed.voicingSource,
  }));
  return {
    id: block.id,
    name: row.name,
    folder: folderName,
    tags: [...block.tags],
    autoTags: autoTagsOf(block, key),
    favorite: block.pinned === true,
    memo: block.memo ?? "",
    key,
    bpm: block.bpm ?? null,
    timeSignature: block.timeSignature ?? null,
    lengthBars: block.lengthBars ?? null,
    line: progressionLine(block, timing.chords),
    midiFile,
    ...(midiFile === null ? { midiSkippedReason: timing.skippedReason ?? "MIDI を作れませんでした" } : {}),
    chords,
  };
}

/**
 * V433 U18: the whole bundle. The JSON file comes first, then each progression's `.mid` in the Deck's order.
 * Nothing outside the chosen progressions is read: practice records, confidences, warnings and the source
 * file's name stay in the Deck.
 */
export function buildDeckExport(input: DeckExportInput): DeckExportPlan {
  const groups = groupRowsForExport(input.rows, input.folders);
  const files: DeckExportFile[] = [];
  const progressions: HarmodeckProgressionV1[] = [];
  const takenFolderNames = new Set<string>();
  let midiSkipped = 0;
  for (const group of groups) {
    const baseName = group.folderName === null
      ? DECK_EXPORT_UNCLASSIFIED_FOLDER
      : sanitizeExportSegment(group.folderName, "フォルダ");
    const folderSegment = uniqueExportName(baseName, takenFolderNames);
    const takenFileNames = new Set<string>();
    for (const row of group.rows) {
      const timing = buildExportTiming(row.block, row.idea.bpm);
      let midiFile: string | null = null;
      if (timing.midi) {
        const fileName = uniqueExportName(sanitizeExportSegment(row.name, "進行"), takenFileNames);
        midiFile = `midi/${folderSegment}/${ensureMidiExtension(fileName)}`;
        files.push({
          relativePath: midiFile,
          contents: encodeBase64(timing.midi.bytes),
          encoding: "base64",
        });
      } else {
        midiSkipped += 1;
      }
      progressions.push(buildProgressionEntry(row, group.folderName, midiFile, timing));
    }
  }
  const document: HarmodeckProgressionsDocumentV1 = {
    format: DECK_EXPORT_FORMAT,
    version: DECK_EXPORT_VERSION,
    exportedAt: input.exportedAt ?? localIsoTimestamp(),
    app: { name: "HarmoDeck", version: input.appVersion ?? loopVaultBuildInfo.version },
    progressions,
  };
  const json = `${JSON.stringify(document, null, 2)}\n`;
  files.unshift({ relativePath: DECK_EXPORT_JSON_FILE, contents: json, encoding: "utf8" });
  return { files, json, total: progressions.length, midiSkipped };
}

function ensureMidiExtension(name: string): string {
  return /\.midi?$/i.test(name) ? name : `${name}.mid`;
}

function stripTrailingDotsAndSpaces(value: string): string {
  return value.replace(/[ .]+$/u, "");
}

function normalizePc(value: number): number {
  return ((Math.trunc(value) % 12) + 12) % 12;
}
