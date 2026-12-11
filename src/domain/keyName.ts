/**
 * V433 (review #37): one reader for a key written as text (`C`, `C major`, `Am`, `F# minor`, `Eb`, `B♭m`).
 *
 * The readers it replaces matched with `/i`, so `CM` (C major) was read as C minor, and they looked the tonic
 * up in tables without `Cb`, `Fb`, `E#` or `B#`. Here the single letter is case-sensitive (`m` minor, `M`
 * major), the words `major` / `minor` are not, and the tonic is counted from the letter and the accidental.
 */
export interface KeyName {
  /** 0..11, C = 0. */
  readonly tonicPc: number;
  readonly mode: "major" | "minor";
  /** The tonic letter, upper case. */
  readonly letter: "C" | "D" | "E" | "F" | "G" | "A" | "B";
  readonly accidental: "" | "#" | "b";
}

const LETTER_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 } as const;

export function parseKeyName(value: string | undefined): KeyName | undefined {
  if (!value) return undefined;
  const text = value.trim().replace(/♯/g, "#").replace(/♭/g, "b");
  const match = /^([A-Ga-g])(#|b)?\s*(.*)$/.exec(text);
  if (!match) return undefined;
  const rest = match[3]!.trim();
  let mode: KeyName["mode"];
  if (rest === "" || rest === "M") mode = "major";
  else if (rest === "m") mode = "minor";
  else if (rest.toLowerCase() === "major") mode = "major";
  else if (rest.toLowerCase() === "minor") mode = "minor";
  else return undefined;
  const letter = match[1]!.toUpperCase() as KeyName["letter"];
  const accidental = (match[2] ?? "") as KeyName["accidental"];
  const tonicPc = (LETTER_PC[letter] + (accidental === "#" ? 1 : accidental === "b" ? 11 : 0)) % 12;
  return { tonicPc, mode, letter, accidental };
}
