/**
 * V440: the 10-triad warm-up. Pure vocabulary and judging; no React, Tone or DOM.
 *
 * One key keeps the octave frame (0 and 12) and swaps the two inner notes, so the ten triads that contain the
 * key's tonic are all played under the same hand shape.
 */
import { parseKeyName } from "../keyName";
import type { ChordSymbol, ChordQuality } from "../types";
import type { HarmonyKey } from "./types";
import { progressionFunctions } from "../harmony/chordFunction";
import { degreeOf } from "../harmony/degrees";
import { noteNamesOf, spellingOfSymbol } from "./chordSpelling";
import { COF_ORDER } from "./circleOfFifths";
import { spellPitchClass, spellPitchClassWithHint } from "./spelling";

export type TenTriadMode = "arpeggio" | "chord";
export type TenTriadHand = "right" | "left" | "both";
export type TenTriadRepeats = 1 | 2;
export type TenTriadOrder = "chromatic" | "cof";
export type TenTriadRole = "t" | "sd" | "sdm" | "d" | "none";

const WIDE_ROMAN: Record<string, string> = {
  I: "Ⅰ", II: "Ⅱ", III: "Ⅲ", IV: "Ⅳ", V: "Ⅴ", VI: "Ⅵ", VII: "Ⅶ",
};
/**
 * V440-U1-FIX: the card's degree in the app's card notation. `degreeOf` gives ASCII roman labels; the card
 * shows the wide roman numeral and writes a minor triad as `m`.
 */
export function displayTenTriadDegree(label: string): string {
  const match = /^([♭♯]?)(VII|VI|IV|V|III|II|I|vii|vi|iv|v|iii|ii|i)(.*)$/.exec(label);
  if (!match) return label;
  const [, accidental = "", roman = "", rest = ""] = match;
  const wide = WIDE_ROMAN[roman.toUpperCase()];
  if (wide === undefined) return label;
  const suffix = rest === "" && roman === roman.toLowerCase() ? "m" : rest;
  return `${accidental}${wide}${suffix}`;
}
export interface TenTriadDefinition {
  readonly degree: string;
  readonly inversion: "基本" | "1転" | "2転";
  /** Semitone offsets from the tonic, low to high; the frame is 0 and 12. */
  readonly intervals: readonly [number, number, number, number];
  readonly rootOffset: number;
  readonly quality: ChordQuality;
  /** Fixed display fingering (not used for judging). */
  readonly rightFingers: readonly [number, number, number, number];
  readonly leftFingers: readonly [number, number, number, number];
}

export const TEN_TRIADS: readonly TenTriadDefinition[] = [
  { degree: "Ⅰ", inversion: "基本", intervals: [0, 4, 7, 12], rootOffset: 0, quality: "maj", rightFingers: [1, 2, 3, 5], leftFingers: [5, 3, 2, 1] },
  { degree: "Ⅰm", inversion: "基本", intervals: [0, 3, 7, 12], rootOffset: 0, quality: "min", rightFingers: [1, 2, 3, 5], leftFingers: [5, 3, 2, 1] },
  { degree: "Ⅳ", inversion: "2転", intervals: [0, 5, 9, 12], rootOffset: 5, quality: "maj", rightFingers: [1, 2, 4, 5], leftFingers: [5, 3, 2, 1] },
  { degree: "Ⅳm", inversion: "2転", intervals: [0, 5, 8, 12], rootOffset: 5, quality: "min", rightFingers: [1, 2, 3, 5], leftFingers: [5, 3, 2, 1] },
  { degree: "Ⅵm", inversion: "1転", intervals: [0, 4, 9, 12], rootOffset: 9, quality: "min", rightFingers: [1, 2, 4, 5], leftFingers: [5, 3, 2, 1] },
  { degree: "♭Ⅵ", inversion: "1転", intervals: [0, 3, 8, 12], rootOffset: 8, quality: "maj", rightFingers: [1, 2, 4, 5], leftFingers: [5, 4, 2, 1] },
  { degree: "Ⅰdim", inversion: "基本", intervals: [0, 3, 6, 12], rootOffset: 0, quality: "dim", rightFingers: [1, 2, 3, 5], leftFingers: [5, 3, 2, 1] },
  { degree: "Ⅰaug", inversion: "基本", intervals: [0, 4, 8, 12], rootOffset: 0, quality: "aug", rightFingers: [1, 2, 3, 5], leftFingers: [5, 3, 2, 1] },
  { degree: "Ⅵdim", inversion: "1転", intervals: [0, 3, 9, 12], rootOffset: 9, quality: "dim", rightFingers: [1, 2, 4, 5], leftFingers: [5, 4, 2, 1] },
  { degree: "♯Ⅳdim", inversion: "2転", intervals: [0, 6, 9, 12], rootOffset: 6, quality: "dim", rightFingers: [1, 2, 4, 5], leftFingers: [5, 3, 2, 1] },
] as const;

