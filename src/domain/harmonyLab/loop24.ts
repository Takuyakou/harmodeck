/**
 * V440-U2: the 24-key loop. Pure vocabulary, spelling, positions and judging; no React, Tone or DOM.
 *
 * One "note" is a pair of the two hands an octave apart (both-hand mode), or one key (single-hand mode).
 * Eight cards of four notes make one key (32 positions); a key moves to its relative minor (-3) and then to the
 * next major (-4). Positions that would fall below C2 move the lower hand one octave above the upper one.
 */
import type { HarmonyKey, HarmonyTonality } from "./types";
import { spellPitchClassWithHint } from "./spelling";

export type Loop24Mode = "learn" | "loop";
export type Loop24Hand = "right" | "left" | "both";
export type Loop24KeyId = `${HarmonyKey}:${HarmonyTonality}`;
export type Loop24SwapDirection = "left-up" | "right-up";

export interface Loop24Key {
  readonly id: Loop24KeyId;
  readonly keyPc: HarmonyKey;
  readonly tonality: HarmonyTonality;
  readonly name: string;
  readonly short: string;
  readonly signature: string;
}

const MAJOR_PCS: readonly HarmonyKey[] = [0, 5, 10, 3, 8, 1, 6, 11, 4, 9, 2, 7];
const MINOR_PCS: readonly HarmonyKey[] = [9, 2, 7, 0, 5, 10, 3, 8, 1, 6, 11, 4];
const SIGNATURES = ["なし", "♭1", "♭2", "♭3", "♭4", "♭5", "♯6", "♯5", "♯4", "♯3", "♯2", "♯1"] as const;

const spellKeyName = (pc: HarmonyKey, tonality: HarmonyTonality, index: number): string => {
  // The first twelve keys keep the flat spelling; the second half uses sharps (F♯ major / D♯ minor).
  const name = spellPitchClassWithHint(pc, pc, index < 12 ? "flat" : "sharp");
  return `${name} ${tonality === "major" ? "メジャー" : "マイナー"}`;
};

export const LOOP24_KEYS: readonly Loop24Key[] = Array.from({ length: 24 }, (_, index) => {
  const major = index % 2 === 0;
  const pair = Math.floor(index / 2);
  const keyPc = (major ? MAJOR_PCS[pair]! : MINOR_PCS[pair]!) as HarmonyKey;
  const tonality: HarmonyTonality = major ? "major" : "minor";
  const shortName = spellPitchClassWithHint(keyPc, keyPc, index < 12 ? "flat" : "sharp");
  return {
    id: `${keyPc}:${tonality}` as Loop24KeyId,
    keyPc,
    tonality,
    name: spellKeyName(keyPc, tonality, index),
    short: `${shortName}${tonality === "minor" ? "m" : ""}`,
    signature: SIGNATURES[pair]!,
  };
});

export const LOOP24_MAJOR_OFFSETS: readonly (readonly number[])[] = [
  [0, 2, 4, 0], [2, 4, 5, 2], [4, 5, 7, 4], [0, 2, 4, 0],
  [2, 4, 5, 2], [-1, 0, 2, -1], [0, 4, 2, 0], [-1, 2, 0, -1],
];
export const LOOP24_MINOR_OFFSETS: readonly (readonly number[])[] = [
  [0, 2, 3, 0], [2, 3, 5, 2], [3, 5, 7, 3], [0, 2, 3, 0],
  [2, 3, 5, 2], [-1, 0, 2, -1], [0, 3, 2, 0], [-2, 1, 0, -2],
];

export const LOOP24_RIGHT_FINGERS: readonly (readonly number[])[] = [
  [1, 2, 3, 1], [2, 3, 4, 2], [3, 4, 5, 3], [1, 2, 3, 1],
  [3, 4, 5, 3], [1, 2, 3, 1], [3, 5, 4, 3], [2, 4, 3, 2],
];
export const LOOP24_LEFT_FINGERS: readonly (readonly number[])[] = [
  [5, 4, 3, 5], [4, 3, 2, 4], [3, 2, 1, 3], [5, 4, 3, 5],
  [3, 2, 1, 3], [5, 4, 3, 5], [3, 1, 2, 3], [4, 2, 3, 4],
];

