import { useSyncExternalStore } from "react";

/**
 * V433 FIX1 §4: the two header icons are the two mute buttons. Each bus remembers its own mute; the volume itself is
 * kept in its own preference and is never changed by a mute (the knob's value stays where it was).
 *
 * The app mute is a new key. The MIDI keyboard mute moves to a new key and takes the old
 * `loop-vault:midi-monitor-muted:v1` value over (so an existing player's switch is not reset); the old key is kept in
 * step for the callers that still read it.
 */
export const APP_MUTE_STORAGE_KEY = "loop-vault:app-muted:v1";
export const MIDI_KEYBOARD_MUTE_STORAGE_KEY = "loop-vault:midi-monitor-muted:v2";
export const LEGACY_MIDI_MONITOR_MUTE_STORAGE_KEY = "loop-vault:midi-monitor-muted:v1";

export interface MuteStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

interface MuteChannel {
  readonly key: string;
  readonly legacyKey?: string;
  /** The last value this session held, used when the browser offers no usable preference store. */
  memory?: boolean;
  readonly listeners: Set<(muted: boolean) => void>;
}

const appChannel: MuteChannel = {
  key: APP_MUTE_STORAGE_KEY,
  listeners: new Set(),
};
const midiKeyboardChannel: MuteChannel = {
  key: MIDI_KEYBOARD_MUTE_STORAGE_KEY,
  legacyKey: LEGACY_MIDI_MONITOR_MUTE_STORAGE_KEY,
  listeners: new Set(),
};

function localStorageOrUndefined(): MuteStorageLike | undefined {
  try {
    return typeof window === "undefined" ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}

/** A stored mute, `undefined` when the key is missing, and `false` when it is there but unreadable (the default). */
function parseStoredMuted(raw: string | null): boolean | undefined {
  if (raw === null) return undefined;
  try {
    const parsed = JSON.parse(raw) as { version?: unknown; muted?: unknown };
    return parsed.version === 1 && parsed.muted === true;
  } catch {
    return false;
  }
}

function readFromStorage(channel: MuteChannel, storage: MuteStorageLike | undefined): boolean | undefined {
  if (!storage) return undefined;
  const current = parseStoredMuted(storage.getItem(channel.key));
  if (current !== undefined) return current;
  if (!channel.legacyKey) return false;
  // No value under the new key yet: carry the old mute over rather than switching the keyboard back on.
  return parseStoredMuted(storage.getItem(channel.legacyKey)) ?? false;
}

function getMuted(channel: MuteChannel): boolean {
  if (channel.memory === undefined) channel.memory = readFromStorage(channel, localStorageOrUndefined()) ?? false;
  return channel.memory;
}

function writeMuted(storage: MuteStorageLike, key: string, muted: boolean): void {
  try {
    storage.setItem(key, JSON.stringify({ version: 1, muted }));
  } catch {
    // A blocked preference store must not stop the practice or the keyboard.
  }
}

function setMuted(channel: MuteChannel, muted: boolean): void {
  const changed = getMuted(channel) !== muted;
  channel.memory = muted;
  const storage = localStorageOrUndefined();
  if (storage) {
    writeMuted(storage, channel.key, muted);
    if (channel.legacyKey) writeMuted(storage, channel.legacyKey, muted);
  }
  if (changed) for (const listener of [...channel.listeners]) listener(muted);
}

function subscribe(channel: MuteChannel, listener: (muted: boolean) => void): () => void {
  channel.listeners.add(listener);
  return () => {
    channel.listeners.delete(listener);
  };
}

/** The stored app mute, or `false` when this environment has no readable preference store. */
export function loadAppMuted(storage: MuteStorageLike | undefined = localStorageOrUndefined()): boolean {
  return readFromStorage(appChannel, storage) ?? false;
}

/** Writes the app mute without waking this session's listeners (the legacy preference's `save` shape). */
export function saveAppMuted(muted: boolean, storage: MuteStorageLike | undefined = localStorageOrUndefined()): void {
  if (storage) writeMuted(storage, appChannel.key, muted);
}

/** True while the app's own sounds are silent. */
export function getAppMuted(): boolean {
  return getMuted(appChannel);
}

export function setAppMuted(muted: boolean): void {
  setMuted(appChannel, muted);
}

export function toggleAppMuted(): boolean {
  const next = !getAppMuted();
  setAppMuted(next);
  return next;
}

export function subscribeAppMute(listener: (muted: boolean) => void): () => void {
  return subscribe(appChannel, listener);
}

/** True while the app's own piano for MIDI keyboard notes is silent. */
export function getMidiKeyboardMuted(): boolean {
  return getMuted(midiKeyboardChannel);
}

export function setMidiKeyboardMuted(muted: boolean): void {
  setMuted(midiKeyboardChannel, muted);
}

export function toggleMidiKeyboardMuted(): boolean {
  const next = !getMidiKeyboardMuted();
  setMidiKeyboardMuted(next);
  return next;
}

export function subscribeMidiKeyboardMute(listener: (muted: boolean) => void): () => void {
  return subscribe(midiKeyboardChannel, listener);
}

/** The stored MIDI keyboard mute (the old key's value when the new one is not written yet). */
export function loadMidiKeyboardMuted(
  storage: MuteStorageLike | undefined = localStorageOrUndefined(),
): boolean {
  return readFromStorage(midiKeyboardChannel, storage) ?? false;
}

export function saveMidiKeyboardMuted(
  muted: boolean,
  storage: MuteStorageLike | undefined = localStorageOrUndefined(),
): void {
  if (!storage) return;
  writeMuted(storage, midiKeyboardChannel.key, muted);
  if (midiKeyboardChannel.legacyKey) writeMuted(storage, midiKeyboardChannel.legacyKey, muted);
}

export function useAppMuted(): boolean {
  return useSyncExternalStore(subscribeAppMute, getAppMuted, () => false);
}

export function useMidiKeyboardMute(): boolean {
  return useSyncExternalStore(subscribeMidiKeyboardMute, getMidiKeyboardMuted, () => false);
}
