/** V420-CD: every fixed number of Custom Drill in one place (requirements §4.4: the pass values are provisional). */
export const DRILL_RULES = {
  /** Note-ons of one hand within this many ms of the first one are one strike (§4.2). */
  clusterMs: 50,
  /** |deviation| at or under this is 「ぴったり」. */
  justMs: 35,
  /** |deviation| at or under this is 「合った」 (counts for the pass). */
  okMs: 70,
  /** A slot shorter than this is refused (two cluster widths). */
  minSlotMs: 100,
  timingPassRatio: 0.85,
  pitchPassRatio: 0.9,
  maxExtras: 2,
  /** Consecutive passed laps that pass a stage. */
  lapsToPass: 2,
  /** Stages 2 and 3 (and the weak-spot loop) play at this share of the target tempo, rounded. */
  practiceTempoRatio: 0.7,
  /** sequence stage 2 (self-paced): wrong notes allowed per lap. */
  selfPacedMaxWrong: 2,
  calibrationBpm: 90,
  calibrationCountIn: 4,
  calibrationTaps: 16,
  calibrationDiscard: 4,
  /** At least this many of the kept taps must land within half a beat of a click. */
  calibrationMinKept: 10,
  calibrationMaxSdMs: 40,
  maxPacks: 100,
  /** From this many packs the count shows 「n / 100」. */
  showCapFrom: 90,
  maxPasteChars: 20_000,
  minBars: 2,
  maxBars: 16,
  minBpm: 40,
  maxBpm: 200,
  maxSwing: 0.34,
  /** Right-hand model notes are kept at or above this MIDI note; left-hand model notes in [36, 47]. */
  rhFloor: 48,
  lhLow: 36,
  lhHigh: 47,
  stageCount: 5,
} as const;

export function practiceTempo(bpm: number): number {
  return Math.round(bpm * DRILL_RULES.practiceTempoRatio);
}
