import { chordPitchClasses } from "../chordVoicing";
import { normalizePc } from "../chords";
import type { ChordQuality, ChordSymbol } from "../types";
import { normalizedChordKey } from "../voicing";
import type { PracticeChordRequirements, PracticeLeniency } from "./types";

const thirdOrSusIntervals: Record<ChordQuality, number[]> = {
  maj: [4],
  min: [3],
  dim: [3],
  aug: [4],
  maj7: [4],
  min7: [3],
  dom7: [4],
  min7b5: [3],
  dim7: [3],
  maj9: [4],
  min9: [3],
  dom9: [4],
  min11: [3],
  dom13: [4],
  sus2: [2],
  sus4: [5],
  dom7sus4: [5],
  add9: [4],
  six: [4],
  min6: [3],
  sixNine: [4],
  add13: [4],
  minMaj7: [3],
  power: [],
  dom11: [4],
};

const seventhIntervals: Partial<Record<ChordQuality, number>> = {
  maj7: 11,
  min7: 10,
  dom7: 10,
  min7b5: 10,
  dim7: 9,
  maj9: 11,
  min9: 10,
  dom9: 10,
  min11: 10,
  dom13: 10,
  dom7sus4: 10,
  // V434-R1 H-36: these two were missing, so a triad or root alone counted as the chord.
  minMaj7: 11,
  dom11: 10,
};

const characteristicIntervals: Partial<Record<ChordQuality, number[]>> = {
  maj9: [2],
  min9: [2],
  dom9: [2],
  min11: [5],
  dom13: [9],
  add9: [2],
  six: [9],
  min6: [9],
  sixNine: [9, 2],
  // V434-R1 H-36: the interval that makes each of these the chord it names.
  add13: [9],
  dom11: [5],
};

const alteredFifthIntervals: Partial<Record<ChordQuality, number>> = {
  dim: 6,
  min7b5: 6,
  dim7: 6,
  aug: 8,
};

const tensionIntervals = {
  "#5": 8,
  "9": 2,
  b9: 1,
  "#9": 3,
  "11": 5,
  "#11": 6,
  "13": 9,
  b13: 8,
} as const;

export function buildPracticeChordRequirements(
  chord: ChordSymbol,
  leniency: PracticeLeniency,
): PracticeChordRequirements {
  const bassPc = chord.bass === undefined ? undefined : normalizePc(chord.bass);
  // V434-R1 H-36: a slash bass outside the chord tones (F/G, Dm7/G) is part of the answer, not a foreign note.
  const all = unique([
    ...chordPitchClasses(chord),
    ...(bassPc === undefined ? [] : [bassPc]),
  ]);
  const core = unique([
    chord.root,
    ...thirdOrSusIntervals[chord.quality].map((interval) => chord.root + interval),
    // A power chord is root + fifth; it has neither a third nor a seventh.
    ...(chord.quality === "power" ? [chord.root + 7] : []),
    ...(seventhIntervals[chord.quality] === undefined
      ? []
      : [chord.root + seventhIntervals[chord.quality]!]),
    ...(alteredFifthIntervals[chord.quality] === undefined
      ? []
      : [chord.root + alteredFifthIntervals[chord.quality]!]),
    ...(chord.tensions.includes("#5") ? [chord.root + 8] : []),
  ]);
  const characteristic = unique([
    ...(characteristicIntervals[chord.quality] ?? []).map((interval) => chord.root + interval),
    ...chord.tensions.map((tension) => chord.root + tensionIntervals[tension]),
  ]);
  // V5.0.1 review D4-H01: a written omission (C(omit3), Cm7b5(omit5)) removes that tone from what is required too.
  const playable = (values: readonly number[]) => values.filter((pitchClass) => all.includes(pitchClass));
  const required = leniency === "easy"
    ? playable(core)
    : leniency === "normal"
      ? playable(unique([...core, ...characteristic]))
      : all;
  // A non-chord slash bass is required in strict and merely optional in easy/normal.
  const optional = all.filter((pitchClass) => !required.includes(pitchClass));
  const requiredBassPitchClass = leniency === "strict" && bassPc !== undefined && bassPc !== normalizePc(chord.root)
    ? bassPc
    : undefined;

  return {
    requiredPitchClasses: required,
    optionalPitchClasses: optional,
    allowedPitchClasses: all,
    ...(requiredBassPitchClass === undefined ? {} : { requiredBassPitchClass }),
    chordKey: normalizedChordKey(chord),
  };
}

/**
 * Keeps chord-based leniency requirements while accepting color tones that are
 * present in the resolved practice guide. The guide is still one suggested
 * shape, so its extra tones stay optional rather than becoming required.
 */
export function includeResolvedVoicingPitchClasses(
  requirements: PracticeChordRequirements,
  midiNotes: readonly number[],
): PracticeChordRequirements {
  const guidePitchClasses = unique(midiNotes);
  return {
    ...requirements,
    optionalPitchClasses: unique([
      ...requirements.optionalPitchClasses,
      ...guidePitchClasses.filter((pitchClass) => (
        !requirements.requiredPitchClasses.includes(pitchClass)
      )),
    ]),
    allowedPitchClasses: unique([...requirements.allowedPitchClasses, ...guidePitchClasses]),
  };
}

function unique(values: readonly number[]): number[] {
  return [...new Set(values.map(normalizePc))].sort((left, right) => left - right);
}

