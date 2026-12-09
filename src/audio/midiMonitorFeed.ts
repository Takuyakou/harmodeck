import type { LiveMidiSoundEvent, LiveNoteState } from "../domain/liveMidi";
import { soundingNotes } from "../domain/liveMidi";
import type { MidiInputPianoMonitor } from "./midiInputPianoMonitor";

/**
 * V430-FIX3 §1: the one way the live MIDI note state turns into the notes the app's own piano sounds.
 *
 * V431j: the instrument is fed the batch's events (attack / release), not a difference of the note state, so a
 * note pressed and released inside one batch still sounds. The feed keeps:
 * - the keys held before the monitor started are "suppressed": entering a screen while a pedal voice or a held
 *   chord rings must not make that chord sound again;
 * - a fresh physical attack replaces a suppressed voice at the same pitch.
 */
export interface MidiMonitorFeed {
  suppressed: Set<number>;
}

export function createMidiMonitorFeed(notes: LiveNoteState): MidiMonitorFeed {
  return { suppressed: new Set(soundingNotes(notes)) };
}

/** Starts the tracking over (muting, an input change, a reset): the notes sounding now become the suppressed ones. */
export function resetMidiMonitorFeed(feed: MidiMonitorFeed, notes: LiveNoteState): void {
  feed.suppressed = new Set(soundingNotes(notes));
}

/**
 * Hands the batch's sounding changes to the instrument, in event order. The monitor itself ignores an attack on
 * a pitch it already holds and a release it never attacked, so a pedal-held voice is not cut by a note-off.
 */
export function feedMidiMonitorSoundEvents(
  feed: MidiMonitorFeed,
  events: readonly LiveMidiSoundEvent[],
  sink: Pick<MidiInputPianoMonitor, "noteOn" | "noteOff">,
): void {
  for (const event of events) {
    if (event.kind === "attack") {
      // A fresh physical attack replaces a suppressed voice at the same pitch.
      feed.suppressed.delete(event.note);
      sink.noteOn(event.note, event.velocity, event.receivedAtMs);
    } else {
      feed.suppressed.delete(event.note);
      sink.noteOff(event.note);
    }
  }
}

/**
 * A live store that carries the note state and the last batch's sound events (the app's store, or a test's).
 * The listener receives the store's `(state, previous)` pair, so a state that did not touch the sound costs nothing.
 */
export interface LiveMidiSoundStore {
  getState(): { readonly notes: LiveNoteState; readonly soundEvents: readonly LiveMidiSoundEvent[] };
  subscribe(listener: (state: { readonly notes: LiveNoteState; readonly soundEvents: readonly LiveMidiSoundEvent[] }, previous: { readonly notes: LiveNoteState; readonly soundEvents: readonly LiveMidiSoundEvent[] }) => void): () => void;
}

/**
 * V431j: keeps one monitor on the store's sound events for its lifetime. Returns the disconnect.
 * `shouldSound` is asked on every batch (mute and another screen's claim keep the instrument, they silence it).
 */
export function connectMidiMonitorSoundEvents(
  monitor: Pick<MidiInputPianoMonitor, "noteOn" | "noteOff" | "stop">,
  options: {
    readonly store: LiveMidiSoundStore;
    readonly shouldSound?: () => boolean;
  },
): () => void {
  const store = options.store;
  const shouldSound = options.shouldSound ?? (() => true);
  let feed = createMidiMonitorFeed(store.getState().notes);
  let lastEvents = store.getState().soundEvents;
  const sync = (state: { readonly notes: LiveNoteState; readonly soundEvents: readonly LiveMidiSoundEvent[] }, previous: { readonly notes: LiveNoteState; readonly soundEvents: readonly LiveMidiSoundEvent[] }) => {
    if (!shouldSound()) {
      monitor.stop();
      feed = createMidiMonitorFeed(state.notes);
      lastEvents = state.soundEvents;
      return;
    }
    if (state.soundEvents !== lastEvents) {
      lastEvents = state.soundEvents;
      feedMidiMonitorSoundEvents(feed, state.soundEvents, monitor);
      return;
    }
    // A reset with no events (a disconnect, an input change): forget what the old input held.
    if (state.notes !== previous.notes && state.notes.held.size === 0 && state.notes.sustained.size === 0) {
      monitor.stop();
      feed = createMidiMonitorFeed(state.notes);
    }
  };
  const disconnect = store.subscribe(sync);
  return disconnect;
}