export const TEN_TRIAD_ARPEGGIO_STEPS = [0, 1, 2, 3, 2, 1] as const;
export const TEN_TRIAD_KEYS: readonly HarmonyKey[] = Array.from({ length: 12 }, (_, index) => index as HarmonyKey);
export const TEN_TRIAD_CHROMATIC_ORDER = TEN_TRIAD_KEYS;
export const TEN_TRIAD_COF_ORDER = COF_ORDER;

export function tenTriadOrder(order: TenTriadOrder): readonly HarmonyKey[] {
  return order === "cof" ? TEN_TRIAD_COF_ORDER : TEN_TRIAD_CHROMATIC_ORDER;
}

export interface TenTriadDisplay {
  readonly index: number;
  readonly degree: string;
  readonly degreeLabel: string;
  readonly inversion: string;
  readonly symbol: string;
  readonly role: TenTriadRole;
  readonly notes: readonly number[];
  readonly noteNames: readonly string[];
  readonly rightFingers: readonly [number, number, number, number];
  readonly leftFingers: readonly [number, number, number, number];
  readonly chord: ChordSymbol;
}

const QUALITY_SUFFIX: Record<ChordQuality, string> = {
  maj: "", min: "m", dim: "dim", aug: "aug",
  maj7: "maj7", min7: "m7", dom7: "7", min7b5: "m7♭5", dim7: "dim7",
  maj9: "maj9", min9: "m9", dom9: "9", min11: "m11", dom13: "13",
  sus2: "sus2", sus4: "sus4", dom7sus4: "7sus4", add9: "add9", add13: "add13",
  six: "6", min6: "m6", sixNine: "6/9", minMaj7: "mMaj7", power: "5", dom11: "11",
};

function keyText(key: HarmonyKey): string {
  const name = spellPitchClass(key, key);
  return `${name} major`;
}

function roleOf(kind: string): TenTriadRole {
  return kind === "T" ? "t" : kind === "SD" ? "sd" : kind === "SDm" ? "sdm" : kind === "D" ? "d" : "none";
}

/** The ten triads of one key, with the app's spelling and the card's degree/function. */
export function tenTriadsForKey(key: HarmonyKey, octave = 0): readonly TenTriadDisplay[] {
  return TEN_TRIADS.map((definition, index) => {
    const rootPc = ((key + definition.rootOffset) % 12 + 12) % 12;
    const hint = definition.degree.includes("♭") ? "flat" : definition.degree.includes("♯") ? "sharp" : undefined;
    const rootName = spellPitchClassWithHint(rootPc, key, hint);
    const symbol = `${rootName}${QUALITY_SUFFIX[definition.quality]}${definition.rootOffset === 0 ? "" : `/${spellPitchClass(key, key)}`}`;
    const notes = definition.intervals.map((interval) => 60 + key + octave * 12 + interval);
    const chordWithoutBass: ChordSymbol = {
      root: rootPc,
      quality: definition.quality,
      tensions: [],
      label: `${rootName}${QUALITY_SUFFIX[definition.quality]}`,
    };
    const degree = degreeOf(chordWithoutBass, keyText(key))?.label ?? definition.degree;
    const fn = progressionFunctions([{
      rootPc,
      quality: definition.quality,
      ...(definition.rootOffset === 0 ? {} : { bassPc: key }),
    }], { tonicPc: key, mode: "major" })[0];
    return {
      index,
      degree: definition.degree,
      degreeLabel: degree,
      inversion: definition.inversion,
      symbol,
      role: roleOf(fn?.kind ?? ""),
      notes,
      noteNames: noteNamesOf(notes, spellingOfSymbol(symbol)),
      rightFingers: definition.rightFingers,
      leftFingers: definition.leftFingers,
      chord: { ...chordWithoutBass, ...(definition.rootOffset === 0 ? {} : { bass: key }), label: symbol },
    };
  });
}

