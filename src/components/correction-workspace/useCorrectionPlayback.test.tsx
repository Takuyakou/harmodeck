// @vitest-environment jsdom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { useRef, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createPlaybackController,
  type PlaybackAudioDriver,
  type PlaybackController,
} from "../../audio/playbackController";
import type { MidiPreviewNote, PreviewLifecycleCallbacks } from "../../audio/chordPreview";
import type { CorrectionCard, CorrectionModel, CorrectionNote } from "../../domain/correction/correctionModel";
import type { ChordSymbol } from "../../domain/types";
import { parseChordLabel } from "../../domain/chords";
import { useCorrectionPlayback } from "./useCorrectionPlayback";
import { audibleDelaySecondsFor } from "../../audio/audibleClock";
import { audibleElapsedAt } from "../../audio/useAudibleElapsed";

/** review #20: a fake output clock for one test; every other test keeps the real context and no start info. */
const fakeAudio = vi.hoisted(() => ({ raw: undefined as unknown, startInfo: undefined as unknown }));
vi.mock("tone", async (importOriginal) => {
  const real = await importOriginal<typeof import("tone")>();
  return { ...real, getContext: () => (fakeAudio.raw ? { rawContext: fakeAudio.raw } : real.getContext()) };
});
vi.mock("../../audio/chordPreview", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../audio/chordPreview")>()),
  getLastPreviewStartInfo: () => fakeAudio.startInfo,
}));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const roots: Root[] = [];

beforeEach(() => { vi.useFakeTimers(); });

