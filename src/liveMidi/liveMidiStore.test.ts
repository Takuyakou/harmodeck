import { describe, expect, it, vi } from "vitest";
import { makeChordSymbol } from "../domain/chords";
import { createLiveNoteState } from "../domain/liveMidi";
import type { LiveMidiServiceSnapshot } from "./liveMidiService";
import { createLiveMidiStore, type LiveMidiServicePort } from "./liveMidiStore";
import type { LiveMidiDevice, RawLiveMidiEventBatch } from "./types";

const device: LiveMidiDevice = { backendId: "one", name: "Keyboard", index: 0 };

function service() {
  let snapshotHandler: ((snapshot: LiveMidiServiceSnapshot) => void) | undefined;
  let batchHandler: ((batch: RawLiveMidiEventBatch) => void) | undefined;
  const value: LiveMidiServicePort = {
    getSnapshot: () => ({ devices: [device], status: "idle" }),
    subscribe: (handler) => { snapshotHandler = handler; return () => undefined; },
    subscribeBatches: (handler) => { batchHandler = handler; return () => undefined; },
    refreshDevices: vi.fn(async () => [device]),
    start: vi.fn(async (selected) => {
      snapshotHandler?.({ devices: [device], selected, status: "connected", connectionId: "new" });
      return true;
    }),
    stop: vi.fn(async () => undefined),
  };
  return {
    value,
    snapshot: (changes: Partial<LiveMidiServiceSnapshot>) => snapshotHandler?.({ devices: [device], status: "idle", ...changes }),
    batch: (
      events: RawLiveMidiEventBatch["events"],
      timing: Pick<RawLiveMidiEventBatch, "emittedAtMs" | "frontendReceivedAtMs"> = {},
      connectionId = "new",
    ) => batchHandler?.({ connectionId, ...timing, events }),
  };
}

