import * as Tone from "tone";
import { createCachedPianoInstrument, createElectricPianoInstrument } from "../audio/chordPreview";
import { ELECTRIC_PIANO_MONITOR_GAIN, PIANO_MONITOR_GAIN } from "../audio/midiInputPianoMonitor";
import { createMonitorSoftClip } from "../audio/monitorSoftClip";
import { analyzeSamples } from "./pcmAnalysis";

/**
 * V431j M2, fixture builds only: render the monitor's instruments offline and report peak/RMS, so the monitor's
 * output gain can be chosen with numbers instead of by ear. Loaded only when `VITE_P527_E2E_FIXTURE=1`.
 */
const pianoFiles = {
  A0: "A0.mp3",
  C1: "C1.mp3",
  C2: "C2.mp3",
  C3: "C3.mp3",
  C4: "C4.mp3",
  C5: "C5.mp3",
  C6: "C6.mp3",
  C7: "C7.mp3",
} as const;

const pianoUrls = import.meta.glob("../audio/assets/salamander-piano/*.mp3", {
  eager: true,
  import: "default",
  query: "?url",
}) as Record<string, string>;

interface Level {
  readonly peakDb: number;
  readonly rmsDb: number;
}

const NOTES = {
  eight: [48, 52, 55, 59, 60, 64, 67, 72],
  four: [60, 64, 67, 71],
};

function noteName(midi: number): string {
  const names = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  return `${names[midi % 12]}${Math.floor(midi / 12) - 1}`;
}

function decimals(value: number): number {
  return Math.round(value * 10) / 10;
}

async function render(
  notes: readonly number[],
  velocity: number,
  build: (output: Tone.Gain) => Promise<{ triggerAttack?(notes: string | string[], time?: number, velocity?: number): void }>,
  gain = 1,
  softClip = false,
): Promise<Level> {
  const buffer = await Tone.Offline(async () => {
    const output = new Tone.Gain(gain);
    if (softClip) {
      const shaper = createMonitorSoftClip();
      output.connect(shaper);
      shaper.toDestination();
    } else {
      output.toDestination();
    }
    const instrument = await build(output);
    instrument.triggerAttack?.(notes.map(noteName), Tone.getContext().currentTime + 0.005, velocity);
  }, 1.5);
  // V431z8: both channels together. The e-piano's pan LFO runs on, so one channel alone swings with its phase.
  let peak = 0;
  let sum = 0;
  let count = 0;
  for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
    const data = buffer.getChannelData(channel);
    const oneSecond = Math.min(data.length, 48_000);
    for (let index = 0; index < data.length; index += 1) {
      const value = data[index]!;
      peak = Math.max(peak, Math.abs(value));
      if (index < oneSecond) { sum += value * value; count += 1; }
    }
  }
  return {
    peakDb: decimals(20 * Math.log10(peak > 0 ? peak : 1e-9)),
    rmsDb: decimals(10 * Math.log10(sum / Math.max(1, count) > 0 ? sum / Math.max(1, count) : 1e-12)),
  };
}

async function oldPiano(output: Tone.Gain) {
  const urls = Object.fromEntries(Object.entries(pianoFiles).map(([note, file]) => {
    const url = pianoUrls[`../audio/assets/salamander-piano/${file}`];
    if (!url) throw new Error(`missing ${file}`);
    return [note, url];
  }));
  const sampler = new Tone.Sampler({ urls, release: 0.8 });
  const highpass = new Tone.Filter({ frequency: 35, type: "highpass" });
  const compressor = new Tone.Compressor({ threshold: -18, ratio: 3 });
  sampler.chain(highpass, compressor, output);
  sampler.volume.value = -8;
  await Tone.loaded();
  return sampler;
}

async function newPiano(output: Tone.Gain) {
  return createCachedPianoInstrument(output, { release: 0.8 });
}

async function electric(output: Tone.Gain) {
  return createElectricPianoInstrument(output);
}

