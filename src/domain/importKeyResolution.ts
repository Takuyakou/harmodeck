import { displayKey } from "./displayLabels";
import { inferTextProgressionKeyCandidates } from "./textProgression";
import type { ChordSymbol } from "./types";

/**
 * P23-33: the key an import is saved and shown with, and where that key came from.
 *
 * The inference is deliberately conservative (design §4): it only settles a key for a clear,
 * at-least-three-chord progression, and it never reports a confidence. A session-only origin is
 * kept here; the file format has no provenance field (design §5), so a reloaded block shows the
 * key like any other key.
 */
export type ImportKeyMode = "auto" | "manual" | "unset";

/** The key select's three states: keep it automatic, remove it on purpose, or pin a key by hand. */
export type ImportKeyChoice =
  | { readonly kind: "auto" }
  | { readonly kind: "unset" }
  | { readonly kind: "manual"; readonly key: string };

export type ImportKeyOrigin = "manual" | "existing" | "inherited" | "inferred" | "unknown";

/** Why the automatic rule did not settle a key. For the UI's help text and the reports only. */
export type ImportKeyUnknownReason =
  | "settled"
  | "unset"
  | "too-few-chords"
  | "too-few-distinct-chords"
  | "coverage-below-threshold"
  | "not-unique"
  | "cadence-not-conclusive";

export interface ImportKeyCandidate {
  /** Canonical spelling (`C major`), the same form the text parser writes. */
  readonly key: string;
  readonly tonicPitchClass: number;
  readonly mode: "major" | "minor";
  readonly support: number;
  readonly conflicts: number;
}

export interface ImportKeyDecision {
  /** The effective key for display and save, undefined when the decision is 「未確定」. */
  readonly key?: string;
  readonly origin: ImportKeyOrigin;
  readonly reason: ImportKeyUnknownReason;
  /** Every compared key, best first — display order only, never part of the adoption rule. */
  readonly candidates: readonly ImportKeyCandidate[];
}

export interface ResolveImportKeyInput {
  /** Defaults to `auto`. */
  readonly mode?: ImportKeyMode;
  /** The key the user picked by hand (`mode: "manual"`). */
  readonly manualKey?: string;
  /** The object's own key (for example a MIDI `analysis.detectedKey`). Never overwritten. */
  readonly existingKey?: string;
  /** The destination progression's key, used only when the object has none. */
  readonly inheritedKey?: string;
  /** The chords that will be saved, in order. The caller drops rests. */
  readonly chords: readonly ChordSymbol[];
  /** V420-REL 1-6: each chord's length in beats (absent = 1), for the graded fit. */
  readonly durations?: readonly number[];
}

function unknownKey(reason: ImportKeyUnknownReason, candidates: readonly ImportKeyCandidate[] = []): ImportKeyDecision {
  return Object.freeze({ origin: "unknown" as const, reason, candidates });
}

/**
 * Resolves the import key in the design's priority order: a manual pick, the object's own key, the
 * destination's key, then the automatic rule. `unset` suppresses only the automatic rule, so an
 * existing or inherited key is never silently dropped (design §3).
 */
export function resolveImportKey(input: ResolveImportKeyInput): ImportKeyDecision {
  const mode = input.mode ?? "auto";
  const manualKey = trimKey(input.manualKey);
  if (mode === "manual" && manualKey) {
    return Object.freeze({ key: manualKey, origin: "manual" as const, reason: "settled" as const, candidates: [] });
  }
  const existingKey = trimKey(input.existingKey);
  if (existingKey) {
    return Object.freeze({ key: existingKey, origin: "existing" as const, reason: "settled" as const, candidates: [] });
  }
  const inheritedKey = trimKey(input.inheritedKey);
  if (inheritedKey) {
    return Object.freeze({ key: inheritedKey, origin: "inherited" as const, reason: "settled" as const, candidates: [] });
  }
  if (mode === "unset") return unknownKey("unset");
  return inferImportKey(input.chords, input.durations);
}

/** The adoption thresholds. V420-REL 1-6: the graded chord fit (0.6) and one point of evidence margins. */
const MIN_CHORDS = 3;
const MIN_DISTINCT_CHORDS = 3;
const MAX_CANDIDATES = 24;
/** V420-REL 1-6: the mean fit a key needs before it may be adopted (was `IMPORT_KEY_MIN_COVERAGE` 0.55). */
export const IMPORT_KEY_MIN_FIT = 0.6;

