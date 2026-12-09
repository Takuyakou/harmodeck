// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { PlaybackRequest, PlaybackState, PlayingSource } from "./playbackController";
import type { PreviewStartInfo } from "./chordPreview";
import { usePlaybackStartInfo } from "./usePlaybackStartInfo";

/**
 * V431s D: a common-BPM change restarts the same source from the current chord. The line must then read the
 * *new* playback's booking time, so this checks that `usePlaybackStartInfo` delivers a second start of the very
 * same source (V431o's hook). The controller and the preview announcements are the test's own.
 */

const store = vi.hoisted(() => {
  let state: unknown = { status: "idle" };
  const listeners = new Set<() => void>();
  return {
    getState: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    set: (next: unknown) => {
      state = next;
      for (const listener of listeners) listener();
    },
  };
});

const preview = vi.hoisted(() => {
  const listeners = new Set<(info: PreviewStartInfo | undefined) => void>();
  return {
    subscribe: (listener: (info: PreviewStartInfo | undefined) => void) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    announce: (info: PreviewStartInfo) => {
      for (const listener of [...listeners]) listener(info);
    },
  };
});

vi.mock("./playbackController", () => ({
  playbackController: { getState: store.getState, subscribe: store.subscribe },
  samePlaybackSource: (left: { kind: string; id: string } | undefined, right: { kind: string; id: string } | undefined) =>
    Boolean(left && right && left.kind === right.kind && left.id === right.id),
}));

vi.mock("./chordPreview", () => ({
  subscribePreviewStart: preview.subscribe,
  getLastPreviewStartInfo: () => undefined,
}));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const source: PlayingSource = { kind: "vault", id: "idea:one:block:one" };
const request: PlaybackRequest = { type: "timeline", timeline: [], bpm: 90 };
let latest: PreviewStartInfo | null | undefined;
let root: Root | undefined;

function Probe() {
  latest = usePlaybackStartInfo(source);
  return null;
}

/** What `playbackController.play` does: publish the source, let the preview announce, then stamp `startedAt`. */
async function startPlayback(info: PreviewStartInfo): Promise<void> {
  await act(async () => {
    store.set({ status: "starting", source, request } satisfies PlaybackState);
    preview.announce(info);
    // The controller stamps its own clock right after the announcement, within the hook's 500 ms guard.
    store.set({ status: "playing", source, request, startedAt: performance.now() } satisfies PlaybackState);
  });
}

beforeEach(async () => {
  store.set({ status: "idle" });
  latest = undefined;
  root = createRoot(document.createElement("div"));
  await act(async () => root!.render(<Probe />));
});

afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
});

it("is undefined while nothing plays", () => {
  expect(latest).toBeUndefined();
});

it("reads the booking time of a playback of its own source", async () => {
  await startPlayback({ audioStartTime: 10.5 });
  expect(latest).toEqual({ audioStartTime: 10.5 });
});

it("reads the second start of the same source too (a common-BPM restart)", async () => {
  await startPlayback({ audioStartTime: 10.5 });
  await startPlayback({ audioStartTime: 20.5 });
  expect(latest).toEqual({ audioStartTime: 20.5 });
});

it("ignores another source's start", async () => {
  await startPlayback({ audioStartTime: 10.5 });
  await act(async () => {
    store.set({ status: "starting", source: { kind: "vault", id: "other" }, request } satisfies PlaybackState);
    preview.announce({ audioStartTime: 30.5 });
  });
  // The controller has replaced our playback: the line belongs to nobody.
  expect(latest).toBeUndefined();
});
