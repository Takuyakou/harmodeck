import type * as Tone from "tone";
import { ELECTRIC_PIANO_LAYERS, electricPianoPanAt, previewSoundSamples, toneGainFor, toneLayerFor, type PreviewSound } from "./chordPreview";
import { holdGainAt } from "./outputFade";
import { sampledPeak, SOUND_SHAPE, type SampledNote } from "./samplePeak";

/**
 * V433 B2: the MIDI keyboard's level before its soft clip (which passes everything up to 0.9). A strike whose notes,
 * with what still sounds, would go past 0.9 lowers the keyboard's level just enough, from the strike on (the Voicing
 * Loop's B1, for a player whose next chord is not known): rounding a chord past 0.9 is heard as a rough, buzzing
 * chord (a 1.2 limit left clicks after the clip). No look-ahead, no delay; playing that stays under 0.9 is untouched.
 */
export const MONITOR_PEAK_LIMIT = 0.9;
/** The level moves over this from the strike: the notes' own peaks come later (the loudest keys' after 10 ms or more). */
export const MONITOR_LEVEL_RAMP_SECONDS = 0.003;
/**
 * How far ahead of a strike the sum is read: the chord's peak is in its head. The level then holds until the next
 * strike (coming back up within a chord let a held chord's body pass 0.9 later on).
 */
const WINDOW_SECONDS = 0.2;
/** Room for what the sum cannot follow exactly: the start's fraction of a sample and the resampler. */
const ESTIMATE_MARGIN = 1.02;

/** The keyboard's samples, by electric piano layer (the piano has one, key 0), loaded once with the instrument. */
export type MonitorSampleBank = ReadonlyMap<number, ReadonlyMap<number, AudioBuffer>>;

export async function loadMonitorSampleBank(sound: PreviewSound): Promise<MonitorSampleBank> {
  const layers = sound === "piano" ? [0] : ELECTRIC_PIANO_LAYERS;
  return new Map(await Promise.all(layers.map(async (layer) => [layer, await previewSoundSamples(sound, layer)] as const)));
}

interface Voice {
  readonly midi: number;
  readonly velocity: number;
  readonly startSeconds: number;
  releaseSeconds: number;
}

export interface MonitorLevel {
  attack(midi: number, at: number, velocity: number): void;
  release(midi: number, at: number): void;
  releaseAll(at: number): void;
}

/**
 * Follows what the instrument plays and sets `level` after every strike (once per batch of strikes at one time).
 * `outputGain` is the instrument's gain before the level (the piano's 1.05).
 */
export function createMonitorLevel(sound: PreviewSound, bank: MonitorSampleBank, level: Tone.Gain, outputGain: number): MonitorLevel {
  let voices: Voice[] = [];
  const pending = new Set<number>();
  const tail = SOUND_SHAPE[sound].releaseSeconds;
  const rate = bank.values().next().value?.values().next().value?.sampleRate ?? 48_000;

  /** The sum's peak from `at`, with the instrument's gain. */
  const estimate = (at: number): number => {
    const notes: SampledNote[] = voices.map((voice) => {
      const layer = sound === "piano" ? 0 : toneLayerFor(voice.velocity);
      return {
        midi: voice.midi,
        gain: sound === "piano" ? voice.velocity : toneGainFor(voice.velocity, layer),
        buffers: bank.get(layer) ?? new Map(),
        startFrame: (voice.startSeconds - at) * rate,
        releaseFrame: (voice.releaseSeconds - at) * rate,
      };
    });
    // The electric piano's pan swings at 3.3 Hz: where it is at each frame, not its largest side over the window.
    const panAt = sound === "electric-piano" && electricPianoPanAt(at) !== undefined
      ? (frame: number) => electricPianoPanAt(at + frame / rate) ?? 0
      : undefined;
    return sampledPeak(sound, notes, Math.ceil(WINDOW_SECONDS * rate), rate, panAt) * outputGain;
  };

  const settle = () => {
    const times = [...pending].sort((left, right) => left - right);
    pending.clear();
    for (const at of times) {
      voices = voices.filter((voice) => voice.releaseSeconds + tail > at);
      const peak = estimate(at);
      // Up to the limit nothing changes (the soft clip passes it through); past it the room is kept as well.
      const target = peak > MONITOR_PEAK_LIMIT ? MONITOR_PEAK_LIMIT / (peak * ESTIMATE_MARGIN) : 1;
      const gain = level.gain;
      // The sum takes a moment: a ramp booked in the past would land as a step, so it starts no earlier than now.
      const start = Math.max(at, level.immediate());
      if (Math.abs(gain.getValueAtTime(start) - target) < 1e-4) continue;
      if (!holdGainAt(gain, start)) gain.setValueAtTime(gain.getValueAtTime(start), start);
      gain.linearRampToValueAtTime(target, start + MONITOR_LEVEL_RAMP_SECONDS);
    }
  };

  return {
    attack(midi, at, velocity) {
      voices.push({ midi, velocity, startSeconds: at, releaseSeconds: Infinity });
      // The notes of one chord come one by one in a batch: the level is set once, after all of them.
      if (pending.size === 0) queueMicrotask(settle);
      pending.add(at);
    },
    release(midi, at) {
      const voice = voices.find((candidate) => candidate.midi === midi && candidate.startSeconds <= at && candidate.releaseSeconds === Infinity);
      if (voice) voice.releaseSeconds = at;
    },
    releaseAll(at) {
      for (const voice of voices) if (voice.releaseSeconds === Infinity) voice.releaseSeconds = at;
    },
  };
}