export interface Loop24Position {
  readonly lowMidi: number;
  readonly highMidi: number;
  readonly lowHand: "left" | "right";
  readonly leftMidi: number;
  readonly rightMidi: number;
  readonly swapped: boolean;
  readonly swapDirection?: Loop24SwapDirection;
}

const buildPositions = (): readonly Loop24Position[] => {
  const positions: Loop24Position[] = [];
  let low = 48;
  let high = 60;
  let lowHand: "left" | "right" = "left";
  for (let index = 0; index < 24; index += 1) {
    let swapped = false;
    let swapDirection: Loop24SwapDirection | undefined;
    if (index > 0) {
      const previous = LOOP24_KEYS[index - 1]!;
      low += previous.tonality === "major" ? -3 : -4;
      high = low + 12;
      if (low < 36) {
        swapDirection = lowHand === "left" ? "left-up" : "right-up";
        lowHand = lowHand === "left" ? "right" : "left";
        low += 12;
        high = low + 12;
        swapped = true;
      }
    }
    positions.push({
      lowMidi: low,
      highMidi: high,
      lowHand,
      leftMidi: lowHand === "left" ? low : high,
      rightMidi: lowHand === "right" ? low : high,
      swapped,
      ...(swapDirection === undefined ? {} : { swapDirection }),
    });
  }
  return positions;
};

export const LOOP24_POSITIONS: readonly Loop24Position[] = buildPositions();

export const loop24Index = (id: Loop24KeyId): number => LOOP24_KEYS.findIndex((key) => key.id === id);
export const loop24Key = (index: number): Loop24Key => LOOP24_KEYS[((index % 24) + 24) % 24]!;

export const loop24Offsets = (key: Loop24Key): readonly (readonly number[])[] =>
  key.tonality === "major" ? LOOP24_MAJOR_OFFSETS : LOOP24_MINOR_OFFSETS;

export const loop24CardNotes = (key: Loop24Key, card: number, lowMidi: number, highMidi: number): { readonly low: number; readonly high: number; readonly offsets: readonly number[] } => {
  const offsets = loop24Offsets(key)[card]!;
  return { low: lowMidi, high: highMidi, offsets };
};

export function loop24Spell(midi: number, key: Loop24Key, leadingSeventh = false): string {
  const hint = leadingSeventh ? "sharp" : loop24Index(key.id) < 12 ? "flat" : "sharp";
  const pc = ((midi % 12) + 12) % 12;
  const name = spellPitchClassWithHint(pc, key.keyPc, hint);
  return `${name}${Math.floor(midi / 12) - 1}`;
}

export const loop24ShortKeyName = (key: Loop24Key): string => key.short;
export const loop24LongKeyName = (key: Loop24Key): string => key.name;

/** The written name of one note of a card (the minor 6th card's lowered seventh is the leading tone, raised). */
export const loop24NoteName = (key: Loop24Key, card: number, offset: number, midi: number): string =>
  loop24Spell(midi, key, key.tonality === "minor" && card === 5 && offset === -1);

export interface Loop24Session {
  readonly keyIndex: number;
  readonly mode: Loop24Mode;
  readonly hand: Loop24Hand;
  readonly stepIndex: number;
  readonly position: Loop24Position;
  readonly anchorMidi?: number;
  readonly anchorLow?: number;
  readonly anchorHigh?: number;
  readonly pendingHits: readonly number[];
  readonly wrong: boolean;
  readonly repeats: number;
  readonly loopStreak: number;
  readonly sessionId: string;
  /** True until a wrong note; a clear still counts with a miss, as in the 5度圏. */
  readonly clean: boolean;
}

export interface Loop24SessionOptions {
  readonly keyIndex: number;
  readonly mode: Loop24Mode;
  readonly hand: Loop24Hand;
  readonly sessionId: string;
}

export const createLoop24Session = (options: Loop24SessionOptions): Loop24Session => ({
  keyIndex: options.keyIndex,
  mode: options.mode,
  hand: options.hand,
  stepIndex: 0,
  position: LOOP24_POSITIONS[options.keyIndex % 24]!,
  pendingHits: [],
  wrong: false,
  repeats: 0,
  loopStreak: 0,
  sessionId: options.sessionId,
  clean: true,
});

