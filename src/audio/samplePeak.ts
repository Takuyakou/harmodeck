import type { PreviewSound } from "./chordPreview";

/**
 * V433 B1 / B2: how loud a set of sampled notes will be, added up from the decoded samples themselves as the Sampler
 * plays them (pitch shift by reading faster, linear between samples; Tone's exponential release), then the electric
 * piano pan's largest side. The Voicing Loop asks it per card; the MIDI keyboard's monitor per strike.
 *
 * Per sound: the Sampler's release, and how a note reaches the output. The electric piano's pan takes the samples'
 * mid (one channel) and its LFO swings ±0.4, so one side gets up to cos(0.3 π/2) of it; the piano is stereo as is.
 */
export const SOUND_SHAPE: Readonly<Record<PreviewSound, { readonly releaseSeconds: number; readonly mid: boolean; readonly channelGain: number }>> = {
  "electric-piano": { releaseSeconds: 0.25, mid: true, channelGain: Math.cos((0.3 * Math.PI) / 2) },
  piano: { releaseSeconds: 1, mid: false, channelGain: 1 },
};

/** One note to add: its samples by MIDI key, its gain, and its head and release in frames from the window's head. */
export interface SampledNote {
  readonly midi: number;
  readonly gain: number;
  readonly buffers: ReadonlyMap<number, AudioBuffer>;
  readonly startFrame: number;
  /** Infinity: held through the window. */
  readonly releaseFrame: number;
}

/** Tone's Sampler: the nearest sample, the one above on a tie. */
function closestKey(midi: number, keys: readonly number[]): number | undefined {
  for (let interval = 0; interval < 128; interval += 1) {
    if (keys.includes(midi + interval)) return midi + interval;
    if (keys.includes(midi - interval)) return midi - interval;
  }
  return undefined;
}

/**
 * The most the notes reach on either channel over `length` frames at `rate`, with the pan's largest side; given
 * where the electric piano's pan is at each frame (-1..1), with that frame's louder side instead.
 */
export function sampledPeak(
  sound: PreviewSound,
  notes: readonly SampledNote[],
  length: number,
  rate: number,
  panAt?: (frame: number) => number,
): number {
  const shape = SOUND_SHAPE[sound];
  const releaseFrames = shape.releaseSeconds * rate;
  const timeConstant = (Math.log(shape.releaseSeconds + 1) / Math.log(200)) * rate;
  const left = new Float32Array(Math.max(0, length));
  const right = shape.mid ? left : new Float32Array(Math.max(0, length));
  for (const note of notes) {
    const keys = [...note.buffers.keys()];
    const key = closestKey(note.midi, keys);
    const buffer = key === undefined ? undefined : note.buffers.get(key);
    if (!buffer || key === undefined) continue;
    const step = 2 ** ((note.midi - key) / 12) * (buffer.sampleRate / rate);
    const a = buffer.getChannelData(0);
    const b = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : a;
    const end = Math.min(length, note.releaseFrame + releaseFrames);
    for (let frame = Math.max(0, Math.ceil(note.startFrame)); frame < end; frame += 1) {
      const position = (frame - note.startFrame) * step;
      const sample = Math.floor(position);
      if (sample + 1 >= a.length) break;
      const fraction = position - sample;
      const gain = note.gain * (frame > note.releaseFrame ? Math.exp(-(frame - note.releaseFrame) / timeConstant) : 1);
      const valueA = a[sample]! + fraction * (a[sample + 1]! - a[sample]!);
      const valueB = b[sample]! + fraction * (b[sample + 1]! - b[sample]!);
      if (shape.mid) left[frame]! += gain * 0.5 * (valueA + valueB);
      else {
        left[frame]! += gain * valueA;
        right[frame]! += gain * valueB;
      }
    }
  }
  let peak = 0;
  if (shape.mid && panAt) {
    // The Panner's equal-power law for one channel in: cos and sin of (pan + 1) π/4.
    for (let frame = 0; frame < left.length; frame += 1) {
      const angle = ((panAt(frame) + 1) * Math.PI) / 4;
      peak = Math.max(peak, Math.abs(left[frame]!) * Math.max(Math.cos(angle), Math.sin(angle)));
    }
    return peak;
  }
  for (let frame = 0; frame < left.length; frame += 1) peak = Math.max(peak, Math.abs(left[frame]!), Math.abs(right[frame]!));
  return peak * shape.channelGain;
}