/**
 * V432-VL3: the keyboard's strong eight-note chord (velocity 1) through the monitor's gain, rendered without and with
 * the soft clip. Clicks (second difference over 0.02) are counted before it; after it, flat tops (the same value 3
 * samples or more in a row at |value| ≥ 0.99) and the peak.
 */
async function strongChord(build: (output: Tone.Gain) => Promise<{ triggerAttack?(notes: string | string[], time?: number, velocity?: number): void }>, gain: number) {
  const renderOnce = (softClip: boolean) => Tone.Offline(async () => {
    const output = new Tone.Gain(gain);
    if (softClip) output.connect(createMonitorSoftClip().toDestination());
    else output.toDestination();
    const instrument = await build(output);
    instrument.triggerAttack?.(NOTES.eight.map(noteName), Tone.getContext().currentTime + 0.005, 1);
  }, 1.5);
  const before = await renderOnce(false);
  const after = await renderOnce(true);
  let prePeak = 0;
  let postPeak = 0;
  let postFlats = 0;
  let preClicks = 0;
  let postClicks = 0;
  const preClickMs: number[] = [];
  for (let channel = 0; channel < before.numberOfChannels; channel += 1) {
    const pre = before.getChannelData(channel);
    const post = after.getChannelData(channel);
    preClicks += analyzeSamples(pre, before.sampleRate, "L").clicks.t002;
    for (let index = 2; index < pre.length; index += 1) {
      if (Math.abs(pre[index]! - 2 * pre[index - 1]! + pre[index - 2]!) > 0.02) preClickMs.push(Math.round((index / before.sampleRate) * 10_000) / 10);
    }
    postClicks += analyzeSamples(post, after.sampleRate, "L").clicks.t002;
    let run = 1;
    for (let index = 0; index < post.length; index += 1) {
      prePeak = Math.max(prePeak, Math.abs(pre[index]!));
      postPeak = Math.max(postPeak, Math.abs(post[index]!));
      if (index > 0 && Math.abs(post[index]!) >= 0.99 && post[index] === post[index - 1]) { run += 1; if (run === 3) postFlats += 1; }
      else run = 1;
    }
  }
  return { prePeak, postPeak, postFlats, preClicks, postClicks, preClickMs };
}

export function installMidiMonitorLevelProbe(): void {
  (window as typeof window & { __lvMeasureMonitorStrongChord?: () => Promise<unknown> }).__lvMeasureMonitorStrongChord = async () => ({
    piano: await strongChord(newPiano, PIANO_MONITOR_GAIN),
    electric: await strongChord(electric, ELECTRIC_PIANO_MONITOR_GAIN),
  });
  (window as typeof window & { __lvMeasureMonitorLevels?: () => Promise<unknown> }).__lvMeasureMonitorLevels = async () => {
    const oldPeak = await render(NOTES.eight, 1, oldPiano);
    const oldFour = await render(NOTES.four, 0.68, oldPiano);
    // V431k: the monitor's real chain (output gain, then the soft clip).
    const pianoPeak = await render(NOTES.eight, 1, newPiano, PIANO_MONITOR_GAIN, true);
    const pianoFour = await render(NOTES.four, 0.68, newPiano, PIANO_MONITOR_GAIN, true);
    const electricPeak = await render(NOTES.eight, 1, electric, ELECTRIC_PIANO_MONITOR_GAIN, true);
    const electricFour = await render(NOTES.four, 0.68, electric, ELECTRIC_PIANO_MONITOR_GAIN, true);
    // The e-piano's own old size (V431j's report: -16.8 dBFS at 0.68), without the monitor gain or clip.
    const electricOldFour = await render(NOTES.four, 0.68, electric, 1);
    // V431k §2: the progression's own playback, the same four notes at its 0.72 and no monitor gain.
    const pianoProgressionFour = await render(NOTES.four, 0.72, newPiano, 1);
    const electricProgressionFour = await render(NOTES.four, 0.72, electric, 1);
    return {
      oldPeak, oldFour,
      pianoPeak, pianoFour, electricPeak, electricFour, electricOldFour,
      pianoProgressionFour, electricProgressionFour,
    };
  };
}
