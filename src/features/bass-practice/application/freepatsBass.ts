// The names in this file are the old FreePats ones and stay as they are: callers and
// the saved `loop-vault:bass-practice-timbre:v1` value use them. What they play is the
// sample set rendered from the author's physical-modelling engine (finger for "finger", bridge for "pick").
import * as Tone from "tone";
import { getAppBus } from "../../../audio/audioBuses";
import mapping from "../assets/electric-bass/mapping.json";
import { readBassPracticeTimbreSetting } from "./freepatsBassSettings";

export type BassTimbre = "finger" | "pick";
export type BassPlaybackSource = "freepats" | "synth-fallback";

export interface BassPreviewInstrument {
  readonly source: BassPlaybackSource;
  triggerAttackRelease(notes: string | string[], duration: number, time?: number, velocity?: number): void;
  releaseAll(): void;
  dispose(): void;
}

export interface BassVelocityPoint {
  readonly velocity: number;
  readonly level_db: number;
}

interface ElectricBassMapping {
  readonly source: string;
  readonly presets: Readonly<Record<"finger" | "bridge", string>>;
  readonly sampleRate: number;
  readonly keys: readonly number[];
  readonly layers: readonly number[];
  readonly gainDb: number;
  readonly velocityTable: readonly BassVelocityPoint[];
}

const BASS_MAPPING = mapping as ElectricBassMapping;
/** "finger" plays the finger samples; "pick" plays the bridge samples. */
const SAMPLE_FOLDER: Readonly<Record<BassTimbre, "finger" | "bridge">> = { finger: "finger", pick: "bridge" };

export const ELECTRIC_BASS_KEYS = BASS_MAPPING.keys;
/** The four rendered velocities, in the order the MP3 set was exported. */
export const ELECTRIC_BASS_LAYERS = BASS_MAPPING.layers;
/** The engine's measured loudness at four velocities; the gaps between them are filled in. */
export const ELECTRIC_BASS_VELOCITY_TABLE = BASS_MAPPING.velocityTable;

const sampleUrls = import.meta.glob("../assets/electric-bass/**/*.mp3", {
  eager: true,
  import: "default",
  query: "?url",
}) as Record<string, string>;

/** The path under `assets/electric-bass/` of one rendered sample. */
export function electricBassSamplePath(timbre: BassTimbre, midiKey: number, layer: number): string {
  return `${SAMPLE_FOLDER[timbre]}/${midiKey}-${layer}.mp3`;
}

/**
 * A MIDI velocity in 1..127. A 0..1 value is what the preview API takes and is scaled; a value
 * above 1 is already MIDI. Both ends are held instead of being allowed out of range.
 */
export function bassVelocity(value: number): number {
  if (!Number.isFinite(value)) return 1;
  const midi = value <= 1 ? Math.round(value * 127) : Math.round(value);
  return Math.min(127, Math.max(1, midi));
}

/** The layer whose samples are played: the smallest layer at or above the velocity, else the highest. */
export function bassLayerFor(velocity: number, layers: readonly number[] = ELECTRIC_BASS_LAYERS): number {
  const midi = bassVelocity(velocity);
  const ordered = [...layers].sort((left, right) => left - right);
  for (const layer of ordered) {
    if (midi <= layer) return layer;
  }
  return ordered[ordered.length - 1] ?? midi;
}

/**
 * The instrument's level in dB at a velocity. The `velocityTable` points are joined by straight
 * lines; below the first point the line through the first two points is continued.
 */
export function bassLevelDbFor(
  velocity: number,
  table: readonly BassVelocityPoint[] = ELECTRIC_BASS_VELOCITY_TABLE,
): number {
  const midi = bassVelocity(velocity);
  const points = [...table].sort((left, right) => left.velocity - right.velocity);
  const first = points[0];
  if (!first) return 0;
  if (midi <= first.velocity) {
    const second = points[1];
    if (!second || second.velocity === first.velocity) return first.level_db;
    const slope = (second.level_db - first.level_db) / (second.velocity - first.velocity);
    return first.level_db + (midi - first.velocity) * slope;
  }
  for (let index = 1; index < points.length; index += 1) {
    const upper = points[index]!;
    if (midi <= upper.velocity) {
      const lower = points[index - 1]!;
      const ratio = (midi - lower.velocity) / (upper.velocity - lower.velocity);
      return lower.level_db + ratio * (upper.level_db - lower.level_db);
    }
  }
  return points[points.length - 1]!.level_db;
}

/**
 * The velocity to play a layer at so that the note comes out at the played velocity's level:
 * the difference between the two levels, in dB, turned back into a linear gain. Never above 1.
 */
