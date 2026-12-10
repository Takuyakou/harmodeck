import { describe, expect, it } from "vitest";
import { analyzeSamples, DROPOUT_MIN_SAMPLES, quantumBreak, type NumberedQuantum } from "./pcmAnalysis";

/**
 * V431w §1: the dropout rule counts a run of zeros only when the music is sounding on both sides of it. These check
 * that the new rule still sees a real gap inside the music, and that it is not fooled by the silence after the last
 * note (which has sound only before it).
 */
const RATE = 44_100;

/** A 440 Hz tone that stops after `soundMs`, with an optional run of exact zeros in the middle of it. */
function tone(soundMs: number, gapAtMs?: number, gapSamples = DROPOUT_MIN_SAMPLES): Float32Array {
  const samples = new Float32Array(Math.round((RATE * soundMs) / 1000));
  for (let index = 0; index < samples.length; index += 1) {
    samples[index] = 0.5 * Math.sin((index / RATE) * 2 * Math.PI * 440);
  }
  if (gapAtMs !== undefined) {
    const at = Math.round((RATE * gapAtMs) / 1000);
    for (let index = at; index < at + gapSamples && index < samples.length; index += 1) samples[index] = 0;
  }
  return samples;
}

describe("the dropout count", () => {
  it("counts a run of zeros inside the music, with sound on both sides", () => {
    const numbers = analyzeSamples(tone(600, 300), RATE, "L");
    expect(numbers.dropoutRuns).toHaveLength(1);
    expect(numbers.dropoutRuns[0]!.samples).toBe(DROPOUT_MIN_SAMPLES);
    expect(numbers.dropoutRuns[0]!.rmsBefore).toBeGreaterThan(0.005);
    expect(numbers.dropoutRuns[0]!.returns).toBe(true);
    expect(numbers.dropouts).toBe(1);
  });

  it("does not count the silence after the last note as a dropout", () => {
    const numbers = analyzeSamples(tone(400), RATE, "L");
    expect(numbers.dropoutRuns).toHaveLength(0);
    expect(numbers.dropouts).toBe(0);
  });

  it("does not count a gap that is shorter than the rule", () => {
    const numbers = analyzeSamples(tone(600, 300, DROPOUT_MIN_SAMPLES - 1), RATE, "L");
    expect(numbers.dropoutRuns).toHaveLength(0);
    expect(numbers.dropouts).toBe(0);
  });

  it("counts a real gap even when the music goes on afterwards for a long time", () => {
    const numbers = analyzeSamples(tone(1_200, 200, 512), RATE, "L");
    expect(numbers.dropouts).toBe(1);
    expect(numbers.dropoutRuns[0]!.atMs).toBeGreaterThan(190);
    expect(numbers.dropoutRuns[0]!.atMs).toBeLessThan(210);
  });
});

/**
 * V431z2 §0: the analysis may leave out the recording's own seam (the tap joining part-way through a wave, inside
 * the first 128 frames), and nothing else. The first note's attack must stay in the window: a step there is a click
 * the app made.
 */
function noteAfterSilence(silenceMs: number, stepAtStart: number, soundMs = 300): Float32Array {
  const silence = Math.round((RATE * silenceMs) / 1000);
  const samples = new Float32Array(silence + Math.round((RATE * soundMs) / 1000));
  samples[silence] = stepAtStart;
  for (let index = silence + 1; index < samples.length; index += 1) {
    samples[index] = stepAtStart + 0.2 * Math.sin(((index - silence) / RATE) * 2 * Math.PI * 440);
  }
  return samples;
}

describe("the recording's own seam", () => {
  it("still counts a step at the first note's attack", () => {
    const numbers = analyzeSamples(noteAfterSilence(20, 0.1), RATE, "L");
    expect(numbers.clicks.t002).toBe(1);
    expect(numbers.maxSecondDiff).toBeGreaterThan(0.05);
  });

  it("does not count a recording that joins the wave part-way through (no silence before it)", () => {
    const samples = new Float32Array(Math.round((RATE * 300) / 1000));
    for (let index = 0; index < samples.length; index += 1) {
      samples[index] = 0.4 * Math.sin(((index + 50) / RATE) * 2 * Math.PI * 440);
    }
    const numbers = analyzeSamples(samples, RATE, "L");
    expect(numbers.clicks.t002).toBe(0);
  });

  it("counts a step in the music after the seam", () => {
    const samples = noteAfterSilence(20, 0.0);
    const at = Math.round((RATE * 120) / 1000);
    for (let index = at; index < samples.length; index += 1) samples[index] += 0.1;
    expect(analyzeSamples(samples, RATE, "L").clicks.t002).toBe(1);
  });
});

