import { sampledPeak, SOUND_SHAPE, type SampledNote } from "../audio/samplePeak";
import { previewSoundSamples, toneGainFor, toneLayerFor, type PreviewSound } from "../audio/chordPreview";

/**
 * V433 B1: the Voicing Loop knows every chord it will play, so a card whose chord would go past this before the soft
 * clip is played quieter instead of being rounded by the clip (a rounded head over 1.0 is still heard). Every other
 * card keeps its level (0.0 dB). No limiter and no delay: one gain per card, set at the card's head.
 */
export const VOICING_CARD_PEAK_LIMIT = 0.9;
/** The card gain moves over this; down before the head (the old chord), up after it (the new one). */
export const VOICING_CARD_LEVEL_RAMP_SECONDS = 0.01;
/** Room for what the sum cannot follow exactly: the start's fraction of a sample and the resampler. */
const ESTIMATE_MARGIN = 1.02;

/** The samples a sound plays at one velocity, by MIDI key, and the gain that velocity gives them. */
export interface VoicingSamples {
  readonly sound: PreviewSound;
  readonly gain: number;
  readonly buffers: ReadonlyMap<number, AudioBuffer>;
}

/** One attack of the loop: its time from the loop's head and its notes (none for a rest, which releases). */
export interface VoicingStrike {
  readonly atSeconds: number;
  readonly notes: readonly number[];
}

export async function loadVoicingSamples(sound: PreviewSound, velocity: number): Promise<VoicingSamples> {
  if (sound === "piano") return { sound, gain: velocity, buffers: await previewSoundSamples(sound, 0) };
  const layer = toneLayerFor(velocity);
  return { sound, gain: toneGainFor(velocity, layer), buffers: await previewSoundSamples(sound, layer) };
}

/**
 * The most a strike's card reaches on either channel, from its head to the next strike: its notes and the release
 * tails of the strikes before it, added up from the samples themselves as the Sampler plays them (pitch shift by
 * reading faster, linear between samples; Tone's exponential release), then the pan's largest side.
 */
export function voicingStrikePeakEstimate(
  samples: VoicingSamples,
  strikes: readonly VoicingStrike[],
  index: number,
  loopSeconds: number,
): number {
  const count = strikes.length;
  const first = samples.buffers.values().next().value;
  if (!first || !strikes[index] || !(loopSeconds > 0)) return 0;
  const rate = first.sampleRate;
  const gap = (from: number) => {
    const seconds = strikes[(from + 1) % count]!.atSeconds - strikes[from]!.atSeconds;
    return seconds > 0 ? seconds : seconds + loopSeconds;
  };
  const releaseSeconds = SOUND_SHAPE[samples.sound].releaseSeconds;
  const sounding: SampledNote[] = [];
  let startSeconds = 0;
  for (let back = 0; back <= count; back += 1) {
    const at = (((index - back) % count) + count) % count;
    if (back > 0) startSeconds -= gap(at);
    const releaseAt = startSeconds + gap(at);
    if (back > 0 && releaseAt + releaseSeconds <= 0) break;
    for (const midi of strikes[at]!.notes) {
      sounding.push({ midi, gain: samples.gain, buffers: samples.buffers, startFrame: startSeconds * rate, releaseFrame: back === 0 ? Infinity : releaseAt * rate });
    }
  }
  return sampledPeak(samples.sound, sounding, Math.ceil(gap(index) * rate), rate) * ESTIMATE_MARGIN;
}

/** The gain for a card: 1 unless its estimate passes the limit, then just enough to bring it to the limit. */
export function voicingCardLevel(estimate: number): number {
  return estimate > VOICING_CARD_PEAK_LIMIT ? VOICING_CARD_PEAK_LIMIT / estimate : 1;
}