const cardOf = (stepIndex: number) => Math.floor(stepIndex / 4);
const noteOf = (stepIndex: number) => stepIndex % 4;

export function loop24Expected(session: Loop24Session): { readonly low: number; readonly high: number; readonly offset: number; readonly key: Loop24Key } {
  const key = loop24Key(session.keyIndex);
  const offset = loop24Offsets(key)[cardOf(session.stepIndex)]![noteOf(session.stepIndex)]!;
  return {
    low: (session.anchorLow ?? session.position.lowMidi) + offset,
    high: (session.anchorHigh ?? session.position.highMidi) + offset,
    offset,
    key,
  };
}

export function loop24GuideNotes(session: Loop24Session): { readonly left: readonly number[]; readonly right: readonly number[] } {
  if (session.hand === "both") {
    const key = loop24Key(session.keyIndex);
    const offsets = loop24Offsets(key)[cardOf(session.stepIndex)]!;
    const low = (session.anchorLow ?? session.position.lowMidi);
    const high = (session.anchorHigh ?? session.position.highMidi);
    return {
      left: session.position.lowHand === "left" ? offsets.map((offset) => low + offset) : offsets.map((offset) => high + offset),
      right: session.position.lowHand === "right" ? offsets.map((offset) => low + offset) : offsets.map((offset) => high + offset),
    };
  }
  const key = loop24Key(session.keyIndex);
  const offsets = loop24Offsets(key)[cardOf(session.stepIndex)]!;
  const anchor = session.anchorMidi ?? (session.hand === "left" ? session.position.leftMidi : session.position.rightMidi);
  return { left: session.hand === "left" ? offsets.map((offset) => anchor + offset) : [], right: session.hand === "right" ? offsets.map((offset) => anchor + offset) : [] };
}

export interface Loop24JudgeResult {
  readonly session: Loop24Session;
  readonly result: "pass" | "wrong" | "ignore";
  readonly keyCompleted: boolean;
}

const nextPosition = (session: Loop24Session): Loop24Session => {
  if (session.mode === "learn") {
    return { ...session, stepIndex: 0, anchorMidi: undefined, anchorLow: undefined, anchorHigh: undefined, pendingHits: [], repeats: session.repeats + 1, wrong: false };
  }
  const key = loop24Key(session.keyIndex);
  const delta = key.tonality === "major" ? -3 : -4;
  let low = session.position.lowMidi + delta;
  let high = session.position.highMidi + delta;
  let lowHand = session.position.lowHand;
  if (low < 36) {
    lowHand = lowHand === "left" ? "right" : "left";
    low += 12;
    high = low + 12;
  }
  return {
    ...session,
    keyIndex: (session.keyIndex + 1) % 24,
    stepIndex: 0,
    position: { lowMidi: low, highMidi: high, lowHand, leftMidi: lowHand === "left" ? low : high, rightMidi: lowHand === "right" ? low : high, swapped: lowHand !== session.position.lowHand, ...(lowHand !== session.position.lowHand ? { swapDirection: (lowHand === "left" ? "right-up" : "left-up") as Loop24SwapDirection } : {}) },
    anchorMidi: undefined,
    anchorLow: undefined,
    anchorHigh: undefined,
    pendingHits: [],
    repeats: 0,
    loopStreak: session.clean ? session.loopStreak + 1 : 0,
    clean: true,
    wrong: false,
  };
};

const advance = (session: Loop24Session): { session: Loop24Session; keyCompleted: boolean } => {
  if (session.stepIndex < 31) return { session: { ...session, stepIndex: session.stepIndex + 1, pendingHits: [], wrong: false }, keyCompleted: false };
  return { session: nextPosition(session), keyCompleted: true };
};

