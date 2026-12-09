import type { ChordSymbol } from "../types";

export interface HeldNoteState {
  count: number;
  velocity: number;
  sinceMs: number;
  lastEventMs: number;
}

export interface LiveNoteState {
  held: Map<string, HeldNoteState>;
  sustained: Set<string>;
  pedalByChannel: Map<number, boolean>;
}

export interface LiveMidiDomainEvent {
  timestampMs: number;
  status: number;
  channel: number;
  data1: number;
  data2: number;
}

/**
 * V431j: one sounding change inside a batch, in event order. The store folds a batch into the note state once
 * for the UI, and hands these to the keyboard instruments so a note pressed and released inside one batch still
 * sounds (a plain note-state difference would miss it).
 */
export interface LiveMidiSoundEvent {
  readonly kind: "attack" | "release";
  /** The MIDI pitch. */
  readonly note: number;
  /** MIDI velocity 1..127 for an attack; 0 for a release. */
  readonly velocity: number;
  readonly timestampMs: number;
  readonly receivedAtMs?: number;
}

export interface LiveChordAlternative {
  chord: ChordSymbol;
  score: number;
}

export type LiveChordDetectionKind = "empty" | "notes" | "chord";

export interface LiveChordDetection {
  kind: LiveChordDetectionKind;
  chord?: ChordSymbol;
  alternatives: LiveChordAlternative[];
  label: string;
  notes: number[];
  noteNames: string[];
  bass?: number;
  topScore?: number;
  scoreMargin?: number;
}

export interface LiveChordStabilizerState {
  confirmed: LiveChordDetection;
  provisional?: LiveChordDetection;
  pending?: LiveChordDetection;
  pendingSinceMs?: number;
  nextDeadlineMs?: number;
}

export interface LiveChordHistoryEntry {
  id: string;
  chord: ChordSymbol;
  label: string;
  bass?: string;
  notes: number[];
  startedAtMs: number;
  committedAtMs: number;
}

export interface LiveChordHistoryState {
  entries: LiveChordHistoryEntry[];
  candidateKey?: string;
  candidateSinceMs?: number;
  committedCandidateKey?: string;
}