export function bassGainFor(
  velocity: number,
  layer: number,
  table: readonly BassVelocityPoint[] = ELECTRIC_BASS_VELOCITY_TABLE,
): number {
  const gain = 10 ** ((bassLevelDbFor(velocity, table) - bassLevelDbFor(layer, table)) / 20);
  return Number.isFinite(gain) ? Math.min(1, Math.max(0, gain)) : 1;
}

export interface NearestBassKey {
  /** The rendered key `Tone.Sampler` picks for the note. */
  readonly key: number;
  /** The pitch shift applied to that sample, in semitones (positive is up). */
  readonly semitones: number;
}

/**
 * The sample key `Tone.Sampler` would play for a MIDI note: the same search as the sampler's
 * own (the note itself, then one semitone up, one down, and so on). The keys are every three
 * semitones from B0 (23), so the old FreePats detour for B0 through C#1 is not needed here.
 */
export function nearestBassKey(midiKey: number, keys: readonly number[] = ELECTRIC_BASS_KEYS): NearestBassKey {
  const available = new Set(keys);
  for (let interval = 0; interval < 96; interval += 1) {
    if (available.has(midiKey + interval)) return { key: midiKey + interval, semitones: 0 - interval };
    if (available.has(midiKey - interval)) return { key: midiKey - interval, semitones: interval };
  }
  throw new Error(`Electric bass mapping has no key within 8 octaves of ${midiKey}.`);
}

export interface FreepatsBassInstrumentOptions {
  /**
   * A caller may set a session-relative gain while retaining the existing
   * global master-volume route. Omitted keeps the established preview level.
   */
  readonly volumeDb?: number;
  /**
   * Where the instrument's last node is connected. A caller that owns a gain at the end (to fade the sound out) passes it;
   * omitted, it joins the app bus as before (V433 FIX1 §4).
   */
  readonly output?: Tone.ToneAudioNode;
}

export async function createFreepatsBassInstrument(
  timbre: BassTimbre,
  options: FreepatsBassInstrumentOptions = {},
): Promise<BassPreviewInstrument> {
  if (readBassPracticeTimbreSetting() === "synth") return createSynthFallback(timbre, options);
  const layers = [...ELECTRIC_BASS_LAYERS].sort((left, right) => left - right);
  const samplers = new Map<number, Tone.Sampler>();
  const highPass = new Tone.Filter({ frequency: 28, type: "highpass", Q: 0.7 });
  const compressor = new Tone.Compressor({ threshold: -10, ratio: 2 });
  try {
    const context = Tone.getContext();
    const buffers = await loadBassSamples(timbre, layers, context);
    if (Tone.getContext() !== context || context.state === "closed") {
      throw new Error("Bass audio context changed during sample loading.");
    }
    for (const layer of layers) {
      const urls = buffers.get(layer);
      if (!urls || Object.keys(urls).length !== ELECTRIC_BASS_KEYS.length) {
        throw new Error("Bass sample layer is incomplete.");
      }
      const sampler = new Tone.Sampler({
        context,
        urls,
        release: timbre === "finger" ? 0.5 : 0.12,
      });
      samplers.set(layer, sampler);
      if (!sampler.loaded) throw new Error("Bass sample layer did not preload.");
      sampler.volume.value = options.volumeDb ?? -1;
      sampler.connect(highPass);
    }
    highPass.chain(compressor, options.output ?? getAppBus());
    return {
      source: "freepats",
      triggerAttackRelease(notes, duration, time, velocity) {
        const playedAt = velocity ?? 1;
        const layer = bassLayerFor(playedAt);
        const sampler = samplers.get(layer);
        if (!sampler) throw new Error(`Electric bass layer ${layer} is not loaded.`);
        sampler.triggerAttackRelease(notes, duration, time, bassGainFor(playedAt, layer));
      },
      releaseAll() {
        for (const sampler of samplers.values()) sampler.releaseAll();
      },
      dispose() {
        for (const sampler of samplers.values()) sampler.dispose();
        samplers.clear();
        highPass.dispose();
        compressor.dispose();
      },
    };
  } catch {
    for (const sampler of samplers.values()) sampler.dispose();
    samplers.clear();
    highPass.dispose();
    compressor.dispose();
    return createSynthFallback(timbre, options);
  }
}

