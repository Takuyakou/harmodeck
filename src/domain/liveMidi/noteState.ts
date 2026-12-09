import { normalizePc } from "../chords";
import type { LiveNoteState } from "./types";

export function createLiveNoteState(): LiveNoteState {
  return { held: new Map(), sustained: new Set(), pedalByChannel: new Map() };
}

export function toNoteKey(channel: number, note: number): string {
  return `${channel}:${note}`;
}

export function parseNoteKey(key: string): { channel: number; note: number } {
  const [channel, note] = key.split(":").map(Number);
  return { channel, note };
}

export function soundingNotes(state: LiveNoteState): number[] {
  return [...new Set([...state.held.keys(), ...state.sustained].map((key) => parseNoteKey(key).note))]
    .sort((left, right) => left - right);
}

export function soundingPitchClasses(state: LiveNoteState): number[] {
  return [...new Set(soundingNotes(state).map(normalizePc))].sort((left, right) => left - right);
}

export function heldNotes(state: LiveNoteState): number[] {
  return [...state.held.keys()].map((key) => parseNoteKey(key).note).sort((left, right) => left - right);
}

export function sustainedNotes(state: LiveNoteState): number[] {
  return [...state.sustained].map((key) => parseNoteKey(key).note).sort((left, right) => left - right);
}

/** V431j: did a batch leave the note state exactly as it was? (The store then keeps the same object.) */
export function sameLiveNoteState(left: LiveNoteState, right: LiveNoteState): boolean {
  if (left === right) return true;
  if (left.held.size !== right.held.size || left.sustained.size !== right.sustained.size
    || left.pedalByChannel.size !== right.pedalByChannel.size) return false;
  for (const [key, note] of left.held) {
    const other = right.held.get(key);
    if (!other || other.count !== note.count || other.velocity !== note.velocity
      || other.sinceMs !== note.sinceMs || other.lastEventMs !== note.lastEventMs) return false;
  }
  for (const key of left.sustained) if (!right.sustained.has(key)) return false;
  for (const [channel, on] of left.pedalByChannel) if (right.pedalByChannel.get(channel) !== on) return false;
  return true;
}
