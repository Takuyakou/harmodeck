import * as Tone from "tone";
import electricPianoMapping from "../audio/assets/electric-piano/mapping.json";
import { createElectricPianoInstrument, ELECTRIC_PIANO_LAYERS } from "../audio/chordPreview";
import { analyzeSamples } from "./pcmAnalysis";

/**
 * V432-VL2 2-1, fixture builds only: every electric piano note, one at a time, at every layer. A is the bundled
 * sample itself (decoded as the app decodes it), B is the note played through the app's own instrument (the
 * Sampler's pitch shift, the layer's gain, the pan). Each note gets the numbers a recording is judged by, so a
 * note or a layer that is unlike its neighbours shows up in a table instead of by ear.
 */

const sampleUrls = import.meta.glob("../audio/assets/electric-piano/*.mp3", {
  eager: true,
  import: "default",
  query: "?url",
}) as Record<string, string>;

export interface NoteNumbers {
  readonly midi: number;
  readonly layer: number;
  readonly peak: number;
  readonly rmsDb: number;
  /** The mean of the note's first second: a step that does not come back to 0. */
  readonly dc: number;
  readonly maxSecondDiff: number;
  readonly maxSecondDiffAtMs: number;
  /** The largest step against the note's own 99.9th percentile step: a lone spike stands far above its own wave. */
  readonly spike: number;
  readonly clicks002: number;
  readonly dropouts: number;
  readonly maxZeroRun: number;
  /** Energy above 12 kHz against the whole, in dB (Hann, 16384 points from 50 ms). */
  readonly hfDb: number;
  /** Energy above 24 x the fundamental against the whole, in dB: aliasing or noise sits where a note has little. */
  readonly highBandDb: number;
}

function fft(real: Float64Array, imag: Float64Array): void {
  const size = real.length;
  for (let index = 1, swap = 0; index < size; index += 1) {
    let bit = size >> 1;
    for (; swap & bit; bit >>= 1) swap ^= bit;
    swap ^= bit;
    if (index < swap) {
      [real[index], real[swap]] = [real[swap]!, real[index]!];
      [imag[index], imag[swap]] = [imag[swap]!, imag[index]!];
    }
  }
  for (let length = 2; length <= size; length <<= 1) {
    const angle = (-2 * Math.PI) / length;
    for (let start = 0; start < size; start += length) {
      for (let step = 0; step < length / 2; step += 1) {
        const cos = Math.cos(angle * step);
        const sin = Math.sin(angle * step);
        const a = start + step;
        const b = a + length / 2;
        const tr = real[b]! * cos - imag[b]! * sin;
        const ti = real[b]! * sin + imag[b]! * cos;
        real[b] = real[a]! - tr;
        imag[b] = imag[a]! - ti;
        real[a] = real[a]! + tr;
        imag[a] = imag[a]! + ti;
      }
    }
  }
}

function bandDb(samples: Float32Array, sampleRate: number, midi: number): { hfDb: number; highBandDb: number } {
  const size = 16384;
  const from = Math.round(sampleRate * 0.05);
  const real = new Float64Array(size);
  const imag = new Float64Array(size);
  for (let index = 0; index < size; index += 1) {
    const hann = 0.5 - 0.5 * Math.cos((2 * Math.PI * index) / (size - 1));
    real[index] = (samples[from + index] ?? 0) * hann;
  }
  fft(real, imag);
  const fundamental = 440 * 2 ** ((midi - 69) / 12);
  let total = 0;
  let above12k = 0;
  let aboveBand = 0;
  for (let bin = 1; bin < size / 2; bin += 1) {
    const energy = real[bin]! ** 2 + imag[bin]! ** 2;
    const frequency = (bin * sampleRate) / size;
    total += energy;
    if (frequency >= 12_000) above12k += energy;
    if (frequency >= fundamental * 24) aboveBand += energy;
  }
  const db = (part: number) => Math.round(10 * Math.log10(Math.max(part, 1e-20) / Math.max(total, 1e-20)) * 10) / 10;
  return { hfDb: db(above12k), highBandDb: db(aboveBand) };
}

function numbers(samples: Float32Array, sampleRate: number, midi: number, layer: number): NoteNumbers {
  const analysis = analyzeSamples(samples, sampleRate, "L");
  const oneSecond = samples.subarray(0, Math.min(samples.length, sampleRate));
  let sum = 0;
  let energy = 0;
  for (const value of oneSecond) { sum += value; energy += value * value; }
  const rms = Math.sqrt(energy / Math.max(1, oneSecond.length));
  return {
    midi,
    layer,
    peak: analysis.peak,
    rmsDb: Math.round(20 * Math.log10(Math.max(rms, 1e-9)) * 10) / 10,
    dc: sum / Math.max(1, oneSecond.length),
    maxSecondDiff: analysis.maxSecondDiff,
    maxSecondDiffAtMs: analysis.maxSecondDiffAtMs,
    spike: analysis.p999SecondDiff > 0 ? analysis.maxSecondDiff / analysis.p999SecondDiff : 0,
    clicks002: analysis.clicks.t002,
    dropouts: analysis.dropouts,
    maxZeroRun: analysis.maxZeroRun,
    ...bandDb(samples, sampleRate, midi),
  };
}

