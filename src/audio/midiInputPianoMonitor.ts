import * as Tone from "tone";
import {
  createElectricPianoInstrument,
  type PreviewInstrument,
  type PreviewSound,
} from "./chordPreview";
import { getMidiMonitorMuted, subscribeMidiMonitorMute } from "./midiMonitorMutePreference";
import { PREVIEW_STOP_FADE_SECONDS, PREVIEW_STOP_RETIRE_MS, rampOutputGain } from "./outputFade";

const bundledPianoSamples = import.meta.glob(
  "./assets/salamander-piano/*.mp3",
  {
    eager: true,
    import: "default",
    query: "?url",
  },
) as Record<string, string>;

const PIANO_SAMPLE_FILES = {
  A0: "A0.mp3",
  C1: "C1.mp3",
  C2: "C2.mp3",
  C3: "C3.mp3",
  C4: "C4.mp3",
  C5: "C5.mp3",
  C6: "C6.mp3",
  C7: "C7.mp3",
} as const;

export interface MidiInputPianoMonitor {
  updateNotes(notes: readonly number[]): void;
  stop(): void;
  dispose(): void;
}

/** Fixture builds only: how many piano monitors are alive (the app-wide one and the screens' own) — the e2e's count. */
function trackMonitor(delta: number): void {
  if (typeof window === "undefined") return;
  const scope = window as typeof window & { __midiMonitorCount?: number };
  if (typeof scope.__midiMonitorCount === "number") scope.__midiMonitorCount += delta;
}

/** The sound the ピアノ｜エレピ switch shows; the provider pushes it in on startup and on every change. */
let monitorSound: PreviewSound = "piano";
const soundListeners = new Set<() => void>();

/**
 * V430-FIX1 §1: the MIDI keyboard answers with the sound the ピアノ｜エレピ switch shows. The monitors alive now
 * stop what is sounding and build the other instrument; a monitor made later reads this value at its startup.
 */
export function setMidiMonitorSound(sound: PreviewSound): void {
  if (sound === monitorSound) return;
  monitorSound = sound;
  for (const listener of [...soundListeners]) listener();
}

/** One instrument the monitor can play, with the output gain that lets it be faded out before it is thrown away. */
interface MonitorInstrument {
  readonly sound: PreviewSound;
  readonly output: Tone.Gain;
  triggerAttack(note: string, at: number, velocity: number): void;
  triggerRelease(note: string, at: number): void;
  releaseAll(at: number): void;
  dispose(): void;
}

/**
 * A local, low-latency sampled-piano monitor for Live MIDI capture.
 * It is intentionally separate from the scheduled preview singleton so a
 * keyboard note cannot cancel a card/progression preview session.
 */
export interface MidiInputPianoMonitorOptions {
  /**
   * Wait for the AudioContext before building the instrument (the screens that open after a click keep this).
   * V430-FIX3 §3: the app-wide monitor is built before the first click, where `Tone.start()` can stay pending;
   * it builds anyway and asks again on the first key, so the keyboard is ready the moment the audio starts.
   */
  readonly awaitAudioStart?: boolean;
}