export function judgeLoop24NoteOn(session: Loop24Session, midi: number): Loop24JudgeResult {
  const key = loop24Key(session.keyIndex);
  const expected = loop24Expected(session);
  const pc = ((midi % 12) + 12) % 12;
  const first = session.stepIndex === 0;
  if (session.hand === "both") {
    if (session.anchorLow === undefined || session.anchorHigh === undefined) {
      if (pc !== key.keyPc) return { session: { ...session, wrong: true, clean: false, loopStreak: 0 }, result: "wrong", keyCompleted: false };
      if (session.anchorLow === undefined) {
        return { session: { ...session, anchorLow: midi, pendingHits: [midi] }, result: "ignore", keyCompleted: false };
      }
      if (Math.abs(session.anchorLow - midi) < 12) return { session: { ...session, wrong: true, clean: false, loopStreak: 0 }, result: "wrong", keyCompleted: false };
      const anchored = { ...session, anchorLow: Math.min(session.anchorLow, midi), anchorHigh: Math.max(session.anchorLow, midi), pendingHits: [] };
      const after = advance(anchored);
      return { session: after.session, result: "pass", keyCompleted: after.keyCompleted };
    }
    if (midi === expected.low || midi === expected.high) {
      const pending = [...new Set([...session.pendingHits, midi])];
      if (pending.includes(expected.low) && pending.includes(expected.high)) {
        const after = advance({ ...session, pendingHits: [] });
        return { session: after.session, result: "pass", keyCompleted: after.keyCompleted };
      }
      return { session: { ...session, pendingHits: pending }, result: "ignore", keyCompleted: false };
    }
    return { session: { ...session, wrong: true, clean: false, loopStreak: 0 }, result: "wrong", keyCompleted: false };
  }

  if (session.anchorMidi === undefined) {
    if (pc !== key.keyPc) return { session: { ...session, wrong: true, clean: false, loopStreak: 0 }, result: "wrong", keyCompleted: false };
    const anchorMidi = midi;
    const offset = loop24Offsets(key)[cardOf(session.stepIndex)]![noteOf(session.stepIndex)]!;
    if (first && session.stepIndex !== 0) return { session, result: "ignore", keyCompleted: false };
    if (midi !== anchorMidi + offset) return { session: { ...session, wrong: true, clean: false, loopStreak: 0 }, result: "wrong", keyCompleted: false };
    const after = advance({ ...session, anchorMidi });
    return { session: after.session, result: "pass", keyCompleted: after.keyCompleted };
  }
  // V5.0.1 review D4-H02: one hand is judged on the octave it anchored, the same notes the guide shows.
  if (midi !== session.anchorMidi + expected.offset) return { session: { ...session, wrong: true, clean: false, loopStreak: 0 }, result: "wrong", keyCompleted: false };
  const after = advance(session);
  return { session: after.session, result: "pass", keyCompleted: after.keyCompleted };
}

export const loop24TodayClearKeys = (
  records: Readonly<Record<string, { readonly lastPracticedAt?: string }>>,
  today: string = localDateKey(),
): Set<string> => new Set(LOOP24_KEYS.filter((key) => {
  const at = records[key.id]?.lastPracticedAt;
  return at !== undefined && localDateKey(new Date(at)) === today;
}).map((key) => key.id));

export const loop24ClearCount = (records: Readonly<Record<string, { readonly count: number }>>): number =>
  LOOP24_KEYS.reduce((sum, key) => sum + (records[key.id]?.count ?? 0), 0);

export function localDateKey(date: Date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/** The first key of the loop not fresh, as the menu's "今日はここから". */
export function recommendedLoop24Key(records: Readonly<Record<string, { readonly count: number; readonly lastPracticedAt?: string }>>, now: number = Date.now(), lastKeyId?: string): number {
  for (let index = 0; index < 24; index += 1) {
    const record = records[LOOP24_KEYS[index]!.id];
    if (!record || record.count === 0) return index;
    const at = record.lastPracticedAt === undefined ? Number.NaN : Date.parse(record.lastPracticedAt);
    if (!(now - at < 7 * 86_400_000)) return index;
  }
  const last = lastKeyId === undefined ? -1 : LOOP24_KEYS.findIndex((key) => key.id === lastKeyId);
  return last < 0 ? 0 : (last + 1) % 24;
}

export function nextLoop24Key(keyIndex: number): number {
  return (keyIndex + 1) % 24;
}

export function loop24PairIndex(keyIndex: number): number {
  return Math.floor(keyIndex / 2);
}
