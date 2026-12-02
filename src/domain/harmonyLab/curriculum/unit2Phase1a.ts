/** P27-01 Phase 1a: Unit 2's one drill, its A/B examples, and the two data contracts the contract tests freeze. */
import { noteNamesOf, spellingOfSymbol } from "../chordSpelling";
import type { CompareExample, HarmonyDrill, HarmonyKey, HarmonyStepSpec, HarmonyTonality } from "../types";
import { unit2StepsFor } from "../transpose";

/** P27-02: the slugs and their numbers now come from the one canonical catalog. */
export { HARMONY_LAB_UNIT_SLUGS, unitNumber } from "./catalog";

export const UNIT2_UNIT_ID = "dominant-seventh";
export const UNIT2_DRILL_ID = "major-form1";
export const UNIT2_TITLE = "ドミナントセブンスの解決（形 1）";
export const UNIT2_DEFAULT_KEYS: readonly HarmonyKey[] = [0, 7, 5];

const jump = (step: HarmonyStepSpec, notes: readonly number[]): HarmonyStepSpec => ({
  ...step,
  lhNotes: [notes[0]!],
  rhNotes: [...notes.slice(1)],
  expectedVoicing: [...notes],
});

/** A: the root-position jump that breaks the common tone / contrary motion; B: the close, resolving voicing. */
export function unit2Examples(keyPc: HarmonyKey = 0, tonality: HarmonyTonality = "major"): readonly CompareExample[] {
  const steps = unit2StepsFor(keyPc, tonality);
  const [first, second, third] = steps;
  const aNotes = [first!.expectedVoicing[0]!, first!.expectedVoicing[0]! + 12, first!.expectedVoicing[0]! + 16, first!.expectedVoicing[0]! + 19];
  const aV = [second!.expectedVoicing[0]!, second!.expectedVoicing[0]! + 12, second!.expectedVoicing[0]! + 16, second!.expectedVoicing[0]! + 22];
  return [
    { id: "A", title: "跳躍する弾き方（共通音・反行が崩れる例）", steps: [jump(first!, aNotes), jump(second!, aV), jump(third!, aNotes)], stepDurationsMs: [900, 900, 1200] },
    { id: "B", title: "最小移動・反行・第7音の解決（なめらかな例）", steps, stepDurationsMs: [900, 900, 1200] },
  ];
}

export const UNIT2_DRILL: HarmonyDrill = {
  unitId: UNIT2_UNIT_ID,
  drillId: UNIT2_DRILL_ID,
  trackId: "T1",
  title: UNIT2_TITLE,
  defaultKeys: UNIT2_DEFAULT_KEYS,
  examples: unit2Examples(0, "major"),
  steps: unit2StepsFor(0, "major"),
};

const cycleStep = (input: {
  degreeLabel: string; chordSymbol: string; notes: readonly number[]; requiredPcs: readonly number[];
  forbiddenPcs?: readonly number[]; requiredBassPc: number; hint: string;
}): HarmonyStepSpec => ({
  degreeLabel: input.degreeLabel,
  chordSymbol: input.chordSymbol,
  lhNotes: [input.notes[0]!],
  rhNotes: [...input.notes.slice(1)],
  requiredPcs: input.requiredPcs,
  optionalPcs: [],
  forbiddenPcs: input.forbiddenPcs ?? [],
  requiredBassPc: input.requiredBassPc,
  expectedVoicing: [...input.notes],
  noteNames: noteNamesOf(input.notes, spellingOfSymbol(input.chordSymbol)),
  voiceMotions: [],
  voiceHintOnMismatch: input.hint,
});

/** Unit 8 data contract: Fmaj7 (5th omitted) → Bø7 (the diminished 5th kept); roots +6, the 7th E4 → D4. */
export const DIATONIC_7TH_CYCLE_STEPS: readonly HarmonyStepSpec[] = [
  cycleStep({ degreeLabel: "IVmaj7", chordSymbol: "Fmaj7", notes: [53, 64, 65, 69], requiredPcs: [5, 9, 4], forbiddenPcs: [0], requiredBassPc: 5, hint: "5度（C）を省き、E を次の D へ半音下げます" }),
  cycleStep({ degreeLabel: "viiø7", chordSymbol: "Bø7", notes: [47, 62, 65, 69], requiredPcs: [11, 2, 5, 9], requiredBassPc: 11, hint: "減5度の F を同じ高さに残します" }),
];

/** Unit 16 data contract: the upper three notes are byte-identical while the bass moves down a tritone. */
export const TRITONE_SUBSTITUTION_PAIRS: readonly (readonly [HarmonyStepSpec, HarmonyStepSpec])[] = [
  [
    cycleStep({ degreeLabel: "V13", chordSymbol: "G13", notes: [43, 65, 71, 76], requiredPcs: [7, 11, 5, 4], requiredBassPc: 7, hint: "上声を動かさず、最低音だけを裏コードへ" }),
    cycleStep({ degreeLabel: "bII7#9", chordSymbol: "D♭7♯9", notes: [49, 65, 71, 76], requiredPcs: [1, 5, 11, 4], requiredBassPc: 1, hint: "E は 13th から ♯9 へ読み替えます" }),
  ],
  [
    cycleStep({ degreeLabel: "V7♭13", chordSymbol: "G7♭13", notes: [43, 65, 71, 75], requiredPcs: [7, 11, 5, 3], requiredBassPc: 7, hint: "上声を動かさず、最低音だけを裏コードへ" }),
    cycleStep({ degreeLabel: "bII9", chordSymbol: "D♭9", notes: [49, 65, 71, 75], requiredPcs: [1, 5, 11, 3], requiredBassPc: 1, hint: "E♭ は ♭13 からナチュラル 9 へ読み替えます" }),
  ],
];

export const PHASE1A_UNITS: readonly HarmonyDrill[] = [UNIT2_DRILL];
