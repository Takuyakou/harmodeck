/**
 * V431t / V431w: the numbers a raw-PCM recording is judged by. Kept out of the browser probe so the counting can be
 * tested on made-up waves: a real dropout has sound on both sides, and silence after the last note does not.
 */

export interface DropoutRun {
  /** Where the run of zeros starts, in ms from the start of the analysed window. */
  readonly atMs: number;
  readonly samples: number;
  /** The RMS of the 100 ms before the run, and of the 100 ms after it. */
  readonly rmsBefore: number;
  readonly rmsAfter: number;
  /** Sound within 100 ms after the run: a real gap (the music comes back). */
  readonly returns: boolean;
}

export interface AnalysisNumbers {
  readonly peak: number;
  readonly samples: number;
  readonly ms: number;
  readonly clicks: { readonly t002: number; readonly t005: number; readonly t01: number; readonly t02: number };
  readonly maxSecondDiff: number;
  readonly maxSecondDiffAtMs: number;
  readonly aroundMax: readonly number[];
  readonly p999SecondDiff: number;
  readonly dropouts: number;
  readonly maxZeroRun: number;
  readonly firstClicks: readonly number[];
  /** Every run of zeros long enough to hear, with what is on either side of it. */
  readonly dropoutRuns: readonly DropoutRun[];
}

/** The shortest run of exact zeros that is heard as a gap (0.54 ms at 44.1 kHz). */
export const DROPOUT_MIN_SAMPLES = 24;
/** "Sounding" — the RMS a 100 ms window needs before or after a run for the run to be inside the music. */
export const DROPOUT_SOUNDING_RMS = 0.005;
const WINDOW_MS = 100;

/**
 * V431w §1: a run of zeros counts as a dropout only when the music is sounding on **both** sides of it. Silence
 * after the last note has sound only before it, and is not a gap in the music.
 */
export function analyzeSamples(samples: Float32Array, sampleRate: number, _channel: "L" | "R" | "L-R"): AnalysisNumbers {
  let mono = samples;
  // V431z2 §0: leave out the *seam* and only the seam. A tap that joins the graph part-way through a wave begins
  // with a few frames of silence and then the wave at whatever phase it had: a step at the join, which the app did
  // not make. That seam is inside the first render quantum (128 frames) of the recording.
  //
  // The first note's own attack is always inside the window: outside the seam, the analysis starts 2 ms before the
  // first sound (never cutting into the wave, which would itself look like a click). With no sound at all, skip the
  // usual 12 ms of silence.
  const SEAM_FRAMES = 128;
  let firstSound = 0;
  while (firstSound < mono.length && Math.abs(mono[firstSound]!) <= 0.001) firstSound += 1;
  const lead = firstSound < mono.length
    ? (firstSound <= SEAM_FRAMES ? firstSound : Math.max(0, firstSound - Math.round(sampleRate * 0.002)))
    : Math.round(sampleRate * 0.012);
  if (mono.length > lead) mono = mono.subarray(lead);
  let peak = 0;
  for (const value of mono) peak = Math.max(peak, Math.abs(value));
  const diffs = new Float32Array(Math.max(0, mono.length - 2));
  const absDiffs: number[] = [];
  for (let index = 2; index < mono.length; index += 1) {
    const diff = Math.abs(mono[index]! - 2 * mono[index - 1]! + mono[index - 2]!);
    diffs[index - 2] = diff;
    absDiffs.push(diff);
  }
  absDiffs.sort((left, right) => left - right);
  const p999 = absDiffs[Math.floor(absDiffs.length * 0.999)] ?? 0;
  let maxSecondDiff = 0;
  let maxSecondDiffAt = 0;
  for (let index = 0; index < diffs.length; index += 1) {
    if (diffs[index]! > maxSecondDiff) { maxSecondDiff = diffs[index]!; maxSecondDiffAt = index; }
  }
  const countAbove = (threshold: number): number => {
    let count = 0;
    let lastAt = -Infinity;
    const gap = Math.max(1, Math.round(sampleRate * 0.003));
    for (let index = 0; index < diffs.length; index += 1) {
      if (diffs[index]! <= threshold) continue;
      if (index - lastAt < gap) continue;
      count += 1;
      lastAt = index;
    }
    return count;
  };
  const firstClicks: number[] = [];
  {
    let lastAt = -Infinity;
    const gap = Math.max(1, Math.round(sampleRate * 0.003));
    for (let index = 0; index < diffs.length; index += 1) {
      if (diffs[index]! <= 0.015 || index - lastAt < gap) continue;
      if (firstClicks.length < 8) firstClicks.push((index / sampleRate) * 1000);
      lastAt = index;
    }
  }
  const rmsOf = (from: number, to: number): number => {
    const start = Math.max(0, from);
    const end = Math.min(mono.length, to);
    if (end <= start) return 0;
    let energy = 0;
    for (let index = start; index < end; index += 1) energy += mono[index]! * mono[index]!;
    return Math.sqrt(energy / (end - start));
  };
  const window = Math.round(sampleRate * (WINDOW_MS / 1000));
  const dropoutRuns: DropoutRun[] = [];
  let maxZeroRun = 0;
  let run = 0;
  for (let index = 0; index < mono.length; index += 1) {
    if (mono[index] === 0) {
      run += 1;
      continue;
    }
    if (run > 0) {
      maxZeroRun = Math.max(maxZeroRun, run);
      if (run >= DROPOUT_MIN_SAMPLES) {
        const rmsBefore = rmsOf(index - window, index);
        const rmsAfter = rmsOf(index, index + window);
        dropoutRuns.push({
          atMs: ((index - run) / sampleRate) * 1000,
          samples: run,
          rmsBefore,
          rmsAfter,
          returns: rmsAfter > DROPOUT_SOUNDING_RMS,
        });
      }
      run = 0;
    }
  }
  const dropouts = dropoutRuns.filter((item) => item.rmsBefore > DROPOUT_SOUNDING_RMS && item.returns).length;
  return {
    peak,
    samples: mono.length,
    ms: (mono.length / sampleRate) * 1000,
    clicks: { t002: countAbove(0.02), t005: countAbove(0.05), t01: countAbove(0.1), t02: countAbove(0.2) },
    maxSecondDiff,
    maxSecondDiffAtMs: (maxSecondDiffAt / sampleRate) * 1000,
    aroundMax: Array.from(mono.slice(Math.max(0, maxSecondDiffAt + 2 - 10), maxSecondDiffAt + 2 + 10)),
    p999SecondDiff: p999,
    dropouts,
    maxZeroRun,
    firstClicks,
    dropoutRuns: dropoutRuns.slice(0, 12),
  };
}
