import { createLiveNoteState, parseNoteKey, toNoteKey } from "./noteState";
import type { LiveMidiDomainEvent, LiveNoteState } from "./types";

const NOTE_OFF = 0x80;
const NOTE_ON = 0x90;
const CONTROL_CHANGE = 0xb0;
const SUSTAIN_CONTROLLER = 64;
const ALL_SOUND_OFF = 120;
const ALL_NOTES_OFF = 123;

export function reduceLiveNoteState(
  state: LiveNoteState,
  event: LiveMidiDomainEvent,
): LiveNoteState {
  const next = cloneState(state);
  const status = event.status & 0xf0;
  if (status === NOTE_ON && event.data2 > 0) {
    noteOn(next, event.channel, event.data1, event.data2, event.timestampMs);
  } else if (status === NOTE_OFF || (status === NOTE_ON && event.data2 === 0)) {
    noteOff(next, event.channel, event.data1, event.timestampMs);
  } else if (status === CONTROL_CHANGE && event.data1 === SUSTAIN_CONTROLLER) {
    sustain(next, event.channel, event.data2 >= 64);
  } else if (status === CONTROL_CHANGE && (event.data1 === ALL_SOUND_OFF || event.data1 === ALL_NOTES_OFF)) {
    // V434-R1 M-05: the channel's panic messages release everything, including notes held by the pedal.
    releaseAll(next, event.channel);
  }
  return next;
}

export function clearLiveNoteState(): LiveNoteState {
  return createLiveNoteState();
}

function noteOn(
  state: LiveNoteState,
  channel: number,
  note: number,
  velocity: number,
  timestampMs: number,
) {
  const key = toNoteKey(channel, note);
  const previous = state.held.get(key);
  state.sustained.delete(key);
  // V434-R1 M-05: a repeated Note On is the same key pressed again, not a second voice; one Note Off releases it.
  state.held.set(key, {
    count: 1,
    velocity,
    sinceMs: previous?.sinceMs ?? timestampMs,
    lastEventMs: timestampMs,
  });
}

function noteOff(state: LiveNoteState, channel: number, note: number, _timestampMs: number) {
  const key = toNoteKey(channel, note);
  const previous = state.held.get(key);
  if (!previous) return;
  state.held.delete(key);
  if (state.pedalByChannel.get(channel)) state.sustained.add(key);
}

function releaseAll(state: LiveNoteState, channel: number) {
  for (const key of [...state.held.keys()]) {
    if (parseNoteKey(key).channel === channel) state.held.delete(key);
  }
  for (const key of [...state.sustained]) {
    if (parseNoteKey(key).channel === channel) state.sustained.delete(key);
  }
}

function sustain(state: LiveNoteState, channel: number, enabled: boolean) {
  state.pedalByChannel.set(channel, enabled);
  if (enabled) return;
  for (const key of state.sustained) {
    if (parseNoteKey(key).channel === channel) state.sustained.delete(key);
  }
}

function cloneState(state: LiveNoteState): LiveNoteState {
  return {
    held: new Map([...state.held].map(([key, value]) => [key, { ...value }])),
    sustained: new Set(state.sustained),
    pedalByChannel: new Map(state.pedalByChannel),
  };
}