describe("Live MIDI store", () => {
  it("auto-connects only a safely resolved preferred device and keeps preferences outside Vault", async () => {
    const mock = service();
    const saved = vi.fn();
    const store = createLiveMidiStore({
      service: mock.value,
      loadPreferences: () => ({ preferredInput: { backendId: "one", name: "Keyboard", previousIndex: 0 }, showHistory: true }),
      savePreferences: saved,
      setInterval: (() => 1) as never,
      clearInterval: vi.fn(),
    });
    await store.getState().activate();
    expect(mock.value.start).toHaveBeenCalledWith(device);
    expect(saved).toHaveBeenCalled();
    expect(JSON.stringify(store.getState().preferences)).not.toContain("fileVersion");
  });

  it("feeds batches into the domain and clears notes on deactivate", async () => {
    const mock = service();
    const store = createLiveMidiStore({
      service: mock.value,
      loadPreferences: () => ({}),
      savePreferences: vi.fn(),
      setInterval: (() => 1) as never,
      clearInterval: vi.fn(),
    });
    await store.getState().activate();
    await store.getState().selectDevice("one");
    mock.batch([
      { timestampMs: 0, status: 0x90, channel: 0, data1: 60, data2: 100 },
      { timestampMs: 10, status: 0x90, channel: 0, data1: 64, data2: 100 },
      { timestampMs: 20, status: 0x90, channel: 0, data1: 67, data2: 100 },
      { timestampMs: 140, status: 0xb0, channel: 0, data1: 1, data2: 0 },
    ]);
    expect(store.getState().confirmedChord.label).toBe("C");
    await store.getState().deactivate();
    expect(store.getState().notes.held.size).toBe(0);
    expect(mock.value.stop).toHaveBeenCalled();
  });

  it("updates notes immediately and uses one-shot deadlines for provisional and confirmed chords", async () => {
    const mock = service();
    let monotonicMs = 0;
    let epochMs = 1_002;
    let scheduled: { callback: () => void; delayMs: number } | undefined;
    const store = createLiveMidiStore({
      service: mock.value,
      now: () => monotonicMs,
      epochNow: () => epochMs,
      loadPreferences: () => ({}),
      savePreferences: vi.fn(),
      setInterval: (() => 1) as never,
      clearInterval: vi.fn(),
      setTimeout: ((callback: () => void, delayMs: number) => {
        scheduled = { callback, delayMs };
        return 2;
      }) as never,
      clearTimeout: vi.fn(),
    });
    await store.getState().activate();
    await store.getState().selectDevice("one");

    mock.batch([
      { timestampMs: 0, receivedAtMs: 1_000, status: 0x90, channel: 0, data1: 60, data2: 100 },
      { timestampMs: 0, receivedAtMs: 1_000, status: 0x90, channel: 0, data1: 64, data2: 100 },
      { timestampMs: 0, receivedAtMs: 1_000, status: 0x90, channel: 0, data1: 67, data2: 100 },
    ], { emittedAtMs: 1_001, frontendReceivedAtMs: 1_002 });

    expect(store.getState().instant).toMatchObject({ label: "C", bass: 60 });
    expect(store.getState().provisionalChord).toBeUndefined();
    expect(store.getState().confirmedChord.kind).toBe("empty");
    expect(scheduled?.delayMs).toBe(40);

    monotonicMs = 40;
    epochMs = 1_040;
    scheduled?.callback();
    expect(store.getState().provisionalChord?.label).toBe("C");
    expect(store.getState().confirmedChord.kind).toBe("empty");
    expect(scheduled?.delayMs).toBe(10);

    monotonicMs = 50;
    epochMs = 1_050;
    scheduled?.callback();
    expect(store.getState().provisionalChord).toBeUndefined();
    expect(store.getState().confirmedChord.label).toBe("C");
    expect(store.getState().latency).toMatchObject({
      rustBatchEmitted: { p50Ms: 1, p90Ms: 1 },
      frontendBatchReceived: { p50Ms: 2, p90Ms: 2 },
      noteStateUpdated: { p50Ms: 2, p90Ms: 2 },
      provisionalCandidateGenerated: { p50Ms: 2, p90Ms: 2 },
      provisionalChordDisplayed: { p50Ms: 40, p90Ms: 40 },
      confirmedChordDisplayed: { p50Ms: 50, p90Ms: 50 },
    });
    expect(scheduled?.delayMs).toBe(400);

    monotonicMs = 450;
    epochMs = 1_450;
    scheduled?.callback();
    expect(store.getState().history.map((entry) => entry.label)).toEqual(["C"]);
  });

  it("folds a chord batch into one notes write and hands the sounds in event order", async () => {
    const mock = service();
    const store = createLiveMidiStore({
      service: mock.value, loadPreferences: () => ({}), savePreferences: vi.fn(),
      setInterval: (() => 1) as never, clearInterval: vi.fn(),
    });
    await store.getState().activate();
    await store.getState().selectDevice("one");
    let notesWrites = 0;
    const unsubscribe = store.subscribe((state, previous) => {
      if (state.notes !== previous.notes) notesWrites += 1;
    });
    mock.batch([
      { timestampMs: 0, status: 0x90, channel: 0, data1: 60, data2: 100 },
      { timestampMs: 0, status: 0x90, channel: 0, data1: 64, data2: 90 },
      { timestampMs: 0, status: 0x90, channel: 0, data1: 67, data2: 80 },
    ]);
    unsubscribe();
    expect(notesWrites, "one notes write for the whole batch").toBe(1);
    expect(store.getState().notes.held.size).toBe(3);
    expect(store.getState().soundEvents).toEqual([
      expect.objectContaining({ kind: "attack", note: 60, velocity: 100 }),
      expect.objectContaining({ kind: "attack", note: 64, velocity: 90 }),
      expect.objectContaining({ kind: "attack", note: 67, velocity: 80 }),
    ]);
    expect(store.getState().instant.label).toBe("C");
  });

  it("sounds a note pressed and released inside one batch, and leaves no key held", async () => {
    const mock = service();
    const store = createLiveMidiStore({
      service: mock.value, loadPreferences: () => ({}), savePreferences: vi.fn(),
      setInterval: (() => 1) as never, clearInterval: vi.fn(),
    });
    await store.getState().activate();
    await store.getState().selectDevice("one");
    mock.batch([
      { timestampMs: 0, status: 0x90, channel: 0, data1: 60, data2: 110 },
      { timestampMs: 3, status: 0x80, channel: 0, data1: 60, data2: 0 },
    ]);
    expect(store.getState().notes.held.size).toBe(0);
    expect(store.getState().soundEvents.map((event) => [event.kind, event.note])).toEqual([
      ["attack", 60],
      ["release", 60],
    ]);
  });

  it("keeps the same notes object when a batch changes nothing it owns", async () => {
    const mock = service();
    const store = createLiveMidiStore({
      service: mock.value, loadPreferences: () => ({}), savePreferences: vi.fn(),
      setInterval: (() => 1) as never, clearInterval: vi.fn(),
    });
    await store.getState().activate();
    await store.getState().selectDevice("one");
    mock.batch([{ timestampMs: 0, status: 0x90, channel: 0, data1: 60, data2: 100 }]);
    const before = store.getState().notes;
    const events = store.getState().soundEvents;
    mock.batch([{ timestampMs: 20, status: 0xb0, channel: 0, data1: 1, data2: 0 }]);
    expect(store.getState().notes).toBe(before);
    expect(store.getState().soundEvents).toBe(events);
  });

  it("hands every Note On to the monitors, even when the pitch is already sounding", async () => {
    const mock = service();
    const store = createLiveMidiStore({
      service: mock.value, loadPreferences: () => ({}), savePreferences: vi.fn(),
      setInterval: (() => 1) as never, clearInterval: vi.fn(),
    });
    await store.getState().activate();
    await store.getState().selectDevice("one");
    mock.batch([{ timestampMs: 0, status: 0x90, channel: 0, data1: 60, data2: 100 }]);
    // The same pitch, still held: the note state does not change, but a monitor that entered with it suppressed
    // must see a fresh attack (the old note-diff path lost it).
    mock.batch([{ timestampMs: 20, status: 0x90, channel: 1, data1: 60, data2: 70 }]);
    expect(store.getState().soundEvents).toEqual([
      expect.objectContaining({ kind: "attack", note: 60, velocity: 70 }),
    ]);
  });

  it("drops one chord of the trail and empties the big chord only while no key is down", async () => {
    const mock = service();
    const store = createLiveMidiStore({
      service: mock.value,
      loadPreferences: () => ({}),
      savePreferences: vi.fn(),
      setInterval: (() => 1) as never,
      clearInterval: vi.fn(),
    });
    const entries = [
      { id: "one", chord: makeChordSymbol(0, "maj"), label: "C", notes: [60, 64, 67], startedAtMs: 0, committedAtMs: 0 },
      { id: "two", chord: makeChordSymbol(7, "maj"), label: "G", notes: [55, 59, 62], startedAtMs: 20, committedAtMs: 20 },
    ];
    const confirmed = {
      kind: "chord" as const,
      chord: makeChordSymbol(7, "maj"),
      alternatives: [],
      label: "G",
      notes: [55, 59, 62],
      noteNames: ["G", "B", "D"],
      bass: 7,
    };
    store.setState({ historyState: { entries }, history: entries, confirmedChord: confirmed });

    // V401-01: the ﾃ・of one chip drops that chord only.
    store.getState().removeHistoryEntry("one");
    expect(store.getState().history.map((entry) => entry.label)).toEqual(["G"]);
    expect(store.getState().historyState.entries.map((entry) => entry.id)).toEqual(["two"]);

    // With no key down the big chord goes back to its first state as well.
    store.getState().clearSession();
    expect(store.getState().history).toEqual([]);
    expect(store.getState().confirmedChord.kind).toBe("empty");
    expect(store.getState().provisionalChord).toBeUndefined();

    // While a key is still down only the trail empties; the chord stays where it is.
    store.setState({
      historyState: { entries },
      history: entries,
      confirmedChord: confirmed,
      notes: { ...createLiveNoteState(), held: new Map([["0:60", { count: 1, velocity: 100, sinceMs: 0, lastEventMs: 0 }]]) },
    });
    store.getState().clearSession();
    expect(store.getState().history).toEqual([]);
    expect(store.getState().confirmedChord.label).toBe("G");
  });

  it("stores a preferred device from settings without opening it", async () => {
    const mock = service();
    const saved = vi.fn();
    const store = createLiveMidiStore({
      service: mock.value,
      loadPreferences: () => ({ showHistory: false }),
      savePreferences: saved,
    });

    await store.getState().refreshDevices();
    store.getState().setPreferredDevice("one");

    expect(saved).toHaveBeenCalledWith(expect.objectContaining({
      preferredInput: { backendId: "one", name: "Keyboard", previousIndex: 0 },
    }));
    expect(mock.value.start).not.toHaveBeenCalled();
  });

  it("acknowledges an input failure only on an explicit settings choice without opening an inactive input", async () => {
    const mock = service();
    const store = createLiveMidiStore({ service: mock.value, loadPreferences: () => ({}), savePreferences: vi.fn() });
    await store.getState().refreshDevices();
    store.setState({ status: "error", error: "Synthetic input unavailable" });
    await store.getState().refreshDevices();
    expect(store.getState()).toMatchObject({ status: "error", error: "Synthetic input unavailable" });
    store.getState().setPreferredDevice("one");
    expect(store.getState()).toMatchObject({ status: "idle", active: false, error: undefined });
    expect(mock.value.start).not.toHaveBeenCalled();
  });

  it("tests a configured device and preserves the backend failure detail", async () => {
    const start = vi.fn(async () => false);
    const stop = vi.fn(async () => undefined);
    const failedService: LiveMidiServicePort = {
      getSnapshot: () => ({ devices: [device], selected: device, status: "error", error: "Device is busy." }),
      subscribe: () => () => undefined,
      subscribeBatches: () => () => undefined,
      refreshDevices: vi.fn(async () => [device]),
      start,
      stop,
    };
    const store = createLiveMidiStore({
      service: failedService,
      loadPreferences: () => ({}),
      savePreferences: vi.fn(),
    });

    await store.getState().refreshDevices();
    const result = await store.getState().testDevice("one");

    expect(result).toEqual({ ok: false, error: "Device is busy." });
    expect(store.getState().error).toBe("Device is busy.");
    expect(start).toHaveBeenCalledWith(device);
    expect(stop).toHaveBeenCalled();
  });
});


