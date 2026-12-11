import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  APP_MUTE_STORAGE_KEY,
  LEGACY_MIDI_MONITOR_MUTE_STORAGE_KEY,
  MIDI_KEYBOARD_MUTE_STORAGE_KEY,
  loadAppMuted,
  loadMidiKeyboardMuted,
  saveAppMuted,
  saveMidiKeyboardMuted,
  setAppMuted,
  setMidiKeyboardMuted,
  subscribeAppMute,
  subscribeMidiKeyboardMute,
} from "./audioMutePreference";

const APP_VOLUME_KEY = "loop-vault:master-volume:v1";
const MIDI_VOLUME_KEY = "loop-vault:midi-monitor-volume:v1";

function memoryStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    read: (key: string) => values.get(key) ?? null,
  };
}

const muted = (value: boolean) => JSON.stringify({ version: 1, muted: value });

beforeEach(() => {
  setAppMuted(false);
  setMidiKeyboardMuted(false);
});

describe("the two header mutes (V433 FIX1 §4)", () => {
  it("defaults both to unmuted and reads back what was saved", () => {
    const storage = memoryStorage();
    expect(loadAppMuted(storage)).toBe(false);
    expect(loadMidiKeyboardMuted(storage)).toBe(false);
    saveAppMuted(true, storage);
    saveMidiKeyboardMuted(true, storage);
    expect(loadAppMuted(storage)).toBe(true);
    expect(loadMidiKeyboardMuted(storage)).toBe(true);
    expect(storage.read(APP_MUTE_STORAGE_KEY)).toBe(muted(true));
    expect(storage.read(MIDI_KEYBOARD_MUTE_STORAGE_KEY)).toBe(muted(true));
  });

  it("treats an unreadable stored mute as the default (unmuted)", () => {
    expect(loadAppMuted(memoryStorage({ [APP_MUTE_STORAGE_KEY]: "not-json" }))).toBe(false);
    expect(loadMidiKeyboardMuted(memoryStorage({ [MIDI_KEYBOARD_MUTE_STORAGE_KEY]: "{oops" }))).toBe(false);
  });

  it("carries the old MIDI monitor mute value over to the new key", () => {
    expect(loadMidiKeyboardMuted(memoryStorage({ [LEGACY_MIDI_MONITOR_MUTE_STORAGE_KEY]: muted(true) }))).toBe(true);
    // Once the new key exists, it is the one that counts.
    expect(loadMidiKeyboardMuted(memoryStorage({
      [LEGACY_MIDI_MONITOR_MUTE_STORAGE_KEY]: muted(true),
      [MIDI_KEYBOARD_MUTE_STORAGE_KEY]: muted(false),
    }))).toBe(false);
  });

  it("keeps the old MIDI mute key in step so older readers still see the switch", () => {
    const storage = memoryStorage();
    saveMidiKeyboardMuted(true, storage);
    expect(storage.read(MIDI_KEYBOARD_MUTE_STORAGE_KEY)).toBe(muted(true));
    expect(storage.read(LEGACY_MIDI_MONITOR_MUTE_STORAGE_KEY)).toBe(muted(true));
    saveMidiKeyboardMuted(false, storage);
    expect(storage.read(LEGACY_MIDI_MONITOR_MUTE_STORAGE_KEY)).toBe(muted(false));
  });

  it("never changes either stored volume when a mute is toggled (the knob's value stays)", () => {
    const storage = memoryStorage({
      [APP_VOLUME_KEY]: JSON.stringify({ version: 1, volume: 73 }),
      [MIDI_VOLUME_KEY]: JSON.stringify({ version: 1, volume: 58 }),
    });
    saveAppMuted(true, storage);
    saveMidiKeyboardMuted(true, storage);
    saveAppMuted(false, storage);
    saveMidiKeyboardMuted(false, storage);
    expect(storage.read(APP_VOLUME_KEY)).toBe('{"version":1,"volume":73}');
    expect(storage.read(MIDI_VOLUME_KEY)).toBe('{"version":1,"volume":58}');
  });

  it("notifies subscribers once per real change, for each bus separately", () => {
    const app = vi.fn();
    const midi = vi.fn();
    const offApp = subscribeAppMute(app);
    const offMidi = subscribeMidiKeyboardMute(midi);
    setAppMuted(true);
    setAppMuted(true);
    setMidiKeyboardMuted(true);
    expect(app).toHaveBeenCalledTimes(1);
    expect(app).toHaveBeenCalledWith(true);
    expect(midi).toHaveBeenCalledTimes(1);
    expect(midi).toHaveBeenCalledWith(true);
    offApp();
    offMidi();
    setAppMuted(false);
    setMidiKeyboardMuted(false);
    expect(app).toHaveBeenCalledTimes(1);
    expect(midi).toHaveBeenCalledTimes(1);
  });
});
