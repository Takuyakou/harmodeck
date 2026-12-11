import type { SessionAnalysisRequest } from "../../domain/midi";

/**
 * V433 U19: the analysis both buttons start and the words the result screen shows about it.
 * Moved out of CaptureView so the analysis request and its records are made in one place.
 */

/** What the analysis left out of a split part, kept after the analysis to put the notes back for display. */
export interface CaptureAnalysisRunSummary {
  preset: "standard" | "harmonic-core";
  amplifiedVoiceCount: number;
  reducedVoiceCount: number;
  excludedVoiceCount: number;
}

export function captureAnalysisRunSummary(
  request: Pick<SessionAnalysisRequest, "options">,
): CaptureAnalysisRunSummary {
  const voices = request.options.analysisInput?.voices ?? [];
  const roles = voices.map((voice) => voice.inferredRole);
  return {
    preset: request.options.analysisInput?.voiceContributionPreset === "harmonic-core"
      ? "harmonic-core"
      : "standard",
    amplifiedVoiceCount: roles.filter((role) =>
      role === "harmony" || role === "pad").length,
    reducedVoiceCount: roles.filter((role) =>
      role === "melody" || role === "mixed").length,
    excludedVoiceCount: roles.filter((role) =>
      role === "bass" || role === "percussion").length,
  };
}

/** 「標準モードで解析済み」「和声コアで解析済み」 — the result screen's file bar. */
export function captureAnalysisRunCopy(
  summary: CaptureAnalysisRunSummary,
): { title: string; description: string } {
  if (summary.preset === "standard") {
    return {
      title: "標準モードで解析済み",
      description: "この結果には標準のVoice重み付けが適用されています。",
    };
  }
  return {
    title: "和声コアで解析済み",
    description: [
      `和声を強調 ${summary.amplifiedVoiceCount} Voice`,
      `メロディ系を抑制 ${summary.reducedVoiceCount} Voice`,
      `ベース／ドラムを除外 ${summary.excludedVoiceCount} Voice`,
      "候補が同じでも内部の重み付けには反映されています。",
    ].join("・"),
  };
}