// ---- graded chord fit + tonic evidence (lead's prototype, 77 progressions × 12 keys) ------------------

type KeyMode = "major" | "minor";
type KeyRef = { readonly tonic: number; readonly mode: KeyMode };

const ALL_KEYS: readonly KeyRef[] = Array.from({ length: 12 }, (_, tonic) => [
  { tonic, mode: "major" as const }, { tonic, mode: "minor" as const },
]).flat();

/** 「C major」など、`displayKey` が読む書き方（候補一覧と同じ綴り）。 */
const KEY_NAMES = ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"] as const;

/** The prototype's quality groups. */
const G = {
  TM: ["maj", "six", "sixNine", "add9", "add13", "sus2", "sus4"],
  M7: ["maj7", "maj9"],
  DOM: ["dom7", "dom9", "dom13", "dom7sus4", "dom11"],
  MIN: ["min", "min7", "min9", "min11", "min6"],
  MM: ["minMaj7"],
  HD: ["min7b5"],
  DIM: ["dim", "dim7"],
  AUG: ["aug"],
} as const;
type Row = readonly (readonly [readonly string[], number])[];
const rows = (...entries: [readonly string[], number][]): Row => entries;

/** 1-6: the fit of each scale degree's chord in a key (1 = the expected chord, 0.4–0.9 = possible). */
const FIT: Readonly<Record<KeyMode, Readonly<Record<number, Row>>>> = {
  major: {
    0: rows([[...G.TM, ...G.M7], 1], [G.DOM, 0.5]), 1: rows([G.M7, 0.4], [["dim7"], 0.4]), 2: rows([G.MIN, 1], [G.HD, 0.4]),
    3: rows([[...G.TM, ...G.M7], 0.4], [["dim7"], 0.4]), 4: rows([G.MIN, 1]),
    5: rows([[...G.TM, ...G.M7], 1], [[...G.MIN, ...G.MM], 0.5], [G.DOM, 0.4]), 6: rows([["dim7"], 0.4], [G.HD, 0.4]),
    7: rows([[...G.DOM, ...G.TM], 1]), 8: rows([[...G.TM, ...G.M7], 0.5], [["dim7"], 0.4]), 9: rows([G.MIN, 1]),
    10: rows([[...G.TM, ...G.M7, ...G.DOM], 0.5]), 11: rows([[...G.HD, "dim"], 1], [["dim7"], 0.6]),
  },
  minor: {
    0: rows([[...G.MIN, ...G.MM], 1]), 1: rows([[...G.TM, ...G.M7], 0.5]), 2: rows([[...G.HD, "dim"], 1], [G.MIN, 0.5]),
    3: rows([[...G.TM, ...G.M7], 1], [G.AUG, 0.6]), 5: rows([G.MIN, 1], [[...G.DOM, ...G.TM], 0.5]),
    7: rows([[...G.DOM, ...G.TM], 1], [G.MIN, 0.8]), 8: rows([[...G.TM, ...G.M7], 1], [G.DOM, 0.6]),
    9: rows([G.HD, 0.5]), 10: rows([[...G.TM, ...G.DOM], 0.9], [G.M7, 0.5]), 11: rows([G.DIM, 0.9]),
  },
};

/** The prototype's one-point constants: secondary dominants, cadences, the first/last chord and tonic share. */
const SECONDARY_DOMINANT = 0.7;
const TRITONE_SUBSTITUTE = 0.6;
const SECONDARY_RELATIVE = 0.6;
const CADENCE_DOMINANT = 0.15;
const CADENCE_MAJOR = 0.05;
const OPENS_ON_TONIC = 0.15;
const ENDS_ON_TONIC = 0.08;
const TONIC_SHARE = 0.2;
const FIT_MARGIN = 0.08;
const RELATIVE_WINDOW = 0.15;

const mod12 = (value: number): number => ((value % 12) + 12) % 12;

const pc = (chord: ChordSymbol): number => mod12(chord.root);

function familyOf(chord: ChordSymbol): "major" | "minor" | "dominant" | "diminished" | "other" {
  const quality = chord.quality as string;
  if (quality === "dim" || quality === "dim7" || quality === "min7b5") return "diminished";
  if (quality.startsWith("min")) return "minor";
  if (quality.startsWith("dom")) return "dominant";
  if ((G.TM as readonly string[]).includes(quality) || (G.M7 as readonly string[]).includes(quality)) return "major";
  return "other";
}

