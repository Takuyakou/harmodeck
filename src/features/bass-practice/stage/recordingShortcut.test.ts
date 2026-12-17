import { describe, expect, it } from "vitest";
import { stageRecordingAction, stageRecordingHint } from "./recordingShortcut";

type Input = Parameters<typeof stageRecordingAction>[0];
const ready: Input = {
  step: 0, phase: "idle", canStartTake: true, unavailable: false,
  running: false, selfPlaying: false, recordedAnswer: false,
};

describe("the Bass stage recording button, help and R share a single action", () => {
  it.each([
    { label: "before listening or identifying", input: { canStartTake: false } },
    { label: "while the first microphone permission is pending", input: { running: true } },
    { label: "while counting or recording", input: { step: 1, phase: "recording", running: true } },
    { label: "during playback without recording", input: { step: 1, selfPlaying: true } },
    { label: "after refusal, missing device or unavailable recorder", input: { step: 1, phase: "failed", unavailable: true } },
    { label: "when a failed exercise no longer has a usable target", input: { step: 1, phase: "failed", canStartTake: false } },
    { label: "on a manual review", input: { step: 2, recordedAnswer: false } },
    { label: "on Root Motion while the review is locked for storage", input: { step: 2, phase: "done", recordedAnswer: true, canStartTake: false } },
  ] satisfies readonly { label: string; input: Partial<Input> }[])("stays unavailable $label", ({ input }) => {
    const action = stageRecordingAction({ ...ready, ...input });
    expect(action).toBeUndefined();
    expect(stageRecordingHint(action)).toBeUndefined();
  });

  it("restores the existing initial action on a fresh, usable exercise after permission is restored", () => {
    expect(stageRecordingAction({ ...ready, unavailable: true })).toBeUndefined();
    expect(stageRecordingAction(ready)).toBe("record");
    expect(stageRecordingHint(stageRecordingAction(ready))).toBe("R 録って弾く");
  });

  it("offers a recoverable failure retry and keeps a successful recording's retake separate", () => {
    const failed = stageRecordingAction({ ...ready, step: 1, phase: "failed" });
    const judged = stageRecordingAction({ ...ready, step: 2, phase: "done", recordedAnswer: true });
    expect(failed).toBe("retry");
    expect(stageRecordingHint(failed)).toBe("R もう一度録る");
    expect(judged).toBe("retake");
    expect(stageRecordingHint(judged)).toBe("R 録り直す");
  });
});