export function tenTriadInputCount(mode: TenTriadMode, repeats: TenTriadRepeats): number {
  return mode === "chord" ? TEN_TRIADS.length : TEN_TRIAD_ARPEGGIO_STEPS.length * repeats * TEN_TRIADS.length;
}

export function tenTriadArpeggioIndices(repeats: TenTriadRepeats): readonly number[] {
  return repeats === 2
    ? [...TEN_TRIAD_ARPEGGIO_STEPS, ...TEN_TRIAD_ARPEGGIO_STEPS]
    : [...TEN_TRIAD_ARPEGGIO_STEPS];
}

export interface TenTriadSession {
  readonly key: HarmonyKey;
  readonly mode: TenTriadMode;
  readonly hand: TenTriadHand;
  readonly repeats: TenTriadRepeats;
  readonly triadIndex: number;
  readonly stepIndex: number;
  readonly lhAnchor?: number;
  readonly rhAnchor?: number;
  /** Both-hand arpeggio: the notes of the current pair that have already arrived. */
  readonly pendingHits?: readonly number[];
  readonly streak: number;
  readonly clean: boolean;
  readonly wrong: boolean;
  readonly complete: boolean;
  readonly sessionId: string;
  readonly sessionEligible: boolean;
}

export interface TenTriadSessionOptions {
  readonly key: HarmonyKey;
  readonly mode: TenTriadMode;
  readonly hand: TenTriadHand;
  readonly repeats: TenTriadRepeats;
  readonly sessionId: string;
  readonly sessionEligible?: boolean;
}

export function createTenTriadSession(options: TenTriadSessionOptions): TenTriadSession {
  return {
    key: options.key,
    mode: options.mode,
    hand: options.hand,
    repeats: options.repeats,
    triadIndex: 0,
    stepIndex: 0,
    streak: 0,
    clean: true,
    wrong: false,
    complete: false,
    sessionId: options.sessionId,
    sessionEligible: options.sessionEligible ?? true,
  };
}

/** Until both tonics arrive the first one can belong to either hand. */
function guideAnchors({ key, hand, lhAnchor, rhAnchor }: TenTriadSession) {
  const pending = hand === "both" && rhAnchor === undefined;
  return {
    lh: (pending ? undefined : lhAnchor) ?? (hand === "both" ? 36 : 48) + key,
    rh: rhAnchor ?? 60 + key,
  };
}

export function tenTriadGuideNotes(session: TenTriadSession, card = session.triadIndex) {
  const { lh, rh } = guideAnchors(session);
  const { intervals } = TEN_TRIADS[card]!;
  return {
    leftNotes: intervals.map(offset => lh + offset),
    rightNotes: intervals.map(offset => rh + offset),
  };
}

/** The MIDI notes of the current step, for each hand the session is showing. */
export function tenTriadExpected(session: TenTriadSession): { readonly lh: number; readonly rh: number } {
  const definition = TEN_TRIADS[session.triadIndex]!;
  const step = session.mode === "chord" ? -1 : tenTriadArpeggioIndices(session.repeats)[session.stepIndex] ?? 0;
  const offset = step < 0 ? 0 : definition.intervals[step]!;
  const guide = guideAnchors(session);
  return {
    lh: guide.lh + offset,
    rh: guide.rh + offset,
  };
}

