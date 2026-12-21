// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createLiveNoteState, toNoteKey, type LiveMidiSoundEvent, type LiveNoteState } from "../domain/liveMidi";

/** The live MIDI store, as a plain store (the global monitor binds to its interface). */
const live = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  let state: Record<string, unknown> = {};
  const store = {
    getState: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    setState: (patch: Record<string, unknown>) => {
      state = { ...state, ...patch };
      for (const listener of [...listeners]) listener();
    },
  };
  return { store };
});
vi.mock("../liveMidi/defaultLiveMidiStore", () => ({ defaultLiveMidiStore: live.store }));

const mute = vi.hoisted(() => ({ value: false }));
vi.mock("./midiMonitorMutePreference", () => ({
  getMidiMonitorMuted: () => mute.value,
  subscribeMidiMonitorMute: () => () => {},
  useMidiMonitorMute: () => mute.value,
}));

const tone = vi.hoisted(() => {
  const state = { running: true };
  return {
    state,
    start: vi.fn(async () => undefined),
    getContext: () => ({ state: state.running ? "running" : "suspended" }),
  };
});
vi.mock("tone", () => ({
  getContext: tone.getContext,
  start: tone.start,
  ToneAudioNode: class {}, // V432-VL3: monitorSoftClip.ts extends it at import; nothing here builds one
}));

import {
  __setGlobalMidiMonitorFactory,
  disposeGlobalMidiMonitor,
  isGlobalMidiMonitorRunning,
  setGlobalMidiNotifier,
  startGlobalMidiMonitor,
  stopGlobalMidiMonitor,
} from "./globalMidiMonitor";
import { claimMidiMonitor } from "./midiMonitorClaims";

interface FakeMonitor {
  readonly attacks: number[][];
  readonly releases: number[];
  velocity: number[];
  stops: number;
  disposed: number;
  updateNotes(notes: readonly number[]): void;
  noteOn(pitch: number, velocity: number): void;
  noteOff(pitch: number): void;
  stop(): void;
  dispose(): void;
}

const built: FakeMonitor[] = [];

function fakeMonitor(): FakeMonitor {
  const monitor: FakeMonitor = {
    attacks: [],
    releases: [],
    velocity: [],
    stops: 0,
    disposed: 0,
    updateNotes() {},
    noteOn(pitch, velocity) { monitor.attacks.push([pitch]); monitor.velocity.push(velocity); },
    noteOff(pitch) { monitor.releases.push(pitch); },
    stop() { monitor.stops += 1; },
    dispose() { monitor.disposed += 1; },
  };
  built.push(monitor);
  return monitor;
}

const flush = async () => { await Promise.resolve(); await Promise.resolve(); };

function notesWith(notes: readonly number[], sustained: readonly number[] = []): LiveNoteState {
  const state = createLiveNoteState();
  for (const note of notes) state.held.set(toNoteKey(0, note), { count: 1, velocity: 100, sinceMs: 0, lastEventMs: 0 });
  for (const note of sustained) state.sustained.add(toNoteKey(0, note));
  return state;
}

const attack = (note: number, velocity = 100): LiveMidiSoundEvent => ({ kind: "attack", note, velocity, timestampMs: 0 });
const release = (note: number): LiveMidiSoundEvent => ({ kind: "release", note, velocity: 0, timestampMs: 0 });

function connect(notes: LiveNoteState = createLiveNoteState()): void {
  live.store.setState({ active: true, status: "connected", selected: { backendId: "test-input" }, notes, soundEvents: [] });
}

/** A batch landed: the note state and the batch's sound events change together. */
function batch(notes: LiveNoteState, events: readonly LiveMidiSoundEvent[]): void {
  live.store.setState({ notes, soundEvents: events });
}

function disconnect(): void {
  live.store.setState({ active: false, status: "disconnected", selected: undefined, notes: createLiveNoteState(), soundEvents: [] });
}

beforeEach(() => {
  built.length = 0;
  mute.value = false;
  tone.state.running = true;
  tone.start.mockClear();
  disconnect();
  __setGlobalMidiMonitorFactory(async () => fakeMonitor());
  setGlobalMidiNotifier(undefined);
  stopGlobalMidiMonitor();
});

afterEach(() => {
  stopGlobalMidiMonitor();
  disposeGlobalMidiMonitor();
});

