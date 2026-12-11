import { loadMasterVolume, normalizeMasterVolume } from "./masterVolume";

/**
 * V433 FIX1 §4: 「MIDI 鍵盤の音」 — the volume of the app's own piano for notes played on a MIDI keyboard.
 *
 * This is a new preference (`loop-vault:midi-monitor-volume:v1`). It has never had a value of its own, so a missing
 * or corrupt entry falls back to the app's current volume: an update must not make the keyboard louder or quieter
 * than it was before the two knobs were split.
 */
const storageKey = "loop-vault:midi-monitor-volume:v1";

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function loadMidiKeyboardVolume(
  storage: StorageLike = window.localStorage,
): number {
  try {
    const raw = storage.getItem(storageKey);
    if (!raw) return loadMasterVolume(storage);
    const parsed = JSON.parse(raw) as { version?: unknown; volume?: unknown };
    return parsed.version === 1
      ? normalizeMasterVolume(parsed.volume)
      : loadMasterVolume(storage);
  } catch {
    return loadMasterVolume(storage);
  }
}

export function saveMidiKeyboardVolume(
  volume: number,
  storage: StorageLike = window.localStorage,
): void {
  try {
    storage.setItem(storageKey, JSON.stringify({
      version: 1,
      volume: normalizeMasterVolume(volume),
    }));
  } catch {
    // Audio remains usable when local preferences cannot be persisted.
  }
}

/**
 * The value the header starts with. When the preference has no value yet (an older version), the app's current
 * volume becomes the keyboard's own value and is written down, so moving the app's knob afterwards never drags the
 * keyboard's loudness with it — across restarts either. After that the two knobs are independent.
 */
export function loadMidiKeyboardVolumeAtStartup(
  storage: StorageLike = window.localStorage,
): number {
  const volume = loadMidiKeyboardVolume(storage);
  saveMidiKeyboardVolume(volume, storage);
  return volume;
}
