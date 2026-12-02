import type { ChordSymbol, Tension, VoicingSnapshot } from "../../domain/types";
import { normalizedChordKey } from "../../domain/voicing";
import { SEMI } from "../../domain/voicingShapes/recipe";
import { spellMidi } from "../../domain/chordDojo/targetSnapshot";
import type { KeyboardBar } from "../../domain/textKeyboardEntry";

/** P24-05: the one grammar reads 1/4 through 12/4. */
export const METER_OPTIONS = Array.from({ length: 12 }, (_value, index) => `${index + 1}/4`);

/** P24-06: the state 「1 つ戻す」 restores (the text as it was, and the open bar as it was). */
export interface KeyboardSnapshot {
  readonly text: string;
  readonly bar: KeyboardBar;
}

/**
 * ponytail: a character class, not the parser's own token end; replace it if the degree mapping learns the full span.
 */
export function typedChordEnd(text: string, start: number, end: number): number {
  if (!/^[IViv♭♯b#]/.test(text.slice(start, end))) return end;
  let cursor = end;
  while (cursor < text.length && /[A-Za-z0-9#♭♯+°ø△Δ/]/.test(text[cursor]!)) cursor += 1;
  if (text[cursor] === "(") { const close = text.indexOf(")", cursor); if (close > 0) cursor = close + 1; }
  return cursor;
}

/** C4: the added tension's note, spelled from the root by its degree (Em7 + 9 → F♯). */
export function addedTensionNoteName(chord: ChordSymbol, degree: string): string {
  const pitch = spellMidi(60 + ((chord.root + (SEMI[degree] ?? 0)) % 12), { ...chord, tensions: [...chord.tensions, degree as Tension] });
  return pitch.step + (pitch.alter > 0 ? "♯".repeat(pitch.alter) : "♭".repeat(-pitch.alter));
}

/** The keys that were played for a card, in the same snapshot shape the 「コード詳細」's Live MIDI capture uses. */
export function livePlayedSnapshot(chord: ChordSymbol, notes: readonly number[]): VoicingSnapshot {
  return {
    schemaVersion: 1,
    source: "live-played",
    representation: "simultaneous-voicing",
    midiNotes: [...notes],
    bassNote: notes[0],
    capturedForChordKey: normalizedChordKey(chord),
    capturedForChordLabel: chord.label,
    confidence: 1,
    userVerified: true,
  };
}

export function parseExplicitBpm(value: string): number | undefined {
  if (!value.trim()) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 30 && parsed <= 240 ? parsed : undefined;
}