function degreeFit(chord: ChordSymbol, key: KeyRef): number {
  const row = FIT[key.mode][mod12(chord.root - key.tonic)];
  if (row === undefined) return 0;
  // `power` is neither major nor minor: its degree takes the better of the two triads (1-6).
  if (chord.quality === "power") {
    const asMajor = row.find(([qualities]) => (qualities as readonly string[]).some((quality) => quality === "maj"))?.[1] ?? 0;
    const asMinor = row.find(([qualities]) => (qualities as readonly string[]).some((quality) => quality === "min"))?.[1] ?? 0;
    return Math.max(asMajor, asMinor);
  }
  for (const [qualities, value] of row) if ((qualities as readonly string[]).includes(chord.quality)) return value;
  return 0;
}

function isTonicChord(chord: ChordSymbol, key: KeyRef): boolean {
  const family = familyOf(chord);
  return pc(chord) === key.tonic && (key.mode === "major" ? family === "major" : family === "minor");
}

function relativeOf(key: KeyRef): KeyRef {
  return key.mode === "major"
    ? { tonic: mod12(key.tonic + 9), mode: "minor" }
    : { tonic: mod12(key.tonic + 3), mode: "major" };
}

/** The mean of each chord's fit in a key, with the prototype's secondary-dominant and relative-minor credit. */
function fitOf(chords: readonly ChordSymbol[], beats: readonly number[], key: KeyRef): readonly number[] {
  const fit = chords.map((chord) => degreeFit(chord, key));
  for (let index = chords.length - 2; index >= 0; index -= 1) {
    const chord = chords[index]!;
    const next = chords[index + 1]!;
    const step = mod12(chord.root - next.root);
    const nextFits = fit[index + 1]! >= 0.8;
    if (familyOf(chord) === "dominant" && nextFits) {
      if (step === 7 && fit[index]! < SECONDARY_DOMINANT) fit[index] = SECONDARY_DOMINANT;
      else if (step === 1 && fit[index]! < TRITONE_SUBSTITUTE) fit[index] = TRITONE_SUBSTITUTE;
    } else if ((familyOf(chord) === "minor" || chord.quality === "min7b5") && step === 7 && nextFits) {
      fit[index] = Math.max(fit[index]!, SECONDARY_RELATIVE);
    }
  }
  return fit;
}

function scoreForKey(chords: readonly ChordSymbol[], beats: readonly number[], key: KeyRef): KeyRef & { readonly fit: number; readonly score: number } {
  const fit = fitOf(chords, beats, key);
  const total = beats.reduce((sum, value) => sum + value, 0) || 1;
  const fitScore = fit.reduce((sum, value, index) => sum + value * beats[index]!, 0) / total;
  let dominantCadences = 0;
  let majorCadences = 0;
  for (let index = 1; index < chords.length; index += 1) {
    const previous = chords[index - 1]!;
    const chord = chords[index]!;
    if (mod12(previous.root - key.tonic) === 7 && isTonicChord(chord, key)) {
      if (familyOf(previous) === "dominant") dominantCadences += 1;
      else if ((G.TM as readonly string[]).includes(previous.quality)) majorCadences += 1;
    }
  }
  let evidence = Math.min(2, dominantCadences) * CADENCE_DOMINANT + Math.min(2, majorCadences) * CADENCE_MAJOR;
  if (isTonicChord(chords[0]!, key)) evidence += OPENS_ON_TONIC;
  if (isTonicChord(chords[chords.length - 1]!, key)) evidence += ENDS_ON_TONIC;
  const tonicBeats = chords.reduce((sum, chord, index) => sum + (isTonicChord(chord, key) ? beats[index]! : 0), 0);
  evidence += TONIC_SHARE * tonicBeats / total;
  return { ...key, fit: fitScore, score: fitScore + evidence };
}

/** A 12-bar blues' tonic: mostly dominant chords around a root with its IV and V, the root heard most. */
function bluesTonic(chords: readonly ChordSymbol[], beats: readonly number[]): number | undefined {
  const total = beats.reduce((sum, value) => sum + value, 0) || 1;
  const dominant = new Map<number, number>();
  chords.forEach((chord, index) => {
    if (familyOf(chord) === "dominant") dominant.set(pc(chord), (dominant.get(pc(chord)) ?? 0) + beats[index]!);
  });
  const share = [...dominant.values()].reduce((sum, value) => sum + value, 0) / total;
  if (share < 0.6) return undefined;
  const candidates = [...dominant.keys()].filter((root) =>
    dominant.has(mod12(root + 5)) && dominant.has(mod12(root + 7)) && dominant.get(root)! / total >= 0.25);
  if (!candidates.length) return undefined;
  candidates.sort((left, right) => dominant.get(right)! - dominant.get(left)!);
  if (candidates.length > 1 && dominant.get(candidates[0]!) === dominant.get(candidates[1]!)) return undefined;
  return candidates[0];
}