function mono(buffer: AudioBuffer, from = 0, length = buffer.length - from): Float32Array {
  const out = new Float32Array(Math.max(0, Math.min(length, buffer.length - from)));
  for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
    const data = buffer.getChannelData(channel);
    for (let index = 0; index < out.length; index += 1) out[index]! += data[from + index]! / buffer.numberOfChannels;
  }
  return out;
}

/** A: the bundled samples, decoded at 48 kHz like the app's context. */
async function measureSamples(): Promise<NoteNumbers[]> {
  const context = new OfflineAudioContext(2, 48_000, 48_000);
  const out: NoteNumbers[] = [];
  for (const key of electricPianoMapping.keys) {
    for (const layer of ELECTRIC_PIANO_LAYERS) {
      const url = sampleUrls[`../audio/assets/electric-piano/${key}-${layer}.mp3`];
      if (!url) throw new Error(`missing ${key}-${layer}`);
      const buffer = await context.decodeAudioData(await (await fetch(url)).arrayBuffer());
      out.push(numbers(mono(buffer), buffer.sampleRate, key, layer));
    }
  }
  return out;
}

/** B: one note every 1.5 s, held 1 s, through the app's own electric piano, at the velocity that picks each layer. */
async function measurePlayed(from: number, to: number): Promise<NoteNumbers[]> {
  const out: NoteNumbers[] = [];
  const spacing = 1.5;
  const notes: number[] = [];
  for (let midi = from; midi <= to; midi += 1) notes.push(midi);
  for (const layer of ELECTRIC_PIANO_LAYERS) {
    const velocity = layer / 127;
    const buffer = await Tone.Offline(async () => {
      const instrument = await createElectricPianoInstrument();
      notes.forEach((midi, index) => {
        instrument.triggerAttackRelease?.(Tone.Frequency(midi, "midi").toNote(), 1, 0.05 + index * spacing, velocity);
      });
    }, 0.1 + notes.length * spacing, 2, 48_000);
    const audio = buffer.get();
    if (!audio) throw new Error("no render");
    notes.forEach((midi, index) => {
      const start = Math.round((0.05 + index * spacing) * audio.sampleRate);
      out.push(numbers(mono(audio, start, Math.round(1.45 * audio.sampleRate)), audio.sampleRate, midi, layer));
    });
  }
  return out;
}

/**
 * V432-VL2: one chord alone, or a chord followed by the next one at its head (the plain playback's change), through
 * the app's electric piano at the Voicing Loop's velocity. Each chord starts at a different point of the shared pan
 * LFO, so the loudest phase is found. Reports each channel's peak and where it is from the last chord's head.
 */
async function measureChords(
  first: readonly number[],
  second: readonly number[] | undefined,
  holdSeconds: number,
  starts: readonly number[],
): Promise<Array<{ start: number; peakL: number; peakR: number; atMs: number }>> {
  const out: Array<{ start: number; peakL: number; peakR: number; atMs: number }> = [];
  const name = (midi: number) => Tone.Frequency(midi, "midi").toNote();
  for (const start of starts) {
    const buffer = await Tone.Offline(async () => {
      const instrument = await createElectricPianoInstrument();
      instrument.triggerAttackRelease?.(first.map(name), holdSeconds, start, 0.72);
      if (second) instrument.triggerAttackRelease?.(second.map(name), holdSeconds, start + holdSeconds, 0.72);
    }, start + holdSeconds * (second ? 2 : 1) + 0.4, 2, 48_000);
    const audio = buffer.get();
    if (!audio) throw new Error("no render");
    const left = audio.getChannelData(0);
    const right = audio.getChannelData(1);
    let peak = 0;
    let peakL = 0;
    let peakR = 0;
    let at = 0;
    for (let index = 0; index < left.length; index += 1) {
      const l = Math.abs(left[index]!);
      const r = Math.abs(right[index]!);
      peakL = Math.max(peakL, l);
      peakR = Math.max(peakR, r);
      if (Math.max(l, r) > peak) { peak = Math.max(l, r); at = index; }
    }
    const head = (start + (second ? holdSeconds : 0)) * audio.sampleRate;
    out.push({ start, peakL, peakR, atMs: Math.round(((at - head) / audio.sampleRate) * 1000) });
  }
  return out;
}

export function installElectricPianoNoteProbe(): void {
  (window as typeof window & { __lvMeasureElectricChords?: typeof measureChords }).__lvMeasureElectricChords = measureChords;
  (window as typeof window & { __lvMeasureElectricNotes?: (from?: number, to?: number) => Promise<unknown> })
    .__lvMeasureElectricNotes = async (from = 21, to = 108) => ({
      samples: await measureSamples(),
      played: await measurePlayed(from, to),
    });
}
