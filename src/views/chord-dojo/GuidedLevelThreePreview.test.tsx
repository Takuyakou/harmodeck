// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { playbackController } from "../../audio/playbackController";
import { judgeCourseAnswer } from "../../domain/chordDojo/guidedCourse/answer";
import { courseItemById, delayIds, sameDayIds } from "../../domain/chordDojo/guidedCourse/bank";
import { createCourseStore } from "../../domain/chordDojo/guidedCourse/store";
import { GuidedCourseView } from "./GuidedCourseView";
import { LEVEL_THREE_EXAMPLES } from "./GuidedLevelThreePreview";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const BASIC_KEY = "loop-vault:guided-course-v1:data";
const ADVANCED_KEY = "loop-vault:guided-course-advanced-v1:data";
let root: ReturnType<typeof createRoot> | undefined;

afterEach(() => {
  if (root !== undefined) act(() => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  localStorage.clear();
  vi.restoreAllMocks();
});

it("keeps every preview chord outside both frozen Lv3 checks, under the actual evaluator", () => {
  const ids = [...sameDayIds(3), ...delayIds(3)];
  expect(ids).toHaveLength(42);
  expect(LEVEL_THREE_EXAMPLES.map(({ chord }) => chord.label)).toEqual(["E♭maj7", "F♯maj7", "D♭m7", "A♭m7"]);
  for (const itemId of ids) {
    const item = courseItemById(itemId)!;
    for (const { chord, notes } of LEVEL_THREE_EXAMPLES) {
      expect([chord.root, chord.quality]).not.toEqual([item.root, item.quality]);
      expect(judgeCourseAnswer(item, "name", notes).ok, itemId).toBe(false);
    }
  }
});

it("opens a locked Lv3's unscored sample from the real map, plays it and returns without altering a saved run", async () => {
  const run = {
    ...createCourseStore(), app: "loopvault-guided-course", fileVersion: 1,
    active: { level: 1, block: "sameDay", attemptId: "in-progress", startedAt: new Date().toISOString(), mode: "self" },
  };
  localStorage.setItem(BASIC_KEY, JSON.stringify(run));
  const play = vi.spyOn(playbackController, "play").mockResolvedValue(undefined);
  const stop = vi.spyOn(playbackController, "stop");
  const host = document.createElement("main");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root!.render(<GuidedCourseView settleMs={60} onExit={() => undefined} />));
  for (let i = 0; i < 20 && !host.querySelector('[data-testid="course-map"]'); i += 1) {
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  }
  const tile = () => host.querySelector<HTMLButtonElement>('button[aria-label="Lv3 の弾き方を見る"]')!;
  const lv3 = () => host.querySelector('[data-testid="course-station-3"]')!;
  const sessions = () => [localStorage.getItem(BASIC_KEY), localStorage.getItem(ADVANCED_KEY)];
  expect(lv3().getAttribute("data-state")).toBe("locked");
  const before = sessions();

  await act(async () => host.querySelector<HTMLButtonElement>('button[aria-label="Lv3 の例を聴く"]')!.click());
  expect(play).toHaveBeenLastCalledWith({ kind: "practice", id: "course-map:3:0" }, expect.objectContaining({ explicitMidiNotes: LEVEL_THREE_EXAMPLES[0]!.notes }));
  tile().focus();
  await act(async () => tile().click());
  expect(document.activeElement?.textContent).toBe("見本を見て弾く");
  expect(host.querySelector('[data-testid="course-lv3-preview"]')).not.toBeNull();
  expect(host.querySelector('[data-testid="course-progress"]')?.textContent).toBe("見本 1 / 4");
  expect(host.querySelector('[data-testid="course-map"]')).toBeNull();
  expect(host.querySelector('[data-testid="course-prompt-name"]')).toBeNull();
  expect(host.textContent).not.toContain("確認へ進む");

  await act(async () => host.querySelector<HTMLButtonElement>('button[aria-label="F♯maj7を聴く"]')!.click());
  expect(play).toHaveBeenLastCalledWith({ kind: "practice", id: "guided-course:lv3-map-preview" },
    expect.objectContaining({ chord: LEVEL_THREE_EXAMPLES[1]!.chord, explicitMidiNotes: LEVEL_THREE_EXAMPLES[1]!.notes }), expect.anything());
  expect(host.querySelector('[data-testid="course-progress"]')?.textContent).toBe("見本 2 / 4");
  await act(async () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
  expect(sessions()).toEqual(before);

  const stops = stop.mock.calls.length;
  vi.spyOn(playbackController, "getState").mockReturnValue({ status: "playing", source: { kind: "practice", id: "guided-course:lv3-map-preview" } });
  await act(async () => host.querySelector<HTMLButtonElement>('button[aria-label="ガイド練習へ戻る"]')!.click());
  expect(stop.mock.calls.length).toBeGreaterThan(stops);
  expect(host.querySelector('[data-testid="course-lv3-preview"]')).toBeNull();
  expect(lv3().getAttribute("data-state")).toBe("locked");
  expect(document.activeElement).toBe(tile());
  expect(sessions()).toEqual(before);
});