export function tenTriadCurrentNotes(session: TenTriadSession): readonly number[] {
  if (session.mode === "chord") {
    const { leftNotes, rightNotes } = tenTriadGuideNotes(session);
    if (session.hand === "left") return leftNotes;
    if (session.hand === "right") return rightNotes;
    return [...new Set([...leftNotes, ...rightNotes])];
  }
  const expected = tenTriadExpected(session);
  if (session.hand === "left") return [expected.lh];
  if (session.hand === "right") return [expected.rh];
  return [expected.lh, expected.rh];
}

export interface TenTriadJudgeResult {
  readonly session: TenTriadSession;
  readonly result: "pass" | "wrong" | "ignore";
}

const advance = (session: TenTriadSession): TenTriadSession => {
  const steps = session.mode === "chord" ? 1 : tenTriadArpeggioIndices(session.repeats).length;
  if (session.mode === "chord" || session.stepIndex + 1 >= steps) {
    const nextTriad = session.triadIndex + 1;
    if (nextTriad >= TEN_TRIADS.length) {
      return { ...session, triadIndex: TEN_TRIADS.length - 1, stepIndex: 0, streak: session.streak + 1, complete: true, wrong: false, pendingHits: [] };
    }
    return { ...session, triadIndex: nextTriad, stepIndex: 0, streak: session.streak + 1, wrong: false, pendingHits: [] };
  }
  return { ...session, stepIndex: session.stepIndex + 1, wrong: false, pendingHits: [] };
};

/** One Note On. Only Note On is judged, so a still-sounding previous note cannot fire a step. */
export function judgeTenTriadNoteOn(session: TenTriadSession, midi: number): TenTriadJudgeResult {
  if (session.complete) return { session, result: "ignore" };
  const expected = tenTriadExpected(session);
  if (session.hand !== "both") {    const anchorKey = session.hand === "left" ? "lhAnchor" : "rhAnchor";
    if (session[anchorKey] === undefined) {
      if (((midi % 12) + 12) % 12 !== session.key) return { session: { ...session, clean: false, wrong: true }, result: "wrong" };
      const anchored: TenTriadSession = { ...session, [anchorKey]: midi };
      const afterAnchor = tenTriadExpected(anchored);
      if (midi !== (session.hand === "left" ? afterAnchor.lh : afterAnchor.rh)) {
        return { session: { ...session, clean: false, wrong: true }, result: "wrong" };
      }
      return { session: advance(anchored), result: "pass" };
    }
    const target = session.hand === "left" ? expected.lh : expected.rh;
    if (midi !== target) return { session: { ...session, clean: false, wrong: true }, result: "wrong" };
    return { session: advance(session), result: "pass" };
  }

  // Both hands: the first two tonics fix the two octaves, then each step needs the pair.
  if (session.lhAnchor === undefined || session.rhAnchor === undefined) {
    if (((midi % 12) + 12) % 12 !== session.key) return { session: { ...session, clean: false, wrong: true }, result: "wrong" };
    if (session.lhAnchor === undefined) {
      return { session: { ...session, lhAnchor: midi }, result: "ignore" };
    }
    if (session.rhAnchor === undefined) {
      const low = Math.min(session.lhAnchor, midi);
      const high = Math.max(session.lhAnchor, midi);
      if (low === high) return { session: { ...session, clean: false, wrong: true }, result: "wrong" };
      const anchored: TenTriadSession = { ...session, lhAnchor: low, rhAnchor: high };
      const pair = tenTriadExpected(anchored);
      if (pair.lh !== low || pair.rh !== high) return { session: { ...session, clean: false, wrong: true }, result: "wrong" };
      return { session: advance(anchored), result: "pass" };
    }
  }
  if (midi === expected.lh || midi === expected.rh) {
    const pending = [...new Set([...(session.pendingHits ?? []), midi])];
    if (pending.includes(expected.lh) && pending.includes(expected.rh)) return { session: advance({ ...session, pendingHits: [] }), result: "pass" };
    return { session: { ...session, pendingHits: pending }, result: "ignore" };
  }
  return { session: { ...session, clean: false, wrong: true }, result: "wrong" };
}

