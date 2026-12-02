/** P27-01: key-aware note spelling. Flats and sharps follow the key signature, not a rounded pitch class. */
import type { HarmonyKey, HarmonyTonality } from "./types";

const LETTERS = ["C", "D", "E", "F", "G", "A", "B"] as const;
const NATURAL = [0, 2, 4, 5, 7, 9, 11] as const;
const SHARP_NAMES = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"] as const;
const FLAT_NAMES = ["C", "D♭", "D", "E♭", "E", "F", "G♭", "G", "A♭", "A", "B♭", "B"] as const;

/** The tonic letter and accidental of each major key name (D♭, F♯, …). */
const TONIC: readonly { letter: number; accidental: number }[] = [
  { letter: 0, accidental: 0 }, { letter: 1, accidental: -1 }, { letter: 1, accidental: 0 }, { letter: 2, accidental: -1 },
  { letter: 2, accidental: 0 }, { letter: 3, accidental: 0 }, { letter: 3, accidental: 1 }, { letter: 4, accidental: 0 },
  { letter: 5, accidental: -1 }, { letter: 5, accidental: 0 }, { letter: 6, accidental: -1 }, { letter: 6, accidental: 0 },
];
/**
 * P27-03-fix-2 F3: the minor keys' tonic names (C・C♯・D・E♭・E・F・F♯・G・G♯・A・B♭・B). A minor key never borrows its
 * relative major's flats here: Dm's key is C♯m, not D♭m, so a raised 7th can be written as the leading tone it is.
 */
const MINOR_TONIC: readonly { letter: number; accidental: number }[] = [
  { letter: 0, accidental: 0 }, { letter: 0, accidental: 1 }, { letter: 1, accidental: 0 }, { letter: 2, accidental: -1 },
  { letter: 2, accidental: 0 }, { letter: 3, accidental: 0 }, { letter: 3, accidental: 1 }, { letter: 4, accidental: 0 },
  { letter: 4, accidental: 1 }, { letter: 5, accidental: 0 }, { letter: 6, accidental: -1 }, { letter: 6, accidental: 0 },
];
/** Keys whose chromatic notes are written with flats. Minor keys take their relative major's signature. */
const FLAT_MAJOR_KEYS = new Set<HarmonyKey>([1, 3, 5, 8, 10]);
const MAJOR_STEPS = [0, 2, 4, 5, 7, 9, 11] as const;
const MINOR_STEPS = [0, 2, 3, 5, 7, 8, 10] as const;

export interface SpellingContext {
  readonly keyPc: HarmonyKey;
  readonly tonality?: HarmonyTonality;
}
export type SpellingInput = HarmonyKey | SpellingContext;

const contextOf = (input: SpellingInput): SpellingContext => typeof input === "number"
  ? { keyPc: input, tonality: "major" }
  : { keyPc: input.keyPc, tonality: input.tonality ?? "major" };

const accidentalText = (value: number) => value === 1 ? "♯" : value === -1 ? "♭" : value === 2 ? "𝄪" : value === -2 ? "𝄫" : "";

/** The key's own scale spelling: the letter for every diatonic pitch class (F♯ major's 7th is E♯). */
function diatonicName(pc: number, keyPc: HarmonyKey, tonality: HarmonyTonality): string | undefined {
  const steps = tonality === "minor" ? MINOR_STEPS : MAJOR_STEPS;
  const tonic = (tonality === "minor" ? MINOR_TONIC : TONIC)[keyPc]!;
  for (let index = 0; index < steps.length; index += 1) {
    if ((keyPc + steps[index]!) % 12 !== pc) continue;
    const letter = (tonic.letter + index) % 7;
    const accidental = ((pc - NATURAL[letter]! + 6 + 12) % 12) - 6;
    if (Math.abs(accidental) <= 1) return `${LETTERS[letter]}${accidentalText(accidental)}`;
  }
  return undefined;
}

export function spellPitchClass(pc: number, input: SpellingInput): string {
  const value = ((pc % 12) + 12) % 12;
  const { keyPc, tonality = "major" } = contextOf(input);
  const diatonic = diatonicName(value, keyPc, tonality);
  if (diatonic !== undefined) return diatonic;
  const relativeMajor = tonality === "minor" ? ((keyPc + 3) % 12) as HarmonyKey : keyPc;
  return (FLAT_MAJOR_KEYS.has(relativeMajor) ? FLAT_NAMES : SHARP_NAMES)[value]!;
}

/** A chromatic root that keeps its written accidental (D♯dim7, D♭7♯9) whatever the key signature says. */
export type SpellingHint = "sharp" | "flat";

/**
 * P27-03: the same spelling as `spellPitchClass`, but a step that names its own accidental (半音上行の経過減七
 * `D♯dim7`, 裏コード `D♭7♯9`) pins the sharp or flat table instead of following the key signature. Display only.
 */
export function spellPitchClassWithHint(pc: number, input: SpellingInput, hint?: SpellingHint): string {
  if (hint === undefined) return spellPitchClass(pc, input);
  const value = ((pc % 12) + 12) % 12;
  return (hint === "flat" ? FLAT_NAMES : SHARP_NAMES)[value]!;
}

/** A written name's accidental (−1 for `D♭`, +1 for `F♯`, ±2 for the double marks). */
function accidentalOfName(name: string): number {
  let value = 0;
  for (const mark of name.slice(1)) {
    if (mark === "♯" || mark === "#") value += 1;
    else if (mark === "♭" || mark === "b") value -= 1;
    else if (mark === "𝄪") value += 2;
    else if (mark === "𝄫") value -= 2;
  }
  return value;
}

/**
 * A key-spelled note with its octave. P27-03-fix-2 F11: the octave counts from the written letter, so MIDI 71 written
 * as C♭ is C♭5 and MIDI 60 written as B♯ is B♯3 (F3's formula), never an octave too high. Used only where a note is not
 * part of a chord's own spelling: the 5度圏 Step 1 scale and the judge's "this note is not in the chord" words.
 */
export function formatNoteNameWithOctave(midi: number, input: SpellingInput): string {
  const name = spellPitchClass(midi, input);
  return `${name}${Math.floor((midi - accidentalOfName(name)) / 12) - 1}`;
}

/** The key's name as the UI shows it: F♯ / B♭ / Cm. */
export function harmonyKeyName(keyPc: HarmonyKey, tonality: HarmonyTonality = "major"): string {
  return `${spellPitchClass(keyPc, { keyPc, tonality })}${tonality === "minor" ? "m" : ""}`;
}

/** A short key name without the mode (the 5度圏 wheel and the key pills). Minor keys use the minor tonic table. */
export function harmonyKeyTonicName(keyPc: HarmonyKey, tonality: HarmonyTonality = "major"): string {
  return spellPitchClass(keyPc, { keyPc, tonality });
}

/** The scale degree names used by the 5度圏 Step 1 chips. */
export const COF_SCALE_DEGREE_LABELS = ["主音", "2度", "3度", "4度", "5度", "6度", "導音", "上の主音"] as const;
