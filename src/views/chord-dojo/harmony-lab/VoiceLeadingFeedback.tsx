import type { VoiceLeadingStatus } from "../../../domain/harmonyLab/voiceLeadingJudge";

/**
 * P27-01: the one line under the practice cards. The badge says what the judge saw (MIDI waiting, settling, a missing
 * tone, a wrong extra, a voice hint, a pass) and the text stays one line; the hint of the last pass is kept here too.
 */
export type HarmonyFeedbackStatus = "idle" | VoiceLeadingStatus | "complete";

const BADGE: Readonly<Record<HarmonyFeedbackStatus, string>> = {
  idle: "MIDI 待機",
  waiting: "MIDI 待機",
  settling: "確認中",
  incomplete: "あと少し",
  wrong: "もう一度",
  "voice-hint": "惜しい",
  "pass-with-hint": "OK",
  pass: "合いました",
  complete: "1周しました",
};

const DEFAULT_LINE: Readonly<Record<HarmonyFeedbackStatus, string>> = {
  idle: "表示された鍵盤を順番に弾いてください",
  waiting: "表示された鍵盤を順番に弾いてください",
  settling: "離しかけている音を確かめています",
  incomplete: "和音の構成音がそろうと次へ進みます",
  wrong: "音を確かめて、もう一度",
  "voice-hint": "和音は合っています。声部の動きを確かめましょう",
  "pass-with-hint": "和音は合っています。声部のヒントも見ておきましょう",
  pass: "合いました。次の和音へ",
  complete: "この形を1周しました",
};

export interface VoiceLeadingFeedbackProps {
  readonly status: HarmonyFeedbackStatus;
  /** The judged message (a wrong extra, a missing tone, a forbidden 5th). */
  readonly message?: string;
  /** The kept advice of the previous `コード一致` pass. */
  readonly hint?: string;
  /** What to do now (e.g. 「G メジャーの D7 → G を記憶から弾いてください」). */
  readonly instruction: string;
  /** The completion of this pass was written to the Harmony Lab file. */
  readonly recorded?: boolean;
}

export function VoiceLeadingFeedback({ status, message, hint, instruction, recorded = false }: VoiceLeadingFeedbackProps) {
  const line = status === "idle" || status === "waiting" || status === "complete" ? undefined : message;
  const text = status === "complete" && recorded
    ? "この形を1周して、記録しました。最初からやり直すともう一度練習できます"
    : line ?? (status === "idle" || status === "waiting" ? instruction : DEFAULT_LINE[status]);
  return <div className="hl-feedback" data-testid="harmony-lab-feedback" data-status={status} role="status" aria-live="polite">
    <span className="hl-feedback-badge" data-status={status}>{BADGE[status]}</span>
    <span className="hl-feedback-text">{text}</span>
    {status !== "complete" && hint ? <span className="hl-feedback-hint" data-testid="harmony-lab-feedback-hint">声部のヒント：{hint}</span> : null}
  </div>;
}
