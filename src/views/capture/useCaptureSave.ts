import { useState, type MutableRefObject } from "react";
import type { ToastFn } from "../../components/notifications";
import { buildCorrectionEvents } from "../../domain/midi";
import { resolveImportKey } from "../../domain/importKeyResolution";
import {
  buildProgressionSaveFeedbackEvent,
  type CorrectionPropagationFeedbackEvent,
  type PersistedAnalysisFeedbackEvent,
} from "../../domain/midi/analysisFeedback";
import { buildLabelCorrectionLogs } from "../../domain/midi/labelCorrectionLog";
import { hasProgressionEdits, type EditableProgression } from "../../domain/progressionEditing";
import type { SourceBasslineSnapshotV1 } from "../../domain/sourceBassline";
import type { BeatRange } from "../../domain/correction/barMap";
import type { MidiProgressionAnalysis, ProgressionBlockCandidate, Status } from "../../domain/types";
import type { AppCopy } from "../../i18n";
import { appendAnalysisFeedback } from "../../storage/analysisFeedbackStorage";
import { appendLabelCorrectionLogs } from "../../storage/labelCorrectionLogStorage";
import type { AnalysisState, CaptureIdeaCommitResult, ProgressionSaveMetadata, SongIdeaDraft } from "../../store/vaultStore";

type CreateIdeaFromDraft = (draft: {
  title: string;
  status?: Status;
  bpm?: number;
  key?: string;
  chordMemo?: string;
  nextAction?: string;
  progressionBlock?: ProgressionBlockCandidate;
  progressionAnalysis?: MidiProgressionAnalysis;
  progressionMetadata?: ProgressionSaveMetadata;
}, options?: { stayOnCapture?: boolean }) => string | undefined;

interface NewCaptureSaveOptions {
  stayOnCapture?: boolean;
  bpm?: number;
  memoNote?: string;
  removedBars?: readonly BeatRange[];
  silent?: boolean;
}

type AppendBlockToIdea = (
  ideaId: string,
  block: ProgressionBlockCandidate,
  analysis?: MidiProgressionAnalysis,
  metadata?: ProgressionSaveMetadata,
) => boolean;

/**
 * Capture save: a new Idea or an existing one, the correction records that go
 * with it, and the save notices and errors. Moved out of CaptureView unchanged
 * (P10.0-02); the new workspace will save through the same two functions.
 */
