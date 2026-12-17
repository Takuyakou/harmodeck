import { ConfirmDialog } from "../components/ConfirmDialog";
import { useOptionalNotify, type ToastFn } from "../components/notifications";
import { textPreviewNotes } from "../domain/textVoicingAvailability";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useEdition } from "../components/AppShell";
import { createPortal } from "react-dom";
import {
  beatsPerBar as beatsPerBarFor,
  removeMidiSource,
  type AnalysisSession,
} from "../domain/midi";
import type { AnalysisInput, AnalyzeMidiOptions } from "../domain/midi/types";
import { formatProgressionText } from "../domain/progressionText";
import type {
  ChordVoicingMemory,
  MidiProgressionAnalysis,
  ProgressionBlockCandidate,
  SongIdea,
  Status,
} from "../domain/types";
import type { AnalysisState, CaptureIdeaCommitResult, ProgressionSaveMetadata, SongIdeaDraft, TextBatchSavedIdea, TextBatchSaveResult, TextProgressionIdeaDraft } from "../store/vaultStore";
import type { TextProgressionEvent } from "../domain/textProgression";
import type { ExtendedTextResult } from "../domain/extendedTextProgression";
import { extendedTextSaveData } from "../domain/extendedTextSave";
import { evaluateExtendedTextPractice } from "../domain/extendedTextPractice";
import { type AppCopy } from "../i18n";
import { playbackController, type PlaybackController } from "../audio/playbackController";
import { usePreviewSound } from "../components/PreviewSoundProvider";
import {
  CaptureInputModeSelector,
  type CaptureInputMode,
} from "../components/capture/CaptureInputModeSelector";
import {
  TextProgressionCapturePanel,
  type TextProgressionConvertedDraft,
} from "../components/capture/TextProgressionCapturePanel";
import { textProgressionDraftSavePayload } from "../domain/textProgressionDraft";
import type { TasteBlock } from "../domain/nextChordSuggestions/tasteProfile";
import type { TextIntakeSeed } from "../domain/customDrill/intake";
import type { TextBatchSaveDraft } from "../domain/textBatch";
import { PreAnalysisWorkspace } from "../components/pre-analysis/PreAnalysisWorkspace";
import { Button, LoadingState, StatusMessage } from "../components/ui";
import { useWorkspaceBassline } from "./capture/workspaceBassline";
import { useCaptureIntake } from "./capture/useCaptureIntake";
import { clearCaptureSession, useCaptureSession, type AnalysisSplitState } from "./capture/captureSessionStore";
import { useCaptureSave } from "./capture/useCaptureSave";
import { CaptureEntry } from "./capture/CaptureEntry";
import { CorrectionWorkspace } from "../components/correction-workspace/CorrectionWorkspace";
import { deriveSplitSession } from "../domain/preAnalysisParts/splitSession";
import { captureAnalysisRunCopy } from "./capture/captureAnalysis";
import { useCaptureAnalysis } from "./capture/useCaptureAnalysis";
import {
  buildCaptureCorrectionModel,
  buildCaptureSaveTitle,
  buildWorkspaceSaveFromAnalysis,
} from "./capture/workspaceSave";
import type { SaveProblem } from "../domain/correction/saveCandidate";
import {
  captureAnalysisIdentity,
  captureFullTimelineSource,
  stopCapturePlayback,
  type CaptureAnalysisProgressStage,
} from "./capture/captureRuntime";

