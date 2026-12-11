import { parseKeyName } from "../keyName";
import type { ChordSymbol } from "../types";

export type RomanNumeralConfidence = "high" | "medium" | "low";

export interface RomanNumeralHint {
  label: string;
  detail?: string;
  confidence: RomanNumeralConfidence;
}

const majorNumerals = ["I", "bII", "II", "bIII", "III", "IV", "#IV", "V", "bVI", "VI", "bVII", "VII"];
// V433 review #4: one numeral for each of the 12 semitones above the tonic, counted from the natural minor
// (III, VI, VII without a flat; the raised ones with #). It had 9 distinct steps and slid from the 4th on.
const minorNumerals = ["i", "bII", "ii", "III", "#III", "iv", "#iv", "v", "VI", "#VI", "VII", "#VII"];

export function romanNumeralHint(
  chord: ChordSymbol,
  detectedKey: string | undefined,
): RomanNumeralHint | undefined {
  const parsedKey = parseKey(detectedKey);
  if (!parsedKey) return undefined;

  const interval = (chord.root - parsedKey.root + 12) % 12;
  const isMinorChord = chord.quality.startsWith("min");
  const base = (parsedKey.minor ? minorNumerals : majorNumerals)[interval];
  const numeral = formatNumeral(base, isMinorChord);
  const suffix = chord.quality === "dom7" ? "7" : chord.quality === "maj7" ? "maj7" : "";

  return {
    label: `${numeral}${suffix}`,
    ...(chord.bass === undefined || chord.bass === chord.root ? {} : { detail: `bass ${pitchClassName(chord.bass)}` }),
    confidence: "medium",
  };
}

function parseKey(value: string | undefined): { root: number; minor: boolean } | undefined {
  // V433 review #37: the shared, case-sensitive key reader (`CM` is C major).
  const parsed = parseKeyName(value);
  return parsed ? { root: parsed.tonicPc, minor: parsed.mode === "minor" } : undefined;
}

function pitchClassName(value: number): string {
  return ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"][(value + 120) % 12];
}

function formatNumeral(base: string, minor: boolean): string {
  const accidental = base.startsWith("b") || base.startsWith("#") ? base[0] : "";
  const numeral = accidental ? base.slice(1) : base;
  return `${accidental}${minor ? numeral.toLowerCase() : numeral.toUpperCase()}`;
}
