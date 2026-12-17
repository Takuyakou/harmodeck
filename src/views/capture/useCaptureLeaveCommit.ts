import { useRef, useState } from "react";
import type { CaptureIdeaCommitResult, SongIdeaDraft } from "../../store/vaultStore";

export type CommitCaptureIdea = (draft: SongIdeaDraft, attemptId: string) => Promise<CaptureIdeaCommitResult>;

interface Request {
  readonly resume: () => void;
  readonly invoker: HTMLElement | null;
  attemptId?: string;
  phase: "review" | "writing" | "acknowledged";
}

/** The route is a one-shot continuation, independent of how an ordinary Capture save navigates. */
export function useCaptureLeaveCommit(write: CommitCaptureIdea) {
  const request = useRef<Request>();
  const [reviewing, setReviewing] = useState(false);
  const blocksNavigation = () => request.current !== undefined && request.current.phase !== "review";
  function open(resume: () => void, invoker: HTMLElement | null): boolean {
    if (blocksNavigation()) return false;
    request.current = { resume, invoker, phase: "review" };
    setReviewing(true);
    return true;
  }
  function cancel(restoreFocus = true): boolean {
    const current = request.current;
    if (!current || current.phase !== "review") return false;
    request.current = undefined;
    setReviewing(false);
    if (restoreFocus && current.invoker?.isConnected) current.invoker.focus({ preventScroll: true });
    return true;
  }
  async function commit(draft: SongIdeaDraft): Promise<CaptureIdeaCommitResult> {
    const current = request.current;
    if (!current || current.phase !== "review") {
      return { ok: false, reason: "busy", message: "保存を始められません。保存欄を確認してください。" };
    }
    current.phase = "writing";
    try {
      const result = await write(draft, current.attemptId ??= crypto.randomUUID());
      current.phase = result.ok ? "acknowledged" : "review";
      return result;
    } catch {
      current.phase = "review";
      return { ok: false, reason: "persistence", message: "保存を確認できませんでした。もう一度お試しください。" };
    }
  }
  function acknowledge(whole: boolean): boolean {
    const current = request.current;
    if (!current || current.phase !== "acknowledged") return false;
    request.current = undefined;
    setReviewing(false);
    if (whole) current.resume();
    return true;
  }
  return { reviewing, open, cancel, commit, acknowledge, blocksNavigation };
}