describe("Live MIDI activation state", () => {
 const preferences=()=>({preferredInput:{backendId:"one",name:"Keyboard",previousIndex:0}});
 const make=(mock:ReturnType<typeof service>)=>createLiveMidiStore({service:mock.value,loadPreferences:preferences,savePreferences:vi.fn(),setInterval:(()=>1) as never,clearInterval:vi.fn()});
 it("marks discovery and preferred opening as initializing and subscribes only once",async()=>{
  const mock=service();let discover!:(devices:LiveMidiDevice[])=>void,open!:()=>void;
  mock.value.refreshDevices=vi.fn(()=>new Promise<LiveMidiDevice[]>(r=>discover=r));const original=mock.value.start;
  mock.value.start=vi.fn(async d=>{await new Promise<void>(r=>open=r);return original(d);});
  mock.value.subscribe=vi.fn(mock.value.subscribe);mock.value.subscribeBatches=vi.fn(mock.value.subscribeBatches);
  const store=make(mock),ready=store.getState().activate();expect(store.getState().initializing).toBe(true);
  await store.getState().activate();expect(mock.value.subscribe).toHaveBeenCalledTimes(1);expect(mock.value.subscribeBatches).toHaveBeenCalledTimes(1);
  discover([device]);await vi.waitFor(()=>expect(mock.value.start).toHaveBeenCalledTimes(1));expect(store.getState().initializing).toBe(true);
  open();await ready;expect(store.getState()).toMatchObject({active:true,initializing:false,status:"connected"});
  await store.getState().deactivate();expect(store.getState()).toMatchObject({active:false,initializing:false});
 });
 it("finishes initialization when no input is present",async()=>{
  const mock=service();mock.value.refreshDevices=vi.fn(async()=>[]);const store=make(mock);await store.getState().activate();
  expect(store.getState()).toMatchObject({active:true,initializing:false,devices:[],status:"idle"});expect(mock.value.start).not.toHaveBeenCalled();await store.getState().deactivate();
 });
 it("finishes initialization without hiding a preferred-input failure",async()=>{
  const mock=service();mock.value.start=vi.fn(async()=>{mock.snapshot({status:"error",error:"Synthetic input unavailable"});return false;});
  const store=make(mock);await store.getState().activate();expect(store.getState()).toMatchObject({initializing:false,status:"error",error:"Synthetic input unavailable"});await store.getState().deactivate();
 });
 // V433 review #18: activate -> deactivate -> activate; the first activation's late end must not touch the second.
 it("keeps the newer activation initializing and opens the input only once when an older activation ends late", async () => {
  const mock = service();
  const discovers: Array<(devices: LiveMidiDevice[]) => void> = [];
  mock.value.refreshDevices = vi.fn(() => new Promise<LiveMidiDevice[]>((resolve) => { discovers.push(resolve); }));
  const store = make(mock);
  const first = store.getState().activate();
  await store.getState().deactivate();
  const second = store.getState().activate();
  discovers[0]([device]);
  await first;
  expect(store.getState().initializing).toBe(true);
  expect(mock.value.start).not.toHaveBeenCalled();
  discovers[1]([device]);
  await second;
  expect(store.getState().initializing).toBe(false);
  expect(mock.value.start).toHaveBeenCalledTimes(1);
  await store.getState().deactivate();
 });
});

