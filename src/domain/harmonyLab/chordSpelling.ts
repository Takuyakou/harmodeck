/**
 * P27-03-fix-2 F3: a chord spells its own notes. The written root's letters decide the letters of every chord tone
 * (the 3rd is a third above, the 7th a seventh above, …), so Cm in C major writes E♭ and G♭, and Cdim7 writes B𝄫;
 * flat chords stay flat in a sharp key and the other way round. The key's signature only fills in notes a chord does
 * not own. Display only — the judge still reads pitch classes.
 */

const LETTERS = ["C", "D", "E", "F", "G", "A", "B"] as const;
const NATURAL = [0, 2, 4, 5, 7, 9, 11] as const;

/** The letters a chord needs to spell one of its notes. */
export interface StepSpelling {
  /** 和音の根音の名前 (例 "D♭", "F♯"). The same root the chord symbol shows. */
  readonly rootName: string;
  /** `RawStep.suffix` そのまま (例 "7♯9♭13", "m(maj7)", ""). */
  readonly suffix: string;
  /** The bass of a slash chord (`F/C` → "C"). Used only for the lowest note. */
  readonly slashName?: string;
  /** The root of the upper triad a two-triad voicing stacks (`upperTriadRootPc`). */
  readonly upperTriadName?: string;
}

export interface WrittenPitch {
  readonly step: (typeof LETTERS)[number];
  readonly alter: number;
  readonly octave: number;
}

const SHORT_THIRD = /^(m(?!aj)|dim|ø)/;
const DIMINISHED_FIFTH = /(dim|ø|♭5|alt)/;
const AUGMENTED_FIFTH = /(♯5|aug|\+)/;
const DIMINISHED_SEVENTH = /dim7/;
const pcOf = (value: number) => ((value % 12) + 12) % 12;

function letterOf(name: string): number {
  const index = LETTERS.indexOf(name[0] as (typeof LETTERS)[number]);
  return index < 0 ? 0 : index;
}

function accidentalMarks(marks: string): number {
  let value = 0;
  for (const mark of marks) {
    if (mark === "♯" || mark === "#") value += 1;
    else if (mark === "♭" || mark === "b") value -= 1;
    else if (mark === "𝄪") value += 2;
    else if (mark === "𝄫") value -= 2;
  }
  return value;
}

/** The accidental of a written name (`D♭` → -1, `F𝄪` → +2). */
function accidentalOf(name: string): number {
  return accidentalMarks(name.slice(1));
}

export function accidentalText(value: number): string {
  return value === 2 ? "𝄪" : value === 1 ? "♯" : value === -1 ? "♭" : value === -2 ? "𝄫" : "";
}

/** The written name a letter offset above `letter` needs to land on `pc`. */
function writtenAt(letter: number, offset: number, pc: number): { text: string; alter: number } {
  const target = (letter + offset) % 7;
  const alter = ((pc - NATURAL[target]! + 6) % 12 + 12) % 12 - 6;
  return { text: `${LETTERS[target]}${accidentalText(alter)}`, alter };
}

/**
 * One note of a chord, written from the chord's own letters. `isBass` writes a slash chord's lowest note with the
 * slash name; every other note follows the rules of the handoff's table (i = the interval from the chord root).
 */
export function spellStepNote(midi: number, spelling: StepSpelling, isBass: boolean): string {
  const pitch = writtenNote(midi, spelling, isBass);
  return `${pitch.step}${accidentalText(pitch.alter)}${pitch.octave}`;
}

/** The same spelling as `spellStepNote`, split into the staff's `{ step, alter, octave }` shape. */
export function writtenNote(midi: number, spelling: StepSpelling, isBass: boolean): WrittenPitch {
  const targetPc = pcOf(midi);
  const baseName = isBass && spelling.slashName !== undefined ? spelling.slashName : spelling.rootName;
  let letter = letterOf(baseName);
  let alter = 0;
  let written = false;

  if (spelling.upperTriadName !== undefined) {
    const triadLetter = letterOf(spelling.upperTriadName);
    const triadPc = pcOf(NATURAL[triadLetter]! + accidentalOf(spelling.upperTriadName));
    const fromTriad = pcOf(targetPc - triadPc);
    if (fromTriad === 0 || fromTriad === 4 || fromTriad === 7) {
      const offset = fromTriad === 0 ? 0 : fromTriad === 4 ? 2 : 4;
      ({ alter } = writtenAt(triadLetter, offset, targetPc));
      letter = (triadLetter + offset) % 7;
      written = true;
    }
  }

  if (!written) {
    const rootPc = pcOf(NATURAL[letter]! + accidentalOf(baseName));
    const interval = pcOf(targetPc - rootPc);
    const offset = interval === 0 ? 0
      : interval === 1 ? 1
        : interval === 2 ? 1
          : interval === 3 ? (SHORT_THIRD.test(spelling.suffix) ? 2 : 1)
            : interval === 4 ? 2
              : interval === 5 ? 3
                : interval === 6 ? (DIMINISHED_FIFTH.test(spelling.suffix) ? 4 : 3)
                  : interval === 7 ? 4
                    : interval === 8 ? (AUGMENTED_FIFTH.test(spelling.suffix) ? 4 : 5)
                      : interval === 9 ? (DIMINISHED_SEVENTH.test(spelling.suffix) ? 6 : 5)
                        : 6;
    ({ alter } = writtenAt(letter, offset, targetPc));
    letter = (letter + offset) % 7;
  }

  return { step: LETTERS[letter]!, alter, octave: Math.floor((midi - alter) / 12) - 1 };
}

/** The letters a written chord symbol implies (`D♭7♯9` → D♭ + 7♯9; `F/C` → F + "" over C; `C6/9` has no slash). */
export function spellingOfSymbol(chordSymbol: string): StepSpelling {
  const slash = chordSymbol.lastIndexOf("/");
  const behind = slash < 0 ? "" : chordSymbol.slice(slash + 1);
  const hasSlash = slash >= 0 && /^[A-G]/.test(behind);
  const head = hasSlash ? chordSymbol.slice(0, slash) : chordSymbol;
  const match = /^([A-G][♯♭𝄪𝄫#b]{0,2})(.*)$/u.exec(head);
  return {
    rootName: match?.[1] ?? "C",
    suffix: match?.[2] ?? "",
    ...(hasSlash ? { slashName: behind } : {}),
  };
}

/** The spelling of every note of a voicing, lowest first (the lowest note is the bass). */
export function noteNamesOf(notes: readonly number[], spelling: StepSpelling): string[] {
  return notes.map((note, index) => spellStepNote(note, spelling, index === 0));
}

/** `E♭4` → the staff's `{ step, alter, octave }`. */
export function writtenPitchOf(name: string): WrittenPitch | undefined {
  const match = /^([A-G])([♯♭𝄪𝄫#b]{0,2})(-?\d+)$/u.exec(name);
  if (!match) return undefined;
  return {
    step: match[1] as WrittenPitch["step"],
    alter: accidentalMarks(match[2] ?? ""),
    octave: Number(match[3]),
  };
}
