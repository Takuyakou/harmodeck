import * as Tone from "tone";
import { createMidiInputPianoMonitor, type MidiInputPianoMonitor } from "./midiInputPianoMonitor";
import { getMidiMonitorMuted, subscribeMidiMonitorMute } from "./midiMonitorMutePreference";
import { hasMidiMonitorClaim, subscribeMidiMonitorClaims } from "./midiMonitorClaims";
import {
  createMidiMonitorFeed,
  feedMidiMonitorSoundEvents,
  resetMidiMonitorFeed,
  type MidiMonitorFeed,
} from "./midiMonitorFeed";
import { defaultLiveMidiStore } from "../liveMidi/defaultLiveMidiStore";
import { hasMidiInput } from "../liveMidi/hasMidiInput";
import type { LiveMidiSoundEvent } from "../domain/liveMidi";

/**
 * V430-FIX3 §1: the app's one keyboard sound. Wherever the player is (ホーム, Vault, 設定, the Voicing Loop before a
 * progression is loaded, the MIDI tab of 取り込む…), a MIDI key sounds with the ピアノ｜エレピ the header shows.
 *
 * V431j M3: the instrument is built once per connection and kept through mutes and another screen's claim
 * (Standby: the sound stops, the samples and the auto-pan stay). It is thrown away only when the input goes away
 * or the app closes.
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
/** V431j: the last batch's events the instrument has been handed (a reference compare, not the notes). */
let lastSoundEvents: readonly LiveMidiSoundEvent[] | undefined;

let createMonitor: () => Promise<MidiInputPianoMonitor> = () => createMidiInputPianoMonitor({
  awaitAudioStart: false,
  onScheduled: (receivedAtMs) => defaultLiveMidiStore.getState().recordAudioScheduled(receivedAtMs),
});

/** Fixture and unit tests: swaps the instrument factory. Passing `undefined` puts the real one back. */
export function __setGlobalMidiMonitorFactory(factory: (() => Promise<MidiInputPianoMonitor>) | undefined): void {
  createMonitor = factory ?? (() => createMidiInputPianoMonitor({
    awaitAudioStart: false,
    onScheduled: (receivedAtMs) => defaultLiveMidiStore.getState().recordAudioScheduled(receivedAtMs),
  }));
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

function active(): boolean {
  const state = defaultLiveMidiStore.getState();
  return hasMidiInput(state) && !getMidiMonitorMuted() && !hasMidiMonitorClaim();
}

/** Hands the store's last batch of sounding changes to the instrument (Standby stops it; nothing is thrown away). */
export function syncGlobalMidiMonitor(): void {
  const target = monitor;
  if (!target) return;
  const state = defaultLiveMidiStore.getState();
  if (!active()) {
    target.stop();
    if (feed) resetMidiMonitorFeed(feed, state.notes);
    lastSoundEvents = state.soundEvents;
    return;
  }
  if (!feed) return;
  if (state.soundEvents !== lastSoundEvents) {
    lastSoundEvents = state.soundEvents;
    if (state.soundEvents.some((event) => event.kind === "attack")) ensureAudioRunning();
    feedMidiMonitorSoundEvents(feed, state.soundEvents, target);
  }
}

// A screen that sounds the keyboard itself takes the sound away at once, even before React re-renders the shell.
// V432 review #19: these only wake an instrument that is alive; building one is the shell's (a thrown-away one
// came back when a screen let go of its claim after the shell had gone).
subscribeMidiMonitorClaims(() => {
  if (hasMidiMonitorClaim()) pauseGlobalMidiMonitor();
  else if (monitor) resumeGlobalMidiMonitor();
});
subscribeMidiMonitorMute((muted) => {
  if (muted) pauseGlobalMidiMonitor();
  else if (monitor) resumeGlobalMidiMonitor();
});

/** Builds the instrument for the screens that do not sound the keyboard themselves. */
export function startGlobalMidiMonitor(): void {
  if (monitor || building) return;
  if (!hasMidiInput(defaultLiveMidiStore.getState())) return;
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
    lastSoundEvents = defaultLiveMidiStore.getState().soundEvents;
    unsubscribeNotes = defaultLiveMidiStore.subscribe(syncGlobalMidiMonitor);
    syncGlobalMidiMonitor();
    if (getMidiMonitorMuted() || hasMidiMonitorClaim()) pauseGlobalMidiMonitor();
  }, () => {
    if (mine === generation) building = false;
  });
}

/** M3 Standby: silence the instrument but keep it warm (a mute, a claim, a screen change). */
export function pauseGlobalMidiMonitor(): void {
  monitor?.stop();
  if (feed) resetMidiMonitorFeed(feed, defaultLiveMidiStore.getState().notes);
  lastSoundEvents = defaultLiveMidiStore.getState().soundEvents;
}

/** Back from Standby without rebuilding: the held keys are suppressed, the next attacks sound at once. */
export function resumeGlobalMidiMonitor(): void {
  const target = monitor;
  if (!target) {
    startGlobalMidiMonitor();
    return;
  }
  if (!active()) return;
  if (feed) resetMidiMonitorFeed(feed, defaultLiveMidiStore.getState().notes);
  lastSoundEvents = defaultLiveMidiStore.getState().soundEvents;
  syncGlobalMidiMonitor();
}

/** Kept for the callers that used to throw the instrument away: now a Standby. */
export function stopGlobalMidiMonitor(): void {
  pauseGlobalMidiMonitor();
}

/** The input is gone or the app is closing: throw the instrument and the subscription away. */
export function disposeGlobalMidiMonitor(): void {
  if (audioNoticeTimer !== undefined) {
    globalThis.clearTimeout(audioNoticeTimer);
    audioNoticeTimer = undefined;
  }
  generation += 1;
  building = false;
  unsubscribeNotes?.();
  unsubscribeNotes = undefined;
  feed = undefined;
  lastSoundEvents = undefined;
  if (monitor) {
    monitor.dispose();
    monitor = undefined;
    trackMonitor(-1);
  }
}
