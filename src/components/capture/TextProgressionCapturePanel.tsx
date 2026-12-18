import { isBackgroundKeyBlocked } from "../ui/backgroundKeys";
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { Presence } from "../motion/Presence";
import { NextChordPalette } from "./NextChordPalette";
import { keyContextFor } from "../../domain/nextChordSuggestions/estimateKey";
import type { TasteBlock } from "../../domain/nextChordSuggestions/tasteProfile";
import { useNextChordSuggestions } from "./useNextChordSuggestions";
import { useTextCardDock } from "./useTextCardDock";
import { useTextKeyboardEntry } from "./useTextKeyboardEntry";
import { useStore } from "zustand";
import { Check, Heart } from "lucide-react";
import { Select, useSaveButtonState } from "../ui";
import { useOptionalNotify, useReserveBottomSpace } from "../notifications";
import { playbackController, type PlaybackController } from "../../audio/playbackController";
import { textPreviewNotes } from "../../domain/textVoicingAvailability";
import { CARD_EDIT_KEY_ROWS, KEYBOARD_ENTRY_KEY_ROWS, TextHelpKeyList, TextHelpWritingTable } from "./TextHelpKeyList";
import { useTextTransport } from "./useTextTransport";
import { TextTransportBar } from "./TextTransportBar";
import type { PreviewSound } from "../../audio/chordPreview";
import { displayChordLabel } from "../../ui/chordText";
import { displayKey } from "../../domain/displayLabels";
import { resolveImportKey, type ImportKeyChoice } from "../../domain/importKeyResolution";
import { heldNotes } from "../../domain/liveMidi";
import { createChordLatch } from "../../domain/liveMidi/chordLatch";
import { keyboardLengthInBeats, emptyKeyboardBar } from "../../domain/textKeyboardEntry";
import { defaultLiveMidiStore } from "../../liveMidi/defaultLiveMidiStore";
import { useMidiConnection } from "../../liveMidi/useMidiConnection";
import { openMidiPanel } from "../../liveMidi/midiPanel";
import type { VoicingSnapshot } from "../../domain/types";import { KeyboardEntryBand } from "./KeyboardEntryBand";
import { evaluateExtendedTextPractice } from "../../domain/extendedTextPractice";
import { textMetronomeNotes } from "../../domain/textMetronomeNotes";
import type { ExtendedTextResult } from "../../domain/extendedTextProgression";
import { asExtendedTextResult, parseUnifiedText, UNIFIED_TEXT_LIMITS, type UnifiedDiagnostic, type UnifiedTextResult } from "../../domain/textUnified";
import type { TextSaveVoicings } from "../../domain/extendedTextSave";
import { cleanedText, mergeNormalizeChanges } from "../../domain/textNormalize";
import { parseExtendedTextChordLabel } from "../../domain/extendedTextProgression";
import { barAt, unifiedAsPreviewResult, unifiedEvents } from "./textUnifiedView";
import { detectTextMetadataHints } from "./textMetadataHints";
import { TextCaptureShell } from "./TextCaptureShell";
import type { TextIntakeSeed } from "../../domain/customDrill/intake";
import { ConfirmDialog } from "../ConfirmDialog";import { TEXT_CAPTURE_DEFAULT_NAME, TextKeySelect, TextMeterSelect, textSaveBlockedReason } from "./TextCaptureFields";
import { TextCardMenu } from "./TextCardMenu";
import { METER_OPTIONS, livePlayedSnapshot, parseExplicitBpm } from "./textCaptureHelpers";
import { roleColor as roleColorOf, TextUnifiedWorkspace } from "./TextUnifiedWorkspace";
import { textCaptureStatus, textCaptureSaveReason } from "./textCaptureStatus";
import { deleteTextCard } from "../../domain/textCardDelete";
import {
  confirmedTextProgressionKeyState,
  parseTextProgression,
  type TextProgressionEvent,
} from "../../domain/textProgression";
import {
  createTextProgressionDraft,
  textProgressionDraftTitle,
  textProgressionEventKey,
  type TextProgressionVoicingOverrides,
} from "../../domain/textProgressionDraft";
import {
  cardShapeMarkOf, cardSoundKindOf, createTextHandSnapshot, type CardSoundKind,
} from "../../domain/textCardSound";
import {
  buildShapeVoicing, type VoicingShapeOptions,
} from "../../domain/voicingShapes";
import { TextCardDockClosed } from "./TextCardDock";
import { SHAPE_LABEL, usedShapeName } from "./textCardDockModel";
import type { ChordVoicingMemory } from "../../domain/types";
import type { ManualCandidateDraft } from "../../domain/midi/manualDraft";
import { BpmScrubField } from "../BpmScrubField";
import { formatTextKeyLabel } from "./TextCaptureFields";
import { usePreviewSound } from "../PreviewSoundProvider";
import { cardHarmony } from "../correction-workspace/cardHarmony";
import { useMetronome } from "../MetronomeProvider";
import { useGlobalBpm } from "../GlobalBpmProvider";
import { getCardPreviewSoundEnabled } from "../../storage/cardPreviewSound";
// V433 U20: the batch intake (a `---` chart, its list and the file drops).
import {
  parseTextBatchBlock,
  removeTextBatchBlocks,
  splitTextProgressionBlocks,
  textBatchSaveDraft,
  TEXT_BATCH_LIMITS,
  TEXT_BATCH_LIMIT_MESSAGE,
  type TextBatchEntry,
  type TextBatchSaveDraft,
} from "../../domain/textBatch";
import { textAfterDrop, type DroppedTextResult } from "../../domain/textFileDecode";
import { readDroppedTextSources } from "../../views/capture/textDropIntake";
import { TextBatchWorkspace } from "./TextBatchWorkspace";
import type { TextBatchSavedIdea, TextBatchSaveResult } from "../../store/vaultStore";
import { textAttackPlacements } from "../../domain/textAttackSplits";
import type { PlaybackRequest, PlayingSource } from "../../audio/playbackController";
import type { ChordTimelineItem } from "../../domain/types";

/** P25-03 C10: the card dots' colour and title by where the sound comes from. */
const CARD_DOT_COLOR: Readonly<Record<CardSoundKind, string>> = { shape: "var(--lv-accent)", hand: "#c9b7ff", live: "#8bd7ff" };
const CARD_DOT_TITLE: Readonly<Record<CardSoundKind, string>> = { shape: "おすすめの形", hand: "手で直した音", live: "鍵盤で弾いた音" };
/** The input's hidden-line set is empty now (fix-1 removed 「読み飛ばした行を隠す」). */
const HIDDEN_NONE: ReadonlySet<number> = new Set();
/** V433 U20: what the single preview reads while the input is a batch (nothing). */
const EMPTY_UNIFIED = parseUnifiedText("");

/** P24-05: the band's quiet button (the design's 28px bordered one). */
const BAND_SECONDARY: CSSProperties = {
  flex: "none", height: 28, padding: "0 10px", border: "1px solid rgb(150 170 195 / 34%)", borderRadius: 8,
  background: "transparent", color: "#c4d6e6", fontSize: 12, whiteSpace: "nowrap",
};

export interface TextProgressionConvertedDraft {
  readonly draft: ManualCandidateDraft;
  readonly title: string;
  readonly bpm?: number;
  readonly confirmedKey?: string;
  /** P23-33: the effective key (manual, inherited or inferred) for the save and the display. */
  readonly resolvedKey?: string;
}

interface TextProgressionCapturePanelProps {
  /** V420-CD-5: the text, title and memo a chord progression brings (the seed only starts the fields). */
  readonly seed?: TextIntakeSeed;
  readonly showRomanNumerals: boolean;
  /** P25 V23 Stage 2: the Vault blocks the palette's taste profile learns from. */
  readonly vaultTasteBlocks?: readonly TasteBlock[];
  /** Once converted, the existing ManualCandidateDraft is authoritative. */
  readonly draftActive?: boolean;
  readonly onSaveStandard?: (converted: TextProgressionConvertedDraft, title: string) => boolean;
  /** P23-33: the third argument is the effective (auto/inherited/manual) key for save and reload. */
  /** P24-06: the fourth argument carries each card's own sound (the keys played for it). */
  readonly onSaveExtended?: (
    result: ExtendedTextResult,
    title: string,
    resolvedKey?: string,
    voicings?: TextSaveVoicings,
  ) => boolean;
  readonly onPreview: (
    event: TextProgressionEvent,
    memory: ChordVoicingMemory | undefined,
    bpm: number,
  ) => void;
  readonly onStop: () => void;
  readonly controller?: PlaybackController;
  readonly previewSound?: PreviewSound;
  /** V433 U20: the Deck's folders, for the batch save's destination。 */
  readonly folders?: readonly { readonly id: string; readonly name: string }[];
  /** V433 U20: the batch save (one Deck change; `undefined` means nothing was added). */
  readonly onSaveBatch?: (
    drafts: readonly TextBatchSaveDraft[],
    options: { readonly folderId?: string },
  ) => TextBatchSaveResult | undefined;
  /** V433 U20: 「取り消す」 — the ideas of the last batch save that nobody changed. */
  readonly onUndoBatch?: (saved: readonly TextBatchSavedIdea[]) => { readonly removed: number; readonly kept: number };
  /** V433 U20: 「開く」 — show the folder the batch went to in the Deck. */
  readonly onOpenVaultFolder?: (folderId?: string) => void;
  /** V433 U20: a light estimate for the 16 MiB warning (the gate is still the Deck's own check). */
  readonly textBatchRoom?: (bytesEach: number, count: number) => { readonly over: boolean; readonly maxIdeas: number };
  /** V433 U20: a `.txt` / `.md` drop CaptureView received (one inlet for the whole screen). */
  readonly dropRequest?:
    | { readonly nonce: number; readonly kind: "paths"; readonly paths: readonly string[] }
    | { readonly nonce: number; readonly kind: "files"; readonly files: readonly File[] };
  readonly onDropRequestDone?: () => void;
  /** V433 U20: a file is over the text screen — the input's frame lights up. */
  readonly dropActive?: boolean;
}

