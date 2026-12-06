// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createLiveNoteState, toNoteKey, type LiveNoteState } from "../domain/liveMidi";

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
vi.mock("tone", () => ({ getContext: tone.getContext, start: tone.start }));

import {
  __setGlobalMidiMonitorFactory,
  isGlobalMidiMonitorRunning,
  setGlobalMidiNotifier,
  startGlobalMidiMonitor,
  stopGlobalMidiMonitor,
} from "./globalMidiMonitor";
import { claimMidiMonitor } from "./midiMonitorClaims";

interface FakeMonitor {
  readonly notes: number[][];
  stops: number;
  disposed: number;
  updateNotes(notes: readonly number[]): void;
  stop(): void;
  dispose(): void;
}

const built: FakeMonitor[] = [];

function fakeMonitor(): FakeMonitor {
  const monitor: FakeMonitor = {
    notes: [],
    stops: 0,
    disposed: 0,
    updateNotes(notes) { monitor.notes.push([...notes]); },
    stop() { monitor.stops += 1; },
    dispose() { monitor.disposed += 1; },
  };
  built.push(monitor);
  return monitor;
}

const flush = async () => { await Promise.resolve(); await Promise.resolve(); };

function notesWith(notes: readonly number[], sustained: readonly number[] = []): LiveNoteState {
  const state = createLiveNoteState();
  for (const note of notes) state.held.set(toNoteKey(0, note), { count: 1, velocity: 0.8, sinceMs: 0, lastEventMs: 0 });
  for (const note of sustained) state.sustained.add(toNoteKey(0, note));
  return state;
}

function connect(notes: LiveNoteState = createLiveNoteState()): void {
  live.store.setState({ active: true, status: "connected", selected: { backendId: "test-input" }, notes });
}

function disconnect(): void {
  live.store.setState({ active: false, status: "disconnected", selected: undefined });
}

beforeEach(() => {
  built.length = 0;
  mute.value = false;
  tone.state.running = true;
  tone.start.mockClear();
  disconnect();
  live.store.setState({ notes: createLiveNoteState() });
  __setGlobalMidiMonitorFactory(async () => fakeMonitor());
  setGlobalMidiNotifier(undefined);
  stopGlobalMidiMonitor();
});

afterEach(() => {
  stopGlobalMidiMonitor();
});

describe("the app-wide keyboard sound", () => {
  it("stays quiet unless the input is connected and chosen", async () => {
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

  it("stays quiet while the header switch is off", async () => {
    connect();
    mute.value = true;
    startGlobalMidiMonitor();
    await flush();
    expect(built).toHaveLength(0);
  });

  it("stays quiet while a screen sounds the keyboard itself, and lets go when it is done", async () => {
    connect();
    const release = claimMidiMonitor();
    startGlobalMidiMonitor();
    await flush();
    expect(built).toHaveLength(0);
    release();
    startGlobalMidiMonitor();
    await flush();
    expect(built).toHaveLength(1);
  });

  it("sounds the held keys (and the pedal's) once each, not the chord that arrived with the screen", async () => {
    connect(notesWith([48], [52]));
    startGlobalMidiMonitor();
    await flush();
    const monitor = built[0]!;
    // The chord that was already sounding when the monitor started is not played again.
    expect(monitor.notes).toEqual([]);
    live.store.setState({ notes: notesWith([60, 64], [52]) });
    expect(monitor.notes[monitor.notes.length - 1]).toEqual([60, 64]);
    // The same set twice in a row does not reach the instrument again.
    const calls = monitor.notes.length;
    live.store.setState({ notes: notesWith([60, 64], [52]) });
    expect(monitor.notes.length).toBe(calls);
  });

  it("stops at once when a screen takes the sound, and disposes when the app lets go", async () => {
    connect();
    startGlobalMidiMonitor();
    await flush();
    const monitor = built[0]!;
    live.store.setState({ notes: notesWith([60]) });
    expect(monitor.notes[monitor.notes.length - 1]).toEqual([60]);
    const release = claimMidiMonitor();
    expect(monitor.stops).toBeGreaterThan(0);
    release();
    stopGlobalMidiMonitor();
    expect(monitor.disposed).toBe(1);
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

  it("tries to start the audio on the first key, and says once how to start it when the browser refuses", async () => {
    vi.useFakeTimers();
    const said: string[] = [];
    setGlobalMidiNotifier((message) => said.push(message));
    tone.state.running = false;
    connect(notesWith([60]));
    startGlobalMidiMonitor();
    await flush();
    // The chord that arrived with the screen is suppressed, so the first key is pressed now.
    live.store.setState({ notes: notesWith([60, 67]) });
    await flush();
    await vi.advanceTimersByTimeAsync(700);
    expect(tone.start).toHaveBeenCalled();
    expect(said).toEqual(["音を出すには、画面を一度クリックしてください"]);
    vi.useRealTimers();
    // The next key does not say it again.
    live.store.setState({ notes: notesWith([72]) });
    await flush();
    expect(said).toHaveLength(1);
  });

  it("says nothing when the audio runs", async () => {
    const said: string[] = [];
    setGlobalMidiNotifier((message) => said.push(message));
    connect(notesWith([60]));
    startGlobalMidiMonitor();
    await flush();
    live.store.setState({ notes: notesWith([60, 67]) });
    await flush();
    expect(said).toEqual([]);
  });
});
