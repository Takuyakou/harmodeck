import { soundingNotes, type LiveNoteState } from "../domain/liveMidi";

/**
 * V430-FIX3 §1: the one way the app turns the live MIDI note state into the notes its own piano should sound.
 *
 * It keeps three things across calls, exactly like the dojo's monitor has since P12:
 * - the keys held before the monitor started are "suppressed": entering a screen while a pedal voice or a held
 *   chord rings must not make that chord sound again;
 * - a fresh physical attack replaces a suppressed voice at the same pitch;
 * - the same chord handed in twice in a row is not handed to the instrument again.
 */
export interface MidiMonitorFeed {
  priorHeld: Map<string, number>;
  suppressed: Set<number>;
  signature: string;
}

export function createMidiMonitorFeed(notes: LiveNoteState): MidiMonitorFeed {
  return {
    priorHeld: new Map([...notes.held].map(([key, note]) => [key, note.count])),
    suppressed: new Set(soundingNotes(notes)),
    signature: "",
  };
}

/** Starts the tracking over (muting, an input change, a reset): the notes sounding now become the suppressed ones. */
export function resetMidiMonitorFeed(feed: MidiMonitorFeed, notes: LiveNoteState): void {
  feed.priorHeld = new Map([...notes.held].map(([key, note]) => [key, note.count]));
  feed.suppressed = new Set(soundingNotes(notes));
  feed.signature = "";
}

/**
 * The notes the instrument should sound now (held plus pedal, without the suppressed ones), or `undefined` when the
 * previous call already handed the same set (so a repeated store update does not re-attack anything).
 */
export function feedMidiMonitorNotes(
  feed: MidiMonitorFeed,
  notes: LiveNoteState,
): readonly number[] | undefined {
  for (const [key, note] of notes.held) {
    if (note.count > (feed.priorHeld.get(key) ?? 0)) feed.suppressed.delete(Number(key.split(":")[1]));
  }
  feed.priorHeld = new Map([...notes.held].map(([key, note]) => [key, note.count]));
  const current = soundingNotes(notes);
  for (const note of feed.suppressed) if (!current.includes(note)) feed.suppressed.delete(note);
  const sounded = [...new Set(current)].filter((note) => !feed.suppressed.has(note)).sort((a, b) => a - b);
  const next = sounded.join(",");
  if (next === feed.signature) return undefined;
  feed.signature = next;
  return sounded;
}
