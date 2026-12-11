import * as Tone from "tone";
import { createCachedPianoInstrument, createElectricPianoInstrument } from "../audio/chordPreview";
import type { PreviewSound } from "../audio/chordPreview";
import { createMonitorInstrumentForProbe, ELECTRIC_PIANO_MONITOR_GAIN, PIANO_MONITOR_GAIN } from "../audio/midiInputPianoMonitor";
import { MONITOR_SOFT_CLIP_KNEE } from "../audio/monitorSoftClip";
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

/** The monitor's own instrument and chain, taking a chord as the preview instruments do. */
async function monitorInstrument(sound: PreviewSound) {
  const monitor = await createMonitorInstrumentForProbe(sound);
  return {
    triggerAttack(notes: string | string[], time?: number, velocity?: number) {
      for (const note of [notes].flat()) monitor.triggerAttack(note, time ?? Tone.getContext().currentTime, velocity ?? 1);
    },
    triggerRelease(notes: string | string[], time?: number) {
      for (const note of [notes].flat()) monitor.triggerRelease(note, time ?? Tone.getContext().currentTime);
    },
  };
}

async function render(
  notes: readonly number[],
  velocity: number,
  build: (output: Tone.Gain) => Promise<{ triggerAttack?(notes: string | string[], time?: number, velocity?: number): void }>,
  gain = 1,
  monitor: PreviewSound | false = false,
): Promise<Level> {
  const buffer = await Tone.Offline(async () => {
    let instrument: Awaited<ReturnType<typeof build>>;
    if (monitor) instrument = await monitorInstrument(monitor);
    else {
      const output = new Tone.Gain(gain).toDestination();
      instrument = await build(output);
    }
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
async function strongChord(build: (output: Tone.Gain) => Promise<{ triggerAttack?(notes: string | string[], time?: number, velocity?: number): void }>, gain: number, sound: PreviewSound) {
  const renderOnce = (softClip: boolean) => Tone.Offline(async () => {
    const instrument = softClip ? await monitorInstrument(sound) : await build(new Tone.Gain(gain).toDestination());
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

/** One key event of an everyday-playing scene: strike (with a 0..1 velocity) or let go, at a time in seconds. */
type SceneEvent = readonly [seconds: number, kind: "on" | "off", midi: number, velocity?: number];

function chord(at: number, notes: readonly number[], velocity: number, length: number): SceneEvent[] {
  return [...notes.map((note): SceneEvent => [at, "on", note, velocity]), ...notes.map((note): SceneEvent => [at + length, "off", note])];
}

const VOICINGS = {
  three: [60, 64, 67],
  four: [57, 60, 64, 67],
  five: [50, 57, 60, 64, 67],
  six: [48, 55, 59, 62, 64, 69],
} as const;

/**
 * V433 B2: the keyboard as it is played every day — velocities 0.4..0.9, three to six notes, a pedalled legato (each
 * chord rings on under the next one for 120 ms) and one note struck again and again.
 */
const EVERYDAY_SCENES: Record<string, { readonly events: readonly SceneEvent[]; readonly seconds: number }> = {
  ...Object.fromEntries((Object.entries(VOICINGS) as [string, readonly number[]][]).flatMap(([name, notes]) =>
    [0.4, 0.6, 0.75, 0.9].map((velocity) => [`${name}@${velocity}`, { events: chord(0.005, notes, velocity, 1.2), seconds: 1.6 }]))),
  "pedal-legato@0.7": {
    events: [
      [50, 57, 60, 65], [55, 59, 62, 65], [48, 55, 59, 64], [57, 61, 64, 67],
    ].flatMap((notes, index) => chord(0.005 + index * 0.6, notes, 0.7, 0.72)),
    seconds: 3.2,
  },
  "pedal-legato@0.9": {
    events: [
      [50, 57, 60, 65, 69], [55, 59, 62, 65, 71], [48, 55, 59, 64, 67], [57, 61, 64, 67, 72],
    ].flatMap((notes, index) => chord(0.005 + index * 0.6, notes, 0.9, 0.72)),
    seconds: 3.2,
  },
  // The Audio-changes keyboard run (v431c): four chords re-struck a second apart at velocity 90, keys up and down together.
  "p104@0.75": {
    events: [[48, 60, 64, 67], [53, 60, 65, 69], [43, 59, 62, 67], [45, 60, 64, 69], [48, 60, 64, 67]]
      .flatMap((notes, index) => chord(0.005 + index, notes, 0.751, 1)),
    seconds: 5.5,
  },
  "restrike@0.7": {
    events: [
      ...chord(0.005, [48, 55], 0.7, 2.4),
      ...Array.from({ length: 8 }, (_, index) => chord(0.005 + index * 0.25, [64], index % 2 === 0 ? 0.7 : 0.5, 0.2)).flat(),
    ],
    seconds: 2.8,
  },
};

/** The curve a version's monitor used (v4.3.1: knee 0.5 over −1..+1, an input past 1 takes the end value; v4.3.2: the same over −4..+4). */
function versionShape(version: "v4.3.0" | "v4.3.1" | "v4.3.2", x: number): number {
  // v4.3.0 had no soft clip: the output stage cut what went past 1.0.
  if (version === "v4.3.0") return Math.max(-1, Math.min(1, x));
  const magnitude = version === "v4.3.1" ? Math.min(1, Math.abs(x)) : Math.min(4, Math.abs(x));
  const rounded = magnitude <= 0.5 ? magnitude : 0.5 + 0.38 * Math.tanh((magnitude - 0.5) / 0.38);
  return (x < 0 ? -1 : 1) * rounded;
}

function secondDiffCount(data: Float32Array): number {
  let count = 0;
  for (let index = 2; index < data.length; index += 1) if (Math.abs(data[index]! - 2 * data[index - 1]! + data[index - 2]!) > 0.02) count += 1;
  return count;
}

async function renderScene(
  build: (output: Tone.Gain) => Promise<{ triggerAttack?(notes: string | string[], time?: number, velocity?: number): void; triggerRelease?(notes: string | string[], time?: number): void }>,
  gain: number,
  scene: { readonly events: readonly SceneEvent[]; readonly seconds: number },
  monitor: PreviewSound | false,
): Promise<Tone.ToneAudioBuffer> {
  return Tone.Offline(async () => {
    const instrument = monitor ? await monitorInstrument(monitor) : await build(new Tone.Gain(gain).toDestination());
    const start = Tone.getContext().currentTime;
    for (const [seconds, kind, midi, velocity] of scene.events) {
      if (kind === "on") instrument.triggerAttack?.(noteName(midi), start + seconds, velocity);
      else instrument.triggerRelease?.(noteName(midi), start + seconds);
    }
  }, scene.seconds);
}

async function monitorPiano(output: Tone.Gain) {
  // The monitor's own chain: the 35 Hz highpass, then the output gain.
  const highpass = new Tone.Filter({ frequency: 35, type: "highpass" });
  highpass.connect(output);
  return createCachedPianoInstrument(highpass, { release: 0.8 });
}

/**
 * V433 B2: every everyday scene, rendered before the monitor's soft clip and after it (the real graph). For each the
 * before-peak, the share of samples the curve bends (|before| over the knee), the second differences over 0.02 before
 * and after, and the largest |after − before|; the v4.3.0 (no clip), v4.3.1 and v4.3.2 curves are applied to the same
 * before-recording for the comparison.
 */
async function everydayScenes() {
  const result: Record<string, Record<string, unknown>> = {};
  for (const [sound, build, gain, monitor] of [["piano", monitorPiano, PIANO_MONITOR_GAIN, "piano"], ["electric", electric, ELECTRIC_PIANO_MONITOR_GAIN, "electric-piano"]] as const) {
    for (const [name, scene] of Object.entries(EVERYDAY_SCENES)) {
      const before = await renderScene(build, gain, scene, false);
      const after = await renderScene(build, gain, scene, monitor);
      let prePeak = 0;
      let postPeak = 0;
      let maxDifference = 0;
      let preClicks = 0;
      let postClicks = 0;
      let sounding = 0;
      const bent = { now: 0, "v4.3.1": 0 };
      const versions: Record<string, { peak: number; clicks: number; maxDifference: number }> = {};
      for (let channel = 0; channel < before.numberOfChannels; channel += 1) {
        const pre = before.getChannelData(channel);
        const post = after.getChannelData(channel);
        preClicks += secondDiffCount(pre);
        postClicks += secondDiffCount(post);
        for (let index = 0; index < pre.length; index += 1) {
          const value = Math.abs(pre[index]!);
          prePeak = Math.max(prePeak, value);
          postPeak = Math.max(postPeak, Math.abs(post[index]!));
          maxDifference = Math.max(maxDifference, Math.abs(post[index]! - pre[index]!));
          if (value > 0.001) sounding += 1;
          if (Math.abs(post[index]!) > MONITOR_SOFT_CLIP_KNEE) bent.now += 1;
          if (value > 0.5) bent["v4.3.1"] += 1;
        }
        for (const version of ["v4.3.0", "v4.3.1", "v4.3.2"] as const) {
          const shaped = pre.map((value) => versionShape(version, value));
          const row = versions[version] ?? { peak: 0, clicks: 0, maxDifference: 0 };
          row.clicks += secondDiffCount(shaped);
          for (let index = 0; index < pre.length; index += 1) {
            row.peak = Math.max(row.peak, Math.abs(shaped[index]!));
            row.maxDifference = Math.max(row.maxDifference, Math.abs(shaped[index]! - pre[index]!));
          }
          versions[version] = row;
        }
      }
      result[`${sound}:${name}`] = {
        prePeak, postPeak, maxDifference, preClicks, postClicks,
        bentShare: bent.now / Math.max(1, sounding),
        bentShareKnee05: bent["v4.3.1"] / Math.max(1, sounding),
        versions,
      };
    }
  }
  return result;
}

export function installMidiMonitorLevelProbe(): void {
  (window as typeof window & { __lvMeasureMonitorEveryday?: () => Promise<unknown> }).__lvMeasureMonitorEveryday = everydayScenes;
  (window as typeof window & { __lvMeasureMonitorStrongChord?: () => Promise<unknown> }).__lvMeasureMonitorStrongChord = async () => ({
    piano: await strongChord(monitorPiano, PIANO_MONITOR_GAIN, "piano"),
    electric: await strongChord(electric, ELECTRIC_PIANO_MONITOR_GAIN, "electric-piano"),
  });
  (window as typeof window & { __lvMeasureMonitorLevels?: () => Promise<unknown> }).__lvMeasureMonitorLevels = async () => {
    const oldPeak = await render(NOTES.eight, 1, oldPiano);
    const oldFour = await render(NOTES.four, 0.68, oldPiano);
    // V431k: the monitor's real chain (output gain, then the soft clip).
    // V433 B2: built by the monitor itself (gain, the level, the soft clip).
    const pianoPeak = await render(NOTES.eight, 1, newPiano, PIANO_MONITOR_GAIN, "piano");
    const pianoFour = await render(NOTES.four, 0.68, newPiano, PIANO_MONITOR_GAIN, "piano");
    const electricPeak = await render(NOTES.eight, 1, electric, ELECTRIC_PIANO_MONITOR_GAIN, "electric-piano");
    const electricFour = await render(NOTES.four, 0.68, electric, ELECTRIC_PIANO_MONITOR_GAIN, "electric-piano");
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
