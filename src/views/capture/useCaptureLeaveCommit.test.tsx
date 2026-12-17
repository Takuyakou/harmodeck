// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import type { CaptureIdeaCommitResult } from "../../store/vaultStore";
import { useCaptureLeaveCommit } from "./useCaptureLeaveCommit";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Commit = Parameters<typeof useCaptureLeaveCommit>[0];
async function mount(writer: Commit) {
  const div = document.createElement("div");
  document.body.append(div);
  const root = createRoot(div);
  let flow!: ReturnType<typeof useCaptureLeaveCommit>;
  function ReadFlow() { flow = useCaptureLeaveCommit(writer); return null; }
  await act(async () => root.render(<ReadFlow />));
  return { get flow() { return flow; }, async dispose() { await act(async () => root.unmount()); div.remove(); } };
}
function deferred() {
  let finish!: (value: CaptureIdeaCommitResult) => void;
  return { promise: new Promise<CaptureIdeaCommitResult>((resolve) => { finish = resolve; }), finish: (result: CaptureIdeaCommitResult) => finish(result) };
}
const draft = { title: "合成: 未保存の名前" };
const success = (id: string): CaptureIdeaCommitResult => ({ ok: true, ideaId: id, blockId: "synthetic-block" });

describe("Capture leave is gated on a durable acknowledgment", () => {
  it("retries the original attempt, never leaves or duplicates while in flight, leaves only once after ack", async () => {
    const rejected = deferred(), retried = deferred();
    const writer = vi.fn<Commit>().mockReturnValueOnce(rejected.promise).mockReturnValueOnce(retried.promise);
    const host = await mount(writer);
    const original = vi.fn(), stray = vi.fn();
    try {
      await act(async () => { host.flow.open(original, null); });
      expect(host.flow.reviewing).toBe(true);
      const pending = host.flow.commit(draft);
      expect(host.flow.blocksNavigation()).toBe(true);
      expect(host.flow.cancel()).toBe(false);
      expect(host.flow.open(stray, null)).toBe(false);
      expect(host.flow.acknowledge(true)).toBe(false);
      await expect(host.flow.commit(draft)).resolves.toMatchObject({ ok: false, reason: "busy" });
      expect(writer).toHaveBeenCalledTimes(1);
      const attemptId = writer.mock.calls[0]![1];
      await act(async () => { rejected.finish({ ok: false, reason: "persistence", message: "合成書込エラー" }); });
      await expect(pending).resolves.toMatchObject({ ok: false, message: "合成書込エラー" });
      expect(host.flow.reviewing).toBe(true);
      expect(original).not.toHaveBeenCalled();
      const retry = host.flow.commit(draft);
      expect(writer).toHaveBeenNthCalledWith(2, draft, attemptId);
      await act(async () => { retried.finish(success(attemptId)); });
      await expect(retry).resolves.toMatchObject({ ok: true });
      expect(original).not.toHaveBeenCalled();
      await act(async () => { expect(host.flow.acknowledge(true)).toBe(true); });
      expect(original).toHaveBeenCalledTimes(1);
      expect(stray).not.toHaveBeenCalled();
      expect(host.flow.acknowledge(true)).toBe(false);
      expect(original).toHaveBeenCalledTimes(1);
    } finally { await host.dispose(); }
  });

  it("does not leave for a saved range, and Cancel restores the original control without writing", async () => {
    const writer = vi.fn<Commit>(async (_draft, id) => success(id));
    const host = await mount(writer);
    const onRoute = vi.fn();
    const invoker = document.createElement("button");
    document.body.append(invoker);
    try {
      await act(async () => { host.flow.open(onRoute, invoker); });
      await act(async () => { expect(host.flow.cancel()).toBe(true); });
      expect(document.activeElement).toBe(invoker);
      expect(writer).not.toHaveBeenCalled();
      await act(async () => { host.flow.open(onRoute, invoker); });
      await expect(host.flow.commit(draft)).resolves.toMatchObject({ ok: true });
      await act(async () => { expect(host.flow.acknowledge(false)).toBe(true); });
      expect(host.flow.reviewing).toBe(false);
      expect(onRoute).not.toHaveBeenCalled();
    } finally { invoker.remove(); await host.dispose(); }
  });
});
