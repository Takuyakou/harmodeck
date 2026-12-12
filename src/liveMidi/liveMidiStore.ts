import { createStore, type StoreApi } from "zustand/vanilla";
import {
  createLiveChordHistoryState,
  createLiveChordStabilizerState,
  createLiveNoteState,
  detectLiveChord,
  emptyLiveChordDetection,
  liveChordHistoryDeadline,
  provisionalChordReadyAt,
  reduceLiveNoteState,
  sameLiveNoteState,
  soundingNotes,
  stabilizeLiveChord,
  updateLiveChordHistory,
  detectionKey,
  type LiveChordDetection,
  type LiveChordHistoryEntry,
  type LiveChordHistoryState,
  type LiveChordStabilizerState,
  type LiveMidiSoundEvent,
  type LiveNoteState,
} from "../domain/liveMidi";
import { preferredInputFromDevice, resolvePreferredInput } from "./deviceSelection";
import { liveMidiService, type LiveMidiServiceSnapshot } from "./liveMidiService";
import {
  LiveMidiLatencyTracker,
  type LiveMidiLatencyReport,
} from "./latencyMetrics";
import {
  loadLiveMidiPreferences,
  saveLiveMidiPreferences,
  type LiveMidiPreferences,
} from "./preferences";
import type { LiveMidiConnectionStatus, LiveMidiDevice, RawLiveMidiEventBatch } from "./types";

export interface LiveMidiServicePort {
  getSnapshot: () => LiveMidiServiceSnapshot;
  subscribe: (listener: (snapshot: LiveMidiServiceSnapshot) => void) => () => void;
  subscribeBatches: (listener: (batch: RawLiveMidiEventBatch) => void) => () => void;
  refreshDevices: () => Promise<LiveMidiDevice[]>;
  start: (device: LiveMidiDevice) => Promise<boolean>;
  stop: (status?: LiveMidiConnectionStatus) => Promise<void>;
}

export interface LiveMidiStoreState {
  active: boolean;
  initializing: boolean;
  devices: LiveMidiDevice[];
  selected?: LiveMidiDevice;
  status: LiveMidiConnectionStatus;
  error?: string;
  preferences: LiveMidiPreferences;
  notes: LiveNoteState;
  /** V431j: the sounding changes of the last batch, in event order (instrument sound, not a note diff). */
  soundEvents: readonly LiveMidiSoundEvent[];
  stabilizer: LiveChordStabilizerState;
  instant: LiveChordDetection;
  provisionalChord?: LiveChordDetection;
  confirmedChord: LiveChordDetection;
  historyState: LiveChordHistoryState;
  history: LiveChordHistoryEntry[];
  latency: LiveMidiLatencyReport;
  activate: (options?: LiveMidiActivateOptions) => Promise<void>;
  deactivate: () => Promise<void>;
  refreshDevices: () => Promise<void>;
  selectDevice: (backendId: string, options?: LiveMidiSelectOptions) => Promise<void>;
  setPreferredDevice: (backendId: string) => void;
  testDevice: (backendId: string) => Promise<LiveMidiDeviceTestResult>;
  setShowHistory: (show: boolean) => void;
  setAlwaysOnTop: (alwaysOnTop: boolean) => void;
  clearSession: () => void;
  /** V401-01: drop one chord of the trail (the × on a chip), keeping the rest. */
  removeHistoryEntry: (id: string) => void;
  resetLatencyMetrics: () => void;
  /** V431j: a monitor has just booked its triggerAttack: the last stage of the keyboard's latency. */
  recordAudioScheduled: (receivedAtMs: number) => void;
}

/** P14: the connection controller picks the device itself, so it can switch the store's own choice off. */
export interface LiveMidiActivateOptions {
  /** Default true: connect to the saved input after the first device refresh (the earlier behaviour). */
  autoSelect?: boolean;
}

export interface LiveMidiSelectOptions {
  /** Default true: remember the input once it opened. P14 saves only results that are still current. */
  persist?: boolean;
}

export interface LiveMidiDeviceTestResult {
  ok: boolean;
  error?: string;
}

