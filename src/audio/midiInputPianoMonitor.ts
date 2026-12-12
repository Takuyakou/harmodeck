import * as Tone from "tone";
import { getMidiKeyboardBus } from "./audioBuses";
import {
  createCachedPianoInstrument,
  createElectricPianoInstrument,
  type PreviewInstrument,
  type PreviewSound,
} from "./chordPreview";
import { getMidiMonitorMuted, subscribeMidiMonitorMute } from "./midiMonitorMutePreference";
import { createMonitorLevel, loadMonitorSampleBank, type MonitorLevel } from "./monitorLevel";
import { createMonitorSoftClip, type SoftClip } from "./monitorSoftClip";
import { DEFAULT_KEY_VELOCITY_GAIN, midiVelocityGain } from "./midiVelocity";
import { PREVIEW_STOP_FADE_SECONDS, PREVIEW_STOP_RETIRE_MS, rampOutputGain } from "./outputFade";

export interface MidiInputPianoMonitor {
  /** Legacy path: a set of pitches at the old fixed 0.68. Velocity-aware callers use `noteOn`/`noteOff`. */
  updateNotes(notes: readonly number[]): void;
  /** V431j M4: one key down, with the MIDI velocity it was struck at (1..127). */
  noteOn(pitch: number, velocity: number, receivedAtMs?: number): void;
  noteOff(pitch: number): void;
  stop(): void;
  dispose(): void;
}

/** Fixture builds only: how many piano monitors are alive (the app-wide one and the screens' own) — the e2e's count. */
function trackMonitor(delta: number): void {
  if (typeof window === "undefined") return;
  const scope = window as typeof window & { __midiMonitorCount?: number };
  if (typeof scope.__midiMonitorCount === "number") scope.__midiMonitorCount += delta;
}

/** Fixture builds only: every attack actually booked, so an e2e can see that only one monitor sounds. */
function trackAttack(): void {
  if (typeof window === "undefined") return;
  const scope = window as typeof window & { __midiMonitorAttacks?: number };
  if (typeof scope.__midiMonitorAttacks === "number") scope.__midiMonitorAttacks += 1;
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
  readonly softClip: SoftClip;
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
  /** V431j: called with the event's arrival time as the attack is booked (the store's audioScheduled stage). */
  readonly onScheduled?: (receivedAtMs: number) => void;
}

