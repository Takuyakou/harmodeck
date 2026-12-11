/** V420-REL 1-4: what the capture screen keeps while the player looks at another screen. */
import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import type { AnalysisSession } from "../../domain/midi";
import type { ExcludedPart, PartMap, PartSplits } from "../../domain/preAnalysisParts/splitSession";
import type { CaptureAnalysisRunSummary } from "./captureAnalysis";

/** What the analysis left out of a split part, kept after the analysis to put the notes back for display. */
export interface AnalysisSplitState {
  /** The analysis it belongs to: the result's `sourceFingerprint` is the request's `analysisFingerprint`. */
  fingerprint: string | undefined;
  excluded: readonly ExcludedPart[];
  map: PartMap;
  names: ReadonlyMap<string, string>;
  channels: ReadonlyMap<string, number>;
}

export interface CaptureSessionState {
  /** The song that is open (the pre-analysis session's own path). */
  readonly sourcePath: string | undefined;
  /** ② (the parts and their lines) — what the analysis reads. */
  readonly preAnalysisSession: AnalysisSession | undefined;
  /** The summary of the last analysis, so ② can say what it will re-read. */
  readonly completedAnalysisSummary: CaptureAnalysisRunSummary | undefined;
  /** 「線で分ける」: session-only, kept while the player goes to the Vault and comes back. */
  readonly partSplits: PartSplits;
  readonly analysisSplit: AnalysisSplitState | undefined;
  readonly setSourcePath: (path: string | undefined) => void;
  readonly setPreAnalysisSession: (session: AnalysisSession | undefined) => void;
  readonly setCompletedAnalysisSummary: (summary: CaptureAnalysisRunSummary | undefined) => void;
  readonly setPartSplits: (splits: PartSplits) => void;
  readonly setAnalysisSplit: (split: AnalysisSplitState | undefined) => void;
  /** Only a saved song, the App's capture reset, a new song or ②'s キャンセル calls this. */
  readonly clear: () => void;
}

export const captureSessionStore = createStore<CaptureSessionState>((set) => ({
  sourcePath: undefined,
  preAnalysisSession: undefined,
  completedAnalysisSummary: undefined,
  partSplits: {},
  analysisSplit: undefined,
  setSourcePath: (sourcePath) => set({ sourcePath }),
  setPreAnalysisSession: (preAnalysisSession) => set({ preAnalysisSession }),
  setCompletedAnalysisSummary: (completedAnalysisSummary) => set({ completedAnalysisSummary }),
  setPartSplits: (partSplits) => set({ partSplits }),
  setAnalysisSplit: (analysisSplit) => set({ analysisSplit }),
  clear: () => set({
    sourcePath: undefined,
    preAnalysisSession: undefined,
    completedAnalysisSummary: undefined,
    partSplits: {},
    analysisSplit: undefined,
  }),
}));

/** The store as React reads it (one value at a time, like the app's other stores). */
export function useCaptureSession<T>(selector: (state: CaptureSessionState) => T): T {
  return useStore(captureSessionStore, selector);
}

/** The screen starts over: a saved song, the App's reset, a new song, ②'s キャンセル. */
export function clearCaptureSession(): void {
  captureSessionStore.getState().clear();
}