/** V434-R1 H-06 / H-10: a new connection's timestamps start at 0, and a late stop() must not clear a newer session. */
describe("V434-R1 H-06 H-10 Live MIDI session boundaries", () => {
  it("starts the chord delays from 0 after a reconnect", async () => {
    const mock = service();
    let monotonicMs = 0;
    let scheduled: { callback: () => void; delayMs: number } | undefined;
    const store = createLiveMidiStore({
      service: mock.value,
      now: () => monotonicMs,
      loadPreferences: () => ({}),
      savePreferences: vi.fn(),
      setInterval: (() => 1) as never,
      clearInterval: vi.fn(),
      setTimeout: ((callback: () => void, delayMs: number) => {
        scheduled = { callback, delayMs };
        return 2;
      }) as never,
      clearTimeout: vi.fn(),
    });
    await store.getState().activate();
    await store.getState().selectDevice("one");
    mock.batch([{ timestampMs: 10_000, status: 0x90, channel: 0, data1: 60, data2: 100 }], {}, "old");
    monotonicMs = 10_000;
    mock.batch([
      { timestampMs: 0, status: 0x90, channel: 0, data1: 60, data2: 100 },
      { timestampMs: 0, status: 0x90, channel: 0, data1: 64, data2: 100 },
      { timestampMs: 0, status: 0x90, channel: 0, data1: 67, data2: 100 },
    ], {}, "new");
    expect(scheduled?.delayMs).toBe(50);
  });

  it("does not clear the state of a session activated while stop() is pending", async () => {
    const mock = service();
    let finishStop: (() => void) | undefined;
    mock.value.stop = vi.fn(() => new Promise<void>((resolve) => { finishStop = resolve; }));
    const store = createLiveMidiStore({
      service: mock.value,
      loadPreferences: () => ({}),
      savePreferences: vi.fn(),
      setInterval: (() => 1) as never,
      clearInterval: vi.fn(),
    });
    await store.getState().activate();
    mock.batch([{ timestampMs: 0, status: 0x90, channel: 0, data1: 60, data2: 100 }]);
    expect(store.getState().notes.held.size).toBe(1);
    const ending = store.getState().deactivate();
    await store.getState().activate();
    finishStop?.();
    await ending;
    expect(store.getState().active).toBe(true);
    expect(store.getState().notes.held.size).toBe(1);
  });
});
