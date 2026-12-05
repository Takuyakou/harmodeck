import { DRILL_RULES } from "./rules";
import type { DrillTimeline } from "./timeline";

export interface DrillCalibration {
  /** Median of (tap − click) over the kept taps, ms, rounded. Subtracted from every note time. */
  readonly offsetMs: number;
  /** Population standard deviation of the kept deviations, ms (one decimal). */
  readonly sdMs: number;
  readonly kept: number;
}

export type CalibrationResult =
  | ({ readonly ok: true } & DrillCalibration)
  | ({ readonly ok: false; readonly reason: "too-few" | "too-spread" } & Partial<DrillCalibration>);

/** The click times (ms) of the calibration: a count-in of 4 (not tapped), then the 16 clicks to tap with. */
export function calibrationClicks(startMs = 0): { countIn: number[]; taps: number[] } {
  const beatMs = 60_000 / DRILL_RULES.calibrationBpm;
  const countIn = Array.from({ length: DRILL_RULES.calibrationCountIn }, (_, index) => startMs + index * beatMs);
  const taps = Array.from({ length: DRILL_RULES.calibrationTaps }, (_, index) => startMs + (DRILL_RULES.calibrationCountIn + index) * beatMs);
  return { countIn, taps };
}

/**
 * Requirements §4.1: each tap goes to the nearest of the 16 clicks within half a beat (one tap per click,
 * the first one); the first 4 clicks are dropped; the median of the rest is the offset.
 */
export function computeCalibration(tapClicksMs: readonly number[], tapTimesMs: readonly number[]): CalibrationResult {
  const half = 60_000 / DRILL_RULES.calibrationBpm / 2;
  const deviations: number[] = [];
  tapClicksMs.forEach((click, index) => {
    if (index < DRILL_RULES.calibrationDiscard) return;
    const tap = tapTimesMs.find((time) => Math.abs(time - click) <= half);
    if (tap !== undefined) deviations.push(tap - click);
  });
  if (deviations.length < DRILL_RULES.calibrationMinKept) return { ok: false, reason: "too-few", kept: deviations.length };
  const sorted = [...deviations].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
  const mean = deviations.reduce((sum, value) => sum + value, 0) / deviations.length;
  const sdMs = Math.round(Math.sqrt(deviations.reduce((sum, value) => sum + (value - mean) ** 2, 0) / deviations.length) * 10) / 10;
  const result = { offsetMs: Math.round(median), sdMs, kept: deviations.length };
  return sdMs > DRILL_RULES.calibrationMaxSdMs ? { ok: false, reason: "too-spread", ...result } : { ok: true, ...result };
}

/** The calibration as a lap for the player: 16 clicks at BPM 90 (4 bars of 4/4), nothing to judge, no model sound. */
export function calibrationTimeline(): DrillTimeline {
  const beatMs = 60_000 / DRILL_RULES.calibrationBpm;
  const beats = DRILL_RULES.calibrationTaps;
  return {
    bpm: DRILL_RULES.calibrationBpm, beatsPerBar: 4, slotsPerBeat: 1, slotsPerBar: 4, bars: beats / 4, chartBars: beats / 4,
    beatMs, slotMs: beatMs, lapMs: beats * beatMs, chords: [], voicings: [], targets: [], sounds: [],
    clicks: Array.from({ length: beats }, (_, index) => ({ atMs: index * beatMs, bar: Math.floor(index / 4), accent: index % 4 === 0 })),
    judgesLeftHand: false,
  };
}
