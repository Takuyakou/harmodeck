import { buildShapeVoicing, chordMatchSets, placementNotes, type ChordMatchSets } from "../voicingShapes";
import { optimizeShapeProgression } from "../voicingShapes/optimize";
import type { ChordSymbol } from "../types";
import { DRILL_RULES } from "./rules";
import type { DrillChartChord, DrillShape } from "./types";

const mod12 = (n: number) => ((n % 12) + 12) % 12;

export interface DrillChordVoicing {
  /** Right-hand model notes (ascending, lowest ≥ 48). Empty when no voicing could be made. */
  readonly rh: readonly number[];
  /** Left-hand model bass (`B`): the slash bass or the root, in [36, 47]. */
  readonly bass: number;
  /** Left-hand model fifth (`5`): the root's fifth, in [36, 47]. */
  readonly fifth: number;
  /** Notes under this are the left hand's (the lowest right-hand model note). */
  readonly split: number;
  /** What the right hand is judged against: the chord's sets without the slash-bass rule. */
  readonly rhSets: ChordMatchSets;
}

function inLeftRange(pc: number): number {
  return DRILL_RULES.lhLow + mod12(pc - DRILL_RULES.lhLow);
}

/** The chord's sets for one hand above a separate bass: the slash bass is neither required nor the lowest. */
export function rightHandSets(chord: ChordSymbol): ChordMatchSets {
  const sets = chordMatchSets(chord);
  if (sets.bass === undefined) return sets;
  const required = new Set(sets.required);
  required.delete(sets.bass);
  const { bass: _bass, ...rest } = sets;
  return { ...rest, required };
}

/**
 * The model voicings of a chart: today's shapes (K1) chosen across the progression (K6), the bass note
 * taken off (the left hand plays it from the pattern), moved by octaves so the right hand sits at C3 or above.
 */
export function drillVoicings(
  chords: readonly DrillChartChord[], voicing: { readonly shape: DrillShape; readonly tension?: boolean } = { shape: "shell" },
  /** V420-UI-1: right hands written by the pack (one per chord, parallel to `chords`); a written one replaces the built one. */
  written: readonly (readonly number[] | undefined)[] = [],
): readonly DrillChordVoicing[] {
  const options = { shape: voicing.shape, tension: voicing.tension === true, spread: false, rootlessOrder: "auto" as const };
  const results = chords.map((entry) => buildShapeVoicing(entry.chord, options));
  const placements = optimizeShapeProgression(results, "auto");
  return chords.map((entry, index) => {
    const bassPc = mod12(entry.chord.bass ?? entry.chord.root);
    const all = [...placementNotes(placements[index]!)].sort((a, b) => a - b);
    let rh = all.length > 1 && mod12(all[0]!) === bassPc && !results[index]!.oneHand ? all.slice(1) : all;
    while (rh.length && rh[0]! < DRILL_RULES.rhFloor) rh = rh.map((note) => note + 12);
    while (rh.length && rh[rh.length - 1]! > 84 && rh[0]! - 12 >= DRILL_RULES.rhFloor) rh = rh.map((note) => note - 12);
    const own = written[index];
    if (own?.length) rh = [...own].sort((a, b) => a - b);
    return {
      rh,
      bass: inLeftRange(bassPc),
      fifth: inLeftRange(mod12(entry.chord.root + 7)),
      split: rh.length ? rh[0]! : 60,
      rhSets: rightHandSets(entry.chord),
    };
  });
}