interface CaptureViewProps {
  initialInputMode?: CaptureInputMode;
  /** V420-CD-5: a chord progression opens the text intake with its own text, title and memo. */
  textIntakeSeed?: TextIntakeSeed;
  ideas: SongIdea[];
  analysis: AnalysisState;
  analyzeMidiBytes: (
    bytes: Uint8Array,
    options?: AnalyzeMidiOptions,
  ) => MidiProgressionAnalysis | undefined;
  clearAnalysis: () => void;
  createIdeaFromDraft: (draft: {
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
  /** P10.0-06/07: operations in the correction workspace not saved yet (App's leave guard). */
  onWorkspaceDirtyChange?: (unsavedCount: number) => void;
  leaveSave?: {
    commit: (draft: SongIdeaDraft) => Promise<CaptureIdeaCommitResult>;
    cancel: (restoreFocus?: boolean) => boolean;
    acknowledge: (whole: boolean) => void;
  };
  appendBlockToIdea: (
    ideaId: string,
    block: ProgressionBlockCandidate,
    analysis?: MidiProgressionAnalysis,
    metadata?: ProgressionSaveMetadata,
  ) => boolean;
  createIdeaFromTextProgression?: (
    draft: TextProgressionIdeaDraft,
  ) => string | SavedTextProgressionTarget | undefined;
  /** V433 U20: the batch save — one Deck change for N progressions (all or nothing). */
  createIdeasFromTextProgressions?: (
    drafts: readonly TextBatchSaveDraft[],
    options?: { readonly folderId?: string },
  ) => TextBatchSaveResult | undefined;
  /** V433 U20: 「取り消す」 — the batch's ideas that nobody changed since the save. */
  removeTextBatchIdeas?: (saved: readonly TextBatchSavedIdea[]) => { readonly removed: number; readonly kept: number };
  /** V433 U20: the Deck's folders and a light 16 MiB estimate for the batch list. */
  folders?: readonly { readonly id: string; readonly name: string }[];
  textBatchRoom?: (bytesEach: number, count: number) => { readonly over: boolean; readonly maxIdeas: number };
  /** V433 U20: 「開く」 after a batch save — show that folder in the Deck. */
  onOpenTextBatchFolder?: (folderId?: string) => void;
  appendTextProgressionToIdea?: (
    ideaId: string,
    draft: TextProgressionIdeaDraft,
  ) => boolean | SavedTextProgressionTarget;
  updateIdea: (id: string, changes: Partial<SongIdea>) => boolean | "pending";
  setToast: ToastFn;
  copy: AppCopy;
  showRomanNumerals: boolean;
  controller?: PlaybackController;
  analysisInput?: AnalysisInput;
  /** P23-11: opens Live MIDI from the first screen. Left out where it cannot be opened. */
  onOpenLiveMidi?: () => void;
  /**
   * P26 C12y-fix: given only when the text input was opened from Voicing Loop's 「テキストで入力」. A save that
   * Voicing Loop can practice goes straight back to Voicing Loop with it (no notice in between).
   */
  onPracticeSavedText?: (target: SavedTextProgressionTarget) => void;
  /**
   * V433 U19: the quick save's 「開く」 — show the progression that was just saved in the Deck.
   * Left out where the screen has no way to the Deck (tests); the notice then has no button.
   */
  onOpenSavedProgression?: (ideaId: string, blockId?: string) => void;
}

export interface SavedTextProgressionTarget {
  readonly ideaId: string;
  readonly blockId: string;
}

type CaptureAnalysisTargetVoice = Pick<
  AnalysisSession["voices"][number],
  "assignedRole" | "displayName" | "duplicateOf" | "included" | "isDrum"
>;

export function captureAnalysisTargetLabel(
  voices: readonly CaptureAnalysisTargetVoice[] | undefined,
  /** A line split a part: said in the heading, since the notes above it were not analysed. */
  withLines = false,
): string | undefined {
  const label = voices?.filter((voice) =>
    voice.included
    && !voice.isDrum
    && !voice.duplicateOf
    && voice.assignedRole !== "exclude")
    .map((voice) => voice.displayName)
    .join(" / ");
  return label !== undefined && withLines ? `${label}（線で分けたパートあり）` : label;
}

/** What the analysis left out of a split part, kept after the analysis to put the notes back for display. */
export type { CaptureAnalysisRunSummary } from "./capture/captureAnalysis";

export { captureAnalysisIdentity, isMidiFileName, stopCapturePlayback } from "./capture/captureRuntime";

/** P25 V23 Stage 2: the Vault blocks the next-chord palette may learn from (the taste profile's input). */
function tasteBlocksOf(ideas: readonly SongIdea[]): TasteBlock[] {
  return ideas.flatMap((idea) => (idea.progressionBlocks ?? []).map((block) => {
    const key = block.detectedKey ?? idea.key;
    return {
      chords: block.chords.map((item) => item.chord),
      ...(key === undefined ? {} : { key }),
      ...(block.pinned ? { pinned: true } : {}),
      ...(block.userVerified ? { userVerified: true } : {}),
      ...(block.userEdited ? { userEdited: true } : {}),
      ...(block.confidence === undefined ? {} : { confidence: block.confidence }),
      ...(block.textSource !== undefined || block.analyzerVersion === "text-progression-v1" ? { text: true } : {}),
    };
  }));
}

export function CaptureView(props: CaptureViewProps) {
  const {
    ideas,
    initialInputMode = "midi",
    analysis,
    analyzeMidiBytes,
    clearAnalysis,
    createIdeaFromDraft,
    appendBlockToIdea,
    createIdeaFromTextProgression,
    createIdeasFromTextProgressions,
    removeTextBatchIdeas,
    folders = [],
    textBatchRoom,
    onOpenTextBatchFolder,
    updateIdea,
    setToast,
    copy,
    showRomanNumerals,
    controller = playbackController,
    analysisInput,
    onPracticeSavedText,
    textIntakeSeed,
  } = props;
  const { sound: previewSound } = usePreviewSound();
  // V433 U19: the quick save's notice carries 「開く」; outside the provider the plain toast is used.
  const notify = useOptionalNotify();
  /** V433 U19: a 「解析して保存」 is under way; the pre-analysis screen stays in front until it saves. */
  const [quickSave, setQuickSave] = useState<{ readonly fingerprint: string; readonly split: AnalysisSplitState | undefined }>();
  /** V433 U19: the plan a quick save already acted on (the effect can be asked to run again by the store's update). */
  const quickSaveHandledRef = useRef<{ readonly fingerprint: string; readonly split: AnalysisSplitState | undefined }>();
  const [quickSaveProblems, setQuickSaveProblems] = useState<readonly SaveProblem[]>();
  const quickSavingRef = useRef(false);
  const [captureInputMode, setCaptureInputMode] = useState<CaptureInputMode>(initialInputMode);
  /** V433 U20: a `.txt` / `.md` drop is routed here by the one inlet and read by the text screen. */
  const [textDropRequest, setTextDropRequest] = useState<
    | { readonly nonce: number; readonly kind: "paths"; readonly paths: readonly string[] }
    | { readonly nonce: number; readonly kind: "files"; readonly files: readonly File[] }
  >();
  const textDropNonce = useRef(0);
  // V420-REL 1-4: 「線で分ける」 and what the last analysis left out live above the screen (see captureSessionStore).
  const partSplits = useCaptureSession((state) => state.partSplits);
  const setPartSplits = useCaptureSession((state) => state.setPartSplits);
  const analysisSplit = useCaptureSession((state) => state.analysisSplit);
  const setAnalysisSplit = useCaptureSession((state) => state.setAnalysisSplit);
  const captureViewMountedRef = useRef(true);
  useEffect(() => {
    captureViewMountedRef.current = true;
    return () => {
      captureViewMountedRef.current = false;
    };
  }, []);
  const {
    isDraggingMidi,
    sourcePath,
    preAnalysisSession,
    setPreAnalysisSession,
    completedAnalysisSummary,
    setCompletedAnalysisSummary,
    intakeError,
    analysisProgress,
    cancelInitialMidiRead,
    analysisRunGeneration,
    analyzeMidiBytesWithToast,
    chooseMidi,
    dropHandlers,
    dropAsk,
    resolveDropAsk,
  } = useCaptureIntake({
    controller,
    analyzeMidiBytes,
    clearAnalysis,
    setToast,
    copy,
    mountedRef: captureViewMountedRef,
    // P25-03 C12: the text draft screen is gone, so a new analysis has nothing of it to drop.
    onAnalysisReset: () => undefined,
    // A drop on the result is a new song, not another part added to the pre-analysis session behind it.
    appendDrops: analysis.result === undefined,
    inputMode: captureInputMode,
    onTextDrop: (request) => {
      textDropNonce.current += 1;
      setTextDropRequest({ ...request, nonce: textDropNonce.current });
    },
  });  // V431b §1: one window for every branch that takes a drop (the parts, the result, the empty screen).
  const dropDialog = (
    <ConfirmDialog
      open={dropAsk !== undefined}
      title="MIDI を読み込みます"
      description={dropAsk === undefined
        ? ""
        : `今読み込んでいる ${dropAsk.currentLabel} に、ドロップした ${dropAsk.incomingLabel} をどうしますか。`}
      confirmLabel="追加する"
      secondaryLabel="入れ替える"
      secondaryHint={dropAsk?.hasResult ? "入れ替えると、解析の結果と直した所は消えます（保存した進行は消えません）。" : undefined}
      cancelLabel="やめる"
      confirmKey="enter"
      onConfirm={() => void resolveDropAsk("append")}
      onSecondary={() => void resolveDropAsk("replace")}
      onCancel={() => void resolveDropAsk("cancel")}
    />
  );
  const { persistenceError, saveNew, saveNewDurable, appendExisting } = useCaptureSave({
    analysis,
    createIdeaFromDraft,
    appendBlockToIdea,
    sourcePath,
    setToast,
    copy,
    mountedRef: captureViewMountedRef,
  });
  // V433 U19: 「解析する」 and 「解析して保存」 start this one analysis (same request, same records).
  const analyze = useCaptureAnalysis({
    analyzeMidiBytesWithToast,
    setAnalysisSplit,
    setCompletedAnalysisSummary,
    setToast,
    copy,
    mountedRef: captureViewMountedRef,
  });
  const result = analysis.result;
  // 「線で分ける」: the session the analysis was built from (the original when no line is in effect).
  const analysisSession = useMemo(
    () => (preAnalysisSession ? deriveSplitSession(preAnalysisSession, partSplits).session : undefined),
    [preAnalysisSession, partSplits],
  );
  const workspaceBassline = useWorkspaceBassline(analysisSession, result?.sourceFingerprint, beatsPerBarFor(result?.timeSignature), controller);
  const workspaceDatasetKey = result ? `${captureAnalysisIdentity(result)}:${analysisRunGeneration}` : undefined;
  const correctionModel = useMemo(() => {
    if (!result || !analysis.sourceData || !analysis.sourceVoices) return undefined;
    // A line was used: the notes above it were not analysed. They come back here, unused, as melody.
    const split = analysisSplit && analysisSplit.fingerprint !== undefined
      && analysisSplit.fingerprint === result.sourceFingerprint ? analysisSplit : undefined;
    // V433 U19: the same model builder the quick save uses (see capture/workspaceSave).
    return buildCaptureCorrectionModel({
      result,
      sourceData: analysis.sourceData,
      sourceVoices: analysis.sourceVoices,
      ...(analysisInput?.roleOverrides ? { roleOverrides: analysisInput.roleOverrides } : {}),
      ...(split ? { split } : {}),
    });
  }, [analysis.sourceData, analysis.sourceVoices, analysisInput?.roleOverrides, analysisSplit, result]);
  const analysisTargetLabel = useMemo(
    () => captureAnalysisTargetLabel(
      preAnalysisSession?.voices,
      analysisSplit !== undefined && analysisSplit.fingerprint !== undefined
        && analysisSplit.fingerprint === result?.sourceFingerprint,
    ),
    [analysisSplit, preAnalysisSession, result?.sourceFingerprint],
  );

  /** V433 U19: saved, said with its name, then back to the first screen with the next MIDI to drop. */
  const finishQuickSave = useCallback((ideaId: string, title: string) => {
    stopCapturePlayback(controller);
    clearCaptureSession();
    clearAnalysis();
    const message = `『${title}』を Deck に保存しました`;
    const open = props.onOpenSavedProgression;
    if (notify) {
      notify({
        message,
        tone: "success",
        durationMs: 8000,
        ...(open ? { action: { label: "開く", onClick: () => open(ideaId) } } : {}),
      });
      return;
    }
    setToast(message, "success");
  }, [clearAnalysis, controller, notify, props.onOpenSavedProgression, setToast]);

  /**
   * V433 U19: 「解析して保存」 — the same analysis as 「解析する」, then the result screen's whole-song
   * save without drawing the screen. Everything the save needs comes from the analysis itself (the
   * result arrives through the store), not from what this render closed over.
   */
  useEffect(() => {
    if (!quickSave || quickSaveHandledRef.current === quickSave) return;
    const analyzed = analysis.result;
    if (!analyzed || analyzed.sourceFingerprint !== quickSave.fingerprint) return;
    // One run only: a second Ctrl+Enter while it saves is not another copy.
    quickSaveHandledRef.current = quickSave;
    setQuickSave(undefined);
    quickSavingRef.current = false;
    const { sourceData, sourceVoices } = analysis;
    if (!sourceData || !sourceVoices) {
      setToast("解析の結果を開けませんでした。もう一度取り込んでください。", "error");
      return;
    }
    const plan = buildWorkspaceSaveFromAnalysis({
      result: analyzed,
      sourceData,
      sourceVoices,
      ...(analysisInput?.roleOverrides ? { roleOverrides: analysisInput.roleOverrides } : {}),
      ...(quickSave.split ? { split: quickSave.split } : {}),
      copy,
    });
    if (!plan.ok) {
      if (plan.kind === "no-cards") setToast("保存できるカードがありません", "warning");
      else if (plan.kind === "problems") {
        // The result screen opens with the reasons and 「このカードへ」 already shown.
        setQuickSaveProblems(plan.problems);
        setToast("そのままでは保存できませんでした。直す所を確かめてください", "warning");
      } else setToast("解析の結果を開けませんでした。もう一度取り込んでください。", "error");
      return;
    }
    const saved = saveNew(
      plan.ready.candidate,
      plan.title,
      copy.capture.defaultNextAction,
      false,
      plan.ready.original,
      plan.ready.editable,
      [],
      plan.ready.userEdited,
      plan.sourceBassline,
      {
        stayOnCapture: true,
        silent: true,
        ...(plan.ready.bpm !== undefined ? { bpm: plan.ready.bpm } : {}),
        ...(plan.ready.removedBars.length ? { removedBars: plan.ready.removedBars } : {}),
      },
    );
    if (!saved) {
      // The save failed: the result screen opens with the save column saying so.
      setQuickSaveProblems([{ cardId: "", text: "保存できませんでした。もう一度お試しください" }]);
      setToast("そのままでは保存できませんでした。直す所を確かめてください", "warning");
      return;
    }
    finishQuickSave(saved, plan.title);
  }, [analysis, analysisInput?.roleOverrides, copy, finishQuickSave, quickSave, saveNew, setToast]);

  function startCaptureAnalysis(andSave: boolean) {
    if (!preAnalysisSession || analysisProgress !== undefined || quickSavingRef.current) return;
    setQuickSaveProblems(undefined);
    if (!andSave) {
      void analyze(preAnalysisSession, partSplits);
      return;
    }
    quickSavingRef.current = true;
    void analyze(preAnalysisSession, partSplits, {
      onPlanned: (plan) => setQuickSave({ fingerprint: plan.fingerprint, split: plan.split }),
    }).then((analyzed) => {
      if (analyzed) return;
      // The analysis failed: its own error notice is the answer and the pre-analysis screen stays.
      quickSavingRef.current = false;
      setQuickSave(undefined);
    });
  }

  /** V433 U19: Ctrl+Enter in the result screen — the whole song means the next MIDI, a range keeps the screen. */
  function saveByShortcut(saved: { readonly ideaId: string; readonly title: string; readonly whole: boolean }) {
    const message = `『${saved.title}』を Deck に保存しました`;
    const open = props.onOpenSavedProgression;
    const sayIt = () => {
      if (notify) {
        notify({
          message,
          tone: "success",
          durationMs: 8000,
          ...(open ? { action: { label: "開く", onClick: () => open(saved.ideaId) } } : {}),
        });
        return;
      }
      setToast(message, "success");
    };
    if (!saved.whole) {
      sayIt();
      return;
    }
    stopCapturePlayback(controller);
    clearCaptureSession();
    clearAnalysis();
    sayIt();
  }

  function copyMemo(candidate: ProgressionBlockCandidate, ideaId: string): boolean {
    const idea = ideas.find((entry) => entry.id === ideaId);
    if (!idea) {
      setToast(copy.capture.chooseIdeaFirst);
      return false;
    }

    return persistCopiedProgressionMemo(
      idea,
      candidate,
      updateIdea,
      () => setToast(copy.toast.blockCopied),
    );
  }

  const stopTextPlayback = useCallback(() => {
    stopCapturePlayback(controller);
  }, [controller]);

  function changeCaptureInputMode(nextMode: CaptureInputMode) {
    if (nextMode === captureInputMode || (props.leaveSave && !props.leaveSave.cancel(false))) return;
    if (nextMode === "text" && !result && !quickSave) cancelInitialMidiRead();
    stopTextPlayback();
    setCaptureInputMode(nextMode);
  }

  function saveExtendedTextProgression(
    result: ExtendedTextResult,
    title: string,
    resolvedKey?: string,
    voicings?: import("../domain/extendedTextSave").TextSaveVoicings,
  ): boolean {
    if (!result.canConvert || !createIdeaFromTextProgression) return false;
    // P23-33: the effective key is carried beside the confirmed key; the original-text validation still
    // compares only `confirmedKey` with the source metadata.
    const data = { ...extendedTextSaveData(result, voicings), title, ...(resolvedKey === undefined ? {} : { resolvedKey }) };
    const saved = createIdeaFromTextProgression({
      ...data,
      nextAction: copy.capture.defaultNextAction,
      userEdited: false,
      userVerified: true,
    });
    if (!saved) {
      setToast(copy.capture.createFailed, "error");
      return false;
    }
    // P26 C12y: the save button's 「✓ 保存しました」 is the only notice.
    if (onPracticeSavedText && typeof saved === "object" && evaluateExtendedTextPractice(result, result.metadata.bpm ?? 120).ready !== false) {
      onPracticeSavedText(saved);
    }
    return true;
  }

  function saveStandardTextProgression(converted: TextProgressionConvertedDraft, title: string): boolean {
    if (!createIdeaFromTextProgression) return false;
    const payload = textProgressionDraftSavePayload(converted.draft, {
      title, nextAction: copy.capture.defaultNextAction, userVerified: true,
      ...(converted.bpm === undefined ? {} : { bpm: converted.bpm }),
      ...(converted.confirmedKey === undefined ? {} : { confirmedKey: converted.confirmedKey }),
      ...(converted.resolvedKey === undefined ? {} : { resolvedKey: converted.resolvedKey }),
    });
    const saved = createIdeaFromTextProgression(payload);
    if (!saved) { setToast(copy.capture.createFailed, "error"); return false; }
    // P26 C12y: no success notice; a failed save still speaks below.
    if (onPracticeSavedText && typeof saved === "object") onPracticeSavedText(saved);
    return true;
  }

  async function previewTextProgressionEvent(
    event: TextProgressionEvent,
    memory: ChordVoicingMemory | undefined,
    bpm: number,
  ) {
    try {
      const eventId = `text-card:${event.bar}:${event.startBeat}:${event.durationBeats}:${event.canonical}`;
      // P25-03: the same sound the card plays (its own notes, else the K ① シェル).
      const notes = [...textPreviewNotes(event.chord, memory)];
      // A card audition is a one-event detached timeline. This makes the
      // explicit text BPM and 4/4 meter part of the controller request rather
      // than merely UI metadata, and avoids waiting through earlier text bars.
      await controller.toggle(
        { kind: "capture", id: `capture-${eventId}` },
        {
          type: "timeline",
          timeline: [{
            bar: 1,
            beat: 1,
            durationBeats: event.durationBeats,
            chord: event.chord,
            confidence: 0,
            alternatives: [],
            warnings: [],
            eventId,
          }],
          bpm,
          sound: previewSound,
          beatsPerBar: 4,
          explicitMidiNotesByEventId: { [eventId]: notes },
        },
      );
    } catch (error) {
      setToast(error instanceof Error ? error.message : copy.toast.chordPreviewFailed, "error");
    }
  }

  if (captureInputMode === "text") {
    return (
      <CaptureModeFrame stage="text" value={captureInputMode}
        disabled={false} onChange={changeCaptureInputMode}>
        <div className="lv-capture-content lv-capture-text-content grid gap-5" {...dropHandlers}>
          <TextProgressionCapturePanel
            {...(textIntakeSeed ? { seed: textIntakeSeed } : {})}
            showRomanNumerals={showRomanNumerals}
            vaultTasteBlocks={tasteBlocksOf(ideas)}
            onSaveStandard={saveStandardTextProgression}
            onSaveExtended={saveExtendedTextProgression}
            controller={controller}
            previewSound={previewSound}
            onPreview={(event, memory, bpm) => void previewTextProgressionEvent(event, memory, bpm)}
            onStop={stopTextPlayback}
            folders={folders}
            onSaveBatch={(drafts, options) => createIdeasFromTextProgressions?.(drafts, options)}
            {...(removeTextBatchIdeas === undefined ? {} : { onUndoBatch: removeTextBatchIdeas })}
            {...(onOpenTextBatchFolder === undefined ? {} : { onOpenVaultFolder: onOpenTextBatchFolder })}
            {...(textBatchRoom === undefined ? {} : { textBatchRoom })}
            {...(textDropRequest === undefined ? {} : { dropRequest: textDropRequest })}
            onDropRequestDone={() => setTextDropRequest(undefined)}
            dropActive={isDraggingMidi}
          />
        </div>
      </CaptureModeFrame>
    );
  }
  if (!result || quickSave) {
    if (preAnalysisSession) {
      return (
        <CaptureModeFrame stage="pre-analysis" value={captureInputMode}
          disabled={false} onChange={changeCaptureInputMode}>
          {dropDialog}<div data-capture-midi-drop-zone {...dropHandlers} className={analysisProgress ? "lv-cw-analysis-blocked" : undefined} aria-hidden={analysisProgress ? true : undefined}>
          {isDraggingMidi ? <DropOverlay copy={copy} /> : null}
          <PreAnalysisWorkspace
            session={preAnalysisSession}
            busy={analysisProgress !== undefined || quickSave !== undefined}
            requiresReanalysis={completedAnalysisSummary !== undefined}
            splits={partSplits}
            onSplitsChange={setPartSplits}
            onSessionChange={setPreAnalysisSession}
            onAddMidi={() => void chooseMidi(true)}
            onRemoveSource={(sourceId) => {
              const next = removeMidiSource(preAnalysisSession, sourceId);
              if (next) setPreAnalysisSession(next);
            }}
            onCancel={() => { stopCapturePlayback(controller); clearCaptureSession(); }}
            onAnalyze={() => startCaptureAnalysis(false)}
            onAnalyzeAndSave={() => startCaptureAnalysis(true)}
          />
          </div>

          {analysisProgress ? <CaptureAnalysisProgress stage={analysisProgress} copy={copy} /> : null}
        </CaptureModeFrame>
      );
    }
    const initialRead = analysisProgress === "reading" && !sourcePath && !quickSave && !result;
    const blockingProgress = initialRead ? undefined : analysisProgress;
    return (
      <CaptureModeFrame stage="empty" value={captureInputMode}
        disabled={false} onChange={changeCaptureInputMode}>
        {dropDialog}<div data-capture-midi-drop-zone {...dropHandlers} className={blockingProgress ? "lv-cw-analysis-blocked" : undefined} aria-hidden={blockingProgress ? true : undefined}>
        <CaptureEntry
          state={isDraggingMidi && !initialRead
            ? "over"
            : analysis.status === "analyzing" || analysisProgress
              ? "loading"
              : intakeError || analysis.status === "error" ? "error" : "idle"}
          error={intakeError ?? analysis.error}
          progressStage={analysisProgress}
          onCancelReading={initialRead ? cancelInitialMidiRead : undefined}
          textDisabled={false}
          onChooseMidi={() => void chooseMidi(false)}
          onOpenText={() => changeCaptureInputMode("text")}
          onOpenLiveMidi={props.onOpenLiveMidi}
        />
        </div>
        {blockingProgress ? <CaptureAnalysisProgress stage={blockingProgress} copy={copy} /> : null}
      </CaptureModeFrame>
    );
  }

  if (correctionModel) {
    const leave = props.leaveSave;
    return (
      <CaptureModeFrame stage="result" value={captureInputMode}
        disabled={false} onChange={changeCaptureInputMode}>
        {persistenceError ? (
          <p className="mb-4 border border-red-400/60 bg-red-950/20 p-3 text-sm text-red-100" role="alert">
            {persistenceError}
          </p>
        ) : null}
        {analysisProgress ? (
          <CaptureAnalysisProgress stage={analysisProgress} copy={copy} />
        ) : null}
        {dropDialog}
        <div className={`lv-capture-content grid gap-5${analysisProgress ? " lv-cw-analysis-blocked" : ""}`} data-capture-midi-drop-zone {...dropHandlers} aria-hidden={analysisProgress ? true : undefined}>
          {isDraggingMidi ? <DropOverlay copy={copy} /> : null}
          <CorrectionWorkspace
            key={workspaceDatasetKey}
            model={correctionModel}
            timeline={result.fullTimeline}
            fileName={result.fileName ?? "MIDI"}
            {...(analysisTargetLabel ? { analysisTargetLabel } : {})}
            {...(completedAnalysisSummary ? { analysisModeLabel: captureAnalysisRunCopy(completedAnalysisSummary).title } : {})}
            previewSound={previewSound}
            controller={controller}
            fullSource={captureFullTimelineSource(result)}
            onPlaybackError={(error) => setToast(error instanceof Error ? error.message : copy.toast.chordPreviewFailed, "error")}
            onChooseAnotherMidi={() => {
              if (leave && !leave.cancel(false)) return;
              void chooseMidi(false);
            }}
            blockCandidates={result.blockCandidates}
            harmonyKey={result.detectedKey}
            showDegrees={showRomanNumerals}
            onNotice={setToast}
            tempoMissing={result.tempoDiagnostics?.provenance === "SMF_DEFAULT" || !result.bpm}
            {...(props.onWorkspaceDirtyChange ? { onDirtyChange: props.onWorkspaceDirtyChange } : {})}
            {...(quickSaveProblems ? { initialSaveProblems: quickSaveProblems } : {})}
            onSaveByShortcut={saveByShortcut}
            {...(leave ? { leaveSave: {
              cancel: leave.cancel,
              acknowledge: leave.acknowledge,
              commit: (ready, title) => {
                const sourceBassline = workspaceBassline.forSave(ready.candidate, ready.crossesCut ? null : ready.sourceBars, false);
                if (sourceBassline === null) return Promise.resolve({ ok: false, message: "元のベースラインの範囲を確認してください。" });
                return saveNewDurable(leave.commit, ready.candidate, title, copy.capture.defaultNextAction,
                  false, ready.original, ready.editable, [], ready.userEdited, sourceBassline,
                  { ...(ready.bpm !== undefined ? { bpm: ready.bpm } : {}), ...(ready.removedBars.length ? { removedBars: ready.removedBars } : {}) });
              },
            } } : {})}
            save={{
              ideas,
              defaultNextAction: copy.capture.defaultNextAction,
              copy,
              titleFor: (candidate) => captureSaveTitle(candidate, result.fileName, result.detectedKey, copy),
              onCreate: (ready, title, nextAction, userVerified, extra, options) => {
                const sourceBassline = workspaceBassline.forSave(ready.candidate, ready.crossesCut ? null : ready.sourceBars);
                if (sourceBassline === null) return undefined;
                return saveNew(ready.candidate, title, nextAction, userVerified, ready.original, ready.editable, [], ready.userEdited, sourceBassline, { ...(ready.bpm !== undefined ? { bpm: ready.bpm } : {}), ...(extra?.memoNote ? { memoNote: extra.memoNote } : {}), ...(ready.removedBars.length ? { removedBars: ready.removedBars } : {}), ...(options?.stayOnCapture ? { stayOnCapture: true } : {}), ...(options?.silent ? { silent: true } : {}) });
              },
              onAppend: (ready, ideaId, userVerified, extra) => {
                const sourceBassline = workspaceBassline.forSave(ready.candidate, ready.crossesCut ? null : ready.sourceBars);
                if (sourceBassline === null) return false;
                const options = { ...(ready.bpm !== undefined ? { bpm: ready.bpm } : {}), ...(extra?.memoNote ? { memoNote: extra.memoNote } : {}), ...(ready.removedBars.length ? { removedBars: ready.removedBars } : {}) };
                return appendExisting(ready.candidate, ready.original, ready.editable, ideaId, userVerified, [], ready.userEdited, sourceBassline, Object.keys(options).length ? options : undefined);
              },
              onCopyMemo: copyMemo,
              renderBassline: (ready, scope) => workspaceBassline.panel(ready.candidate, ready.crossesCut ? null : ready.sourceBars, scope),
              basslineOn: (ready) => workspaceBassline.optedIn(ready.candidate),
            }}
            {...(preAnalysisSession ? {
              onPartSettings: () => {
                if (leave && !leave.cancel(false)) return;
                stopCapturePlayback(controller);
                clearAnalysis();
              },
            } : {})}
          />
        </div>
      </CaptureModeFrame>
    );
  }

  // P10.0-07: the old result screen is gone. A result without its source notes (not
  // produced by the current intake) cannot open in the workspace; analyse the file again.
  return (
    <CaptureModeFrame stage="result" value={captureInputMode}
      disabled={false} onChange={changeCaptureInputMode}>
      <div className="lv-capture-content grid gap-5" data-capture-midi-drop-zone {...dropHandlers}>{dropDialog}
        {isDraggingMidi ? <DropOverlay copy={copy} /> : null}
        <StatusMessage
          title="この解析結果は進行エディタで開けません"
          tone="warning"
          action={<Button type="button" variant="primary" size="sm" onClick={() => void chooseMidi(false)}>MIDI を選び直す</Button>}
        >
          元の MIDI の音が残っていません。もう一度取り込んでください。
        </StatusMessage>
      </div>
    </CaptureModeFrame>
  );
}

function CaptureModeFrame({ stage, value, disabled, onChange, children }: {
  stage: string;
  value: CaptureInputMode;
  disabled: boolean;
  onChange: (mode: CaptureInputMode) => void;
  children: ReactNode;
}) {
  useEdition(stage === "result" ? "HD–01　/　解析結果" : undefined);
  const [headerHost, setHeaderHost] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => { setHeaderHost(document.getElementById("capture-mode-tabs-host")); }, []);
  const selector = <CaptureInputModeSelector value={value}
    disabled={disabled} onChange={onChange} />;
  return <div className="lv-capture-mode-content" data-capture-view-root data-capture-stage={stage}>
    {headerHost ? createPortal(selector, headerHost) : <div data-testid="capture-mode-tabs-fallback">{selector}</div>}
    {children}
  </div>;
}

export function CaptureAnalysisProgress({
  stage,
  copy,
}: {
  stage: CaptureAnalysisProgressStage;
  copy: AppCopy;
}) {
  return (
    <div className="lv-capture-analysis-cover">
      <div
        className="lv-startup"
        role="status"
        aria-live="polite"
        data-analysis-progress={stage}
        data-testid="capture-analysis-progress"
      >
        <img src="/loop-vault-icon.svg" alt="" width="56" height="56" className="lv-startup-logo" />
        <LoadingState label={analysisProgressLabel(stage, copy)} description={copy.capture.analyzingDetail} />
        <span className="lv-startup-loading-bar" aria-hidden="true"><i /></span>
      </div>
    </div>
  );
}

function analysisProgressLabel(stage: CaptureAnalysisProgressStage, copy: AppCopy): string {
  if (stage === "reading") return copy.capture.readingMidi;
  if (stage === "finalizing") return copy.capture.finalizingAnalysis;
  return copy.capture.analyzing;
}

function DropOverlay({ copy }: { copy: AppCopy }) {
  return (
    <div className="pointer-events-none fixed inset-6 z-50 grid place-items-center border-2 border-dashed border-teal-300 bg-[var(--lv-bg)]/90 p-8 text-center text-teal-50 shadow-2xl">
      <div>
        <p className="text-2xl font-semibold">{copy.capture.dropActive}</p>
        <p className="mt-2 text-sm text-[var(--lv-text-secondary)]">{copy.capture.dropHelp}</p>
      </div>
    </div>
  );
}

export function isEditableKeyboardTarget(target: EventTarget | null): boolean {
  const element = target instanceof HTMLElement ? target : null;
  if (!element) {
    return false;
  }
  return element.isContentEditable
    || element.contentEditable === "true"
    || element.getAttribute("contenteditable") === "true"
    || element.tagName === "INPUT"
    || element.tagName === "TEXTAREA"
    || element.tagName === "SELECT";
}

export function captureSaveTitle(
  candidate: ProgressionBlockCandidate,
  sourceFileName: string | undefined,
  detectedKey: string | undefined,
  copy: AppCopy,
): string {
  // V433 U19: one name rule for the result screen and the quick save (capture/workspaceSave).
  return buildCaptureSaveTitle(candidate, sourceFileName, detectedKey, copy);
}

export function persistCopiedProgressionMemo(
  idea: SongIdea,
  candidate: ProgressionBlockCandidate,
  updateIdea: (id: string, changes: Partial<SongIdea>) => boolean | "pending",
  onCopied: () => void,
): boolean {
  const updated = updateIdea(idea.id, {
    chordMemo: appendProgressionMemo(idea.chordMemo, formatProgressionText(candidate.chords)),
  });
  if (updated !== true) return false;
  onCopied();
  return true;
}

export function appendProgressionMemo(existingMemo: string, progressionText: string): string {
  if (!existingMemo) return progressionText;
  return `${existingMemo}${existingMemo.endsWith("\n") ? "" : "\n"}${progressionText}`;
}
