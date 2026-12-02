/**
 * P27-03-fix-2 F4: the curriculum's words are written once, in C, and name their notes and chords through tokens, so
 * the stage writes them in the key it is showing. Tokens: `{tonic}` (the key's tonic, no mode letter), `{this}` (the
 * chord being explained), `{n:65}` / `{p:65}` (a C-drill note, with / without its octave) and `{c:10:7}` (a chord
 * whose root is the C-drill pitch class 10 and whose suffix is `7`). A `b` or `#` after a `{p}` / `{c}` number pins the
 * flat / sharp table instead of the key's own spelling. Map cards and the small-task buttons always render at C;
 * the stage renders in the current key.
 */
import { bassForTonic } from "./keys";
import { formatNoteNameWithOctave, spellPitchClass, spellPitchClassWithHint } from "./spelling";
import type { HarmonyKey, HarmonyTonality, HarmonyStepSpec } from "./types";

export interface KeyTextContext {
  readonly keyPc: HarmonyKey;
  readonly tonality: HarmonyTonality;
  /** `{this}`: the chord the words explain. */
  readonly chordSymbol?: string;
  /** The C version's MIDI notes of the chord (the token space), lowest first. */
  readonly cNotes?: readonly number[];
  /** The same chord at the current key, already spelled (its `noteNames`). */
  readonly noteNames?: readonly string[];
  /** The chord before this one in this key: a token note it owns keeps that chord's spelling too (a resolution's
   *  "from" note is often the previous chord's 7th). */
  readonly previousNotes?: readonly number[];
  readonly previousNoteNames?: readonly string[];
}

const TOKEN = /\{(tonic|this)\}|\{([npc]):(\d+)([b#]?)(?::([^}]*))?\}/gu;
const stripOctave = (name: string) => name.replace(/-?\d+$/, "");

/** The key's tonic without the mode (短調も m を付けない). */
export function keyTonicText(keyPc: HarmonyKey, tonality: HarmonyTonality): string {
  return spellPitchClass(keyPc, { keyPc, tonality });
}

/** The C-drill MIDI a token names, moved to this key (and lifted with F1 when it lands below 40). */
export function keyTextMidi(tokenMidi: number, keyPc: HarmonyKey): number {
  const midi = tokenMidi + bassForTonic(keyPc) - bassForTonic(0);
  return midi < 40 ? midi + 12 : midi;
}

/** One curriculum text, written in this key. */
export function renderKeyText(text: string, context: KeyTextContext): string {
  const spelling = { keyPc: context.keyPc, tonality: context.tonality } as const;
  return text.replace(TOKEN, (whole, simple: string | undefined, kind: string | undefined, digits: string | undefined, hint: string | undefined, suffix: string | undefined) => {
    if (simple === "tonic") return keyTonicText(context.keyPc, context.tonality);
    if (simple === "this") return context.chordSymbol ?? "";
    const tokenMidi = Number(digits);
    const marks = hint === "b" ? "flat" as const : hint === "#" ? "sharp" as const : undefined;
    if (kind === "c") {
      const root = ((tokenMidi + context.keyPc) % 12) as HarmonyKey;
      return `${spellPitchClassWithHint(root, spelling, marks)}${suffix ?? ""}`;
    }
    const index = context.cNotes?.indexOf(tokenMidi) ?? -1;
    const chordName = index >= 0 ? context.noteNames?.[index] : undefined;
    if (kind === "p" && marks !== undefined) {
      return spellPitchClassWithHint(keyTextMidi(tokenMidi, context.keyPc), spelling, marks);
    }
    if (chordName !== undefined) return kind === "n" ? chordName : stripOctave(chordName);
    const previousIndex = context.previousNotes?.indexOf(keyTextMidi(tokenMidi, context.keyPc)) ?? -1;
    const previousName = previousIndex >= 0 ? context.previousNoteNames?.[previousIndex] : undefined;
    if (previousName !== undefined) return kind === "n" ? previousName : stripOctave(previousName);
    const midi = keyTextMidi(tokenMidi, context.keyPc);
    return kind === "n" ? formatNoteNameWithOctave(midi, spelling) : spellPitchClass(midi, spelling);
  });
}

/** The C version's notes of one raw step, so a token MIDI can name that chord's own note. */
export function cNotesOf(rawNotes: readonly number[], delta: number, keyPc: HarmonyKey): number[] {
  const cDelta = delta - (bassForTonic(keyPc) - bassForTonic(0));
  return rawNotes.map((note) => note + cDelta);
}

/** A step's text context at this key (its own chord and its own spelled notes). */
export function stepTextContext(step: HarmonyStepSpec, keyPc: HarmonyKey, tonality: HarmonyTonality, cNotes: readonly number[]): KeyTextContext {
  return { keyPc, tonality, chordSymbol: step.chordSymbol, cNotes, noteNames: step.noteNames };
}
