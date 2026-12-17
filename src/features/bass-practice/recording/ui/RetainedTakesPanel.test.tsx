// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, test, vi } from "vitest";
import { RetainedTakesPanel } from "./RetainedTakesPanel";
import { InMemoryRecordingStore, PersistentRecordingTakeRepository } from "../application/recordingStore";
import { FakePlayer } from "../application/playback";
import type { KeepContext, RecordingTake } from "../application/ports";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean })
  .IS_REACT_ACT_ENVIRONMENT = true;

const CONTEXT: KeepContext = {
  practiceSessionId: "s1",
  exerciseSignature: "degree:x",
  mode: "degree",
  inputDeviceName: "Input",
  playedBackBeforeReview: true,
};

function take(bytes = 800): RecordingTake {
  return {
    data: new Uint8Array(bytes),
    metadata: { mimeType: "audio/webm;codecs=opus", durationMs: 2_500, byteSize: bytes, channelMode: "mono-sum", resolvedChannel: "mono-sum", startOffsetMs: 0 },
  };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

async function render(node: React.ReactElement) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => { root.render(node); await flush(); });
  return { container, root };
}

async function click(container: HTMLElement, testId: string) {
  const button = container.querySelector(`[data-testid=${testId}]`) as HTMLButtonElement | null;
  await act(async () => { button?.click(); await flush(); });
}

describe("RetainedTakesPanel", () => {
  test("renders nothing when empty (additive) and when the flag is off", async () => {
    const empty = new PersistentRecordingTakeRepository(new InMemoryRecordingStore());
    const { container, root } = await render(<RetainedTakesPanel repository={empty} enabledOverride />);
    expect(container.textContent).toBe("");
    await act(async () => root.unmount());

    const store = new InMemoryRecordingStore();
    const repo = new PersistentRecordingTakeRepository(store);
    await repo.keep(take(), CONTEXT);
    const off = await render(<RetainedTakesPanel repository={repo} enabledOverride={false} />);
    expect(off.container.textContent).toBe("");
    await act(async () => off.root.unmount());
    document.body.replaceChildren();
  });

  test("lists a kept take with honest facts, plays and deletes it", async () => {
    const store = new InMemoryRecordingStore();
    const repo = new PersistentRecordingTakeRepository(store);
    const id = await repo.keep(take(), CONTEXT);
    const player = new FakePlayer();
    const { container, root } = await render(<RetainedTakesPanel repository={repo} takePlayer={player} enabledOverride />);

    expect(container.querySelector("[data-testid=retained-take]")).not.toBeNull();
    expect(container.textContent).toContain("度数");
    expect(container.textContent).not.toContain("Accuracy");
    expect(container.textContent).not.toContain("Score");
    expect(container.querySelector("[data-testid=retained-capacity]")?.textContent).toContain("MB");

    await click(container, "retained-take-play");
    expect(player.playing).toBe(true);
    expect(container.querySelector("[data-testid=retained-take-play]")?.getAttribute("aria-pressed")).toBe("true");
    await click(container, "retained-take-play");
    expect(player.playing).toBe(false);
    expect(container.querySelector("[data-testid=retained-take-play]")?.getAttribute("aria-pressed")).toBe("false");
    expect(await repo.list()).toHaveLength(1); // Stopping playback never changes kept recordings.

    await click(container, "retained-take-delete");
    await click(container, "retained-take-confirm-delete");
    expect(container.querySelector("[data-testid=retained-take]")).toBeNull();
    expect(await repo.list()).toHaveLength(0);
    void id;
    await act(async () => root.unmount());
    document.body.replaceChildren();
  });

  test("disables Play only for a confirmed missing binary and still allows explicit deletion", async () => {
    const store = new InMemoryRecordingStore();
    let seq = 0;
    const repo = new PersistentRecordingTakeRepository(store, () => `test-${++seq}`);
    const missing = await repo.keep(take(), CONTEXT);
    const usable = await repo.keep(take(), CONTEXT);
    store.dropBinary(missing);
    const player = new FakePlayer();
    const { container, root } = await render(<RetainedTakesPanel repository={repo} takePlayer={player} enabledOverride />);
    const row = (id: string) => container.querySelector<HTMLElement>(`[data-recording-id="${id}"]`)!;
    const play = (id: string) => row(id).querySelector<HTMLButtonElement>("[data-testid=retained-take-play]")!;
    await click(row(missing), "retained-take-play");
    const alert = row(missing).querySelector("[data-testid=retained-take-unavailable]");
    expect(alert?.textContent).toBe("録音を利用できません。削除は可能です。");
    expect(play(missing).getAttribute("aria-describedby")).toBe(alert?.id);
    expect(play(missing).disabled).toBe(true);
    expect(play(usable).disabled).toBe(false);
    expect(player.playing).toBe(false);
    await click(row(usable), "retained-take-play");
    expect(player.playing).toBe(true);
    expect(play(missing).disabled).toBe(true);
    expect(await repo.listStored()).toHaveLength(2);
    await click(row(missing), "retained-take-delete");
    await act(async () => { [...row(missing).querySelectorAll("button")].find(x => x.textContent === "やめる")?.click(); await flush(); });
    expect(await repo.listStored()).toHaveLength(2);
    await click(row(missing), "retained-take-delete");
    await click(row(missing), "retained-take-confirm-delete");
    expect((await repo.listStored()).map(x => x.recordingId)).toEqual([usable]);
    expect(player.playing).toBe(true);
    await act(async () => root.unmount());
    document.body.replaceChildren();
  });

  test("a rejected read leaves Play available for a successful retry", async () => {
    const repo = new PersistentRecordingTakeRepository(new InMemoryRecordingStore());
    await repo.keep(take(), CONTEXT);
    vi.spyOn(repo, "load").mockRejectedValueOnce(new Error("Synthetic storage rejection"));
    const player = new FakePlayer();
    const { container, root } = await render(<RetainedTakesPanel repository={repo} takePlayer={player} enabledOverride />);
    const play = container.querySelector<HTMLButtonElement>("[data-testid=retained-take-play]")!;
    await click(container, "retained-take-play");
    expect(container.querySelector("[data-testid=retained-take-read-error]")?.textContent).toBe("録音を読み込めませんでした。もう一度お試しください。");
    expect(container.querySelector("[data-testid=retained-take-unavailable]")).toBeNull();
    expect(play.disabled).toBe(false);
    await click(container, "retained-take-play");
    expect(player.playing).toBe(true);
    expect(container.querySelector("[role=alert]")).toBeNull();
    expect(await repo.listStored()).toHaveLength(1);
    await act(async () => root.unmount());
    document.body.replaceChildren();
  });
});