/**
 * A bounded, text-only Capture intake. Parsing is transient until the person
 * explicitly converts a fully valid result into the existing session Draft.
 */
export function TextProgressionCapturePanel({
  seed,
  showRomanNumerals,
  vaultTasteBlocks,
  draftActive = false,
  onSaveStandard,
  onSaveExtended,
  onPreview,
  onStop,
  controller,
  previewSound,
  folders = [],
  onSaveBatch,
  onUndoBatch,
  onOpenVaultFolder,
  textBatchRoom,
  dropRequest,
  onDropRequestDone,
  dropActive = false,
}: TextProgressionCapturePanelProps) {
  const { sound: globalSound } = usePreviewSound();
  const { enabled: metronomeEnabled } = useMetronome();
  const { bpm: globalBpm } = useGlobalBpm();
  const selectedSound = previewSound ?? globalSound;
  const [input, setInput] = useState(seed?.text ?? "");
  const editorSelection = useRef({ start: 0, end: 0 });
  const statusBarRef = useRef<HTMLElement>(null);
  useReserveBottomSpace(statusBarRef);
  const [dialect] = useState<"standard" | "extended">("standard");
  const [meter, setMeter] = useState("4/4");
  /** P24-05: lines the user chose to read as code again (remembered by their trimmed text). */
  const [readAsCode, setReadAsCode] = useState<readonly string[]>([]);
  /** P24-05: the text before 「整えたテキストに置き換える」, so it can be put back. */
  const [replacedFrom, setReplacedFrom] = useState<string | undefined>(undefined);
  const [keyChoice, setKeyChoice] = useState<ImportKeyChoice>({ kind: "auto" });
  const [bpmInput, setBpmInput] = useState("");
  const [helpOpen, setHelpOpen] = useState(false);
  /** P25 V24-8: the face reaches 12px above the window's bottom; only its inside scrolls. */
  const [helpPlacement, setHelpPlacement] = useState<{ readonly top: number; readonly right: number; readonly height: number }>();
  useEffect(() => {
    if (!helpOpen) return undefined;
    const measure = () => {
      const anchor = helpRef.current?.getBoundingClientRect();
      if (anchor === undefined) return;
      const top = Math.round(anchor.bottom + 6);
      setHelpPlacement({ top, right: Math.max(8, window.innerWidth - anchor.right), height: Math.max(260, window.innerHeight - top - 12) });
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [helpOpen]);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const dockId = useId();
  const keyboardEntryId = useId();
  const [dockOpen, setDockOpen] = useState(false);
  const helpRef = useRef<HTMLDivElement>(null);
  const [saveTitle, setSaveTitle] = useState(seed?.title ?? TEXT_CAPTURE_DEFAULT_NAME);
  const [saved, setSaved] = useState(false);
  // V410-01: リセット (confirmed) and the signal that returns the pane split to its first ratio.
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [resetLayoutKey, setResetLayoutKey] = useState(0);
  const saveBtn = useSaveButtonState();
  const [saveFailed, setSaveFailed] = useState(false);
  const [selectedEventKey, setSelectedEventKey] = useState<string>();
  const [voicingOverrides, setVoicingOverrides] = useState<TextProgressionVoicingOverrides>(new Map());

  // P24-06: 「鍵盤で入れる」 — the latch, the open bar, the history of its additions and the held chord.
  const liveNotes = useStore(defaultLiveMidiStore, (state) => state.notes);
  const held = useMemo(() => heldNotes(liveNotes), [liveNotes]);
  const keyboardLatch = useRef(createChordLatch());
  const [keyboardOn, setKeyboardOn] = useState(false);
  const [emptyFaceDelay, setEmptyFaceDelay] = useState(false);
  const previousKeyboardOn = useRef(false);
  // P26 R3: only the keyboard band closing waits; the first draw and the mode switches show the face at once
  // (no fade at all). A layout effect, so the closing face never paints one unfaded frame before it waits.
  useLayoutEffect(() => {
    const wasOn = previousKeyboardOn.current;
    previousKeyboardOn.current = keyboardOn;
    if (!wasOn || keyboardOn) return undefined;
    setEmptyFaceDelay(true);
    const timer = setTimeout(() => setEmptyFaceDelay(false), 200);
    return () => clearTimeout(timer);
  }, [keyboardOn]);
  const [followTick, setFollowTick] = useState(0);
  /** P24-fix-1: the keys played for one written attack (absolute beat). A repeated chord keeps each press. */
  const [attackVoicing, setAttackVoicing] = useState<ReadonlyMap<number, VoicingSnapshot>>(new Map());
  const [selectedAttackBeat, setSelectedAttackBeat] = useState<number>();
  /** P24-07 item 3: the card under the pointer, the chosen card (raw start) and its small menu. */
  const [hoveredCardStart, setHoveredCardStart] = useState<number>();
  const [selectedCardStart, setSelectedCardStart] = useState<number>();
  const [cardMenu, setCardMenu] = useState<{ start: number; x: number; y: number }>();
  const deleteUndoRef = useRef<{ before: string; after: string }>();
  const notify = useOptionalNotify();
  const midiView = useMidiConnection();
  const addChordRef = useRef<(notes: readonly number[]) => void>(() => undefined);

  const manualKey = keyChoice.kind === "manual" ? keyChoice.key : undefined;
  const explicitBpm = parseExplicitBpm(bpmInput);
  // V433 U20: a `---` line turns the input into a chart of several progressions; the single preview is
  // then not read at all (the list reads each block instead), so a long paste never blocks the editor.
  const batch = useMemo(() => splitTextProgressionBlocks(input), [input]);
  const batchMode = batch.hasSeparator || batch.hasMarkdown;
  // V433 FIX4: the likes filter of a Markdown export — the save (and the count) see only the kept entries.
  const [likesMin, setLikesMin] = useState(0);
  const [likesCustom, setLikesCustom] = useState(false);
  const batchHasLikes = batchMode && batch.blocks.some((block) => block.likes !== undefined);
  // P24-05: one grammar for the whole screen. The old standard parser is only used for 「音を細かく直す」,
  // which needs the standard draft shape (and is offered only when that parser reads the same answers).
  const unified = useMemo(() => batchMode ? EMPTY_UNIFIED : parseUnifiedText(input, {
    beat: meter,
    ...(manualKey === undefined ? {} : { key: manualKey, confirmed: true }),
    ...(explicitBpm === undefined ? {} : { bpm: explicitBpm }),
    ...(readAsCode.length === 0 ? {} : { readAsCode }),
  }), [batchMode, explicitBpm, input, manualKey, meter, readAsCode]);
  const keyStateForView = useMemo(() => manualKey === undefined
    ? ({ kind: "inferred", candidates: [] } as const)
    : confirmedTextProgressionKeyState(manualKey), [manualKey]);
  const result = useMemo(() => unifiedAsPreviewResult(unified, keyStateForView), [keyStateForView, unified]);
  /** 「音を細かく直す」 works only when the standard draft shape can hold the same answers (4/4, 1/2/4 cells). */
  const standardForConvert = useMemo(
    () => parseTextProgression(unified.text, { keyState: confirmedTextProgressionKeyState(manualKey) }),
    [unified.text, manualKey],
  );
  const keyChords = useMemo(() => result.events.map(event => event.chord), [result]);
  // P25 V32: the chord sheet's own `Key:` line is the sheet's key — used only while the field is 「自動」.
  const sheet = unified.normalized.settings;
  const sheetKey = useMemo(() => {
    const state = confirmedTextProgressionKeyState(sheet.key);
    return state.kind === "confirmed" ? state.key : undefined;
  }, [sheet.key]);
  const keyDecision = useMemo(() => resolveImportKey({
    mode: keyChoice.kind,
    ...(keyChoice.kind === "manual" ? { manualKey: keyChoice.key } : {}),
    ...(keyChoice.kind === "auto" && sheetKey !== undefined ? { existingKey: sheetKey } : {}),
    chords: keyChords,
    // V420-REL 1-6: the graded fit weighs each chord by the length it is written with.
    durations: result.events.map((event) => event.durationBeats),
  }), [keyChoice, keyChords, result, sheetKey]);
  // V433 U20: the batch — the list, the reader's progress and the save. Reading is stepped (a paint after
  // every chunk) and belongs to the input it started from; a newer input throws the older read away.
  const [batchEntries, setBatchEntries] = useState<readonly TextBatchEntry[]>([]);
  // V433 FIX4: the entries the save sees (the likes filter applied); the list still shows every entry.
  const batchSaveEntries = useMemo(
    () => (batchMode && likesMin > 0 ? batchEntries.filter((entry) => (entry.likes ?? 0) >= likesMin) : batchEntries),
    [batchEntries, batchMode, likesMin],
  );
  const [batchProgress, setBatchProgress] = useState<{ readonly done: number; readonly total: number }>();
  const [batchLimit, setBatchLimit] = useState<string | undefined>();
  const [batchRoom, setBatchRoom] = useState<{ readonly over: boolean; readonly maxIdeas: number }>();
  const [batchFolder, setBatchFolder] = useState<string | undefined>();
  const [batchSaving, setBatchSaving] = useState(false);
  const [batchError, setBatchError] = useState<string | undefined>();
  /** A file's text waiting for 後ろに足す / 置き換える / やめる. */
  const [pendingTextDrop, setPendingTextDrop] = useState<string | undefined>();
  const batchGeneration = useRef(0);
  const batchReading = batchProgress !== undefined;
  const batchKeyMode = keyChoice.kind;
  useEffect(() => {
    const generation = batchGeneration.current + 1;
    batchGeneration.current = generation;
    if (!batchMode) {
      setBatchEntries([]);
      setBatchProgress(undefined);
      setBatchLimit(undefined);
      setBatchRoom(undefined);
      return undefined;
    }
    if (batch.tooLong || batch.tooManyBlocks) {
      setBatchEntries([]);
      setBatchProgress(undefined);
      setBatchRoom(undefined);
      setBatchLimit(TEXT_BATCH_LIMIT_MESSAGE);
      return undefined;
    }
    const blocks = batch.blocks;
    const options = {
      beat: meter,
      ...(explicitBpm === undefined ? {} : { bpm: explicitBpm }),
      keyMode: batchKeyMode,
      ...(manualKey === undefined ? {} : { key: manualKey }),
      ...(readAsCode.length === 0 ? {} : { readAsCode }),
    };
    setBatchLimit(undefined);
    setBatchError(undefined);
    setBatchEntries([]);
    setBatchRoom(undefined);
    setBatchProgress({ done: 0, total: blocks.length });
    let cancelled = false;
    const live = () => !cancelled && generation === batchGeneration.current;
    const run = async () => {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      if (!live()) return;
      const collected: TextBatchEntry[] = [];
      for (let index = 0; index < blocks.length; index += TEXT_BATCH_LIMITS.chunkSize) {
        for (const block of blocks.slice(index, index + TEXT_BATCH_LIMITS.chunkSize)) {
          collected.push(parseTextBatchBlock(block, options));
        }
        if (!live()) return;
        setBatchEntries([...collected]);
        const done = collected.length;
        setBatchProgress(done < blocks.length ? { done, total: blocks.length } : undefined);
        if (done < blocks.length) {
          // Give the screen back: the list paints and typing works between two chunks.
          await new Promise<void>((resolve) => setTimeout(resolve, 0));
          if (!live()) return;
        }
      }
      // The Deck's size is estimated once, when the read ends (never on every keystroke).
      const ready = collected.filter((entry) => entry.state === "ready");
      if (textBatchRoom !== undefined && ready.length > 0) {
        const drafts = ready.map((entry) => textBatchSaveDraft(entry)).filter((draft): draft is TextBatchSaveDraft => draft !== undefined);
        if (drafts.length > 0) {
          const bytes = drafts.reduce((total, draft) => total + JSON.stringify(draft).length * 3, 0) / drafts.length;
          setBatchRoom(textBatchRoom(Math.ceil(bytes), drafts.length));
        }
      }
    };
    void run();
    return () => { cancelled = true; };
  }, [batchMode, batch.blocks, batch.tooLong, batch.tooManyBlocks, batchKeyMode, explicitBpm, manualKey, meter, readAsCode, textBatchRoom]);
  useEffect(() => {
    // A block that was saved is gone from the input; the list of a shorter chart is read again above.
    if (!batchMode) setPendingTextDrop(undefined);
  }, [batchMode]);
  /** V433 U20: the row's ▶ — the same one-event timeline shape the card preview plays. */
  function batchRequestOf(entry: TextBatchEntry): PlaybackRequest | undefined {
    if (entry.parsed === undefined) return undefined;
    const parsed = entry.parsed;
    const beatsPerBar = parsed.beatsPerBar;
    const timeline: ChordTimelineItem[] = textAttackPlacements(parsed.spans).map((place) => {
      const eventId = `text-batch:${entry.block.index}:${place.beat}`;
      return {
        bar: Math.floor(place.beat / beatsPerBar) + 1,
        beat: (place.beat % beatsPerBar) + 1,
        durationBeats: place.durationBeats,
        chord: place.chord,
        confidence: 0,
        alternatives: [],
        warnings: [],
        eventId,
      };
    });
    const notes: Record<string, readonly number[]> = {};
    for (const item of timeline) notes[item.eventId ?? ""] = [...textPreviewNotes(item.chord, undefined)];
    return {
      type: "timeline",
      timeline,
      bpm: entry.bpm ?? playbackBpm,
      sound: selectedSound,
      beatsPerBar,
      explicitMidiNotesByEventId: notes,
    };
  }
  function batchSourceOf(entry: TextBatchEntry): PlayingSource {
    return { kind: "capture", id: `text-batch:${entry.block.index}` };
  }
  /** V433 U20: 「その行へ」 — the block's own characters, selected and in view. */
  function goToBatchEntry(entry: TextBatchEntry) {
    const editor = document.querySelector<HTMLTextAreaElement>("[data-testid='text-progression-input']");
    if (!editor) return;
    editor.focus({ preventScroll: true });
    editor.setSelectionRange(entry.block.start, entry.block.end);
    editorSelection.current = { start: entry.block.start, end: entry.block.end };
    const line = input.slice(0, entry.block.start).split("\n").length - 1;
    editor.scrollTop = Math.max(0, line * 20 - editor.clientHeight / 3);
    editor.dispatchEvent(new Event("scroll"));
  }
  /** V433 U20: 「N 件を Deck に保存」 — one Deck change, then only the unreadable blocks stay. */
  function saveBatch() {
    if (draftActive || batchReading || batchSaving || batchLimit !== undefined || onSaveBatch === undefined) return;
    const ready = batchSaveEntries.filter((entry) => entry.state === "ready");
    if (ready.length === 0) {
      setBatchError("読めた進行がありません。直す所を確かめてください。");
      return;
    }
    const drafts = ready
      .map((entry) => textBatchSaveDraft(entry, { nextAction: "" }))
      .filter((draft): draft is TextBatchSaveDraft => draft !== undefined);
    if (drafts.length !== ready.length) {
      setBatchError("保存できない進行があります。入力内容は残っています。");
      return;
    }
    const before = input;
    const restored = ready.map((entry) => input.slice(entry.block.start, entry.block.end)).join("\n---\n");
    const blocks = ready.map((entry) => entry.block);
    setBatchSaving(true);
    setBatchError(undefined);
    const result = onSaveBatch(drafts, batchFolder === undefined ? {} : { folderId: batchFolder });
    setBatchSaving(false);
    if (result === undefined) {
      setBatchError("保存できませんでした。Deck の上限か、保存の確かめで断られました。入力内容は残っています。");
      return;
    }
    setInput(removeTextBatchBlocks(before, blocks));
    setSaved(true);
    saveBtn.succeed();
    setSaveFailed(false);
    const folderName = batchFolder === undefined ? undefined : folders.find((folder) => folder.id === batchFolder)?.name;
    const savedMessage = folderName === undefined
      ? `未分類に ${drafts.length} 件を保存しました`
      : `「${folderName}」に ${drafts.length} 件を保存しました`;
    const undo = () => {
      const outcome = onUndoBatch?.(result.ideas) ?? { removed: 0, kept: 0 };
      if (outcome.removed > 0) {
        setInput((current) => current.trim() === "" ? restored : `${current.replace(/\s+$/u, "")}\n---\n${restored}`);
      }
      notify?.({
        message: outcome.kept > 0
          ? `${outcome.removed} 件を取り消しました（${outcome.kept} 件は変更されているため残しました）`
          : outcome.removed > 0 ? `${outcome.removed} 件を取り消しました` : "取り消せませんでした（保存した曲が見つかりません）",
        tone: outcome.removed > 0 ? "info" : "error",
      });
    };
    notify?.({
      message: savedMessage,
      tone: "success",
      ...(onOpenVaultFolder === undefined ? {} : { action: { label: "開く", onClick: () => onOpenVaultFolder(batchFolder) } }),
      secondaryAction: { label: "取り消す", onClick: undo },
      durationMs: 8000,
    });
  }
  // V433 U20: a dropped `.txt` / `.md` (read from a path or a File) becomes the input's text, or asks.
  const lastDropNonce = useRef(0);
  useEffect(() => {
    if (dropRequest === undefined || dropRequest.nonce === lastDropNonce.current) return undefined;
    lastDropNonce.current = dropRequest.nonce;
    let cancelled = false;
    void (async () => {
      const outcome = await readDroppedTextSources(
        dropRequest.kind === "paths" ? { kind: "paths", paths: dropRequest.paths } : { kind: "files", files: dropRequest.files },
      );
      onDropRequestDone?.();
      if (cancelled) return;
      if (!outcome.ok) {
        notify?.({ message: outcome.message, tone: "error" });
        return;
      }
      if (input.trim() === "") {
        setInput(outcome.text);
        return;
      }
      setPendingTextDrop(outcome.text);
    })();
    return () => { cancelled = true; };
  }, [dropRequest?.nonce]);
  // P25 V32: a `BPM:` line fills the field once (a hand edit stays until the line changes).
  useEffect(() => {
    const value = sheet.bpm;
    if (value === undefined) return;
    if (parseExplicitBpm(String(value)) === undefined) return;
    setBpmInput(String(value));
  }, [sheet.bpm]);
  const playbackBpm = explicitBpm ?? globalBpm;
  const { transport, state: transportState, setLoop } = useTextTransport(
    controller ?? playbackController, selectedSound, "standard-text-whole");
  useEffect(() => {
    if (!helpOpen) return undefined;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") { event.preventDefault(); setHelpOpen(false); } };
    const onDown = (event: MouseEvent) => {
      if (helpRef.current && event.target instanceof Node && !helpRef.current.contains(event.target)) setHelpOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("mousedown", onDown); };
  }, [helpOpen]);
  useEffect(() => { transport.setBpm(playbackBpm); }, [playbackBpm, transport]);
  const playbackSnapshot = useMemo(() => {
    // P24-fix-1: one sounding note set per attack, so a written repeat plays again with its own sound.
    const notes = unified.spans.flatMap((span, index) => {
      const event = result.events[index];
      const beats = [...new Set(span.attacks.map((attack) => attack.beat))].sort((left, right) => left - right);
      return beats.flatMap((beat, attackIndex) => {
        const end = attackIndex + 1 < beats.length ? beats[attackIndex + 1]! : span.startBeat + span.durationBeats;
        const memory = memoryForAttack(event, beat);
        return textPreviewNotes(span.chord, memory).map(pitch => ({
          pitch, startBeat: beat, durationBeats: end - beat, velocity: 88,
        }));
      });
    });
    return {
      notes: metronomeEnabled ? [...notes, ...textMetronomeNotes(unified.scoreLengthBeats, unified.beatsPerBar)] : notes,
      lengthBeats: unified.scoreLengthBeats,
      beatsPerBar: unified.beatsPerBar,
      sourceText: input,
    };
  }, [input, metronomeEnabled, result.events, unified, voicingOverrides]);
  const selectedEvent = useMemo(() => result.events.find(
    (event) => textProgressionEventKey(event) === selectedEventKey,
  ) ?? result.events[0], [result.events, selectedEventKey]);
  // P23-17 V7/V8/V9: the degree, role and voicing mark of the preview cards (the card list is gone).
  const harmony = useMemo(() => cardHarmony(
    result.events.map(event => ({ id: String(event.range.start), name: event.chord, start: event.range.start })),
    keyDecision.key,
  ), [result, keyDecision.key]);
  /**
   * P25 V37: a card whose chord carries `{C3 G3 …}` plays and saves those notes. The braces are the source
   * until they change; a note edited in the band afterwards wins, and the text is never rewritten.
   */
  const braceApplied = useRef(new Map<string, { sig: string; snapshot: VoicingSnapshot }>());
  const overridesRef = useRef(voicingOverrides);
  overridesRef.current = voicingOverrides;
  useEffect(() => {
    const notesAt = new Map<number, readonly number[]>();
    for (const voicing of unified.normalized.voicings) notesAt.set(voicing.rawStart, voicing.notes);
    const updates = new Map<string, ChordVoicingMemory | undefined>();
    for (const event of result.events) {
      const key = textProgressionEventKey(event);
      const notes = notesAt.get(event.range.start);
      if (notes === undefined) {
        const applied = braceApplied.current.get(key);
        if (applied === undefined) continue;
        braceApplied.current.delete(key);
        // Only the snapshot this rule wrote goes; a note the person edited since then stays.
        if (overridesRef.current.get(key)?.practiceVoicingOverride === applied.snapshot) updates.set(key, undefined);
        continue;
      }
      const sig = notes.join(",");
      if (braceApplied.current.get(key)?.sig === sig) continue;
      const snapshot = createTextHandSnapshot(event.chord, notes);
      if (snapshot === undefined) continue;
      updates.set(key, { ...overridesRef.current.get(key), practiceVoicingOverride: snapshot });
      braceApplied.current.set(key, { sig, snapshot });
    }
    if (updates.size === 0) return;
    setVoicingOverrides((current) => {
      const next = new Map(current);
      updates.forEach((memory, key) => {
        if (memory === undefined) next.delete(key);
        else next.set(key, memory);
      });
      return next;
    });
  }, [result.events, unified.normalized.voicings]);
  useEffect(() => () => onStop(), [onStop]);

  useEffect(() => {
    if (!selectedEvent) {
      setSelectedEventKey(undefined);
      return;
    }
    if (selectedEventKey !== textProgressionEventKey(selectedEvent)) {
      setSelectedEventKey(textProgressionEventKey(selectedEvent));
    }
  }, [selectedEvent, selectedEventKey]);

  function selectEvent(event: TextProgressionEvent, beat?: number, cardStart?: number) {
    if (draftActive) return;
    if (!keyboardOn) setSelectedPending(undefined);
    const key = textProgressionEventKey(event);
    transport.seek((event.bar - 1) * 4 + event.startBeat - 1);
    setSelectedEventKey(key);
    setSelectedAttackBeat(beat);
    setSelectedCardStart(cardStart);
    if (cardStart !== undefined) setDockOpen(true);
    if (getCardPreviewSoundEnabled() && transportState.status !== "playing") {
      if (transportState.status === "stopped") onStop();
      const memory = memoryForAttack(event, beat);
      if (textPreviewNotes(event.chord, memory).length) onPreview(event, memory, playbackBpm);
    }
  }


  /** P24-07 item 3: the keys/overrides saved for the card are forgotten with it. */
  function forgetCardSound(cardStart: number) {
    const before = parseUnifiedText(input, parseOptions());
    const slot = before.slots.find((item) => cardStart >= item.span.start && cardStart < item.span.end);
    if (slot === undefined) return;
    const span = before.spans.find((item) => item.attacks.some((attack) => attack.span.start === slot.span.start));
    if (span === undefined) return;
    const beats = new Set(span.attacks.map((attack) => attack.beat));
    setAttackVoicing((current) => {
      if (beats.size === 0) return current;
      const map = new Map(current);
      beats.forEach((beat) => map.delete(beat));
      return map;
    });
    const event = unifiedEvents(before)[before.spans.indexOf(span)];
    if (event !== undefined) {
      const key = textProgressionEventKey(event);
      setVoicingOverrides((current) => {
        if (!current.has(key)) return current;
        const map = new Map(current);
        map.delete(key);
        return map;
      });
    }
  }

  /** P24-07 item 3: delete = edit the typed text; Ctrl+Z in the input restores it. */
  function removeCard(cardStart: number) {
    if (draftActive) return;
    const next = deleteTextCard(input, parseOptions(), cardStart);
    if (!next.removed) return;
    deleteUndoRef.current = { before: input, after: next.text };
    forgetCardSound(cardStart);
    setCardMenu(undefined);
    setHoveredCardStart(undefined);
    setSelectedPending(undefined);
    setKeyboardStack([]);
    setSaved(false); saveBtn.reset(); setSaveFailed(false);
    setInput(next.text);
    setFollowTick((tick) => tick + 1);
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (isBackgroundKeyBlocked(event)) return;
      const undo = deleteUndoRef.current;
      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === "z") {
        if (undo !== undefined && input === undo.after) {
          event.preventDefault();
          event.stopPropagation();
          deleteUndoRef.current = undefined;
          setInput(undo.before);
        }
        return;
      }
      if (event.key !== "Delete" && event.key !== "Backspace") return;
      // P25-05 D: while 「鍵盤で入れる」 is on, Backspace is its 「1 つ戻す」, not the card's delete.
      if (keyboardOn && event.key === "Backspace") return;
      if (cardMenu !== undefined) return;
      // P24-07 item 3: the card under the pointer goes even while the caret is in the input; the chosen
      // card goes only when the caret is not in an input.
      // The pointer's card is read from the DOM (`:hover`), so the state cannot go stale after a re-render.
      const hovered = document.querySelector<HTMLElement>("[data-card-start]:hover");
      const hoveredStart = hovered === null ? undefined : Number(hovered.dataset.cardStart);
      const start = hoveredStart ?? (() => {
        const target = event.target instanceof HTMLElement ? event.target : null;
        if (target?.closest("textarea, input, select, [contenteditable='true']")) return undefined;
        return selectedCardStart;
      })();
      if (start === undefined) return;
      event.preventDefault();
      removeCard(start);
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [cardMenu, hoveredCardStart, input, keyboardOn, selectedCardStart, draftActive]);

  // V433 U20: Ctrl+Enter is the save button — the batch save while split, the single save otherwise.
  // The confirmation windows and an IME conversion take it first.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key !== "Enter" || event.shiftKey || event.altKey) return;
      if (event.isComposing || isBackgroundKeyBlocked(event)) return;
      if (resetConfirmOpen || pendingTextDrop !== undefined || helpOpen) return;
      if (draftActive || batchSaving) return;
      event.preventDefault();
      event.stopPropagation();
      if (batchMode) {
        if (!batchReading && batchLimit === undefined) saveBatch();
        return;
      }
      saveStandard();
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [batchLimit, batchMode, batchReading, batchSaving, draftActive, helpOpen, input, pendingTextDrop, resetConfirmOpen]);

  /** P24-fix-1: the sound of one attack — the keys played for it, else the span's chosen style. */
  function memoryForAttack(
    event: TextProgressionEvent | undefined,
    beat: number | undefined,
  ): ChordVoicingMemory | undefined {
    if (beat !== undefined) {
      const played = attackVoicing.get(beat);
      if (played !== undefined) return { practiceVoicingOverride: played };
    }
    if (event === undefined) return undefined;
    return voicingOverrides.get(textProgressionEventKey(event));
  }

  /** 「自動」keeps the key automatic; 「未設定」is the explicit no-key choice; a key is a manual pick. */
  function chooseKeyChoice(choice: string | undefined) {
    if (draftActive) return;
    onStop();
    if (choice === "auto") { setKeyChoice({ kind: "auto" }); return; }
    if (choice === "unset" || !choice) { setKeyChoice({ kind: "unset" }); return; }
    const state = confirmedTextProgressionKeyState(choice);
    setKeyChoice(state.kind === "confirmed" ? { kind: "manual", key: state.key } : { kind: "auto" });
  }

  /** P24-06: the open bar is counted in the old meter, so a meter change starts its own bar again. */
  const chooseMeter = useCallback((value: string) => {
    if (transportState.status === "stopped") onStop();
    setKeyboardBar(emptyKeyboardBar()); setKeyboardStack([]); setSelectedPending(undefined);
    setMeter(value);
  }, [onStop, transportState.status]);

  // P25 V32: a `Time Signature:` line sets the meter when the screen offers that meter (`6/8` is ignored).
  useEffect(() => {
    const value = sheet.meter;
    if (value === undefined || !METER_OPTIONS.includes(value) || value === meter) return;
    chooseMeter(value);
  }, [chooseMeter, meter, sheet.meter]);

  function convertedDraft(): TextProgressionConvertedDraft {
    // P24-05: the standard draft shape (and its exact 1/2/4-cell rule) is what 「音を細かく直す」 edits.
    const draft = createTextProgressionDraft({ result: standardForConvert, voicingOverrides });
    return {
      draft, title: textProgressionDraftTitle(standardForConvert),
      ...(explicitBpm === undefined ? {} : { bpm: explicitBpm }),
      // P23-33: the human's parse key and the effective (auto/inherited/manual) save key are separate.
      ...(manualKey === undefined ? {} : { confirmedKey: manualKey }),
      ...(keyDecision.key === undefined ? {} : { resolvedKey: keyDecision.key }),
    };
  }

  function saveStandard() {
    if (draftActive || !saveTitle.trim()) return;
    try {
      // P24-06: an open bar is filled and saved with the rest (the save's text includes it).
      const flushed = keyboardOn && keyboardBar.slots.length > 0 ? flushKeyboard() : { text: input, entries: [] };
      const target = flushed.text === input ? unified : parseUnifiedText(flushed.text, parseOptions());
      if (!target.canConvert) return;
      const targetEvents = unifiedEvents(target);
      // P25 V32: the sheet's `Key:` line counts here too, so a save keeps the key the screen showed.
      const targetSheetState = confirmedTextProgressionKeyState(target.normalized.settings.key);
      const targetSheetKey = targetSheetState.kind === "confirmed" ? targetSheetState.key : undefined;
      const targetKey = target === unified ? keyDecision
        : resolveImportKey({
            mode: keyChoice.kind,
            ...(keyChoice.kind === "manual" ? { manualKey: keyChoice.key } : {}),
            ...(keyChoice.kind === "auto" && targetSheetKey !== undefined ? { existingKey: targetSheetKey } : {}),
            chords: targetEvents.map((event) => event.chord),
            durations: targetEvents.map((event) => event.durationBeats),
          });
      // P24-fix-1: the just-closed bar's keys are added to the per-attack map for this save.
      const attackMap = new Map(attackVoicing);
      for (const entry of flushed.entries) {
        attackMap.set(entry.beat, livePlayedSnapshot(entry.chord, entry.notes));
      }
      // P24-05: the one save path. `onSaveStandard` stays as the fallback for callers that still pass it.
      const success = onSaveExtended !== undefined
        ? onSaveExtended(asExtendedTextResult(target), saveTitle.trim(), targetKey.key,
            { byAttackBeat: attackMap, bySpanStart: voicingBySpanStartFor(target, voicingOverrides) })
        : onSaveStandard?.(convertedDraft(), saveTitle.trim()) ?? false;
      setSaved(success);
      if (success) saveBtn.succeed();
      else saveBtn.reset();
      setSaveFailed(!success);
    } catch { setSaved(false); saveBtn.reset(); setSaveFailed(true); }
  }

  /** P24-05: where a diagnostic is, in the words the list uses (the line of the typed text and its bar). */
  function diagnosticLocationOf(diagnostic: UnifiedDiagnostic): string {
    return `${diagnostic.line} 行目 · ${barAt(unified, diagnostic.rawSpan.start)} 小節目`;
  }

  /** The two spellings that can be fixed without guessing: `H` → `B`, and a lowercase root. */
  function diagnosticFixOf(diagnostic: UnifiedDiagnostic): string | undefined {
    const token = diagnostic.token.trim();
    if (/^H/.test(token)) {
      const candidate = `B${token.slice(1)}`;
      if (parseExtendedTextChordLabel(candidate) !== undefined) return candidate;
    }
    if (/^[a-g]/.test(token)) {
      const candidate = `${token[0]!.toUpperCase()}${token.slice(1)}`;
      if (parseExtendedTextChordLabel(candidate) !== undefined) return candidate;
    }
    return undefined;
  }

  function moveToDiagnostic(diagnostic: UnifiedDiagnostic) {
    const editor = document.querySelector<HTMLTextAreaElement>("[data-testid='text-progression-input']");
    if (!editor) return;
    editor.focus({ preventScroll: true });
    editor.setSelectionRange(diagnostic.rawSpan.start, diagnostic.rawSpan.end);
    editorSelection.current = { start: diagnostic.rawSpan.start, end: diagnostic.rawSpan.end };
    const line = input.slice(0, diagnostic.rawSpan.start).split("\n").length - 1;
    editor.scrollTop = Math.max(0, line * 28 - editor.clientHeight / 3);
    editor.dispatchEvent(new Event("scroll"));
  }

  function fixDiagnostic(diagnostic: UnifiedDiagnostic, replacement: string) {
    const { start, end } = diagnostic.rawSpan;
    setInput(`${input.slice(0, start)}${replacement}${input.slice(Math.max(end, start + 1))}`);
    setSaved(false);
    saveBtn.reset();
    setSaveFailed(false);
  }

  /** The options the one grammar reads with; the keyboard's appended text is parsed with the same ones. */
  function parseOptions() {
    return {
      beat: meter,
      ...(manualKey === undefined ? {} : { key: manualKey, confirmed: true }),
      ...(explicitBpm === undefined ? {} : { bpm: explicitBpm }),
      ...(readAsCode.length === 0 ? {} : { readAsCode }),
    };
  }

  /** The overrides keyed by each span's start (the save shape), including the bar just closed. */
  function voicingBySpanStartFor(
    target: UnifiedTextResult,
    overrides: ReadonlyMap<string, ChordVoicingMemory | undefined>,
  ): ReadonlyMap<number, VoicingSnapshot | undefined> {
    const events = unifiedEvents(target);
    const map = new Map<number, VoicingSnapshot | undefined>();
    target.spans.forEach((span, index) => {
      const event = events[index];
      const snapshot = event === undefined ? undefined : overrides.get(textProgressionEventKey(event))?.practiceVoicingOverride;
      if (snapshot !== undefined) map.set(span.sourceSpan.start, snapshot);
    });
    return map;
  }

  const suggestionOpenRef = useRef(false);
  const dock = useTextCardDock({
    input, setInput, setReplacedFrom, unified, result, selectedCardStart, setSelectedCardStart,
    dockOpen, setDockOpen, onReturnToCard: (start) => {
      workspaceRef.current?.querySelector<HTMLButtonElement>(`button[data-card-start="${start}"]`)?.focus({ preventScroll: true });
    },
    selectedEventKey, setSelectedEventKey, selectedAttackBeat, setSelectedAttackBeat, attackVoicing,
    setAttackVoicing, voicingOverrides, setVoicingOverrides, memoryForAttack, selectEvent, transportState, onStop, onPreview,
    playbackBpm, saveBtn, setSaved, setSaveFailed, notify, midiView, harmony,
    confirmed: keyDecision.key !== undefined, showRomanNumerals: showRomanNumerals === true,
    keyDecision, held, keyboardOn, keyboardLatch, suggestionOpenRef,
    helpOpen, cardMenu, draftActive: draftActive === true,
  });
  const {
    dockCards, dockCard, chordCards, dockTargets, dockMidiOn, dockHistorySize,
    resetDockHistory, pushDockHistory, undoDock, selectDockCardStart, renderDock,
  } = dock;

  const keyboard = useTextKeyboardEntry({
    input, setInput, unified, result, keyboardOn, setKeyboardOn, dockMidiOn, setDockMidiOn: dock.setDockMidiOn,
    commitDockMidi: dock.commitDockMidi, draftActive, helpOpen, held, keyboardLatch, setAttackVoicing,
    setSelectedEventKey, setSelectedAttackBeat, saveBtn, setSaved, setSaveFailed, setFollowTick,
    parseOptions, addChordRef,
  });
  const {
    heldChord, keyboardLength, setKeyboardLength, keyboardBar, setKeyboardBar,
    setKeyboardStack, setKeyboardBase,
    selectedPending, setSelectedPending, keyboardLengths, keyboardUndoEnabled,
    repeatSource, repeatKeyboard, pendingText, pendingCards, commitKeyboardSlot, flushKeyboard, undoKeyboard, toggleKeyboard,
  } = keyboard;

  /** V410-01: リセット — the text, the name, the manual sounds, the dock, playback and the pane split all go back. */
  function resetTextIntake() {
    onStop();
    setInput("");
    setSaveTitle(TEXT_CAPTURE_DEFAULT_NAME);
    setSaved(false); saveBtn.reset(); setSaveFailed(false);
    setSelectedEventKey(undefined); setSelectedAttackBeat(undefined); setSelectedCardStart(undefined);
    setHoveredCardStart(undefined); setCardMenu(undefined);
    setAttackVoicing(new Map()); setVoicingOverrides(new Map());
    setReadAsCode([]); setReplacedFrom(undefined);
    setKeyChoice({ kind: "auto" }); setBpmInput("");
    setKeyboardOn(false); setKeyboardStack([]); setKeyboardBase("");
    setSelectedPending(undefined); deleteUndoRef.current = undefined;
    dock.setDockScope("one"); dock.setDockMidiOn(false); setDockOpen(false); resetDockHistory();
    setResetLayoutKey((value) => value + 1);
  }

  const suggestions = useNextChordSuggestions({
    input, setInput, unified, result, transportState, playbackBpm, keyDecision, vaultTasteBlocks,
    keyboardOn, draftActive, dockHistorySize, saveBtn, setSaved, setSaveFailed, setFollowTick,
    assignKeyboardVoicings: keyboard.assignKeyboardVoicings, pushDockHistory, parseOptions, onStop, onPreview,
  });
  const {
    suggestionOpen, suggestionAnchor, suggestionBar, suggestionLength, suggestionRejected,
    suggestionKey, suggestionKeyChords, suggestionCandidates, suggestionVisible, suggestionKeyLabel,
    openSuggestions, closeSuggestions, addSuggestion, previewSuggestion, setSuggestionLength, setSuggestionPinned,
  } = suggestions;
  suggestionOpenRef.current = suggestionOpen;

  const heldHarmony = heldChord?.chord === undefined ? undefined
    : cardHarmony([{ id: "held", name: heldChord.chord, start: 0 }], keyDecision.key).get("held");

  const visibleDiagnostics = input.trim() ? unified.diagnostics.filter((diagnostic) => diagnostic.severity === "ERROR") : [];
  /** P24-05: the one line that says what the normaliser did (the design's band). */
  const skippedCount = unified.normalized.skipped.length;
  // P25-06 E/E2: the lines the new readings took, named in the same band.
  const lyricChordCount = unified.normalized.lyricChordLines.length;
  const separatedCount = unified.normalized.separatedLines.length;
  // fix-2 item 3: one tidied chord/bar-line group is one place (the same grouping the dotted underlines use).
  const changeCount = mergeNormalizeChanges(unified.normalized.changes)
    .filter(run => run.from.trim() !== "" || run.to.trim() !== "").length;
  const beforeLines = input.split("\n").length;
  const replacedBeforeLines = replacedFrom === undefined ? beforeLines : replacedFrom.split("\n").length;
  const cleaned = cleanedText(unified.normalized);
  const cleanedLines = cleaned.split("\n").length;
  const hints = useMemo(() => detectTextMetadataHints(input), [input]);
  const practiceStatus = useMemo(
    () => (unified.canConvert ? evaluateExtendedTextPractice(asExtendedTextResult(unified), playbackBpm) : undefined),
    [playbackBpm, unified],
  );
  function replaceWithCleaned() {
    setReplacedFrom(input);
    setInput(cleaned);
    onStop();
    setSaved(false);
    saveBtn.reset();
    setSaveFailed(false);
  }
  function undoReplace() {
    if (replacedFrom === undefined) return;
    setInput(replacedFrom);
    setReplacedFrom(undefined);
    onStop();
  }
  /** The design's one-line band; B's change (skipped lyric lines) is the reason it appears. */
  const normalizeBand = replacedFrom !== undefined ? (
    <div data-testid="text-normalize-band" data-state="replaced" style={{
      flex: "none", display: "flex", alignItems: "center", gap: 10, margin: "0 16px 8px",
      padding: "7px 8px 7px 12px", border: "1px solid rgb(150 170 195 / 14%)", borderRadius: 10, background: "var(--lv-surface)",
    }}>
      <Check aria-hidden="true" size={16} style={{ flex: "none", color: "#36c990" }} />
      <span style={{ fontSize: 13, color: "var(--lv-text)" }}>{"整えたテキストに置き換えました。"}</span>
      <span style={{ fontSize: 12, color: "var(--lv-text-muted)" }}>{`${replacedBeforeLines} 行 → ${cleanedLines} 行。音は変わっていません。`}</span>
      <span style={{ flex: 1 }} />
      <button type="button" data-testid="text-normalize-undo" onClick={undoReplace} style={BAND_SECONDARY}>{"元に戻す"}</button>
    </div>
  ) : skippedCount > 0 || lyricChordCount > 0 || separatedCount > 0 ? (
    <div data-testid="text-normalize-band" data-state="normalized" style={{
      flex: "none", display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10, rowGap: 4, margin: "0 16px 8px",
      padding: "7px 8px 7px 12px", border: "1px solid #1f4a63", borderRadius: 10, background: "#102d40",
    }}>
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="#78c8f5"
        strokeWidth="1.5" strokeLinecap="round" style={{ flex: "none" }}>
        <path d="M3 4h10M3 8h6M3 12h8" /><path d="M11.5 7.5l2 2-2 2" />
      </svg>
      <span style={{ fontSize: 13, color: "var(--lv-text)" }}>{"コード譜として読みました。"}</span>
      {skippedCount > 0 ? (
        <span style={{ fontSize: 12, color: "#c4d6e6" }}>
          {`歌詞らしい ${skippedCount} 行を読み飛ばし${changeCount ? `、表記を ${changeCount} か所そろえています` : "ています"}。`}
        </span>
      ) : null}
      {lyricChordCount > 0 ? (
        <span data-testid="text-lyric-chord-notice" style={{ fontSize: 12, color: "#c4d6e6" }}>
          {`歌詞の中のコード([C] の形)を ${lyricChordCount} 行読みました。長さは 1 コード 1 小節にしています。`}
        </span>
      ) : null}
      {separatedCount > 0 ? (
        <span data-testid="text-separator-notice" style={{ fontSize: 12, color: "#c4d6e6" }}>
          {`カンマ・ダッシュの区切りを ${separatedCount} 行読みました。`}
        </span>
      ) : null}
      <span style={{ flex: 1 }} />
      <button type="button" data-testid="text-normalize-replace" onClick={replaceWithCleaned} style={{
        flex: "none", height: 28, padding: "0 12px", border: "1px solid #78c8f5", borderRadius: 8,
        background: "#17425c", color: "var(--lv-text)", fontSize: 12, fontWeight: 700, whiteSpace: "nowrap",
      }}>{"整えたテキストに置き換える"}</button>
    </div>
  ) : null;
  const statusModel = textCaptureStatus({
    bars: result.bars, annotations: 0, meterLabel: meter, bpm: explicitBpm ?? null,
    keyLabel: keyDecision.key === undefined ? null : displayKey(keyDecision.key) ?? keyDecision.key,
    errors: visibleDiagnostics.length, warnings: 0,
    practiceLimits: 0, hasSource: Boolean(input.trim()),
  });
  const saveReason = textCaptureSaveReason(statusModel);
  // P25 C12 (rev12): a progression of rests only is not saved; the button cannot be pressed and says why.
  const restOnly = chordCards.length === 0 && dockCards.length > 0;
  const saveBlocked = restOnly ? "コードのない進行です(休符だけ)" : textSaveBlockedReason(result.canConvert, saveReason, saveTitle);
  const confirmed = keyDecision.key !== undefined;
  const keySelectValue = keyChoice.kind === "manual" ? keyChoice.key : keyChoice.kind;
  // P25 V32: the sheet's own key is named 「譜面: …」 (it comes before the automatic rule).
  const autoKeyLabel = keyDecision.key === undefined ? "自動: 未確定"
    : keyDecision.origin === "existing" ? `譜面: ${formatTextKeyLabel(keyDecision.key)}`
      : `自動: ${formatTextKeyLabel(keyDecision.key)}`;
  const disabled = draftActive;
  /** P23-17 V8/V9: what a preview card shows above and below its chord name. */
  const harmonyFor = (sourceStart: number, beat?: number) => {
    const own = confirmed && showRomanNumerals ? harmony.get(String(sourceStart)) : undefined;
    const event = result.events.find(item => item.range.start === sourceStart);
    if (!own && !event) return undefined;
    // P25-03 C10: the card's sounding notes as dots, coloured by where they come from.
    const memory = event === undefined ? undefined : memoryForAttack(event, beat);
    const kind = cardSoundKindOf(memory?.practiceVoicingOverride);
    const inScope = dockOpen && beat !== undefined && dockTargets.some((card) => card.beat === beat && card !== dockCard);
    // P25-16 review 3: a card whose shape had to fall back carries 「代わり」, with the band's notice words.
    let fallback: string | undefined;
    if (event !== undefined && kind === "shape") {
      const options = cardShapeMarkOf(memory?.practiceVoicingOverride, event.chord).options;
      const built = options.shape === "basic" ? undefined : buildShapeVoicing(event.chord, options as VoicingShapeOptions);
      if (built?.used === "legacy") fallback = "このコードは形で作れないので、今までの作り方の音で鳴らしています";
      else if (built?.fellBack) fallback = `${displayChordLabel(event.canonical)} は ${SHAPE_LABEL[options.shape]} にできないので、${usedShapeName(built.used)} で鳴らしています`;
    }
    return {
      ...(own?.degree ? { degree: own.degree } : {}),
      ...(own?.role ? { role: own.role } : {}),
      ...(event ? { name: displayChordLabel(event.canonical) } : {}),
      ...(event ? { dots: { notes: textPreviewNotes(event.chord, memory), color: CARD_DOT_COLOR[kind ?? "shape"], title: CARD_DOT_TITLE[kind ?? "shape"] } } : {}),
      ...(inScope ? { inScope: true } : {}),
      ...(fallback ? { fallback } : {}),
    };
  };
  const noteEditorOpen = dockOpen && dockCard !== undefined && !draftActive;
  const dockBand = !draftActive && dockCards.length > 0 ? (
    <>
      {dockCard === undefined && !keyboardOn ? <TextCardDockClosed /> : null}
      {/* Keep the same editor while it folds. Closing does not clear the score, selected card or MIDI entry on the left. */}
      <div id={dockId} className="lv-text-note-dock" data-testid="text-card-dock-slot" data-note-dock
        data-open={noteEditorOpen} aria-hidden={!noteEditorOpen || undefined}
        {...(!noteEditorOpen ? { inert: "" } : {})}>
        <div className="lv-text-note-dock-clip">
          <div className="lv-text-note-dock-body">{dockCard === undefined ? null : renderDock(dockCard)}</div>
        </div>
      </div>
    </>
  ) : null;
  return (
    <TextCaptureShell dialect={dialect} draftActive={draftActive}>
      <Presence show={suggestionOpen} exitMs={120}>{(presence) => suggestionAnchor === undefined ? null : (
        <NextChordPalette presence={presence} anchor={suggestionAnchor} suggestions={suggestionCandidates}
          keyLabel={suggestionKeyLabel} keyContext={suggestionKey === undefined ? "C major" : keyContextFor(suggestionKey)}
          keyChords={suggestionKeyChords} length={suggestionLength}
          onLength={(value) => { setSuggestionPinned(true); setSuggestionLength(value); }} canUndo={dockHistorySize > 0} onUndo={undoDock}
          onClose={() => closeSuggestions()} onPreview={previewSuggestion} onAdd={addSuggestion} rejected={suggestionRejected} />
      )}</Presence>
      <div ref={workspaceRef} className="lv-text-intake-shell overflow-hidden bg-[var(--lv-surface)]" data-testid="standard-text-intake">
      <div className="lv-text-capture-toolbar lv-text-topbar" data-testid="text-capture-toolbar">
        {batchMode ? (
          <section className="lv-r6-batch-toolbar" aria-label="一括取り込みの条件">
            <label className="lv-text-footer-name flex items-center gap-1.5">{"保存先"}
              <select className="lv-field-control min-h-8 px-2" data-testid="text-batch-folder"
                value={batchFolder ?? ""} disabled={disabled || batchSaving}
                onChange={(event) => setBatchFolder(event.currentTarget.value === "" ? undefined : event.currentTarget.value)}>
                <option value="">{"未分類"}</option>
                {folders.map((folder) => <option key={folder.id} value={folder.id}>{folder.name}</option>)}
              </select>
            </label>
            {batchHasLikes ? (
              <div className="lv-text-batch-likes-filter" role="group" aria-label="いいね数で絞り込む"
                data-filtered={likesMin > 0 || undefined}>
                <Heart size={16} aria-hidden="true" />
                <span>いいね数が</span>
                <Select className="lv-field-control lv-text-batch-likes-choice" data-testid="text-batch-likes" aria-label="いいね数の条件"
                  value={likesCustom ? "custom" : String(likesMin)} disabled={disabled || batchSaving}
                  onChange={(event) => {
                    const value = event.currentTarget.value;
                    setLikesCustom(value === "custom");
                    if (value !== "custom") setLikesMin(Number(value));
                  }}>
                  {[0, 1, 3, 5, 10].map((value) => <option key={value} value={value}>{value}</option>)}
                  <option value="custom">{"自分で入れる"}</option>
                </Select>
                {likesCustom ? (
                  <input type="number" min={0} autoComplete="off" className="lv-field-control min-h-8 w-20 px-2"
                    data-testid="text-batch-likes-custom" aria-label="いいね数の下限"
                    value={likesMin} disabled={disabled || batchSaving}
                    onChange={(event) => setLikesMin(Math.max(0, Math.floor(Number(event.currentTarget.value) || 0)))} />
                ) : null}
                <span>以上だけ</span>
              </div>
            ) : null}
          </section>
        ) : null}
        <section className="lv-text-topgroup" aria-label="読み方の設定">
          <TextMeterSelect testId="text-progression-meter" value={meter} options={METER_OPTIONS} disabled={disabled}
            onChange={chooseMeter} />
          <TextKeySelect testId="text-progression-key" value={keySelectValue} disabled={disabled}
            allowAuto autoLabel={autoKeyLabel}
            onChange={chooseKeyChoice} />
          <div className="lv-text-toolbar-bpm">
            <BpmScrubField idPrefix="text-progression-bpm" inputTestId="text-progression-bpm"
              label="BPM" labelStyle={{ fontSize: 11, fontWeight: 400, color: "var(--lv-text-muted)" }}
              disabled={disabled} emptyWhenUnset={explicitBpm === undefined}
              unsetPlaceholder={String(globalBpm)}
              dragLabel={"ドラッグ・ホイールで変える"}
              value={explicitBpm ?? globalBpm}
              onChange={value => { if (transportState.status === "stopped") onStop();
                setBpmInput(String(value)); }}
              onExplicitInput={value => { if (transportState.status === "stopped") onStop();
                setBpmInput(String(value)); }} />
          </div>
        </section>
        <section className="lv-text-topgroup" aria-label="試聴">
          <TextTransportBar transport={transport} state={transportState} onLoop={setLoop}
            snapshot={playbackSnapshot} disabled={disabled || (transportState.status === "stopped" && !result.canConvert)}
            sourceMatches={transportState.snapshot?.sourceText === undefined || transportState.snapshot.sourceText === input} />
        </section>
        <div className="lv-text-top-help" ref={helpRef}>
          <button type="button" className="lv-text-help-button" data-testid="text-help" aria-expanded={helpOpen}
            aria-label="使い方とショートカット"  onClick={() => setHelpOpen(open => !open)}>{"?"}</button>
          <Presence show={helpOpen} exitMs={120}>{(presence) => createPortal(
            <div className="lv-text-help-face lv-motion-pop" role="dialog" aria-label="使い方とショートカット" data-testid="text-help-face"
              data-presence={presence.state} onTransitionEnd={presence.onTransitionEnd}
              style={{ transformOrigin: "top right", ...(helpPlacement === undefined ? {}
                : { position: "fixed", top: helpPlacement.top, right: helpPlacement.right, left: "auto", height: helpPlacement.height, maxHeight: helpPlacement.height }) }}>
              <div className="lv-text-help-section">
                <h3 className="lv-text-help-title">{"書き方"}</h3>
                <TextHelpWritingTable />
              </div>
              <div className="lv-text-help-section">
                <h3 className="lv-text-help-title">{"カードの音を直す"}</h3>
                <TextHelpKeyList rows={CARD_EDIT_KEY_ROWS} />
                <p className="lv-text-help-line lv-text-help-note">{"鍵盤を押すと、音を足す・外す。"}</p>
              </div>
              <div className="lv-text-help-section">
                <h3 className="lv-text-help-title">{"鍵盤で入れる"}</h3>
                <TextHelpKeyList rows={KEYBOARD_ENTRY_KEY_ROWS} />
              </div>
            </div>,
            document.body,
          )}</Presence>
        </div>
      </div>
      {normalizeBand}
      {batchMode ? (
        <TextBatchWorkspace input={input} disabled={disabled} entries={batchEntries} saveEntries={batchSaveEntries} split={batch}
          {...(batchProgress === undefined ? {} : { progress: batchProgress })}
          reading={batchReading} saving={batchSaving} {...(batchLimit === undefined ? {} : { limitMessage: batchLimit })}
          dropActive={dropActive}
          onInput={(value) => {
            if (transportState.status === "stopped") onStop();
            setSaved(false); saveBtn.reset(); setSaveFailed(false); setBatchError(undefined); setInput(value);
          }}
          onGoToEntry={goToBatchEntry} onPreview={() => undefined}
          requestOf={batchRequestOf} sourceOf={batchSourceOf} />
      ) : (
      <TextUnifiedWorkspace input={input} result={result} unified={unified} disabled={disabled} meter={meter}
        emptyFaceDelay={emptyFaceDelay}
        editorSelection={editorSelection.current}
        onEditorSelection={(start, end) => { editorSelection.current = { start, end }; }}
        transport={transport} transportState={transportState}
        harmonyFor={harmonyFor}
        {...(dockCard?.event === undefined ? {} : { selectedSourceStart: dockCard.event.range.start })}
        selectedCardStart={dockCard?.start}
        dockBand={dockBand} dockId={dockBand === null ? undefined : dockId} dockOpen={noteEditorOpen}
        onSelectCardStart={selectDockCardStart}
        hints={hints}
        {...(manualKey === undefined ? {} : { appliedKey: manualKey })}
        {...(explicitBpm === undefined ? {} : { appliedBpm: explicitBpm })}
        onApplyKey={(key) => chooseKeyChoice(key)}
        onApplyBpm={(value) => { if (transportState.status === "stopped") onStop(); setBpmInput(String(value)); }}
        onReadAsCode={(line) => { setReadAsCode((current) => [...new Set([...current, line.trim()])]); }}
        hiddenLines={HIDDEN_NONE}
        onMoveDiagnostic={moveToDiagnostic} onFixDiagnostic={fixDiagnostic}
        fixOf={diagnosticFixOf} locationOf={diagnosticLocationOf}
        keyboardOn={keyboardOn} keyboardEntryId={keyboardEntryId} onToggleKeyboard={toggleKeyboard} followTick={followTick}
        onReset={() => setResetConfirmOpen(true)} resetLayoutKey={resetLayoutKey}
        keyboardBand={<Presence show={keyboardOn} exitMs={190}>{(presence) => (
          // V20: it rises in like the card band, while the input above shrinks (text-intake.css).
          <div id={keyboardEntryId} className="lv-text-rise-slot lv-text-keyboard-entry" data-presence={presence.state}
            onTransitionEnd={presence.onTransitionEnd} data-testid="keyboard-entry-slot"
            aria-hidden={!keyboardOn || undefined} {...(!keyboardOn ? { inert: "" } : {})}>
            <div className="lv-text-rise-clip"><KeyboardEntryBand connected={midiView.connected}
              {...(midiView.deviceName === undefined ? {} : { deviceName: midiView.deviceName })}
              onConnect={(anchor) => openMidiPanel(anchor ?? undefined)}
              heldNotes={heldChord?.notes ?? held}
              {...(heldChord?.chord === undefined ? {} : { chordName: displayChordLabel(heldChord.chord.label) })}
              {...(heldHarmony?.degree === undefined ? {} : { degree: heldHarmony.degree })}
              {...(heldHarmony?.role === undefined ? {} : { roleColor: roleColorOf(heldHarmony.role) })}
              length={keyboardLength} lengths={keyboardLengths}
              onLength={(value) => { setKeyboardLength(value); }}
              onRepeat={repeatKeyboard} repeatEnabled={repeatSource !== undefined}
              onRest={() => commitKeyboardSlot({ kind: "rest", beats: keyboardLengthInBeats(keyboardLength, unified.beatsPerBar) })}
              onUndo={undoKeyboard} undoEnabled={keyboardUndoEnabled}
              onClose={() => {
                workspaceRef.current?.querySelector<HTMLButtonElement>("[data-text-keyboard-toggle]")?.focus({ preventScroll: true });
                if (keyboardOn) toggleKeyboard();
              }} /></div>
          </div>
        )}</Presence>}
        {...(pendingText === undefined ? {} : { pendingText })}
        pendingCards={pendingCards}
        {...(selectedPending === undefined ? {} : { selectedPendingIndex: selectedPending })}
        onSelectPending={(index) => { setSelectedPending(index); setSelectedEventKey(undefined); }}
        {...(suggestionVisible ? {
          suggestion: {
            number: unified.bars.length + 1,
            open: suggestionOpen,
            beatsPerBar: unified.beatsPerBar,
            pending: suggestionBar.slots.map((slot) => ({
              label: slot.kind === "rest" ? "_" : slot.chord?.label ?? "",
              beats: slot.beats,
              ...(slot.kind === "rest" ? { rest: true } : {}),
            })),
            onOpen: openSuggestions,
            onContextMenu: (event) => { const rect = event.currentTarget.getBoundingClientRect(); openSuggestions(rect, event.currentTarget instanceof HTMLElement ? event.currentTarget : undefined); },
          },
        } : {})}
        {...(keyboardOn && heldChord?.chord !== undefined ? { heldCard: {
          label: heldChord.chord.label,
          ...(heldHarmony?.degree === undefined ? {} : { degree: heldHarmony.degree }),
          ...(heldHarmony?.role === undefined ? {} : { role: heldHarmony.role }),
        } } : {})}

        onInput={value => { if (transportState.status === "stopped") onStop();
          // P23-17 V14: after a save, clearing the whole input starts the next progression from the first values.
          if (saved && value.trim() === "") {
            setKeyChoice({ kind: "auto" }); setBpmInput(""); setSaveTitle(TEXT_CAPTURE_DEFAULT_NAME);
          }
          // P24-05: a manual edit after 「置き換える」 ends the band's undo offer.
          setReplacedFrom(undefined);
          // P24-06: after a manual edit the keyboard's 「1 つ戻す」 can no longer trust the text.
          setKeyboardStack([]); setKeyboardBase(value); setSelectedPending(undefined);
          deleteUndoRef.current = undefined;
          resetDockHistory();
          setSaved(false); saveBtn.reset(); setSaveFailed(false); setInput(value); }} onSelectEvent={selectEvent}
        onCardHover={setHoveredCardStart}
        onCardMenu={(start, x, y) => setCardMenu({ start, x, y })}
        onSeekBar={bar => transport.seek((bar - 1) * unified.beatsPerBar)} />
      )}
      {cardMenu === undefined ? null : (
        <TextCardMenu x={cardMenu.x} y={cardMenu.y} cardStart={cardMenu.start}
          onDelete={() => removeCard(cardMenu.start)} onClose={() => setCardMenu(undefined)} />
      )}
      <p id="text-progression-format" className="sr-only text-[var(--lv-text-muted)]">
        {`拍子は1/4〜12/4。各小節は1・2・3・4・6・8・12のどれかで区切り、最大${UNIFIED_TEXT_LIMITS.maxBars}小節・${UNIFIED_TEXT_LIMITS.maxScoreTokens}セルです。% は再発音、_ は休符、= は再発音せず保持します。`}
      </p>

      <span className="sr-only" data-testid="text-progression-key-state">
        {keyDecision.key
          ? `${keyChoice.kind === "auto" ? "自動" : "確定"}: ${keyDecision.key}`
          : "キーは未確定です。ローマ数字・数字の表記には、キーを選んでください。"}
      </span>

      <footer ref={statusBarRef} className="lv-text-intake-savebar lv-text-status-bar flex flex-wrap items-center gap-3 border-t border-[var(--lv-border)] pl-2 pr-4 py-1 text-xs">
        {!batchMode ? (
          <label className="lv-text-footer-name flex items-center gap-1.5">{"名前"}
            <input className="lv-field-control min-h-8 w-80 max-w-[36vw] px-2" maxLength={80} data-testid="text-progression-name"
              value={saveTitle} onChange={event => { setSaveTitle(event.target.value); setSaved(false); saveBtn.reset(); setSaveFailed(false); }} autoComplete="off" />
          </label>
        ) : null}
        {batchMode ? null : practiceStatus?.ready === false && input.trim() !== "" ? (
          <span data-testid="text-practice-limit"  style={{ fontSize: 12, color: "var(--lv-warning)" }}>
            {"保存できますが、Voicing Loop ではこのタイミングを練習できません"}
          </span>
        ) : null}
        {(batchMode ? batchError : saveFailed ? "保存できませんでした。入力内容は保持されています。" : undefined) !== undefined ? (
          <span role="alert" className="text-[var(--lv-danger)]" data-testid={batchMode ? "text-batch-save-error" : undefined}>
            {batchMode ? batchError : "保存できませんでした。入力内容は保持されています。"}
          </span>
        ) : null}
        {batchMode ? null : saveBlocked !== undefined && input.trim() !== "" ? (
          <span tabIndex={0} role="note"
            className="cursor-help text-[var(--lv-text-secondary)]" data-testid="text-save-blocked-hint">{"ⓘ"}</span>
        ) : null}
        <div className={`ml-auto flex min-w-0 items-center gap-2${batchMode ? " lv-text-batch-save-actions" : ""}`}>
          {batchMode ? null : visibleDiagnostics.length > 0 ? (
            <span data-testid="text-save-error-count" style={{ fontSize: 12, color: "var(--lv-capture-preview-error-ink, #ffb3b8)", whiteSpace: "nowrap" }}>
              {`直す所が ${visibleDiagnostics.length} か所あります`}
            </span>
          ) : null}
          {batchMode ? null : restOnly ? (
            <span data-testid="text-save-rest-only" style={{ fontSize: 12, color: "var(--lv-text-muted)", whiteSpace: "nowrap" }}>
              {"コードのない進行です(休符だけ)"}
            </span>
          ) : null}
          {batchMode ? (
            <>
              {likesMin > 0 ? (
                <span data-testid="text-batch-filter-count" style={{ fontSize: 12, color: "var(--lv-text-batch-count-ink, #a5b2c6)", whiteSpace: "nowrap" }}>
                  {`${batchEntries.length} 件中 ${batchSaveEntries.filter((entry) => entry.state === "ready").length} 件を保存します`}
                </span>
              ) : null}
              {batch.skippedNoCode > 0 ? (
                <span data-testid="text-batch-skipped" style={{ fontSize: 12, color: "var(--lv-text-muted)", whiteSpace: "nowrap" }}>
                  {`コードが無いので飛ばしました ${batch.skippedNoCode} 件`}
                </span>
              ) : null}
              {batchRoom?.over === true ? (
                <span data-testid="text-batch-room" style={{ fontSize: 12, color: "var(--lv-warning)", whiteSpace: "nowrap" }}>
                  {`Deck の上限（16 MiB）を超えるため、このままでは保存できません（約 ${batchRoom.maxIdeas} 件まで）`}
                </span>
              ) : null}
              {batchReading ? (
                <span data-testid="text-batch-reading-reason" style={{ fontSize: 12, color: "var(--lv-text-muted)", whiteSpace: "nowrap" }}>
                  {"読んでいます"}
                </span>
              ) : null}
              {batchError === "読めた進行がありません。直す所を確かめてください。" ? (
                <span style={{ fontSize: 12, color: "var(--lv-capture-preview-error-ink, #ffb3b8)", whiteSpace: "nowrap" }}>{"読めた進行がありません"}</span>
              ) : null}
              <span data-testid="text-batch-save-shortcut" style={{ fontSize: 11, color: "var(--lv-text-batch-shortcut-ink, #7f90aa)", whiteSpace: "nowrap" }}>{"Ctrl+Enter"}</span>
              <button type="button" className="lv-button-primary min-h-9 whitespace-nowrap px-3 text-xs" data-testid="text-batch-save"
                data-save-state={saveBtn.state}
                disabled={disabled || batchSaving || batchReading || batchLimit !== undefined}
                onClick={saveBatch}>
                {batchSaving ? <><span className="lv-save-spin" aria-hidden="true" /><span>保存中…</span></>
                  : saveBtn.state === "done" ? <><Check aria-hidden="true" size={16} /><span>保存しました</span></>
                  : batchEntries.some((entry) => entry.state === "ready")
                    ? `${batchSaveEntries.filter((entry) => entry.state === "ready").length} 件を Deck に保存`
                    : "Deck に保存"}
              </button>
            </>
          ) : (onSaveStandard !== undefined || onSaveExtended !== undefined) ? <button type="button" className="lv-button-primary min-h-9 whitespace-nowrap px-3 text-xs" data-testid="text-progression-save"
            data-save-state={saveBtn.state}
            disabled={disabled || saveBlocked !== undefined}  onClick={saveStandard}>
            {saveBtn.state === "busy" ? <><span className="lv-save-spin" aria-hidden="true" /><span>保存中…</span></>
              : saveBtn.state === "done" ? <><Check aria-hidden="true" size={16} /><span>保存しました</span></>
              : "Deck に保存"}
          </button> : null}
        </div>
      </footer>
      {/* V433 U20: a dropped file onto a non-empty input asks the same three ways the MIDI drop asks. */}
      <ConfirmDialog
        open={pendingTextDrop !== undefined}
        title="テキストを読み込みます"
        description="今の入力欄の内容に、ドロップしたテキストをどうしますか。"
        confirmLabel="後ろに足す"
        secondaryLabel="置き換える"
        cancelLabel="やめる"
        confirmKey="enter"
        onConfirm={() => {
          const incoming = pendingTextDrop;
          setPendingTextDrop(undefined);
          if (incoming === undefined) return;
          const result: DroppedTextResult = textAfterDrop(input, incoming, "append");
          if (!result.ok) { notify?.({ message: result.message, tone: "error" }); return; }
          onStop();
          setSaved(false); saveBtn.reset(); setSaveFailed(false);
          setInput(result.text);
        }}
        onSecondary={() => {
          const incoming = pendingTextDrop;
          setPendingTextDrop(undefined);
          if (incoming === undefined) return;
          const result = textAfterDrop(input, incoming, "replace");
          if (!result.ok) { notify?.({ message: result.message, tone: "error" }); return; }
          onStop();
          setSaved(false); saveBtn.reset(); setSaveFailed(false);
          setInput(result.text);
        }}
        onCancel={() => setPendingTextDrop(undefined)}
      />
      <ConfirmDialog
        open={resetConfirmOpen}
        title="入力内容をリセットしますか？"
        description="テキスト・進行名・手動で決めた音・再生状態・左右の幅を最初に戻します。元に戻すでは戻せません。"
        confirmLabel="リセット"
        cancelLabel="戻る"
        tone="danger"
        onConfirm={() => { setResetConfirmOpen(false); resetTextIntake(); }}
        onCancel={() => setResetConfirmOpen(false)}
      />
      </div>
    </TextCaptureShell>
  );
}
