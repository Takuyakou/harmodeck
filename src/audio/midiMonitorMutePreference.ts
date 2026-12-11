import {
  getMidiKeyboardMuted,
  loadMidiKeyboardMuted,
  saveMidiKeyboardMuted,
  setMidiKeyboardMuted,
  subscribeMidiKeyboardMute,
  toggleMidiKeyboardMuted,
  useMidiKeyboardMute,
  type MuteStorageLike,
} from "./audioMutePreference";

/**
 * V401-01: 「MIDI 鍵盤の同期音」 — whether the app's own piano answers the notes the player plays on a MIDI keyboard.
 * It is on by default; a player who listens to an external sound source turns it off and keeps the app's
 * 正解音・お手本音・プレビュー音・メトロノーム・ベース音 as they are (`midiInputPianoMonitor` is the only reader).
 *
 * V433 FIX1 §4: the value now lives in `loop-vault:midi-monitor-muted:v2` (carried over from the v1 key, which is
 * still kept in step). The names and behaviour of this module stay the same, so every caller keeps working.
 */

export function loadMidiMonitorMuted(storage?: MuteStorageLike): boolean {
  return loadMidiKeyboardMuted(storage);
}

export function saveMidiMonitorMuted(muted: boolean, storage?: MuteStorageLike): void {
  saveMidiKeyboardMuted(muted, storage);
}

export {
  getMidiKeyboardMuted as getMidiMonitorMuted,
  setMidiKeyboardMuted as setMidiMonitorMuted,
  subscribeMidiKeyboardMute as subscribeMidiMonitorMute,
  toggleMidiKeyboardMuted as toggleMidiMonitorMuted,
  useMidiKeyboardMute as useMidiMonitorMute,
};
