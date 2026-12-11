import { readFileSync } from "node:fs";

/**
 * V433 FIX5: the inputs the text intake could read before this round (the golden's corpus).
 *
 * 1. The frozen canonical contract's positive fixtures (`docs/contracts/phase8.5-pre/extended-v1-canonical-v1.json`).
 * 2. A synthetic set covering today's grammar: standard and extended spellings, full-width marks, degrees, `%`,
 *    `=`, `_`, `<`/`>`, slash chords, tensions, several bars and shapes. The golden keeps only the ones the
 *    intake reads as VALID; the rest are here so the corpus covers the grammar corners as well.
 */
const CONTRACT = new URL("../../../docs/contracts/phase8.5-pre/extended-v1-canonical-v1.json", import.meta.url);

interface ContractCase {
  readonly fixtureId: string;
  readonly disposition: string;
  readonly rawText: string;
}

export function contractPositiveInputs(): string[] {
  const data = JSON.parse(readFileSync(CONTRACT, "utf8")) as { cases?: readonly ContractCase[] };
  return (data.cases ?? [])
    .filter((entry) => entry.disposition === "positive" && entry.rawText.trim() !== "")
    .map((entry) => entry.rawText);
}

const ROOTS = ["C", "C#", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"] as const;
const QUALITIES = ["", "m", "7", "m7", "M7", "maj7", "dim", "dim7", "m7b5", "aug", "6", "m6", "9", "m9", "M9", "sus2", "sus4", "7sus4", "add9", "mM7"] as const;
const TENSIONS = ["", "(b9)", "(#9)", "(#11)", "(b13)", "(9)", "(13)", "(#5)"] as const;
const BASSES = ["", "/E", "/G", "/Bb", "/F#"] as const;

function combos(limit: number): string[] {
  const out: string[] = [];
  for (const root of ROOTS) {
    for (const quality of QUALITIES) {
      for (const tension of TENSIONS) {
        if (out.length >= limit) return out;
        out.push(`${root}${quality}${tension}`);
      }
    }
  }
  return out;
}

export function syntheticInputs(): string[] {
  const single = combos(260);
  const withBass = ROOTS.flatMap((root) => BASSES.filter(Boolean).map((bass) => `${root}7${bass}`)).slice(0, 40);
  const shaped = [
    "| C | G | Am | F |",
    "C G Am F",
    "C|G|Am|F",
    "| Dm7 | G7 | Cmaj7 | Cmaj7 |",
    "C % | Dm %",
    "C = | G7 =",
    "C _ | G7",
    "<\nC|G7\n>",
    "C Dm G7 C",
    "| C D E F G A B |",
    "| C D E | F G A B |",
    "IVmaj7 | V7 | iii7 | vi7",
    "I | vi | IV | V",
    "| Ｃ ｜ Ｇ ｜ Ａｍ ｜ Ｆ ｜",
    "Ｃ％｜Ｄｍ％",
    "C6/9|F",
    "Bb6/9/F|Eb",
    "A7onC#|Dm",
    "D7/F# Gm",
    "C・拾|F",
    "# note\nDm|G7",
    "Am|D7\n# second\nGmaj7",
    "| Cmaj7 | Am7 | Dm7 | G7 |",
    "Bm7b5|E7|Am7|Dm7|G7|Cmaj7",
    "F#m7-5|B7|Em7|A7|Dmaj7",
    "C/E|F/G|G/B|C",
    "| Cadd9 | G/B | Am7 | Fmaj7 |",
    "C7(b9)|F7(#11)|Bb7(b13)",
    "AbM7|DbM7|GbM7|Bmaj7",
    "| C | % | % | % |",
    "| _ | C | = | = |",
    "<\n| F7 | Bb |\n>",
  ];
  return [...single, ...withBass, ...shaped];
}

/** The whole corpus: the frozen contract's positive fixtures, then the synthetic set. */
export function goldenCorpus(): string[] {
  return [...new Set([...contractPositiveInputs(), ...syntheticInputs()])];
}