export interface CreateLiveMidiStoreOptions {
  service?: LiveMidiServicePort;
  now?: () => number;
  epochNow?: () => number;
  loadPreferences?: () => LiveMidiPreferences;
  savePreferences?: (preferences: LiveMidiPreferences) => void;
  setInterval?: typeof globalThis.setInterval;
  clearInterval?: typeof globalThis.clearInterval;
  setTimeout?: typeof globalThis.setTimeout;
  clearTimeout?: typeof globalThis.clearTimeout;
}

export function createLiveMidiStore(options: CreateLiveMidiStoreOptions = {}): StoreApi<LiveMidiStoreState> {
  const service = options.service ?? liveMidiService;
  const now = options.now ?? (() => performance.now());
  const epochNow = options.epochNow ?? (() => performance.timeOrigin + performance.now());
  const loadPreferences = options.loadPreferences ?? (() => loadLiveMidiPreferences());
  const savePreferences = options.savePreferences ?? ((preferences) => saveLiveMidiPreferences(preferences));
  const scheduleInterval = options.setInterval ?? globalThis.setInterval;
  const cancelInterval = options.clearInterval ?? globalThis.clearInterval;
  const scheduleTimeout = options.setTimeout ?? globalThis.setTimeout;
  const cancelTimeout = options.clearTimeout ?? globalThis.clearTimeout;
  let unlistenSnapshot: (() => void) | undefined;
  /** V433 review #18: activate and deactivate each start a new generation; an older activation's late end touches nothing. */
  let activation = 0;
  let unlistenBatches: (() => void) | undefined;
  let deadlineTimer: ReturnType<typeof globalThis.setTimeout> | undefined;
  let deviceTimer: ReturnType<typeof globalThis.setInterval> | undefined;
  let lastEventTimestampMs = 0;
  let lastBatchReceivedAt = 0;
  let batchConnectionId: string | undefined;
  let historySequence = 0;
  let lastCandidateKey: string | undefined;
  let candidateOriginReceivedAtMs: number | undefined;
  /** V431j: one pending latency repaint, so a chord's four attacks do not each re-render the store. */
  let latencyPublishQueued = false;
  const latencyTracker = new LiveMidiLatencyTracker();
  const publishLatencySoon = (set: StoreApi<LiveMidiStoreState>["setState"], get: StoreApi<LiveMidiStoreState>["getState"]) => {
    if (latencyPublishQueued) return;
    latencyPublishQueued = true;
    queueMicrotask(() => {
      latencyPublishQueued = false;
      if (get().active) set({ latency: latencyTracker.report() });
    });
  };

  const store = createStore<LiveMidiStoreState>((set, get) => ({
    active: false,
    initializing: false,
    devices: [],
    status: "idle",
    preferences: { alwaysOnTop: true, showHistory: true },
    notes: createLiveNoteState(),
    soundEvents: [],
    stabilizer: createLiveChordStabilizerState(),
    instant: emptyLiveChordDetection(),
    confirmedChord: emptyLiveChordDetection(),
    historyState: createLiveChordHistoryState(),
    history: [],
    latency: latencyTracker.report(),

    async activate(options) {
      if (get().active) return;
      const generation = ++activation;
      const preferences = loadPreferences();
      set({ active: true, initializing: true, preferences, error: undefined });
      unlistenSnapshot = service.subscribe((snapshot) => {
        set({
          devices: snapshot.devices,
          selected: snapshot.selected,
          status: snapshot.status,
          error: snapshot.error,
        });
        if (snapshot.status === "disconnected" || snapshot.status === "error") resetRuntimeNotes(set, get);
      });
      unlistenBatches = service.subscribeBatches((batch) => processBatch(batch, set, get));
      deviceTimer = scheduleInterval(() => { void get().refreshDevices(); }, 2000);
      try {
        await get().refreshDevices();
        if (generation !== activation) return;
        const preferred = resolvePreferredInput(get().devices, preferences.preferredInput);
        if (preferred && options?.autoSelect !== false) await get().selectDevice(preferred.backendId);
      } finally {
        if (generation === activation) set({ initializing: false });
      }
    },

    async deactivate() {
      if (!get().active) return;
      const generation = ++activation;
      set({ active: false, initializing: false });
      if (deadlineTimer !== undefined) cancelTimeout(deadlineTimer);
      if (deviceTimer !== undefined) cancelInterval(deviceTimer);
      deadlineTimer = undefined;
      deviceTimer = undefined;
      unlistenSnapshot?.();
      unlistenBatches?.();
      unlistenSnapshot = undefined;
      unlistenBatches = undefined;
      await service.stop();
      // V434-R1 H-10: activate() may have started again while stop() was awaited; that session owns the state now.
      if (generation !== activation) return;
      resetRuntimeNotes(set, get);
      set({ status: "idle", selected: undefined });
    },

    async refreshDevices() {
      const devices = await service.refreshDevices();
      const preferences = get().active ? get().preferences : loadPreferences();
      set({ devices, preferences });
    },

    async selectDevice(backendId, options) {
      const device = get().devices.find((entry) => entry.backendId === backendId);
      if (!device) return;
      resetRuntimeNotes(set, get);
      const opened = await service.start(device);
      if (!opened || !get().active || options?.persist === false) return;
      const preferences = { ...get().preferences, preferredInput: preferredInputFromDevice(device) };
      set({ preferences });
      savePreferences(preferences);
    },

    setPreferredDevice(backendId) {
      const device = get().devices.find((entry) => entry.backendId === backendId);
      const preferences = {
        ...get().preferences,
        preferredInput: device ? preferredInputFromDevice(device) : undefined,
      };
      // A settings choice explicitly acknowledges an input error; passive refresh does not.
      set({ preferences, error: undefined, ...(get().status === "error" ? { status: "idle" as const } : {}) });
      savePreferences(preferences);
    },

    async testDevice(backendId) {
      const device = get().devices.find((entry) => entry.backendId === backendId);
      if (!device) return { ok: false, error: "Selected MIDI input is no longer available." };
      if (get().active) return { ok: false, error: "Live MIDI is already active." };

      set({ status: "connecting", error: undefined });
      const opened = await service.start(device);
      const error = service.getSnapshot().error;
      await service.stop();
      set({ status: opened ? "idle" : "error", selected: undefined, error });
      return opened ? { ok: true } : { ok: false, error };
    },

    setShowHistory(show) {
      const preferences = { ...get().preferences, showHistory: show };
      set({ preferences });
      savePreferences(preferences);
    },

    setAlwaysOnTop(alwaysOnTop) {
      const preferences = { ...get().preferences, alwaysOnTop };
      set({ preferences });
      savePreferences(preferences);
    },

    clearSession() {
      historySequence = 0;
      // V401-01: with no key down the big chord is cleared too, so the window is empty as it was on the first open.
      // While the player still holds a chord only the trail empties and the chord stays where it is.
      const keyDown = soundingNotes(get().notes).length > 0;
      set({
        historyState: createLiveChordHistoryState(),
        history: [],
        ...(keyDown ? {} : { confirmedChord: emptyLiveChordDetection(), provisionalChord: undefined }),
      });
    },

    removeHistoryEntry(id) {
      const entries = get().historyState.entries.filter((entry) => entry.id !== id);
      set({ historyState: { ...get().historyState, entries }, history: entries });
    },

    resetLatencyMetrics() {
      latencyTracker.reset();
      set({ latency: latencyTracker.report() });
    },

    recordAudioScheduled(receivedAtMs) {
      if (!Number.isFinite(receivedAtMs)) return;
      latencyTracker.record("audioScheduled", epochNow() - receivedAtMs);
      publishLatencySoon(set, get);
    },
  }));

  function processBatch(
    batch: RawLiveMidiEventBatch,
    set: StoreApi<LiveMidiStoreState>["setState"],
    get: StoreApi<LiveMidiStoreState>["getState"],
  ) {
    if (!get().active) return;
    // V434-R1 H-06: Rust starts timestampMs at 0 for each connection. A reconnected device must not inherit the
    // previous session's largest elapsed time, or every chord delay is already past and confirms instantly.
    if (batch.connectionId !== batchConnectionId) {
      batchConnectionId = batch.connectionId;
      lastEventTimestampMs = 0;
      lastBatchReceivedAt = now();
    }
    lastBatchReceivedAt = now();
    for (const event of batch.events) {
      if (event.receivedAtMs !== undefined) {
        latencyTracker.record("rustMidiReceived", 0);
        if (batch.emittedAtMs !== undefined) {
          latencyTracker.record("rustBatchEmitted", batch.emittedAtMs - event.receivedAtMs);
        }
        if (batch.frontendReceivedAtMs !== undefined) {
          latencyTracker.record(
            "frontendBatchReceived",
            batch.frontendReceivedAtMs - event.receivedAtMs,
          );
        }
      }
    }

    // V431j M1: one fold of the batch for the note state, one `set` for the whole batch, and the sounding
    // changes kept in event order so a note pressed and released inside one batch still sounds.
    const firstNotes = get().notes;
    let notes = firstNotes;
    const soundEvents: LiveMidiSoundEvent[] = [];
    let analysis: AnalysisCarry = currentAnalysis(get);
    for (const event of batch.events) {
      lastEventTimestampMs = Math.max(lastEventTimestampMs, event.timestampMs);
      const before = new Set(soundingNotes(notes));
      notes = reduceLiveNoteState(notes, event);
      const after = new Set(soundingNotes(notes));
      // Every Note On is handed on, even when its pitch is already sounding: a monitor that entered with that
      // key held has it suppressed, and a fresh physical attack must replace that suppressed voice.
      if ((event.status & 0xf0) === 0x90 && event.data2 > 0) {
        soundEvents.push({
          kind: "attack",
          note: event.data1,
          velocity: event.data2,
          timestampMs: event.timestampMs,
          ...(event.receivedAtMs === undefined ? {} : { receivedAtMs: event.receivedAtMs }),
        });
      } else {
        for (const note of before) {
          if (!after.has(note)) {
            soundEvents.push({
              kind: "release",
              note,
              velocity: 0,
              timestampMs: event.timestampMs,
              ...(event.receivedAtMs === undefined ? {} : { receivedAtMs: event.receivedAtMs }),
            });
          }
        }
      }
      if (event.receivedAtMs !== undefined) {
        latencyTracker.record("noteStateUpdated", epochNow() - event.receivedAtMs);
      }
      analysis = advanceState(notes, event.timestampMs, analysis, event.receivedAtMs);
    }
    set({
      notes: sameLiveNoteState(firstNotes, notes) ? firstNotes : notes,
      ...(soundEvents.length > 0 ? { soundEvents } : {}),
      ...analysis,
      latency: latencyTracker.report(),
    });
    scheduleNextDeadline(set, get);
  }

  interface AnalysisCarry {
    readonly stabilizer: LiveChordStabilizerState;
    readonly instant: LiveChordDetection;
    readonly provisionalChord?: LiveChordDetection;
    readonly confirmedChord: LiveChordDetection;
    readonly historyState: LiveChordHistoryState;
    readonly history: LiveChordHistoryEntry[];
  }

  function currentAnalysis(get: StoreApi<LiveMidiStoreState>["getState"]): AnalysisCarry {
    const state = get();
    return {
      stabilizer: state.stabilizer,
      instant: state.instant,
      provisionalChord: state.provisionalChord,
      confirmedChord: state.confirmedChord,
      historyState: state.historyState,
      history: state.history,
    };
  }

  function sessionNow(): number {
    return lastEventTimestampMs + Math.max(0, now() - lastBatchReceivedAt);
  }

  /**
   * V431j M1: the chord detection, the stabilizer and the history advance per event (their timestamps matter),
   * but the store is written once at the end of the batch. The pure state is carried, not read back from `get()`.
   */
  function advanceState(
    notes: LiveNoteState,
    timestampMs: number,
    carry: AnalysisCarry,
    inputReceivedAtMs?: number,
  ): AnalysisCarry {
    const detection = detectLiveChord(notes);
    const nextCandidateKey = detectionKey(detection);
    if (nextCandidateKey !== lastCandidateKey) {
      lastCandidateKey = nextCandidateKey;
      candidateOriginReceivedAtMs = inputReceivedAtMs;
      if (detection.kind === "chord" && inputReceivedAtMs !== undefined) {
        latencyTracker.record(
          "provisionalCandidateGenerated",
          epochNow() - inputReceivedAtMs,
        );
      }
    }
    const previousProvisional = carry.stabilizer.provisional;
    const previousProvisionalKey = previousProvisional
      ? detectionKey(previousProvisional)
      : undefined;
    const previousConfirmedKey = detectionKey(carry.stabilizer.confirmed);
    const stabilizer = stabilizeLiveChord(
      carry.stabilizer,
      detection,
      timestampMs,
      provisionalChordReadyAt(notes, detection),
    );
    const beforeCount = carry.historyState.entries.length;
    const historyState = updateLiveChordHistory(
      carry.historyState,
      stabilizer.confirmed,
      timestampMs,
      `live-${historySequence + 1}`,
    );
    if (historyState.entries.length > beforeCount) historySequence += 1;
    if (
      stabilizer.provisional
      && detectionKey(stabilizer.provisional) !== previousProvisionalKey
      && candidateOriginReceivedAtMs !== undefined
    ) {
      latencyTracker.record(
        "provisionalChordDisplayed",
        epochNow() - candidateOriginReceivedAtMs,
      );
    }
    if (
      stabilizer.confirmed.kind === "chord"
      && detectionKey(stabilizer.confirmed) !== previousConfirmedKey
      && candidateOriginReceivedAtMs !== undefined
    ) {
      latencyTracker.record(
        "confirmedChordDisplayed",
        epochNow() - candidateOriginReceivedAtMs,
      );
    }
    return {
      stabilizer,
      instant: detection,
      provisionalChord: stabilizer.provisional,
      confirmedChord: stabilizer.confirmed,
      historyState,
      history: historyState.entries,
    };
  }

  function advance(
    timestampMs: number,
    set: StoreApi<LiveMidiStoreState>["setState"],
    get: StoreApi<LiveMidiStoreState>["getState"],
    inputReceivedAtMs?: number,
  ) {
    if (!get().active) return;
    set({
      ...advanceState(get().notes, timestampMs, currentAnalysis(get), inputReceivedAtMs),
      latency: latencyTracker.report(),
    });
  }

  function scheduleNextDeadline(
    set: StoreApi<LiveMidiStoreState>["setState"],
    get: StoreApi<LiveMidiStoreState>["getState"],
  ) {
    if (deadlineTimer !== undefined) cancelTimeout(deadlineTimer);
    deadlineTimer = undefined;
    const deadlines = [
      get().stabilizer.nextDeadlineMs,
      liveChordHistoryDeadline(get().historyState),
    ].filter((value): value is number => value !== undefined);
    const deadlineMs = deadlines.length > 0 ? Math.min(...deadlines) : undefined;
    if (!get().active || deadlineMs === undefined) return;
    const delayMs = Math.max(0, deadlineMs - sessionNow());
    deadlineTimer = scheduleTimeout(() => {
      deadlineTimer = undefined;
      advance(sessionNow(), set, get);
      scheduleNextDeadline(set, get);
    }, delayMs);
  }

  function resetRuntimeNotes(
    set: StoreApi<LiveMidiStoreState>["setState"],
    get: StoreApi<LiveMidiStoreState>["getState"],
  ) {
    if (deadlineTimer !== undefined) cancelTimeout(deadlineTimer);
    deadlineTimer = undefined;
    // V434-R1 H-06: the next session's timestamps start at 0 again.
    lastEventTimestampMs = 0;
    lastBatchReceivedAt = now();
    batchConnectionId = undefined;
    lastCandidateKey = undefined;
    candidateOriginReceivedAtMs = undefined;
    resetNotes(set, get);
  }

  return store;
}

function resetNotes(
  set: StoreApi<LiveMidiStoreState>["setState"],
  get: StoreApi<LiveMidiStoreState>["getState"],
) {
  set({
    notes: createLiveNoteState(),
    soundEvents: [],
    stabilizer: createLiveChordStabilizerState(),
    instant: emptyLiveChordDetection(),
    provisionalChord: undefined,
    confirmedChord: emptyLiveChordDetection(),
    historyState: { entries: get().historyState.entries },
    latency: get().latency,
  });
}