export async function createMidiInputPianoMonitor(options: MidiInputPianoMonitorOptions = {}): Promise<MidiInputPianoMonitor> {
  const startAudio = Tone.start();
  if (options.awaitAudioStart !== false) await startAudio;
  else void startAudio.catch(() => undefined);

  let disposed = false;
  /** The pitches the instrument actually holds down now. */
  let sounding = new Set<number>();
  /** The keys the input says are held and the velocity each was struck at (`undefined` = the old 0.68). */
  let desired = new Map<number, number | undefined>();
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
    // V432 review #19: a key struck while muted stays silent through the switch, as `attack` keeps it.
    if (desired.size === 0 || getMidiMonitorMuted()) return;
    const at = Tone.immediate();
    for (const [note, velocity] of desired) target.triggerAttack(midiToNoteName(note), at, gainVelocity(velocity));
    sounding = new Set(desired.keys());
  };

  const synchronize = async (): Promise<void> => {
    while (!disposed) {
      const sound = monitorSound;
      if (current?.sound === sound) return;
      const previous = current;
      current = undefined;
      // V434-R1 H-11: the old instrument is gone, so its held notes are gone with it. A key released while the
      // new sound loads would otherwise stay in `sounding` and never sound again.
      sounding = new Set();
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
    desired = new Map();
  };

  /** One attack, at the current audio time (no preview look-ahead). */
  const attack = (pitch: number, velocity: number | undefined, receivedAtMs?: number): void => {
    const target = current;
    // The other sound is still loading: the notes pressed meanwhile are let go of instead of being played late.
    if (!target || sounding.has(pitch) || getMidiMonitorMuted()) return;
    target.triggerAttack(midiToNoteName(pitch), Tone.immediate(), gainVelocity(velocity));
    sounding.add(pitch);
    trackAttack();
    if (receivedAtMs !== undefined) options.onScheduled?.(receivedAtMs);
  };
  const release = (pitch: number): void => {
    const target = current;
    if (!target || !sounding.has(pitch)) return;
    target.triggerRelease(midiToNoteName(pitch), Tone.immediate());
    sounding.delete(pitch);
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
      desired = new Map([...next].map((note) => [note, undefined]));
      if (getMidiMonitorMuted()) {
        if (sounding.size > 0 || desired.size > 0) stop();
        return;
      }
      if (!current) {
        sounding = new Set();
        return;
      }
      for (const note of [...sounding]) if (!next.has(note)) release(note);
      for (const note of next) attack(note, undefined);
    },
    noteOn(pitch, velocity, receivedAtMs) {
      if (disposed || !Number.isInteger(pitch) || pitch < 0 || pitch > 127) return;
      desired.set(pitch, velocity);
      attack(pitch, velocity, receivedAtMs);
    },
    noteOff(pitch) {
      if (disposed) return;
      desired.delete(pitch);
      release(pitch);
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

/** V431j M4 / V431k: a MIDI velocity as the 0..1 gain the instruments take; an absent velocity keeps 0.68. */
function gainVelocity(velocity: number | undefined): number {
  if (velocity === undefined || !Number.isFinite(velocity)) return DEFAULT_KEY_VELOCITY_GAIN;
  return midiVelocityGain(velocity);
}

/**
 * V431j M2 / V431k / V431n: how loud each monitor instrument's output is. The piano no longer passes a
 * Compressor (its fixed look-ahead was ~6ms). The electric piano is at 1.0 so its everyday chord is the
 * old size again; the soft clip above -6 dBFS catches the peaks that used to reach +5.5 dBFS.
 *
 * V431n: the piano used to stay at 0.36, which made a velocity-80 four-note chord 9.3 dB quieter than
 * the progression's own playback (the author's "the piano feels small"). The author asked for those two
 * to be within ±2 dB, so the gain is 1.05 (0.36 plus the measured 9.3 dB). After the soft clip the
 * velocity-127 eight-note peak is about -2.3 dBFS, so the stronger gain does not clip.
 */
const PIANO_MONITOR_GAIN = 1.05;
const ELECTRIC_PIANO_MONITOR_GAIN = 1;
export { ELECTRIC_PIANO_MONITOR_GAIN, PIANO_MONITOR_GAIN };

/**
 * V433 B2: the output gain, then the keyboard's level (lowered only for a strike that would pass 0.9), then the soft
 * clip. Fixture probes build the same chain inside `Tone.Offline`.
 *
 * V433 FIX1 §4: the clip feeds the MIDI keyboard bus (a gain after the clip, so the force of a hard strike is not
 * changed by the header's knob). The app's own sounds never use this path.
 */
async function monitorChain(sound: PreviewSound, gain: number) {
  const output = new Tone.Gain(gain);
  const level = new Tone.Gain(1);
  const softClip = createMonitorSoftClip();
  output.chain(level, softClip);
  softClip.connect(getMidiKeyboardBus());
  const dispose = () => {
    output.dispose();
    level.dispose();
    softClip.dispose();
  };
  // Samples that will not load leave the level at 1 (the soft clip still catches a strong chord); the keyboard sounds.
  const bank = await loadMonitorSampleBank(sound).catch(() => undefined);
  return { output, softClip, dispose, level: bank ? createMonitorLevel(sound, bank, level, gain) : UNFOLLOWED };
}

const UNFOLLOWED: MonitorLevel = { attack: () => undefined, release: () => undefined, releaseAll: () => undefined };

/** The instrument's notes, with the keyboard's level told about each. */
function followed(level: MonitorLevel, instrument: PreviewInstrument) {
  return {
    triggerAttack(note: string, at: number, velocity: number) {
      instrument.triggerAttack?.(note, at, velocity);
      level.attack(noteNameToMidi(note), at, velocity);
    },
    triggerRelease(note: string, at: number) {
      instrument.triggerRelease?.(note, at);
      level.release(noteNameToMidi(note), at);
    },
    releaseAll(at: number) {
      instrument.releaseAll(at);
      level.releaseAll(at);
    },
  };
}

async function createPianoMonitorInstrument(): Promise<MonitorInstrument> {
  const { output, softClip, level, dispose: disposeChain } = await monitorChain("piano", PIANO_MONITOR_GAIN);
  const highpass = new Tone.Filter({ frequency: 35, type: "highpass" });
  highpass.connect(output);
  let instrument: PreviewInstrument;
  try {
    // The decoded samples are the preview's cache; the monitor keeps its own release and 35Hz highpass.
    instrument = await createCachedPianoInstrument(highpass, { release: 0.8 });
  } catch (error) {
    highpass.dispose();
    disposeChain();
    throw error;
  }

  return {
    sound: "piano",
    output,
    softClip,
    ...followed(level, instrument),
    dispose() {
      instrument.dispose();
      highpass.dispose();
      disposeChain();
    },
  };
}

/** The preview's own electric piano instrument (four Samplers and the auto-pan), through a gain this monitor owns. */
async function createElectricPianoMonitorInstrument(): Promise<MonitorInstrument> {
  const { output, softClip, level, dispose: disposeChain } = await monitorChain("electric-piano", ELECTRIC_PIANO_MONITOR_GAIN);
  let instrument: PreviewInstrument;
  try {
    instrument = await createElectricPianoInstrument(output);
  } catch (error) {
    disposeChain();
    throw error;
  }
  if (!instrument.triggerAttack || !instrument.triggerRelease) {
    instrument.dispose();
    disposeChain();
    throw new Error("Electric piano monitor instrument does not support held notes.");
  }
  return {
    sound: "electric-piano",
    output,
    softClip,
    ...followed(level, instrument),
    dispose() {
      instrument.dispose();
      disposeChain();
    },
  };
}

/** Fixture probes: the keyboard's own instrument and chain (gain, level, soft clip), built in the current context. */
export function createMonitorInstrumentForProbe(sound: PreviewSound): Promise<Pick<MonitorInstrument, "triggerAttack" | "triggerRelease">> {
  return sound === "piano" ? createPianoMonitorInstrument() : createElectricPianoMonitorInstrument();
}

const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

/** The inverse of `midiToNoteName` (sharps only, as it writes them). */
function noteNameToMidi(name: string): number {
  const match = /^([A-G]#?)(-?\d+)$/.exec(name);
  return match ? NOTE_NAMES.indexOf(match[1]!) + (Number(match[2]) + 1) * 12 : -1;
}

function midiToNoteName(midi: number): string {
  return `${NOTE_NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`;
}