afterEach(async () => {
  await act(async () => roots.splice(0).forEach((root) => root.unmount()));
  fakeAudio.raw = undefined;
  fakeAudio.startInfo = undefined;
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const C: ChordSymbol = { root: 0, quality: "maj7", tensions: [], label: "Cmaj7" };

function cardOf(index: number): CorrectionCard {
  return {
    id: `card-${index}`,
    start: index * 4,
    duration: 4,
    bar: index + 1,
    beat: 1,
    name: C,
    nameSource: "auto",
    alternatives: [],
    timelineIndex: index,
    reviewReasons: [],
    reviewed: false,
    attacks: 1,
    edited: false,
  };
}

function noteOf(card: CorrectionCard): CorrectionNote {
  return {
    id: `note-${card.id}`,
    provenance: "SOURCE",
    sourceNoteId: null,
    cardId: card.id,
    pitch: 60,
    start: card.start,
    duration: 4,
    continuesFromBefore: false,
    used: true,
  };
}

/** Two 4-beat cards at 120 BPM: the whole span is 4 s (8 beats). */
function modelOf(): CorrectionModel {
  const cards = [cardOf(0), cardOf(1)];
  return {
    cards,
    notes: cards.map(noteOf),
    segments: [],
    suggestions: [],
    pitchRange: { low: 48, high: 72 },
    totalBeats: 8,
    bpm: 120,
    timeSignature: "4/4",
    thresholdsVersion: "test",
    context: {
      thresholds: {} as never,
      meter: 4,
      sourceNotes: [],
      melodyVoiceIds: [],
      melodyVoiceLabel: "",
      percussionPitches: [],
      pitchCounts: {},
    },
    seq: 0,
  };
}

type Call = { notes: readonly MidiPreviewNote[]; callbacks: PreviewLifecycleCallbacks; kind: "notes" | "chord" };

function makeDriver() {
  const calls: Call[] = [];
  const driver: PlaybackAudioDriver = {
    playChord: async (_chord, _sound, callbacks) => { calls.push({ notes: [], callbacks, kind: "chord" }); callbacks.onStarted?.(); },
    playTimeline: async () => undefined,
    playNotes: async (notes, _bpm, _sound, callbacks) => { calls.push({ notes, callbacks, kind: "notes" }); callbacks.onStarted?.(); },
    stop: () => undefined,
  };
  return { driver, calls };
}

type Api = ReturnType<typeof useCorrectionPlayback>;

async function mountHook(controller: PlaybackController) {
  const model = modelOf();
  const api = { current: undefined as unknown as Api };
  function Harness() {
    const [selectedId, setSelectedId] = useState<string | undefined>();
    const [scrollLeft, setScrollLeft] = useState(0);
    const [follow, setFollow] = useState(true);
    const scrollRef = useRef<HTMLDivElement>(null);
    const selected = model.cards.find((card) => card.id === selectedId);
    const hook = useCorrectionPlayback({
      present: model, sourceModel: model, progression: { selectedCardId: undefined }, timeline: [], controller,
      fullSource: { kind: "capture", id: "song" }, previewSound: "piano", onPlaybackError: (error) => { throw error; },
      selected, saveRange: undefined, meter: 4, scrollLeft, viewportWidth: 600, tempoMissing: false, firstBeat: 0,
      pxPerBeat: 60, scrollRef, follow, smoothScrollToBeat: () => undefined, cancelFollowScroll: () => undefined,
      setSelectedId, setScrollLeft, setFollow, byCard: new Map(),
    });
    api.current = hook;
    return <div ref={scrollRef} data-testid="scroller" data-left={String(scrollLeft)} data-follow={follow ? "on" : "off"} />;
  }
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  roots.push(root);
  await act(async () => { root.render(<Harness />); });
  return { api, container, model };
}

describe("V411-01 §3-3: the workspace's span owns one end timer", () => {
  it("a card audition near the end is not stopped, and the old loop never comes back", async () => {
    const { driver, calls } = makeDriver();
    const controller = createPlaybackController(driver, () => performance.now());
    const { api, model } = await mountHook(controller);
    await act(async () => { api.current.setLoop(true); });
    await act(async () => { api.current.playSong(0); });
    const songCalls = () => calls.filter((call) => call.kind === "notes");
    expect(songCalls()).toHaveLength(1);
    expect(api.current.songPlaying).toBe(true);

    await act(async () => { vi.advanceTimersByTime(2000); });
    expect(api.current.songPlaying).toBe(true);

    // The card's own preview takes the sound: the song's span is over, timer and token included.
    await act(async () => { api.current.auditionCard(model.cards[1]!); });
    expect(calls.filter((call) => call.kind === "chord")).toHaveLength(1);
    expect(controller.getState().source?.id).toContain("workspace-card");
    expect(api.current.songPlaying).toBe(false);

    // Past the song's end (and past its 1.1 s release tail): the preview is untouched, the loop did not restart.
    await act(async () => { vi.advanceTimersByTime(10_000); });
    expect(controller.getState().source?.id).toContain("workspace-card");
    expect(songCalls()).toHaveLength(1);
    expect(api.current.songPlaying).toBe(false);
  });

  it("a completed tail before endBeat does not stop the span; the timer ends it once at endBeat", async () => {
    const { driver, calls } = makeDriver();
    const controller = createPlaybackController(driver, () => performance.now());
    const { api } = await mountHook(controller);
    await act(async () => { api.current.playSong(0); });
    const song = calls.find((call) => call.kind === "notes")!;

    // A long rest at the end: the preview says completed at once, well before the span's end.
    await act(async () => { song.callbacks.onEnded?.("completed"); });
    expect(api.current.songPlaying).toBe(true);

    await act(async () => { vi.advanceTimersByTime(3500); });
    expect(api.current.songPlaying).toBe(true);
    await act(async () => { vi.advanceTimersByTime(1000); });
    expect(api.current.songPlaying).toBe(false);
  });

  it("R6 detail retains the final beat and starts the next play from the beginning", async () => {
    const { driver, calls } = makeDriver();
    const controller = createPlaybackController(driver, () => performance.now());
    const { api } = await mountHook(controller);
    await act(async () => { api.current.playSong(4); });
    expect(api.current.playStartBeat).toBe(4);
    await act(async () => { vi.advanceTimersByTime(2_001); });
    expect(api.current.songPlaying).toBe(false);
    expect(api.current.completedBeat).toBe(8);
    expect(api.current.nextPlayFrom).toBe(0);
    await act(async () => { api.current.toggleSong(); });
    expect(api.current.completedBeat).toBeUndefined();
    expect(api.current.playStartBeat).toBe(0);
    expect(calls.filter((call) => call.kind === "notes")).toHaveLength(2);
  });

  it("with ↻ ループ on, the span wraps at its end without waiting for the release tail", async () => {
    const { driver, calls } = makeDriver();
    const controller = createPlaybackController(driver, () => performance.now());
    const { api } = await mountHook(controller);
    await act(async () => { api.current.setLoop(true); });
    await act(async () => { api.current.playSong(0); });
    expect(calls.filter((call) => call.kind === "notes")).toHaveLength(1);
    await act(async () => { vi.advanceTimersByTime(3990); });
    expect(calls.filter((call) => call.kind === "notes")).toHaveLength(1);
    await act(async () => { vi.advanceTimersByTime(20); });
    // The next lap starts at the span's head, with the same source still sounding.
    expect(calls.filter((call) => call.kind === "notes")).toHaveLength(2);
    expect(api.current.songPlaying).toBe(true);
    expect(controller.getState().source?.id).toBe("song");
  });

  it("ends with ↻ ループ off, keeps the selected card, and the next ▶ starts at the head", async () => {
    const { driver } = makeDriver();
    const controller = createPlaybackController(driver, () => performance.now());
    const { api, container } = await mountHook(controller);
    await act(async () => { api.current.playSong(0); });
    await act(async () => { vi.advanceTimersByTime(4000); });
    expect(api.current.songPlaying).toBe(false);
    expect(controller.getState().status).toBe("idle");
    // 追従 was on: the pane is asked back to the head; the flag then sends the next ▶ to the span's first beat.
    expect(container.querySelector("[data-testid='scroller']")?.getAttribute("data-follow")).toBe("on");
    expect(api.current.playFrom).toBe(0);
  });
});

describe("review #20: the editor's span and line follow the sound with a device delay", () => {
  for (const latencyMs of [0, 20, 150]) {
    it(`a ${latencyMs} ms device delay`, async () => {
      const latency = latencyMs / 1000;
      const start = 10;
      const clock = { wall: 0 };
      fakeAudio.raw = {
        get currentTime() { return start + clock.wall; },
        outputLatency: latency,
        baseLatency: 0,
        createAnalyser: () => undefined,
        getOutputTimestamp: () => ({ contextTime: start + clock.wall - latency, performanceTime: performance.now() }),
      };
      const booked = start + 0.1;
      fakeAudio.startInfo = { audioStartTime: booked, audibleDelaySeconds: audibleDelaySecondsFor(booked) };
      // The first note leaves the speakers 0.1 s plus the device delay after the press; the span is 4 s of sound.
      const heardAfterMs = (booked - (start - latency)) * 1000;
      const { driver } = makeDriver();
      const controller = createPlaybackController(driver, () => performance.now());
      const { api } = await mountHook(controller);
      await act(async () => { api.current.playSong(0); });
      // The line: one second after the first note is heard, it reads one second.
      clock.wall = heardAfterMs / 1000 + 1;
      expect(Math.abs(audibleElapsedAt(0, booked).ms - 1000)).toBeLessThanOrEqual(20);
      // The span ends with the sound's end (within 20 ms), not a device delay later.
      await act(async () => { vi.advanceTimersByTime(heardAfterMs + 4000 - 20); });
      expect(api.current.songPlaying).toBe(true);
      await act(async () => { vi.advanceTimersByTime(40); });
      expect(api.current.songPlaying).toBe(false);
    });
  }
});

describe("R6 candidate audition remains an owned temporary preview", () => {
  it("uses the generated alternate pitches without changing the analyzed model or stopping another playback source", async () => {
    const { driver, calls } = makeDriver();
    const controller = createPlaybackController(driver, () => performance.now());
    const { api, model } = await mountHook(controller);
    const before = structuredClone(model);
    const selected = model.cards[0]!;
    const alternate = parseChordLabel("Dm7")!;
    const playable = api.current.candidateNotes(selected, alternate);
    expect(playable.length).toBeGreaterThanOrEqual(3);
    expect(api.current.candidateNotes(selected, selected.name)).toEqual([60]);
    await act(async () => api.current.auditionCandidate(selected, alternate, playable));
    expect(api.current.isCandidatePlaying(selected, alternate)).toBe(true);
    expect(controller.getState().request).toMatchObject({ type: "chord", chord: alternate, explicitMidiNotes: playable });
    expect(model).toEqual(before);
    await act(async () => api.current.stopCandidateAudition());
    expect(controller.getState().status).toBe("idle");
    expect(api.current.isCandidatePlaying(selected, alternate)).toBe(false);

    await act(async () => api.current.auditionCandidate(selected, alternate, playable));
    await act(async () => api.current.auditionCard(model.cards[1]!));
    await act(async () => api.current.stopCandidateAudition());
    expect(controller.getState().source?.id).toContain("workspace-card");
    expect(calls.filter(call => call.kind === "chord")).toHaveLength(3);
    expect(model).toEqual(before);
  });
});