describe("the app-wide keyboard sound", () => {
  it("builds only for a connected, chosen input", async () => {
    startGlobalMidiMonitor();
    await flush();
    expect(built).toHaveLength(0);
    expect(isGlobalMidiMonitorRunning()).toBe(false);
    connect();
    startGlobalMidiMonitor();
    await flush();
    expect(built).toHaveLength(1);
    expect(isGlobalMidiMonitorRunning()).toBe(true);
  });

  it("keeps the instrument in Standby while the header switch is off", async () => {
    connect();
    mute.value = true;
    startGlobalMidiMonitor();
    await flush();
    expect(built).toHaveLength(1);
    const monitor = built[0]!;
    expect(monitor.stops).toBeGreaterThan(0);
    expect(monitor.disposed).toBe(0);
    // A key pressed while muted makes no sound and throws nothing away.
    batch(notesWith([60]), [attack(60)]);
    expect(monitor.attacks).toEqual([]);
    expect(monitor.disposed).toBe(0);
  });

  it("keeps the instrument while a screen sounds the keyboard itself, and lets go when it is done", async () => {
    connect();
    const releaseClaim = claimMidiMonitor();
    startGlobalMidiMonitor();
    await flush();
    expect(built).toHaveLength(1);
    const monitor = built[0]!;
    expect(monitor.stops).toBeGreaterThan(0);
    expect(monitor.disposed).toBe(0);
    releaseClaim();
    batch(notesWith([60]), [attack(60)]);
    expect(monitor.attacks).toEqual([[60]]);
  });

  it("sounds the attacked keys with their velocity, not the chord that arrived with the screen", async () => {
    connect(notesWith([48], [52]));
    startGlobalMidiMonitor();
    await flush();
    const monitor = built[0]!;
    // The chord that was already sounding when the monitor started is not played again.
    expect(monitor.attacks).toEqual([]);
    batch(notesWith([60, 64], [52]), [attack(60, 110), attack(64, 70)]);
    expect(monitor.attacks).toEqual([[60], [64]]);
    expect(monitor.velocity).toEqual([110, 70]);
    // The same events handed in again (same reference) do not reach the instrument twice.
    live.store.setState({});
    expect(monitor.attacks).toHaveLength(2);
    // A pedal-held note is released only when the pedal lets it go.
    batch(notesWith([]), [release(60), release(64)]);
    expect(monitor.releases).toEqual([60, 64]);
  });

  it("stands by when a screen takes the sound, and disposes when the app lets go", async () => {
    connect();
    startGlobalMidiMonitor();
    await flush();
    const monitor = built[0]!;
    batch(notesWith([60]), [attack(60)]);
    expect(monitor.attacks).toEqual([[60]]);
    const releaseClaim = claimMidiMonitor();
    expect(monitor.stops).toBeGreaterThan(0);
    expect(monitor.disposed).toBe(0);
    releaseClaim();
    disposeGlobalMidiMonitor();
    expect(monitor.disposed).toBe(1);
    expect(isGlobalMidiMonitorRunning()).toBe(false);
  });

  it("review #19: an instrument thrown away is not built again when a screen lets go of the sound later", async () => {
    connect();
    startGlobalMidiMonitor();
    await flush();
    const releaseClaim = claimMidiMonitor();
    // The app lets go first (the shell unmounts before the screen inside it gives its claim back).
    disposeGlobalMidiMonitor();
    releaseClaim();
    await flush();
    expect(built).toHaveLength(1);
    expect(isGlobalMidiMonitorRunning()).toBe(false);
  });

  it("stops when the input goes away", async () => {
    connect();
    startGlobalMidiMonitor();
    await flush();
    const monitor = built[0]!;
    disconnect();
    expect(monitor.stops).toBeGreaterThan(0);
  });

  it("cancels the pending blocked-audio notice on disposal", async () => {
    vi.useFakeTimers();
    try {
      const said: string[] = [];
      setGlobalMidiNotifier((message) => said.push(message));
      tone.state.running = false;
      connect(notesWith([60]));
      startGlobalMidiMonitor();
      await flush();
      batch(notesWith([60, 67]), [attack(67)]);
      await flush();
      disposeGlobalMidiMonitor();
      await vi.advanceTimersByTimeAsync(700);
      expect(said).toEqual([]);
    } finally { vi.useRealTimers(); }
  });

  it("tries to start the audio on the first key, and says once how to start it when the browser refuses", async () => {
    vi.useFakeTimers();
    const said: string[] = [];
    setGlobalMidiNotifier((message) => said.push(message));
    tone.state.running = false;
    connect(notesWith([60]));
    startGlobalMidiMonitor();
    await flush();
    // The chord that arrived with the screen is suppressed, so the first key is pressed now.
    batch(notesWith([60, 67]), [attack(67)]);
    await flush();
    await vi.advanceTimersByTimeAsync(700);
    expect(tone.start).toHaveBeenCalled();
    expect(said).toEqual(["音を出すには、画面を一度クリックしてください"]);
    vi.useRealTimers();
    // The next key does not say it again.
    batch(notesWith([72]), [attack(72)]);
    await flush();
    expect(said).toHaveLength(1);
  });

  it("says nothing when the audio runs", async () => {
    const said: string[] = [];
    setGlobalMidiNotifier((message) => said.push(message));
    connect(notesWith([60]));
    startGlobalMidiMonitor();
    await flush();
    batch(notesWith([60, 67]), [attack(67)]);
    await flush();
    expect(said).toEqual([]);
  });
});
