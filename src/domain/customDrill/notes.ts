const LETTER: Readonly<Record<string, number>> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const SHARP_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const FLAT_NAMES = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];

/** "F4" "F#4" "Bb4" (C4 = 60). Only A0–C8; anything else is undefined. */
export function parseNoteName(token: string): number | undefined {
  const match = /^([A-G])(#|b)?(-?\d)$/.exec(token);
  if (!match) return undefined;
  const pitch = (Number(match[3]) + 1) * 12 + LETTER[match[1]!]! + (match[2] === "#" ? 1 : match[2] === "b" ? -1 : 0);
  return pitch >= 21 && pitch <= 108 ? pitch : undefined;
}

/** "A3 C4 E4 G4" → MIDI notes (ascending); undefined when any token is not a note name. */
export function parseVoicingNotes(text: string): number[] | undefined {
  const tokens = text.trim().split(/\s+/).filter(Boolean);
  const notes = tokens.map(parseNoteName);
  return tokens.length && notes.every((note) => note !== undefined) ? (notes as number[]).sort((a, b) => a - b) : undefined;
}

export function noteName(pitch: number, preferFlats = false): string {
  const names = preferFlats ? FLAT_NAMES : SHARP_NAMES;
  return `${names[((pitch % 12) + 12) % 12]}${Math.floor(pitch / 12) - 1}`;
}

export interface DrillKey { readonly tonic: number; readonly minor: boolean; readonly label: string }

/** "C" "Fm" "Eb" "F#m" (natural major / minor). */
export function parseDrillKey(raw: string): DrillKey | undefined {
  const match = /^([A-G])(#|b)?(m)?$/.exec(raw.trim());
  if (!match) return undefined;
  const tonic = (LETTER[match[1]!]! + (match[2] === "#" ? 1 : match[2] === "b" ? -1 : 0) + 12) % 12;
  return { tonic, minor: match[3] === "m", label: `${match[1]}${match[2] ?? ""} ${match[3] ? "マイナー" : "メジャー"}` };
}

/** The key's scale (major, or natural + harmonic minor) as pitch classes. */
export function keyScale(key: DrillKey): ReadonlySet<number> {
  const steps = key.minor ? [0, 2, 3, 5, 7, 8, 10, 11] : [0, 2, 4, 5, 7, 9, 11];
  return new Set(steps.map((step) => (key.tonic + step) % 12));
}

export function keyPrefersFlats(key: DrillKey): boolean {
  // F, Bb, Eb, Ab, Db, Gb majors and their relative minors (Dm, Gm, Cm, Fm, Bbm, Ebm).
  const flatMajors = new Set([5, 10, 3, 8, 1, 6]);
  return flatMajors.has(key.minor ? (key.tonic + 3) % 12 : key.tonic);
}