export async function createMidiInputPianoMonitor(options: MidiInputPianoMonitorOptions = {}): Promise<MidiInputPianoMonitor> {
  const startAudio = Tone.start();
  if (options.awaitAudioStart !== false) await startAudio;
  else void startAudio.catch(() => undefined);

  let disposed = false;
  let sounding = new Set<number>();
  /** The keys the input says are held, whatever instrument can play them right now. */
  let desired = new Set<number>();
  let current: MonitorInstrument | undefined;
  const retiring = new Set<{
    instrument: MonitorInstrument;
    timer: ReturnType<typeof globalThis.setTimeout>;
  }>();

  /** Stops the notes of an instrument that is being replaced, fades it out and throws it away a moment later. */
  const retire = (instrument: MonitorInstrument): void => {
    const at = Tone.immediate();
    instrument.releaseAll(at);
    rampOutputGain(instrument.output, 0, at, at + PREVIEW_STOP_FADE_SECONDS, true);
    const entry = {
      instrument,
      timer: globalThis.setTimeout(() => {
        retiring.delete(entry);
        instrument.dispose();
      }, PREVIEW_STOP_RETIRE_MS),
    };
    retiring.add(entry);
  };

  /**
   * Builds the instrument for the sound the switch shows now. A change that lands while the samples are loading
   * is seen by the loop: the half-built instrument is thrown away and the loop builds the newer sound.
   * V430-FIX2 §1: a failure falls back to the piano, with the reason in the console, so one instrument that will
   * not load cannot leave the keyboard silent; only a piano that also fails does (the monitor then stops).
   */
  const build = async (sound: PreviewSound): Promise<MonitorInstrument> => {
    try {
      return sound === "electric-piano"
        ? await createElectricPianoMonitorInstrument()
        : await createPianoMonitorInstrument();
    } catch (error) {
      console.error(`The MIDI keyboard monitor could not build the ${sound === "electric-piano" ? "electric piano" : "piano"} instrument.`, error);
      if (sound === "piano") throw error;
      try {
        const fallback = await createPianoMonitorInstrument();
        // It answers the requested sound, so the loop does not try the broken instrument again and again.
        return { ...fallback, sound };
      } catch (fallbackError) {
        console.error("The MIDI keyboard monitor could not build the piano fallback either; it stays silent.", fallbackError);
        throw fallbackError;
      }
    }
  };

  /** Plays the keys the input still holds on a fresh instrument, so a switch never leaves the player silent. */
  const attackHeld = (target: MonitorInstrument): void => {
    if (desired.size === 0) return;
    const at = Tone.immediate();
    for (const note of desired) target.triggerAttack(midiToNoteName(note), at, 0.68);
    sounding = new Set(desired);
  };

  const synchronize = async (): Promise<void> => {
    while (!disposed) {
      const sound = monitorSound;
      if (current?.sound === sound) return;
      const previous = current;
      current = undefined;
      // The notes stay desired: a key held through the switch sounds again on the new instrument.
      if (previous) retire(previous);
      const next = await build(sound);
      if (disposed) {
        next.dispose();
        return;
      }
      if (sound === monitorSound) {
        current = next;
        attackHeld(next);
        return;
      }
      next.dispose();
    }
  };

  // One synchronization at a time, so a burst of switches cannot build two instruments for one sound.
  let queue: Promise<void> = Promise.resolve();
  const requestSynchronize = (): Promise<void> => {
    const run = queue.then(synchronize);
    queue = run.catch(() => undefined);
    return run;
  };

  const onSoundChange = () => {
    void requestSynchronize().catch(() => undefined);
  };
  soundListeners.add(onSoundChange);

  try {
    await requestSynchronize();
  } catch (error) {
    disposed = true;
    soundListeners.delete(onSoundChange);
    for (const entry of retiring) {
      globalThis.clearTimeout(entry.timer);
      entry.instrument.dispose();
    }
    retiring.clear();
    throw error;
  }

  const stop = () => {
    if (disposed) return;
    current?.releaseAll(Tone.immediate());
    sounding = new Set();
    desired = new Set();
  };

  // V401-01: 「MIDI 鍵盤の同期音」 off cuts what is sounding at once. Every screen that shows a MIDI keyboard
  // builds this monitor, so the switch reaches all of them; the preview, transport and metronome never use it.
  const unsubscribeMute = subscribeMidiMonitorMute((muted) => {
    if (muted) stop();
  });

  trackMonitor(1);
  return {
    updateNotes(notes) {
      if (disposed) return;
      const next = new Set(
        [...notes]
          .filter((note) => Number.isInteger(note) && note >= 0 && note <= 127)
          .sort((left, right) => left - right),
      );
      // The keys the input holds are remembered even while no instrument can play them yet.
      desired = next;
      if (getMidiMonitorMuted()) {
        if (sounding.size > 0 || desired.size > 0) stop();
        return;
      }
      const target = current;
      // The other sound is still loading: the notes pressed meanwhile are let go of instead of being played late.
      if (!target) {
        sounding = new Set();
        return;
      }
      // Physical input uses the current audio time, without preview scheduling look-ahead.
      const at = Tone.immediate();
      for (const note of sounding) {
        if (!next.has(note)) target.triggerRelease(midiToNoteName(note), at);
      }
      for (const note of next) {
        if (!sounding.has(note)) target.triggerAttack(midiToNoteName(note), at, 0.68);
      }
      sounding = next;
    },
    stop,
    dispose() {
      if (disposed) return;
      stop();
      disposed = true;
      trackMonitor(-1);
      soundListeners.delete(onSoundChange);
      unsubscribeMute();
      current?.dispose();
      current = undefined;
      for (const entry of retiring) {
        globalThis.clearTimeout(entry.timer);
        entry.instrument.dispose();
      }
      retiring.clear();
    },
  };
}

