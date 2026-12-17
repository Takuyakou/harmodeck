// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { createPlaybackController, playbackController } from "../../audio/playbackController";
import type { PreviewLifecycleCallbacks } from "../../audio/chordPreview";
import { GuidedCourseView } from "./GuidedCourseView";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function TestEntry() {
  const [shown, setShown] = useState(true);
  return shown ? <GuidedCourseView settleMs={60} onExit={() => setShown(false)} /> : <div data-testid="dojo-exit" />;
}

it("the real map plays, stops, and exits the independent Capstone example without opening an attempt or writing records", async () => {
  let booked: PreviewLifecycleCallbacks = {};
  const playTimeline = vi.fn(async (_timeline, _bpm, _sound, callbacks: PreviewLifecycleCallbacks) => {
    booked = callbacks;
    booked.onStarted?.();
  });
  const controller = createPlaybackController({
    playChord: async () => undefined,
    playTimeline,
    stop: vi.fn(),
  });
  const hooks = [
    vi.spyOn(playbackController, "play").mockImplementation(controller.play),
    vi.spyOn(playbackController, "stop").mockImplementation(controller.stop),
    vi.spyOn(playbackController, "isPlaying").mockImplementation(controller.isPlaying),
    vi.spyOn(playbackController, "getState").mockImplementation(controller.getState),
    vi.spyOn(playbackController, "subscribe").mockImplementation(controller.subscribe),
  ];
  localStorage.clear();
  const child = document.createElement("div");
  document.body.append(child);
  const root = createRoot(child);
  const byId = (id: string) => child.querySelector(`[data-testid="${id}"]`) as HTMLButtonElement | null;
  const files = () => [
    "loop-vault:guided-course-v1:data", "loop-vault:guided-course-v1:tmp",
    "loop-vault:guided-course-advanced-v1:data", "loop-vault:guided-course-advanced-v1:tmp",
  ].map(key => localStorage.getItem(key));
  try {
    await act(async () => root.render(<TestEntry />));
    for (let turn = 0; turn < 40 && byId("course-capstone-listen") === null; turn++) {
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
    }
    const sample = byId("course-capstone-listen")!;
    expect(sample).not.toBeNull();
    const before = files();
    expect(byId("course-station-capstone")?.dataset.state).toBe("locked");
    await act(async () => sample.click());
    expect(sample.dataset.playbackState).toBe("playing");
    expect(sample.textContent).toBe("止める");
    expect(playTimeline).toHaveBeenCalledTimes(1);
    expect(byId("course-station-capstone")?.getAttribute("aria-pressed")).toBe("true");
    expect(byId("course-station-capstone")?.dataset.state).toBe("locked");
    expect(byId("course-map-go")).toBeNull();
    expect(byId("course-progress")).toBeNull();
    expect(byId("course-map-detail")?.querySelector(".gc-pv, .gc-hear, [data-score-midi]")).toBeNull();
    expect(files()).toEqual(before);

    await act(async () => sample.click());
    expect(sample.dataset.playbackState).toBe("idle");
    await act(async () => sample.click());
    expect(sample.dataset.playbackState).toBe("playing");
    await act(async () => booked.onEnded?.("completed"));
    expect(sample.dataset.playbackState).toBe("idle");

    await act(async () => sample.click());
    expect(sample.dataset.playbackState).toBe("playing");
    await act(async () => byId("dojo-back")!.click());
    expect(byId("dojo-exit")).not.toBeNull();
    expect(controller.getState().status).toBe("idle");
    await act(async () => booked.onStarted?.()); // A late callback cannot revive a closed sample.
    expect(controller.getState().status).toBe("idle");
    expect(files()).toEqual(before);
  } finally {
    await act(async () => root.unmount());
    child.remove();
    localStorage.clear();
    hooks.forEach(hook => hook.mockRestore());
  }
});