export function judgeTenTriadChord(session: TenTriadSession, held: readonly number[]): TenTriadJudgeResult {
  if (session.complete) return { session, result: "ignore" };
  const wanted = tenTriadCurrentNotes(session);
  const set = new Set(held);
  if (wanted.every((note) => set.has(note)) && held.every((note) => wanted.includes(note))) {
    return { session: advance(session), result: "pass" };
  }
  if (held.some((note) => !wanted.includes(note))) return { session: { ...session, clean: false, wrong: true }, result: "wrong" };
  return { session, result: "ignore" };
}

export function clearTenTriadWrong(session: TenTriadSession): TenTriadSession {
  return session.wrong ? { ...session, wrong: false } : session;
}

export function localDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function tenTriadTodayClearKeys(
  records: Readonly<Record<string, { readonly lastPracticedAt?: string }>>,
  today: string = localDateKey(),
): Set<HarmonyKey> {
  return new Set(TEN_TRIAD_KEYS.filter((key) => {
    const at = records[String(key)]?.lastPracticedAt;
    return at !== undefined && localDateKey(new Date(at)) === today;
  }));
}

export function tenTriadClearCount(records: Readonly<Record<string, { readonly count: number }>>): number {
  return TEN_TRIAD_KEYS.reduce<number>((sum, key) => sum + (records[String(key)]?.count ?? 0), 0);
}

/** Same idea as `recommendedCofKey`, in semitone order: an unplayed key first, then the oldest. */
export function recommendedTenTriadKey(records: Readonly<Record<string, { readonly count: number; readonly lastPracticedAt?: string }>>): HarmonyKey {
  for (const key of TEN_TRIAD_CHROMATIC_ORDER) if ((records[String(key)]?.count ?? 0) === 0) return key;
  let oldest = TEN_TRIAD_CHROMATIC_ORDER[0]!;
  for (const key of TEN_TRIAD_CHROMATIC_ORDER) {
    const at = records[String(key)]?.lastPracticedAt;
    const oldestAt = records[String(oldest)]?.lastPracticedAt;
    if (at !== undefined && (oldestAt === undefined || at < oldestAt)) oldest = key;
  }
  return oldest;
}

/** The next key after a finished pass: the first key in the chosen order that is not cleared today. */
export function nextTenTriadKey(
  key: HarmonyKey,
  order: TenTriadOrder,
  records: Readonly<Record<string, { readonly lastPracticedAt?: string }>>,
  today: string = localDateKey(),
): { readonly key: HarmonyKey; readonly due: boolean } {
  const keys = tenTriadOrder(order);
  const cleared = tenTriadTodayClearKeys(records, today);
  const at = keys.indexOf(key);
  for (let step = 1; step < 12; step += 1) {
    const candidate = keys[(at + step) % 12]!;
    if (!cleared.has(candidate)) return { key: candidate, due: true };
  }
  return { key: keys[(at + 1) % 12]!, due: false };
}

/** True only at the moment the twelfth key becomes cleared today (not on a replay when all 12 already were). */
export function tenTriadReachedTwelve(before: ReadonlySet<HarmonyKey>, after: ReadonlySet<HarmonyKey>): boolean {
  return before.size === 11 && after.size === 12;
}

/** For tests and the view: the key's name as the app writes it. */
export function tenTriadKeyName(key: HarmonyKey): string {
  return spellPitchClass(key, key);
}

/** The key reader is shared with the rest of the lab; exposed here so the view does not reach into keyName. */
export function tenTriadParseKey(text: string | undefined): HarmonyKey | undefined {
  const parsed = parseKeyName(text);
  return parsed && parsed.mode === "major" ? parsed.tonicPc as HarmonyKey : undefined;
}
