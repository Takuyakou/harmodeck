import { describe, expect, it, vi } from "vitest";
import type { ChordTimelineItem, SavedProgressionBlock } from "../../domain/types";
import { restartedFromChord, restartPlayingTimeline, soundingChordAt, soundingChordIndex } from "./commonBpmRestart";

/**
 * V431s D: the Vault list and the Voicing Loop picker restart a playing progression at the current chord when
 * the header's common BPM changes. These are the pieces the two screens share.
 */

const harness = vi.hoisted(() => {
  const state: { current: Record<string, unknown> } = { current: { status: "idle" } };
  const play = vi.fn();
  return { state, play };
});

vi.mock("../../audio/playbackController", () => ({
  playbackController: {
    getState: () => harness.state.current,
    play: (source: unknown, request: unknown, lifecycle: unknown) =>
      harness.play(source, request, lifecycle),
  },
  samePlaybackSource: (left: { kind: string; id: string } | undefined, right: { kind: string; id: string } | undefined) =>
    Boolean(left && right && left.kind === right.kind && left.id === right.id),
}));

function item(label: string, bar: number, beat: number, durationBeats: number): ChordTimelineItem {
  return {
    bar,
    beat,
    durationBeats,
    chord: { root: 0, quality: "maj7", tensions: [], label },
    confidence: 0,
    alternatives: [],
    warnings: [],
  };
}

/** One chord per bar, each sounding one beat and then resting (4/4). */
const chords = [
  item("Cmaj7", 1, 1, 1),
  item("Am7", 2, 1, 1),
  item("Fmaj7", 3, 1, 1),
  item("G7", 4, 1, 1),
];
const block: SavedProgressionBlock = {
  id: "block-1",
  summaryText: "| Cmaj7 _ _ _ | Am7 _ _ _ | Fmaj7 _ _ _ | G7 _ _ _ |",
  chords,
  tags: [],
  capturedAt: "2026-07-15T00:00:00.000Z",
  analyzerVersion: "test",
};
const source = { kind: "vault" as const, id: "idea:one:block:block-1" };

describe("soundingChordAt", () => {
  it("reads the chord from the playback's own elapsed time", () => {
    expect(soundingChordAt(0, chords, 60, 4)).toBe(0);
    expect(soundingChordAt(4_000, chords, 60, 4)).toBe(1);
    expect(soundingChordAt(8_000, chords, 60, 4)).toBe(2);
    expect(soundingChordAt(12_000, chords, 60, 4)).toBe(3);
  });

  it("counts from the tail a previous restart left", () => {
    // The restart began at chord 3 (index 2): the request timeline is the block from that chord.
    expect(soundingChordAt(0, chords.slice(2), 60, 4, 2)).toBe(2);
    expect(soundingChordAt(4_000, chords.slice(2), 60, 4, 2)).toBe(3);
  });

  it("is undefined once the last chord has been passed", () => {
    expect(soundingChordAt(13_000, chords, 60, 4)).toBeUndefined();
    expect(soundingChordAt(-1, chords, 60, 4)).toBeUndefined();
  });
});

describe("soundingChordIndex", () => {
  it("is undefined while nothing timeline-like is playing", () => {
    harness.state.current = { status: "idle" };
    expect(soundingChordIndex(0)).toBeUndefined();
    harness.state.current = {
      status: "playing",
      source,
      request: { type: "chord", chord: chords[0]!.chord },
      startedAt: performance.now(),
    };
    expect(soundingChordIndex(0)).toBeUndefined();
  });

  it("counts from the controller clock when no booking time is known", () => {
    harness.state.current = {
      status: "playing",
      source,
      request: { type: "timeline", timeline: chords, bpm: 60, beatsPerBar: 4 },
      startedAt: performance.now() - 4_100,
    };
    expect(soundingChordIndex(0)).toBe(1);
  });
});

describe("restartedFromChord", () => {
  it("applies only to the restarted playback of that source", () => {
    const restart = { key: "vault:idea:one:block:block-1", startedAt: 500, fromChord: 2 };
    expect(restartedFromChord(restart, source, 500)).toBe(2);
    expect(restartedFromChord(restart, source, 501)).toBe(0);
    expect(restartedFromChord(restart, { kind: "vault", id: "other" }, 500)).toBe(0);
    expect(restartedFromChord(undefined, source, 500)).toBe(0);
  });
});

describe("restartPlayingTimeline", () => {
  it("restarts the same source from the sounding chord at the new BPM", () => {
    const onStarted = vi.fn();
    harness.state.current = {
      status: "playing",
      source,
      request: { type: "timeline", timeline: chords, bpm: 60, beatsPerBar: 4, sound: "piano" },
      startedAt: performance.now() - 4_100,
    };
    harness.play.mockImplementationOnce((_source: unknown, request: unknown, lifecycle: { onStarted?: () => void }) => {
      harness.state.current = { status: "playing", source, request, startedAt: 7_777 };
      lifecycle.onStarted?.();
      return Promise.resolve();
    });
    expect(restartPlayingTimeline(block, 90, "piano", 0, onStarted, vi.fn())).toBe(true);
    const [playedSource, request] = harness.play.mock.calls[0] as [unknown, { timeline: ChordTimelineItem[]; bpm: number }];
    expect(playedSource).toEqual(source);
    expect(request.bpm).toBe(90);
    // Chord 1 was sounding, so the sound restarts at its head — the timeline is the block from there.
    expect(request.timeline.map((entry) => entry.chord.label)).toEqual(["Am7", "Fmaj7", "G7"]);
    expect(onStarted).toHaveBeenCalledWith({ key: "vault:idea:one:block:block-1", startedAt: 7_777, fromChord: 1 });
  });

  it("leaves a playback that has not sounded yet alone (V431z2 §2-1: only a sounding one is restarted)", () => {
    harness.play.mockClear();
    const onStarted = vi.fn();
    harness.state.current = {
      status: "starting",
      source,
      request: { type: "timeline", timeline: chords, bpm: 60, beatsPerBar: 4, sound: "piano" },
    };
    expect(restartPlayingTimeline(block, 90, "piano", 0, onStarted, vi.fn())).toBe(false);
    expect(harness.play).not.toHaveBeenCalled();
    expect(onStarted).not.toHaveBeenCalled();
  });

  it("does nothing when no timeline is playing", () => {
    harness.play.mockClear();
    harness.state.current = { status: "idle" };
    expect(restartPlayingTimeline(block, 90, "piano", 0, vi.fn(), vi.fn())).toBe(false);
    expect(harness.play).not.toHaveBeenCalled();
  });
});