export function useCaptureSave({
  analysis,
  createIdeaFromDraft,
  appendBlockToIdea,
  sourcePath,
  setToast,
  copy,
  mountedRef,
}: {
  analysis: AnalysisState;
  createIdeaFromDraft: CreateIdeaFromDraft;
  appendBlockToIdea: AppendBlockToIdea;
  sourcePath: string | undefined;
  setToast: ToastFn;
  copy: AppCopy;
  mountedRef: MutableRefObject<boolean>;
}) {
  const captureViewMountedRef = mountedRef;
  const [persistenceError, setPersistenceError] = useState<string>();

  function confirmAggregateSourceBasslineOmission(): boolean {
    return globalThis.confirm("元ベースラインを含めるとDeck全体が16 MiBを超えます。コード進行だけを保存しますか？");
  }
  function announcePersistenceError(message: string): void {
    queueMicrotask(() => {
      if (!captureViewMountedRef.current) return;
      setPersistenceError(message);
      setToast(message, "error");
    });
  }
  function newSave(
    candidate: ProgressionBlockCandidate,
    title: string,
    nextAction: string,
    userVerified: boolean,
    original: ProgressionBlockCandidate,
    editable: EditableProgression,
    propagationEvents: readonly CorrectionPropagationFeedbackEvent[],
    userEditedOverride?: boolean,
    sourceBassline?: SourceBasslineSnapshotV1,
    options?: NewCaptureSaveOptions,
  ) {
    const removedBars = options?.removedBars ?? [];
    const userEdited = userEditedOverride ?? hasProgressionEdits(editable);
    const keyDecision = resolveImportKey({
      existingKey: analysis.result?.detectedKey,
      chords: candidate.chords.map(event => event.chord),
    });
    const draft = {
      title,
      status: "idea" as const,
      bpm: options?.bpm ?? (analysis.result?.tempoDiagnostics?.provenance === "SMF_DEFAULT"
        ? undefined : analysis.result?.bpm),
      key: keyDecision.key,
      chordMemo: candidate.summaryText,
      nextAction,
      progressionBlock: candidate,
      progressionAnalysis: withTempo(analysis.result, options?.bpm),
      progressionMetadata: { sourcePath, userEdited, userVerified, ...(options?.memoNote ? { memoNote: options.memoNote } : {}), ...(removedBars.length ? { removedBars } : {}), ...(sourceBassline ? { sourceBassline } : {}) },
    };
    const record = () => {
      persistCorrectionEvents([
        ...correctionEvents(original, candidate, editable, removedBars),
        ...propagationEvents,
        ...progressionSaveFeedback(original, candidate, editable, userEdited, userVerified, removedBars),
      ]);
      persistLabelCorrectionLogs(original, editable, removedBars);
    };
    return { draft, record };
  }
  function saveNew(...args: Parameters<typeof newSave>): string | undefined {
    setPersistenceError(undefined);
    const { draft, record } = newSave(...args);
    const options = args[9];
    const legacy: Parameters<CreateIdeaFromDraft>[0] = {
      ...draft,
      progressionMetadata: {
        ...draft.progressionMetadata,
        onPersistenceError: announcePersistenceError,
        ...(draft.progressionMetadata.sourceBassline ? { confirmSourceBasslineOmission: confirmAggregateSourceBasslineOmission } : {}),
      },
    };
    const id = options?.stayOnCapture ? createIdeaFromDraft(legacy, { stayOnCapture: true }) : createIdeaFromDraft(legacy);
    if (id) {
      record();
      if (!options?.silent) setToast(copy.capture.workspaceSavedToVault, "success");
      return id;
    }
    if (!options?.silent) setToast(copy.capture.createFailed, "error");
    return undefined;
  }
  async function saveNewDurable(
    commit: (draft: SongIdeaDraft) => Promise<CaptureIdeaCommitResult>,
    ...args: Parameters<typeof newSave>
  ): Promise<CaptureIdeaCommitResult> {
    const { draft, record } = newSave(...args);
    // No success, label feedback or toast before the durable writer's positive receipt.
    const result = await commit(draft);
    if (result.ok) {
      try { record(); }
      catch { setToast(copy.capture.feedbackSaveFailed, "error"); }
    }
    return result;
  }

  function correctionEvents(
    original: ProgressionBlockCandidate,
    edited: ProgressionBlockCandidate,
    editable: EditableProgression,
    removedBars: readonly BeatRange[] = [],
  ) {
    if (!analysis.result) {
      return [];
    }
    return buildCorrectionEvents(
      original,
      edited,
      analysis.result,
      editable.slots.map((slot) => slot.editSource),
      editable.slots.map((slot) => slot.quickCandidateSelection),
      removedBars,
    );
  }

  function persistCorrectionEvents(events: readonly PersistedAnalysisFeedbackEvent[]) {
    if (events.length === 0) {
      return;
    }
    void appendAnalysisFeedback(events)
      .catch((error) => setToast(error instanceof Error ? error.message : copy.capture.feedbackSaveFailed, "error"));
  }

  function progressionSaveFeedback(
    original: ProgressionBlockCandidate,
    saved: ProgressionBlockCandidate,
    editable: EditableProgression,
    userEdited: boolean,
    userVerified: boolean,
    removedBars: readonly BeatRange[] = [],
  ): PersistedAnalysisFeedbackEvent[] {
    if (!analysis.result) return [];
    const event = buildProgressionSaveFeedbackEvent(
      original,
      saved,
      analysis.result,
      editable.slots.map((slot) => slot.editSource),
      {
        occurredAt: new Date().toISOString(),
        userEdited,
        userVerified,
        ...(removedBars.length ? { removedBars } : {}),
      },
    );
    return event ? [event] : [];
  }

  function persistLabelCorrectionLogs(
    original: ProgressionBlockCandidate,
    editable: EditableProgression,
    removedBars: readonly BeatRange[] = [],
  ) {
    if (!analysis.result) return;
    const events = buildLabelCorrectionLogs(original, editable, analysis.result, {
      analyzerMode: "phase4-v1",
      occurredAt: new Date().toISOString(),
      ...(removedBars.length ? { removedBars } : {}),
    });
    void appendLabelCorrectionLogs(events)
      .catch(() => setToast(copy.capture.feedbackSaveFailed, "error"));
  }

  function appendExisting(
    candidate: ProgressionBlockCandidate,
    original: ProgressionBlockCandidate,
    editable: EditableProgression,
    ideaId: string,
    userVerified: boolean,
    propagationEvents: readonly CorrectionPropagationFeedbackEvent[],
    userEditedOverride?: boolean,
    sourceBassline?: SourceBasslineSnapshotV1,
    options?: { bpm?: number; memoNote?: string; removedBars?: readonly BeatRange[] },
  ): boolean {
    setPersistenceError(undefined);
    if (!ideaId) {
      setToast(copy.capture.chooseIdeaFirst);
      return false;
    }
    const removedBars = options?.removedBars ?? [];

    const appended = appendBlockToIdea(ideaId, candidate, withTempo(analysis.result, options?.bpm), {
      sourcePath,
      userEdited: userEditedOverride ?? hasProgressionEdits(editable),
      userVerified,
      onPersistenceError: announcePersistenceError,
      ...(options?.memoNote ? { memoNote: options.memoNote } : {}),
      ...(removedBars.length ? { removedBars } : {}),
      ...(sourceBassline ? { sourceBassline, confirmSourceBasslineOmission: confirmAggregateSourceBasslineOmission } : {}),
    });
    if (appended) {
      const userEdited = userEditedOverride ?? hasProgressionEdits(editable);
      persistCorrectionEvents([
        ...correctionEvents(original, candidate, editable, removedBars),
        ...propagationEvents,
        ...progressionSaveFeedback(
          original,
          candidate,
          editable,
          userEdited,
          userVerified,
          removedBars,
        ),
      ]);
      persistLabelCorrectionLogs(original, editable, removedBars);
      setToast(copy.toast.blockSaved, "success");
      return true;
    }
    setToast(copy.capture.appendFailed, "error");
    return false;
  }

  return { persistenceError, saveNew, saveNewDurable, appendExisting };
}

/**
 * P10.1 §12.4: a tempo a person set in the workspace goes with the saved progression.
 * The store keeps an analysis bpm unless its runtime-only diagnostics say the MIDI had
 * no tempo, so the copy carries the set tempo without those diagnostics.
 */
export function withTempo(result: MidiProgressionAnalysis | undefined, bpm: number | undefined): MidiProgressionAnalysis | undefined {
  if (!result || bpm === undefined) return result;
  const { tempoDiagnostics: _diagnostics, ...rest } = result;
  return { ...rest, bpm };
}
