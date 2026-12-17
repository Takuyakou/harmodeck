import type { StageStep } from "./Stage";
import type { JudgedTakePhase } from "./useJudgedTake";

export type StageRecordingAction = "record" | "retry" | "retake";

/** The visible opportunity to record is also the only condition that lets R start a take. */
export function stageRecordingAction({
  step, phase, canStartTake, unavailable, running, selfPlaying, recordedAnswer,
}: {
  readonly step: StageStep;
  readonly phase: JudgedTakePhase;
  readonly canStartTake: boolean;
  readonly unavailable: boolean;
  readonly running: boolean;
  readonly selfPlaying: boolean;
  readonly recordedAnswer: boolean;
}): StageRecordingAction | undefined {
  if (!canStartTake || unavailable || running || selfPlaying) return undefined;
  if (step === 0) return "record";
  if (step === 1) return phase === "failed" ? "retry" : undefined;
  return recordedAnswer ? "retake" : undefined;
}

export function stageRecordingHint(action: StageRecordingAction | undefined): string | undefined {
  if (action === "record") return "R 録って弾く";
  if (action === "retry") return "R もう一度録る";
  if (action === "retake") return "R 録り直す";
  return undefined;
}