function adopt(tonic: number, mode: KeyMode, candidates: readonly ImportKeyCandidate[]): ImportKeyDecision {
  const key = candidates.find((candidate) => candidate.tonicPitchClass === tonic && candidate.mode === mode)?.key
    ?? `${KEY_NAMES[mod12(tonic)]} ${mode}`;
  return Object.freeze({ key, origin: "inferred" as const, reason: "settled" as const, candidates });
}

/** The automatic rule alone. Pure: the input chords are never changed. `durations` are beats (absent = 1). */
export function inferImportKey(chords: readonly ChordSymbol[], durations?: readonly number[]): ImportKeyDecision {
  const valid = chords.filter((chord) => chord !== undefined && chord !== null);
  // The compared keys are listed even when nothing is adopted (design §4 rule 7: 「候補一覧は表示可能」).
  const candidates = valid.length
    ? inferTextProgressionKeyCandidates(valid, MAX_CANDIDATES).map((candidate) => Object.freeze({
      key: candidate.key,
      tonicPitchClass: candidate.tonicPitchClass,
      mode: candidate.mode,
      support: candidate.support,
      conflicts: candidate.conflicts,
    }))
    : [];
  if (valid.length < MIN_CHORDS) return unknownKey("too-few-chords", candidates);
  if (countDistinctHarmonies(valid) < MIN_DISTINCT_CHORDS) return unknownKey("too-few-distinct-chords", candidates);

  const beats = valid.map((_, index) => {
    const value = durations?.[index];
    return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 1;
  });
  const blues = bluesTonic(valid, beats);
  if (blues !== undefined) return adopt(blues, "major", candidates);

  const ranked = ALL_KEYS.map((key) => scoreForKey(valid, beats, key)).sort((left, right) => right.score - left.score);
  const best = ranked[0]!;
  if (best.fit < IMPORT_KEY_MIN_FIT) return unknownKey("coverage-below-threshold", candidates);
  const relativeReading = relativeOf(best);
  const relative = ranked.find((key) => key.tonic === relativeReading.tonic && key.mode === relativeReading.mode)!;
  const other = ranked.find((key) =>
    !(key.tonic === best.tonic && key.mode === best.mode)
    && !(key.tonic === relative.tonic && key.mode === relative.mode));
  if (other !== undefined && best.score - other.score < FIT_MARGIN) return unknownKey("not-unique", candidates);
  if (best.score - relative.score > RELATIVE_WINDOW || relative.fit < IMPORT_KEY_MIN_FIT) {
    return adopt(best.tonic, best.mode, candidates);
  }
  const opensBest = isTonicChord(valid[0]!, best);
  const opensRelative = isTonicChord(valid[0]!, relative);
  if (opensBest && !opensRelative) return adopt(best.tonic, best.mode, candidates);
  if (opensRelative && !opensBest) return adopt(relative.tonic, relative.mode, candidates);
  // The same evidence both ways: the prototype keeps the major reading of the pair.
  const majorSide = best.mode === "major" ? best : relative;
  return adopt(majorSide.tonic, "major", candidates);
}

/** Distinct root/quality pairs, ignoring consecutive repeats (design §4 rule 2). */
function countDistinctHarmonies(chords: readonly ChordSymbol[]): number {
  const seen = new Set<string>();
  let previous = "";
  for (const chord of chords) {
    const id = harmonyId(chord);
    if (id === previous) continue;
    previous = id;
    seen.add(id);
  }
  return seen.size;
}

function harmonyId(chord: ChordSymbol): string {
  return `${((chord.root % 12) + 12) % 12}:${chord.quality}`;
}

function trimKey(key: string | undefined): string | undefined {
  const trimmed = key?.trim();
  return trimmed ? trimmed : undefined;
}

/**
 * The label the key select shows: 「自動: Cメジャー」/「自動: 未確定」 (through the app's existing
 * `displayKey`). It is display only — the session's origin is never written into the Vault (design §5).
 */
export function importKeyLabel(decision: ImportKeyDecision): string {
  if (decision.key) return `自動: ${displayKey(decision.key) ?? decision.key}`;
  return "自動: 未確定";
}
