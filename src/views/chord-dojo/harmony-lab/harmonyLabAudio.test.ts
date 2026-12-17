import { describe, expect, it, vi } from "vitest";
import {
  HarmonyLabPlayback, HARMONY_LAB_SOURCE_PREFIX, ownsHarmonyLabSource,
} from "./harmonyLabAudio";
import type {
  PlaybackController, PlaybackLifecycleCallbacks, PlaybackRequest, PlaybackState, PlayingSource,
} from "../../../audio/playbackController";

class MockController implements PlaybackController {
  state: PlaybackState = { status: "idle" };
  calls: { source: PlayingSource; request: PlaybackRequest; lifecycle?: PlaybackLifecycleCallbacks }[] = [];
  stop = vi.fn(() => { this.state = { status: "idle" }; });
  async play(source: PlayingSource, request: PlaybackRequest, lifecycle?: PlaybackLifecycleCallbacks) {
    this.calls.push({ source, request, lifecycle });
    this.state = { status: "playing", source, request };
    lifecycle?.onStarted?.();
  }
  getState() { return this.state; }
  async toggle() { /* replaced by the screen's own calls */ }
  isPlaying(source: PlayingSource) { return this.state.source?.id === source.id; }
  subscribe() { return () => {}; }
  setSource(source: PlayingSource | undefined) { this.state = source ? { status: "playing", source } : { status: "idle" }; }
}

const sound = "piano" as never;

describe("P27-01 Harmony Lab playback ownership", () => {
  it("a newer run ignores an old run's onEnded and never stops its own sound from there", async () => {
    const controller = new MockController();
    const player = new HarmonyLabPlayback(controller, async () => {});
    await player.play("a", [60], sound);
    expect(controller.calls[0]!.source.id).toBe(`${HARMONY_LAB_SOURCE_PREFIX}a`);
    await player.play("b", [64], sound);
    expect(player.playingId).toBe("b");
    controller.calls[0]!.lifecycle?.onEnded?.("replaced");
    expect(player.playingId).toBe("b");
    expect(controller.stop).not.toHaveBeenCalled();
  });

  it("leaving stops only a harmony-lab source, never another screen's sound", () => {
    const controller = new MockController();
    const player = new HarmonyLabPlayback(controller, async () => {});
    controller.setSource({ kind: "vault", id: "vault:row:0" });
    player.dispose();
    expect(controller.stop).not.toHaveBeenCalled();
    expect(ownsHarmonyLabSource({ id: "vault:row:0" })).toBe(false);
    controller.setSource({ kind: "practice", id: `${HARMONY_LAB_SOURCE_PREFIX}unit2` });
    player.dispose();
    expect(controller.stop).toHaveBeenCalledTimes(1);
    expect(ownsHarmonyLabSource({ id: `${HARMONY_LAB_SOURCE_PREFIX}unit2` })).toBe(true);
  });

  it("plays a sequence one chord at a time and reports each step", async () => {
    const controller = new MockController();
    const player = new HarmonyLabPlayback(controller, async () => {});
    const steps = [[60], [62], [64]];
    const seen: number[] = [];
    await player.playSequence("seq", steps, sound, { gapMs: 0, onStep: (index) => seen.push(index) });
    expect(seen).toEqual([0, 1, 2]);
    expect(controller.calls).toHaveLength(3);
    expect(controller.calls.every((call) => call.source.id === `${HARMONY_LAB_SOURCE_PREFIX}seq`)).toBe(true);
    expect(player.playingId).toBe("seq:2");
    controller.calls[2]!.lifecycle?.onEnded?.("completed");
    expect(player.playingId).toBeUndefined();
  });

  it("stop() takes a new run and stops the Lab-owned playback", async () => {
    const controller = new MockController();
    const player = new HarmonyLabPlayback(controller, async () => {});
    await player.play("a", [60], sound);
    player.stop();
    expect(controller.stop).toHaveBeenCalledTimes(1);
    expect(player.playingId).toBeUndefined();
  });
});