function createSynthFallback(timbre: BassTimbre, options: FreepatsBassInstrumentOptions): BassPreviewInstrument {
  const highPass = new Tone.Filter({ frequency: 28, type: "highpass", Q: 0.7 });
  const lowPass = new Tone.Filter({ frequency: timbre === "finger" ? 1700 : 2200, type: "lowpass", Q: 0.8, rolloff: -24 });
  const synth = new Tone.PolySynth(Tone.FMSynth, {
    harmonicity: 1,
    modulationIndex: timbre === "finger" ? 0.8 : 1.1,
    oscillator: { type: "sine" },
    modulation: { type: "triangle" },
    envelope: { attack: 0.004, decay: timbre === "finger" ? 0.18 : 0.05, sustain: timbre === "finger" ? 0.58 : 0.08, release: timbre === "finger" ? 0.22 : 0.08 },
    modulationEnvelope: { attack: 0.002, decay: 0.1, sustain: 0.12, release: 0.12 },
  }).chain(highPass, lowPass, options.output ?? getAppBus());
  synth.volume.value = options.volumeDb ?? -6;
  return {
    source: "synth-fallback",
    triggerAttackRelease(notes, duration, time, velocity) { synth.triggerAttackRelease(notes, duration, time, velocity); },
    releaseAll() { synth.releaseAll(); },
    dispose() { synth.dispose(); highPass.dispose(); lowPass.dispose(); },
  };
}

// A slot owns both the fetch and decode across all bass preview/practice voices.
const MAX_BASS_SAMPLE_LOADS = 6;
const BASS_PRELOAD_TIMEOUT_MS = 10_000;
let activeBassSampleLoads = 0;
const waitingBassSampleLoads: Array<() => void> = [];

function withBassSampleSlot(signal: AbortSignal, work: () => Promise<AudioBuffer>): Promise<AudioBuffer> {
  return new Promise((resolve, reject) => {
    const cancelWaiting = () => {
      const index = waitingBassSampleLoads.indexOf(start);
      if (index >= 0) waitingBassSampleLoads.splice(index, 1);
      reject(new Error("Bass sample loading cancelled."));
    };
    const start = () => {
      signal.removeEventListener("abort", cancelWaiting);
      activeBassSampleLoads += 1;
      // Once started, a non-abortable decode holds its slot until it settles.
      void work().then(resolve, reject).finally(() => {
        activeBassSampleLoads -= 1;
        waitingBassSampleLoads.shift()?.();
      });
    };
    if (signal.aborted) cancelWaiting();
    else if (activeBassSampleLoads < MAX_BASS_SAMPLE_LOADS) start();
    else {
      waitingBassSampleLoads.push(start);
      signal.addEventListener("abort", cancelWaiting, { once: true });
    }
  });
}

async function loadBassSamples(timbre: BassTimbre, layers: readonly number[], context: ReturnType<typeof Tone.getContext>) {
  const samples = layers.flatMap((layer) => ELECTRIC_BASS_KEYS.map((midiKey) => {
    const relativePath = electricBassSamplePath(timbre, midiKey, layer);
    const url = sampleUrls[`../assets/electric-bass/${relativePath}`];
    if (!url) throw new Error(`Bundled Electric bass asset is missing from the production graph: ${relativePath}`);
    return { layer, note: midiToNoteName(midiKey), url };
  }));
  const buffers = new Map(layers.map((layer) => [layer, {} as Record<string, AudioBuffer>]));
  const controller = new AbortController();
  const { signal } = controller;
  const isCurrent = () => !signal.aborted && Tone.getContext() === context && context.state !== "closed";
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < samples.length) {
      if (!isCurrent()) throw new Error("Bass sample loading cancelled.");
      const { layer, note, url } = samples[next++]!;
      // Tone.loaded() only waits for its global pending list; a fast failure
      // can disappear while an earlier download is still being awaited.
      const buffer = await withBassSampleSlot(signal, async () => {
        if (!isCurrent()) throw new Error("Bass sample loading cancelled.");
        const response = await fetch(url, { signal });
        if (!response.ok) throw new Error("Bundled bass sample could not be loaded.");
        const bytes = await response.arrayBuffer();
        if (!isCurrent()) throw new Error("Bass sample loading cancelled.");
        const decoded = await context.decodeAudioData(bytes);
        if (!decoded.length) throw new Error("Bundled bass sample could not be decoded.");
        return decoded;
      });
      if (!isCurrent()) throw new Error("Bass sample loading cancelled.");
      buffers.get(layer)![note] = buffer;
    }
  };
  let timer: ReturnType<typeof globalThis.setTimeout> | undefined;
  try {
    const deadline = new Promise<never>((_, reject) => {
      timer = globalThis.setTimeout(() => reject(new Error("Electric bass samples did not preload before timeout.")), BASS_PRELOAD_TIMEOUT_MS);
    });
    await Promise.race([Promise.all(Array.from({ length: Math.min(samples.length, MAX_BASS_SAMPLE_LOADS) }, worker)), deadline]);
    if (!isCurrent()) throw new Error("Bass sample loading cancelled.");
    return buffers;
  } catch (error) {
    controller.abort();
    throw error;
  } finally {
    if (timer !== undefined) globalThis.clearTimeout(timer);
  }
}

function midiToNoteName(note: number): string {
  const names = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  return `${names[((note % 12) + 12) % 12]}${Math.floor(note / 12) - 1}`;
}
