// @vitest-environment jsdom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createLiveNoteState } from "../domain/liveMidi";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const live = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  let state: Record<string, unknown> = {};
  return {
    store: {
      getState: () => state,
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => { listeners.delete(listener); };
      },
      setState: (patch: Record<string, unknown>) => {
        state = { ...state, ...patch };
        for (const listener of [...listeners]) listener();
      },
    },
  };
});
vi.mock("../liveMidi/defaultLiveMidiStore", () => ({ defaultLiveMidiStore: live.store }));

const mute = vi.hoisted(() => ({ value: false }));
vi.mock("../audio/midiMonitorMutePreference", () => ({
  getMidiMonitorMuted: () => mute.value,
  subscribeMidiMonitorMute: () => () => {},
  useMidiMonitorMute: () => mute.value,
}));

vi.mock("tone", () => ({
  getContext: () => ({ state: "running" }),
  start: async () => undefined,
}));

import { useGlobalMidiMonitor } from "./useGlobalMidiMonitor";
import { __setGlobalMidiMonitorFactory, isGlobalMidiMonitorRunning, stopGlobalMidiMonitor } from "../audio/globalMidiMonitor";
import { claimMidiMonitor } from "../audio/midiMonitorClaims";
import { startDojoPianoInput } from "../views/chord-dojo/midiInput";

interface FakeMonitor { disposed: number; stops: number; updateNotes(): void; stop(): void; dispose(): void }

const built: FakeMonitor[] = [];
const fakeMonitor = (): FakeMonitor => {
  const monitor: FakeMonitor = { disposed: 0, stops: 0, updateNotes() {}, stop() { monitor.stops += 1; }, dispose() { monitor.disposed += 1; } };
  built.push(monitor);
  return monitor;
};

let container: HTMLDivElement;
let root: Root;

function Sound(): null {
  useGlobalMidiMonitor();
  return null;
}

const render = () => act(() => root.render(<Sound />));
const flush = async () => { await act(async () => { await Promise.resolve(); await Promise.resolve(); }); };

const connect = () => live.store.setState({
  active: true, status: "connected", selected: { backendId: "test-input" }, notes: createLiveNoteState(),
});
const disconnect = () => live.store.setState({ active: false, status: "disconnected", selected: undefined });

beforeEach(() => {
  built.length = 0;
  mute.value = false;
  disconnect();
  (window as typeof window & { __dojoMonitorCount?: number }).__dojoMonitorCount = 0;
  __setGlobalMidiMonitorFactory(async () => fakeMonitor());
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  stopGlobalMidiMonitor();
});

describe("the keyboard sound follows the screen", () => {
  it("builds when an input is connected, and lets go when it is not", async () => {
    connect();
    render();
    await flush();
    expect(built).toHaveLength(1);
    expect(isGlobalMidiMonitorRunning()).toBe(true);
    act(() => disconnect());
    await flush();
    expect(built[0]!.disposed).toBe(1);
    expect(isGlobalMidiMonitorRunning()).toBe(false);
  });

  it("steps aside for a screen that sounds the keyboard itself, and comes back after it", async () => {
    connect();
    render();
    await flush();
    expect(isGlobalMidiMonitorRunning()).toBe(true);
    let release: () => void = () => {};
    act(() => { release = claimMidiMonitor(); });
    await flush();
    expect(isGlobalMidiMonitorRunning()).toBe(false);
    expect(built[0]!.disposed).toBe(1);
    act(() => release());
    await flush();
    expect(isGlobalMidiMonitorRunning()).toBe(true);
    expect(built).toHaveLength(2);
  });

  it("never sounds the app-wide monitor and the dojo's monitor at the same time", async () => {
    connect();
    render();
    await flush();
    expect(isGlobalMidiMonitorRunning()).toBe(true);
    const close = startDojoPianoInput(() => undefined, live.store as never, async () => fakeMonitor());
    await flush();
    expect(isGlobalMidiMonitorRunning()).toBe(false);
    expect((window as typeof window & { __dojoMonitorCount?: number }).__dojoMonitorCount).toBe(1);
    expect(built.filter((monitor) => monitor.disposed === 0)).toHaveLength(1);
    close();
    await flush();
    expect((window as typeof window & { __dojoMonitorCount?: number }).__dojoMonitorCount).toBe(0);
    expect(isGlobalMidiMonitorRunning()).toBe(true);
  });

  it("keeps the dojo's sound when the input is only chosen for the dojo", async () => {
    connect();
    const close = startDojoPianoInput(() => undefined, live.store as never, async () => fakeMonitor());
    await flush();
    render();
    await flush();
    expect(isGlobalMidiMonitorRunning()).toBe(false);
    expect((window as typeof window & { __dojoMonitorCount?: number }).__dojoMonitorCount).toBe(1);
    close();
  });
});