async function createPianoMonitorInstrument(): Promise<MonitorInstrument> {
  const urls = Object.fromEntries(
    Object.entries(PIANO_SAMPLE_FILES).map(([note, fileName]) => {
      const url = bundledPianoSamples[`./assets/salamander-piano/${fileName}`];
      if (!url) {
        throw new Error(`Bundled Salamander piano sample is missing: ${fileName}`);
      }
      return [note, url];
    }),
  );
  const output = new Tone.Gain(1);
  const sampler = new Tone.Sampler({ urls, release: 0.8 });
  const highpass = new Tone.Filter({ frequency: 35, type: "highpass" });
  const compressor = new Tone.Compressor({ threshold: -18, ratio: 3 });
  sampler.chain(highpass, compressor, output);
  output.toDestination();
  sampler.volume.value = -8;

  try {
    await waitForSamples();
  } catch (error) {
    sampler.dispose();
    highpass.dispose();
    compressor.dispose();
    output.dispose();
    throw error;
  }

  return {
    sound: "piano",
    output,
    triggerAttack: (note, at, velocity) => sampler.triggerAttack(note, at, velocity),
    triggerRelease: (note, at) => sampler.triggerRelease(note, at),
    releaseAll: (at) => sampler.releaseAll(at),
    dispose() {
      sampler.dispose();
      highpass.dispose();
      compressor.dispose();
      output.dispose();
    },
  };
}

/** The preview's own electric piano instrument (four Samplers and the auto-pan), through a gain this monitor owns. */
async function createElectricPianoMonitorInstrument(): Promise<MonitorInstrument> {
  const output = new Tone.Gain(1);
  output.toDestination();
  let instrument: PreviewInstrument;
  try {
    instrument = await createElectricPianoInstrument(output);
  } catch (error) {
    output.dispose();
    throw error;
  }
  const triggerAttack = instrument.triggerAttack;
  const triggerRelease = instrument.triggerRelease;
  if (!triggerAttack || !triggerRelease) {
    instrument.dispose();
    output.dispose();
    throw new Error("Electric piano monitor instrument does not support held notes.");
  }
  return {
    sound: "electric-piano",
    output,
    triggerAttack: (note, at, velocity) => triggerAttack.call(instrument, note, at, velocity),
    triggerRelease: (note, at) => triggerRelease.call(instrument, note, at),
    releaseAll: (at) => instrument.releaseAll(at),
    dispose() {
      instrument.dispose();
      output.dispose();
    },
  };
}

function waitForSamples(timeoutMs = 10_000): Promise<void> {
  return new Promise((resolve, reject) => {
    const timeout = globalThis.setTimeout(
      () => reject(new Error("Bundled piano samples did not preload before timeout.")),
      timeoutMs,
    );
    Tone.loaded().then(
      () => {
        globalThis.clearTimeout(timeout);
        resolve();
      },
      (error) => {
        globalThis.clearTimeout(timeout);
        reject(error);
      },
    );
  });
}

function midiToNoteName(midi: number): string {
  const noteNames = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  return `${noteNames[midi % 12]}${Math.floor(midi / 12) - 1}`;
}
