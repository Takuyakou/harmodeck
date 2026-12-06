import * as Tone from "tone";
import { createMidiInputPianoMonitor, type MidiInputPianoMonitor } from "./midiInputPianoMonitor";
import { getMidiMonitorMuted } from "./midiMonitorMutePreference";
import { hasMidiMonitorClaim, subscribeMidiMonitorClaims } from "./midiMonitorClaims";
import {
  createMidiMonitorFeed,
  feedMidiMonitorNotes,
  resetMidiMonitorFeed,
  type MidiMonitorFeed,
} from "./midiMonitorFeed";
import { defaultLiveMidiStore } from "../liveMidi/defaultLiveMidiStore";
import { hasMidiInput } from "../liveMidi/hasMidiInput";

/**
 * V430-FIX3 §1: the app's one keyboard sound. Wherever the player is (ホーム, Vault, 設定, the Voicing Loop before a
 * progression is loaded, the MIDI tab of 取り込む…), a MIDI key sounds with the ピアノ｜エレピ the header shows.
 *
 * It is the same instrument as the dojo's (`createMidiInputPianoMonitor`), so the sound follows that switch, a key
 * held through the switch is played again, and a broken electric piano falls back to the piano (V430-FIX2).
 *
 * Three conditions, all needed: an input is connected and chosen, the header's 「MIDI 鍵盤の同期音」 is not off,
 * and no screen claims the sound for itself (`midiMonitorClaims`). The hook in `useGlobalMidiMonitor` keeps them.
 */
let monitor: MidiInputPianoMonitor | undefined;
let feed: MidiMonitorFeed | undefined;
let unsubscribeNotes: (() => void) | undefined;
/** One build at a time; a stop while the samples load disposes the instrument that arrives late. */
let generation = 0;
let building = false;
let notifier: ((message: string) => void) | undefined;
/** The "click once" notice goes out at most once per session (a click that starts the audio ends it). */
let blockedNoticeShown = false;
let audioNoticeTimer: ReturnType<typeof globalThis.setTimeout> | undefined;

let createMonitor: () => Promise<MidiInputPianoMonitor> = () => createMidiInputPianoMonitor({ awaitAudioStart: false });

/** Fixture and unit tests: swaps the instrument factory. Passing `undefined` puts the real one back. */
export function __setGlobalMidiMonitorFactory(factory: (() => Promise<MidiInputPianoMonitor>) | undefined): void {
  createMonitor = factory ?? (() => createMidiInputPianoMonitor({ awaitAudioStart: false }));
}

/** The toast sink (the app's notification store through `useGlobalMidiMonitor`). */
export function setGlobalMidiNotifier(next: ((message: string) => void) | undefined): void {
  notifier = next;
}

/** Fixture builds only: counts the app-wide monitors alive now, next to the dojo's `__dojoMonitorCount`. */
function trackMonitor(delta: number): void {
  if (typeof window === "undefined") return;
  const scope = window as typeof window & { __globalMidiMonitorCount?: number };
  if (typeof scope.__globalMidiMonitorCount === "number") scope.__globalMidiMonitorCount += delta;
}

/** True while the app-wide keyboard sound is up. */
export function isGlobalMidiMonitorRunning(): boolean {
  return monitor !== undefined;
}

/**
 * §3: a MIDI key is not a browser "user gesture", so a fresh start can leave the AudioContext suspended. Ask again
 * on the first key; when the browser still refuses, say once, plainly, what to do (a click that starts the audio
 * ends the notice for good). The wait is a timer because a refused `resume()` can stay pending.
 */
function ensureAudioRunning(): void {
  if (Tone.getContext().state === "running") return;
  void Tone.start().catch(() => undefined);
  if (audioNoticeTimer !== undefined || blockedNoticeShown) return;
  audioNoticeTimer = globalThis.setTimeout(() => {
    audioNoticeTimer = undefined;
    if (Tone.getContext().state === "running" || blockedNoticeShown) return;
    blockedNoticeShown = true;
    notifier?.("音を出すには、画面を一度クリックしてください");
  }, 600);
}

/** Hands the instrument the notes the input holds now (and the pedal's), minus the ones that arrived with the screen. */
export function syncGlobalMidiMonitor(): void {
  const target = monitor;
  if (!target) return;
  const state = defaultLiveMidiStore.getState();
  if (!hasMidiInput(state) || getMidiMonitorMuted() || hasMidiMonitorClaim()) {
    target.stop();
    if (feed) resetMidiMonitorFeed(feed, state.notes);
    return;
  }
  if (!feed) return;
  const notes = feedMidiMonitorNotes(feed, state.notes);
  if (!notes) return;
  if (notes.length > 0) ensureAudioRunning();
  target.updateNotes(notes);
}

// A screen that sounds the keyboard itself takes the sound away at once, even before React re-renders the shell.
subscribeMidiMonitorClaims(() => {
  if (hasMidiMonitorClaim()) monitor?.stop();
});

/** Builds the instrument for the screens that do not sound the keyboard themselves. */
export function startGlobalMidiMonitor(): void {
  if (monitor || building) return;
  if (!hasMidiInput(defaultLiveMidiStore.getState())) return;
  if (getMidiMonitorMuted() || hasMidiMonitorClaim()) return;
  const mine = ++generation;
  building = true;
  void createMonitor().then((created) => {
    if (mine !== generation) {
      created.dispose();
      return;
    }
    building = false;
    monitor = created;
    trackMonitor(1);
    feed = createMidiMonitorFeed(defaultLiveMidiStore.getState().notes);
    unsubscribeNotes = defaultLiveMidiStore.subscribe(syncGlobalMidiMonitor);
    syncGlobalMidiMonitor();
  }, () => {
    if (mine === generation) building = false;
  });
}

/** Stops and throws the instrument away (a claim, the mute switch, a disconnect, or the app going away). */
export function stopGlobalMidiMonitor(): void {
  generation += 1;
  building = false;
  unsubscribeNotes?.();
  unsubscribeNotes = undefined;
  feed = undefined;
  if (monitor) {
    monitor.dispose();
    monitor = undefined;
    trackMonitor(-1);
  }
}
