import { useCallback } from "react";
import type { MutableRefObject } from "react";
import type { ToastFn } from "../../components/notifications";
import {
  buildRoleCorrectionLogEvents,
  fingerprintMidiBytes,
  type AnalysisSession,
  type SessionAnalysisRequest,
} from "../../domain/midi";
import { analysisSessionVoiceContributionPreset } from "../../domain/midi/preAnalysis";
import type { AnalyzeMidiOptions } from "../../domain/midi/types";
import { buildSplitAnalysisRequest, type PartSplits } from "../../domain/preAnalysisParts/splitSession";
import type { MidiProgressionAnalysis } from "../../domain/types";
import type { AppCopy } from "../../i18n";
import { partNames } from "../../components/pre-analysis/sessionView";
import { appendRoleCorrectionLog } from "../../storage/roleCorrectionLogStorage";
import { memoryEntryFor, rememberPreAnalysis } from "../../storage/preAnalysisMemory";
import { captureAnalysisRunSummary, type CaptureAnalysisRunSummary } from "./captureAnalysis";
import type { AnalysisSplitState } from "./captureSessionStore";

/**
 * V433 U19: the one analysis 「解析する」 and 「解析して保存」 both start — the same request, the same
 * records (rememberPreAnalysis, the role-correction log) and the same split bookkeeping.
 */

/** What the screen needs to save a quick save without waiting for the result to be drawn. */
export interface CaptureAnalysisPlan {
  readonly request: SessionAnalysisRequest;
  /** The result's fingerprint, as the analysis will report it. */
  readonly fingerprint: string;
  /** The line split the result screen takes its model from (undefined when no line is in effect). */
  readonly split: AnalysisSplitState | undefined;
}

/** The request and the bookkeeping for one analysis of the part screen (pure; throws like the analyser). */
export function captureAnalysisPlan(
  session: AnalysisSession,
  splits: PartSplits,
): CaptureAnalysisPlan {
  const split = buildSplitAnalysisRequest(session, splits);
  const request = split.request;
  const lineParts = split.excluded;
  const names = partNames(session);
  const channels = new Map(session.voices.map((voice) => [voice.id, voice.channel]));
  return {
    request,
    // The analysis reports the prepared fingerprint, or the file's own when nothing was prepared.
    fingerprint: request.options.analysisFingerprint ?? fingerprintMidiBytes(request.bytes),
    split: lineParts.length
      ? { fingerprint: request.options.analysisFingerprint, excluded: lineParts, map: split.map, names, channels }
      : undefined,
  };
}

export function useCaptureAnalysis({
  analyzeMidiBytesWithToast,
  setAnalysisSplit,
  setCompletedAnalysisSummary,
  setToast,
  copy,
  mountedRef,
}: {
  analyzeMidiBytesWithToast: (
    bytes: Uint8Array,
    fileName: string,
    options?: AnalyzeMidiOptions,
  ) => Promise<MidiProgressionAnalysis | undefined>;
  setAnalysisSplit: (split: AnalysisSplitState | undefined) => void;
  setCompletedAnalysisSummary: (summary: CaptureAnalysisRunSummary | undefined) => void;
  setToast: ToastFn;
  copy: AppCopy;
  mountedRef: MutableRefObject<boolean>;
}) {
  return useCallback(
    async (
      session: AnalysisSession,
      splits: PartSplits,
      options: { readonly onPlanned?: (plan: CaptureAnalysisPlan) => void } = {},
    ): Promise<MidiProgressionAnalysis | undefined> => {
      try {
        const plan = captureAnalysisPlan(session, splits);
        options.onPlanned?.(plan);
        const { request } = plan;
        const runSummary = captureAnalysisRunSummary(request);
        // Set before the analysis: the workspace takes its model once, when the result appears.
        setAnalysisSplit(plan.split);
        const lineParts = plan.split?.excluded ?? [];
        const roleEvents = buildRoleCorrectionLogEvents(session, new Date().toISOString());
        const analyzed = await analyzeMidiBytesWithToast(
          request.bytes,
          request.fileName,
          request.options,
        );
        if (!analyzed || !mountedRef.current) return undefined;
        // 「前回と同じ設定」: only the shape of the parts and what was chosen (never names or notes).
        rememberPreAnalysis(memoryEntryFor(
          session,
          Object.fromEntries(lineParts.map((part) => [part.partId, part.melodyFrom])),
          analysisSessionVoiceContributionPreset(session),
        ));
        setCompletedAnalysisSummary(runSummary);
        void appendRoleCorrectionLog(roleEvents)
          .catch(() => undefined);
        return analyzed;
      } catch (error) {
        setToast(error instanceof Error
          ? error.message
          : copy.toast.midiFailed, "error");
        return undefined;
      }
    },
    [analyzeMidiBytesWithToast, copy.toast.midiFailed, mountedRef, setAnalysisSplit, setCompletedAnalysisSummary, setToast],
  );
}
