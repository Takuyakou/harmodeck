import { describe, expect, it } from "vitest";
import {
  loadMidiKeyboardVolume,
  loadMidiKeyboardVolumeAtStartup,
  saveMidiKeyboardVolume,
} from "./midiKeyboardVolume";

const APP_KEY = "loop-vault:master-volume:v1";
const MIDI_KEY = "loop-vault:midi-monitor-volume:v1";

function memoryStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    read: (key: string) => values.get(key) ?? null,
  };
}

describe("MIDI keyboard volume (V433 FIX1 §4)", () => {
  it("starts at the app's current volume when an older version has no value of its own", () => {
    const storage = memoryStorage({ [APP_KEY]: JSON.stringify({ version: 1, volume: 42 }) });
    expect(loadMidiKeyboardVolume(storage)).toBe(42);
  });

  it("freezes the inherited app value at the first startup, so the two knobs stay independent later", () => {
    const storage = memoryStorage({ [APP_KEY]: JSON.stringify({ version: 1, volume: 42 }) });
    expect(loadMidiKeyboardVolumeAtStartup(storage)).toBe(42);
    expect(storage.read(MIDI_KEY)).toBe('{"version":1,"volume":42}');
    // Moving the app's knob afterwards must not drag the keyboard's loudness with it, now or on the next launch.
    storage.setItem(APP_KEY, JSON.stringify({ version: 1, volume: 80 }));
    expect(loadMidiKeyboardVolume(storage)).toBe(42);
    expect(loadMidiKeyboardVolumeAtStartup(storage)).toBe(42);
  });

  it("uses the app's default when neither value exists", () => {
    expect(loadMidiKeyboardVolume(memoryStorage())).toBe(100);
  });

  it("persists and reloads its own value without touching the app's key", () => {
    const appValue = JSON.stringify({ version: 1, volume: 42 });
    const storage = memoryStorage({ [APP_KEY]: appValue });
    saveMidiKeyboardVolume(63, storage);
    expect(storage.read(MIDI_KEY)).toBe('{"version":1,"volume":63}');
    expect(loadMidiKeyboardVolume(storage)).toBe(63);
    expect(storage.read(APP_KEY)).toBe(appValue);
  });

  it("falls back to the app's value for corrupt or unknown-version entries", () => {
    const app = { [APP_KEY]: JSON.stringify({ version: 1, volume: 51 }) };
    expect(loadMidiKeyboardVolume(memoryStorage({ ...app, [MIDI_KEY]: "not-json" }))).toBe(51);
    expect(loadMidiKeyboardVolume(memoryStorage({ ...app, [MIDI_KEY]: JSON.stringify({ version: 2, volume: 3 }) }))).toBe(51);
    expect(loadMidiKeyboardVolume(memoryStorage({ ...app, [MIDI_KEY]: JSON.stringify({ version: 1, volume: 900 }) }))).toBe(100);
  });
});
