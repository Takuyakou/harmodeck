import { useSyncExternalStore } from "react";

/**
 * V401-01: 「MIDI 鍵盤の同期音」 — whether the app's own piano answers the notes the player plays on a MIDI keyboard.
 * It is on by default; a player who listens to an external sound source turns it off and keeps the app's
 * 正解音・お手本音・プレビュー音・メトロノーム・ベース音 as they are (`midiInputPianoMonitor` is the only reader).
 */
const STORAGE_KEY = "loop-vault:midi-monitor-muted:v1";

const listeners = new Set<(muted: boolean) => void>();

/** The last value this session held, used when the browser offers no usable preference store. */
let memory: boolean | undefined;

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function localStorageOrUndefined(): StorageLike | undefined {
  try {
    return typeof window === "undefined" ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}

export function loadMidiMonitorMuted(storage: StorageLike | undefined = localStorageOrUndefined()): boolean {
  if (!storage) return false;
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (raw === null) return false;
    const parsed = JSON.parse(raw) as { version?: unknown; muted?: unknown };
    return parsed.version === 1 && parsed.muted === true;
  } catch {
    return false;
  }
}

export function saveMidiMonitorMuted(muted: boolean, storage: StorageLike | undefined = localStorageOrUndefined()): void {
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, muted }));
  } catch {
    // A blocked preference store must not stop the practice or the monitor.
  }
}

/** The stored value, or `undefined` when this environment has no readable preference store. */
function readStored(): boolean | undefined {
  const storage = localStorageOrUndefined();
  if (!storage) return undefined;
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (raw === null) return false;
    const parsed = JSON.parse(raw) as { version?: unknown; muted?: unknown };
    return parsed.version === 1 && parsed.muted === true;
  } catch {
    return undefined;
  }
}

/** True while the app's own piano is silent for MIDI keyboard notes. */
export function getMidiMonitorMuted(): boolean {
  if (memory === undefined) memory = readStored();
  return memory ?? false;
}

export function setMidiMonitorMuted(muted: boolean): void {
  const changed = getMidiMonitorMuted() !== muted;
  memory = muted;
  saveMidiMonitorMuted(muted);
  if (changed) for (const listener of listeners) listener(muted);
}

export function toggleMidiMonitorMuted(): boolean {
  const next = !getMidiMonitorMuted();
  setMidiMonitorMuted(next);
  return next;
}

export function subscribeMidiMonitorMute(listener: (muted: boolean) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useMidiMonitorMute(): boolean {
  return useSyncExternalStore(
    (notify) => subscribeMidiMonitorMute(() => notify()),
    getMidiMonitorMuted,
    () => false,
  );
}