/**
 * V432-R H (V431z3 §1): quanta numbered with the worklet's render count and `currentFrame`. A recording with a
 * missing quantum is not measured; inside a recording whose quanta follow each other, a step is counted and the
 * recording's own first sample is not.
 */
describe("the numbered quanta", () => {
  /** A continuous 440 Hz wave cut into 128-frame quanta, each with its render count and first frame. */
  function quantized(count: number, startFrame = 4_096): { quanta: Array<Required<NumberedQuantum>>; samples: Float32Array } {
    const samples = new Float32Array(count * 128);
    for (let index = 0; index < samples.length; index += 1) {
      samples[index] = 0.4 * Math.sin(((startFrame + index) / RATE) * 2 * Math.PI * 440);
    }
    const quanta = Array.from({ length: count }, (_, index) => ({ call: 900 + index, frame: startFrame + index * 128 }));
    return { quanta, samples };
  }

  it("calls a recording with one quantum left out invalid", () => {
    const { quanta } = quantized(100);
    expect(quantumBreak(quanta)).toBe("");
    expect(quantumBreak([...quanta.slice(0, 40), ...quanta.slice(41)])).toContain("quantum 40");
  });

  it("calls an overlap, a swap or a quantum without numbers invalid", () => {
    const { quanta } = quantized(100);
    expect(quantumBreak([...quanta.slice(0, 10), quanta[9]!, ...quanta.slice(10)])).not.toBe("");
    expect(quantumBreak([quanta[0]!, quanta[2]!, quanta[1]!, ...quanta.slice(3)])).not.toBe("");
    expect(quantumBreak([quanta[0]!, { call: quanta[1]!.call }, ...quanta.slice(2)])).not.toBe("");
    expect(quantumBreak([quanta[0]!, { frame: quanta[1]!.frame }, ...quanta.slice(2)])).not.toBe("");
  });

  it("calls a lost message invalid even when the frames look whole", () => {
    const { quanta } = quantized(100);
    const renumbered = quanta.map((quantum, index) => (index >= 50 ? { ...quantum, call: quantum.call + 1 } : quantum));
    expect(quantumBreak(renumbered)).toContain("quantum 50");
  });

  it("accepts a frame label one quantum late that catches up on the next quantum (renders follow on)", () => {
    const { quanta } = quantized(100);
    const late = quanta.map((quantum, index) => (index === 48 ? { ...quantum, frame: quanta[47]!.frame } : quantum));
    expect(quantumBreak(late)).toBe("");
    // The same late label with no catch-up, or at the very end, is not accepted.
    const stuck = quanta.map((quantum, index) => (index >= 48 ? { ...quantum, frame: quantum.frame - 128 } : quantum));
    expect(quantumBreak(stuck)).not.toBe("");
    const last = quanta.map((quantum, index) => (index === 99 ? { ...quantum, frame: quanta[98]!.frame } : quantum));
    expect(quantumBreak(last)).not.toBe("");
  });

  it("counts one 0.1 step in the middle of a continuous recording", () => {
    const { quanta, samples } = quantized(300);
    expect(quantumBreak(quanta)).toBe("");
    for (let index = 150 * 128 + 37; index < samples.length; index += 1) samples[index] += 0.1;
    expect(analyzeSamples(samples, RATE, "L").clicks.t002).toBe(1);
  });

  it("counts nothing in a continuous recording that starts part-way through a wave", () => {
    const { quanta, samples } = quantized(300, 4_096 + 37);
    expect(quantumBreak(quanta)).toBe("");
    expect(Math.abs(samples[0]!)).toBeGreaterThan(0.1);
    expect(analyzeSamples(samples, RATE, "L").clicks.t002).toBe(0);
  });
});
