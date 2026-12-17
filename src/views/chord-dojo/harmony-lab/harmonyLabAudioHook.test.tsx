// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PreviewLifecycleCallbacks } from "../../../audio/chordPreview";
import { playbackController } from "../../../audio/playbackController";
import { useHarmonyLabAudio, type HarmonyLabAudio } from "./harmonyLabAudio";

const driver = vi.hoisted(() => ({
  starts: [] as { midi: readonly number[]; callbacks: PreviewLifecycleCallbacks }[],
  rejectNext: undefined as ((reason: Error) => void) | undefined,
  holdNext: false,
}));

vi.mock("../../../components/PreviewSoundProvider", () => ({
  usePreviewSound: () => ({ sound: "piano" }),
}));

vi.mock("../../../audio/chordPreview", () => ({
  getPreviewMidiNotesBeatAt: vi.fn(),
  setPreviewMidiNotesBpm: vi.fn(),
  stopPreview: vi.fn(),
  previewChordTimeline: vi.fn(),
  previewMidiNotes: vi.fn(),
  async previewChord(_chord: unknown, _sound: unknown, callbacks: PreviewLifecycleCallbacks, midi: readonly number[]) {
    driver.starts.push({ midi, callbacks });
    if (driver.holdNext) {
      driver.holdNext = false;
      await new Promise<void>((_resolve, reject) => { driver.rejectNext = reject; });
    }
    callbacks.onStarted?.();
    // The real audio driver also resolves after booking; its onEnded fires later.
  },
}));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("Harmony Lab UI follows the owning playback lifecycle", () => {
  let root: Root | undefined;
  let audio: HarmonyLabAudio;

  function Probe() {
    audio = useHarmonyLabAudio();
    return null;
  }

  beforeEach(async () => {
    driver.starts.length = 0;
    driver.holdNext = false;
    driver.rejectNext = undefined;
    root = createRoot(document.createElement("div"));
    await act(async () => { root!.render(<Probe />); });
  });

  afterEach(async () => {
    await act(async () => { root?.unmount(); });
    root = undefined;
    playbackController.stop();
    vi.useRealTimers();
  });

  it("keeps a sounded chord marked after booking and clears it only when that chord ends", async () => {
    await act(async () => { await audio.play("F", [65, 69, 72]); });
    expect(playbackController.getState().status).toBe("playing");
    expect(driver.starts[0]?.midi).toEqual([65, 69, 72]);
    expect(audio.isPlaying("F")).toBe(true);

    await act(async () => { driver.starts[0]?.callbacks.onEnded?.("completed"); });
    expect(audio.isPlaying("F")).toBe(false);
  });

  it("keeps the sequence at the existing cadence and the final chord marked until it ends", async () => {
    vi.useFakeTimers();
    let scheduled: Promise<void> | undefined;
    const onStep = vi.fn();
    await act(async () => {
      scheduled = audio.playSequence("model", [[60], [65], [60]], { gapMs: 420, onStep });
    });
    expect(audio.playingId).toBe("model:0");
    expect(audio.isPlaying("model")).toBe(true);
    await act(async () => { await vi.advanceTimersByTimeAsync(419); });
    expect(driver.starts).toHaveLength(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(audio.playingId).toBe("model:1");
    await act(async () => { driver.starts[0]?.callbacks.onEnded?.("completed"); });
    expect(audio.playingId).toBe("model:1");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(420);
      await scheduled;
    });
    expect(onStep.mock.calls).toEqual([[0], [1], [2]]);
    expect(driver.starts.map((step) => step.midi)).toEqual([[60], [65], [60]]);
    expect(audio.playingId).toBe("model:2");
    await act(async () => { driver.starts[2]?.callbacks.onEnded?.("completed"); });
    expect(audio.isPlaying("model")).toBe(false);
  });

  it("stops an armed sequence, cancels the remaining steps, and does not stop a foreign source on unmount", async () => {
    vi.useFakeTimers();
    let scheduled: Promise<void> | undefined;
    await act(async () => { scheduled = audio.playSequence("model", [[60], [65]]); });
    expect(audio.isPlaying("model")).toBe(true);
    await act(async () => { audio.stop(); });
    expect(audio.isPlaying("model")).toBe(false);
    expect(playbackController.getState().status).toBe("idle");
    await act(async () => {
      await vi.runAllTimersAsync();
      await scheduled;
    });
    expect(driver.starts).toHaveLength(1);
    await act(async () => {
      await playbackController.play({ kind: "vault", id: "other-screen" }, { type: "timeline", timeline: [] });
      root?.unmount();
      root = undefined;
    });
    expect(playbackController.getState().source?.id).toBe("other-screen");
  });

  it("does not let a superseded start rejection clear a newer chord", async () => {
    driver.holdNext = true;
    let older: Promise<void> | undefined;
    await act(async () => { older = audio.play("C", [60]); });
    await act(async () => { await audio.play("F", [65]); });
    await act(async () => {
      driver.rejectNext?.(new Error("old audio start failed"));
      await older;
    });
    expect(audio.isPlaying("F")).toBe(true);
    await act(async () => { driver.starts[1]?.callbacks.onEnded?.("stopped"); });
    expect(audio.isPlaying("F")).toBe(false);
  });

  it("does not report playing when a current audio start rejects", async () => {
    driver.holdNext = true;
    let scheduled: Promise<void> | undefined;
    await act(async () => { scheduled = audio.play("C", [60]); });
    await act(async () => {
      driver.rejectNext?.(new Error("audio start failed"));
      await scheduled;
    });
    expect(audio.playingId).toBeUndefined();
    expect(playbackController.getState().status).toBe("idle");
  });
});
