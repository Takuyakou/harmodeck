import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import type { PreviewSound } from "../../audio/chordPreview";
import { type PlaybackController, type PlayingSource } from "../../audio/playbackController";
import { chooseName, cutBars, deleteCard, markReviewed, mergeSameNotes, mergeWithNext, moveBoundary, positionLabel, sameFixTargets, sameNotesGroups, splitCard } from "../../domain/correction/cardEdits";
import type { CorrectionCard, CorrectionModel, CorrectionSegment, NameSource } from "../../domain/correction/correctionModel";
import { barRangeLabel, noteLabel, notesByCard, removedBarsOf } from "../../domain/correction/correctionModel";
import { recommendedOnScreen, shiftRangeKey, shiftSaveRange } from "../../domain/correction/barMap";
import { cardForBar } from "../../domain/correction/rangePick";
import { moveSegmentEdge, type SegmentEdge } from "../../domain/correction/segmentEdits";
import {
  addNote,
  chordRegisterPitch,
  deleteNotes,
  pitchIds,
  restoreNotes,
  sameShortPitchIds,
  setTempo,
  PLAYER_DEFAULT_BPM,
  type EditResult,
} from "../../domain/correction/edits";
import { commitEdit, editCount, editKindCounts, lastEditLabel, redo, savedContentDiffers, startHistory, undo, type CorrectionHistory } from "../../domain/correction/history";
import { buildMetricsRecord, type CorrectionMetricsSession } from "../../domain/correction/metrics";
import { appendCorrectionMetrics } from "../../storage/correctionMetricsStorage";
import { registerClosePreparation } from "../../store/closePreparation";
import { beatsPerBar as beatsPerBarFor } from "../../domain/midi/timing";
import { displayKey } from "../../domain/displayLabels";
import type { ChordSymbol, ChordTimelineItem, ProgressionBlockCandidate } from "../../domain/types";
import { buildSaveCandidate, cardsInRange, type SaveProblem, type SaveRange } from "../../domain/correction/saveCandidate";
import { registerCloseBlocker } from "../../store/closeBlocker";
import { wholeSongRange } from "../../domain/correction/sectionSave";
import type { SaveKind } from "../../domain/correction/metrics";
import { GearIcon, UndoIcon } from "../icons";
import { isBackgroundKeyBlocked } from "../ui/backgroundKeys";
import { useCorrectionPlayback } from "./useCorrectionPlayback";
import { useCorrectionShortcuts } from "./useCorrectionShortcuts";
import { preferredScrollBehavior } from "../../ui/motion";
import { ConfirmDialog } from "../ConfirmDialog";
import { QuickChordEditor } from "../progression-editing/QuickChordEditor";
import { CorrectionInspector } from "./CorrectionInspector";
import { CorrectionCandidateDialog } from "./CorrectionCandidateDialog";
import { CardContextMenu, BarContextMenu } from "./CardContextMenu";
import { NoSaveRange, RecommendedRanges, rangeKey, useRecommendedOpen, WorkspaceSaveForm, type WorkspaceLeaveSave, type WorkspaceSaveActions } from "./WorkspaceSaveForm";
import { PianoRoll, ROW_PX } from "./PianoRoll";
import { ChordCard } from "./ChordCard";
import { cardHarmony } from "./cardHarmony";
import { HoverTip, Popover, SegmentedControl } from "../ui";
import { TruncText } from "../ui/TruncText";
import { ProgressionArtwork } from "../ProgressionArtwork";
import { PlaybackRow } from "../PlaybackRow";
import { bestInitialCardZoom, cardSize, overlaps, playheadBeatFromElapsed, visibleBeatRange } from "./workspaceGeometry";
import { useAudibleElapsed } from "../../audio/useAudibleElapsed";
import { easeOutCubic, pageTurnTarget, playheadSafetyTarget } from "../../voicingPractice/timelineFollow";
import { useCardPreviewSound } from "../useCardPreviewSound";
import { CardPreviewSoundSwitch } from "../CardPreviewSoundSwitch";
import { getLegendVisible, setLegendVisible as storeLegendVisible } from "../../storage/workspaceLegendSettings";
import { usedNotes, guardProgressionNotes, replaceProgressionName, changedProgressionCards, progressionChanges, deleteProgressionCard, resetProgressionCard, progressionStartCard, restoreProgressionStartCard, startNameWouldRestoreStart } from "../../domain/progressionWorkspace/progressionWorkspace";
import { insertProgressionChord, progressionInsertionKeepsLength, progressionInsertionLimit, reorderProgressionChords } from "../../domain/progressionWorkspace/structureEdits";
import { ProgressionInsertDialog } from "./ProgressionInsertDialog";
import { getAlignProgressionNotes, setAlignProgressionNotes } from "../../storage/progressionWorkspaceSettings";
import { UNSAVED_TITLE, unsavedMessage } from "./unsavedText";
import { TempoField } from "./CorrectionTempoField";
import { ShortcutSheet } from "./CorrectionShortcutSheet";
import { runsDescription, slotFor, pct } from "./correctionWorkspaceHelpers";
import { PLAYHEAD_COLOR } from "../pre-analysis/PreAnalysisPianoRoll";
import type { NotificationTone } from "../notifications/notificationStore";

/**
 * The correction workspace (spec v2.5 with the P10.1 overrides): display, note and card
 * editing with one undo history, saving. One control bar on top (P10.1 §1); the song
 * plays the workspace's notes (P10.2 §2) from the selected card, or from the first card
 * in view when none is selected (P10.2 §3), with the header's metronome (P10.2 §6).
 * Only the visible beats are drawn.
 */

type Zoom = "all" | "16" | "8" | "4" | "custom";
type Mode = "check" | "edit";

export interface ProgressionWorkspaceOptions {
  selectedCardId?:string;
  onSelectedCardChange?:(id:string|undefined)=>void;
  base: import("../../domain/types").SavedProgressionBlock;
  /** V410-01: the model as the edit session began; the inspector's 「開始時」 chip reads it and keeps it across saves. */
  startModel: CorrectionModel;
  namesFor: (model: CorrectionModel, card: CorrectionCard) => ChordSymbol[];
  header: (model: CorrectionModel, apply: (result: EditResult) => void) => ReactNode;
  save: (model: CorrectionModel, range: SaveRange | undefined, reset: () => void) => ReactNode;
  onModelChange?: (model: CorrectionModel) => void;
}

export interface CorrectionWorkspaceProps {
  progression?: ProgressionWorkspaceOptions;
  model: CorrectionModel;
  timeline: readonly ChordTimelineItem[];
  fileName: string;
  analysisTargetLabel?: string;
  /** 「標準モードで解析済み」「和声コアで解析済み」 (the old screen's header, now in the file bar). */
  analysisModeLabel?: string;
  previewSound: PreviewSound;
  controller: PlaybackController;
  /** The capture full-timeline source, shared with the current screen. */
  fullSource: PlayingSource;
  onPlaybackError: (error: unknown) => void;
  onChooseAnotherMidi: () => void;
  onPartSettings?: () => void;
  /** P10.0-06: saving from the workspace. */
  save: WorkspaceSaveActions;
  /** 「おすすめの範囲」 (analysis.result.blockCandidates). */
  blockCandidates: readonly ProgressionBlockCandidate[];
  /** Operations not yet saved (0 = nothing to lose); the leave guard and its text use it. */
  onDirtyChange?: (unsavedCount: number) => void;
  leaveSave?: WorkspaceLeaveSave;
  /** The MIDI has no tempo of its own (P10.1 §12.1). */
  tempoMissing?: boolean;
  /** P23-14: the key the cards' degrees and role colours are read in. Without it none are drawn. */
  harmonyKey?: string | undefined;
  /** P23-14: false hides the degree text on the cards (the setting 「度数を表示」); the dots stay. Default true. */
  showDegrees?: boolean;
  /**
   * V430-W6: this screen's notices (renamed, restarted, the sound's own reading …) go to the app's toast at the
   * bottom right instead of a line inside the control bar, which used to re-flow the row and push the cards down.
   */
  onNotice: (message: string, tone: NotificationTone) => void;
  /** V433 U19: the save form shows these reasons from the moment it opens (a quick save that could not save). */
  initialSaveProblems?: readonly SaveProblem[];
  /** V433 U19: Ctrl+Enter saved — the screen it belongs to decides where to go (the save is already made). */
  onSaveByShortcut?: (saved: { readonly ideaId: string; readonly title: string; readonly whole: boolean }) => void;
}

export function CorrectionWorkspace(props: CorrectionWorkspaceProps) {
  const progression = props.progression;
  const [alignNotes, setAlignNotes] = useState(getAlignProgressionNotes);
  const { timeline, controller, previewSound, fullSource, onPlaybackError } = props;
  // P23-16 W7: the card names are measured in the page's font; draw them again once the fonts have loaded.
  const [, setFontsLoaded] = useState(0);
  useEffect(() => {
    let live = true;
    void document.fonts?.ready.then(() => { if (live) setFontsLoaded((value) => value + 1); });
    return () => { live = false; };
  }, []);
  const [history, setHistory] = useState<CorrectionHistory>(() => startHistory(props.model));
  const [preview, setPreview] = useState<CorrectionModel>();
  const present = history.present;
  const shown = preview ?? present;
  const meter = beatsPerBarFor(present.timeSignature);
  // P23-14: the degree and the role of each card in the key (empty without a key).
  const harmonyByCard = useMemo(() => cardHarmony(shown.cards, props.harmonyKey), [shown.cards, props.harmonyKey]);
  const totalBars = Math.ceil(present.totalBeats / meter);
  const firstBeat = progression ? present.cards[0]?.start ?? 0 : 0;
  const durationBars = Math.ceil((present.totalBeats-firstBeat)/meter);
  const reviewCards = useMemo(() => present.cards.filter((card) => card.reviewReasons.length > 0), [present.cards]);
  // P17-02: recommendations are analysis bars (source time); move them to the screen and
  // leave out the ranges that touch a cut (their content is no longer contiguous).
  const recommendedCandidates = useMemo(
    () => progression ? [] : recommendedOnScreen(props.blockCandidates, removedBarsOf(present), meter, totalBars),
    [progression, props.blockCandidates, present, meter, totalBars],
  );
  // Local edit metrics (spec v2.5 §13): counts and times only, one row when this import's workspace goes away.
  const metricsRef = useRef<CorrectionMetricsSession>({
    startedAtMs: Date.now(),
    bars: Math.round(props.model.totalBeats / beatsPerBarFor(props.model.timeSignature)),
    cards: props.model.cards.length,
    reviewAtStart: props.model.cards.filter((card) => card.reviewReasons.length > 0).length,
    saves: [],
    undos: 0,
  });
  const historyRef = useRef(history);
  historyRef.current = history;
  const undoOnce = useCallback(() => {
    if (historyRef.current.past.length) metricsRef.current.undos += 1;
    setHistory(undo);
    setPreview(undefined);
  }, []);
  useEffect(() => {
    let written = false;
    const write = () => {
      if (props.progression) return;
      if (written) return;
      written = true;
      const session = metricsRef.current;
      // ponytail: React StrictMode (dev) unmounts once right away; a session under 1s is not an import someone worked on.
      if (Date.now() - session.startedAtMs < 1000) return;
      const current = historyRef.current;
      void appendCorrectionMetrics(buildMetricsRecord(session, { ms: Date.now(), iso: new Date().toISOString() }, {
        reviewedCards: current.present.cards.filter((card) => card.reviewed).length,
        edits: editKindCounts(current),
      }));
    };
    const unregister = registerClosePreparation(write);
    return () => { unregister(); write(); };
  }, []);
  const [selectedId, setSelectedId] = useState<string | undefined>(() => progression?.selectedCardId
    ?? (progression ? props.model.cards[0]?.id : undefined));
  const [selectedNotes, setSelectedNotes] = useState<ReadonlySet<string>>(() => new Set());
  const [mode, setMode] = useState<Mode>("check");
  const [melodyLine, setMelodyLine] = useState<number>();
  // P10.3 §1: deciding and dropping the save range is said to screen readers only.
  const [announcement, setAnnouncement] = useState("");
  const [zoom, setZoom] = useState<Zoom>(() => {
    if (!progression) return totalBars <= 16 ? "all" : "16";
    // Start a long saved chart where the qualities remain readable. The user
    // can still pick 16 or 全体; a resize never overrides that selection.
    if (durationBars > 8 && typeof window !== "undefined" && window.matchMedia?.("(max-width: 899px)").matches) return "4";
    return "8";
  });
  const [customPx, setCustomPx] = useState(24);
  const [viewportWidth, setViewportWidth] = useState(0);
  const [scrollLeft, setScrollLeft] = useState(0);
  const [follow, setFollow] = useState(true);
  const [helpOpen, setHelpOpen] = useState(false);
  const [closedSuggestions, setClosedSuggestions] = useState<ReadonlySet<string>>(() => new Set());
  const suggestion = progression ? undefined : present.suggestions.find((entry) => !closedSuggestions.has(entry.kind));
  const [confirm, setConfirm] = useState<"runs" | "same-fix" | "restart">();
  const [nameEditor, setNameEditor] = useState<{ cardId: string; anchor: HTMLElement }>();
  const [rename, setRename] = useState<{ cardId: string; before: string }>();
  const [candidateDialog, setCandidateDialog] = useState<{ cardId: string; choices: readonly ChordSymbol[] }>();
  const [boundaryTip, setBoundaryTip] = useState<{ x: number; text: string }>();
  const boundaryDrag = useRef<{ leftId: string; pointerId: number; result?: EditResult }>();
  const [segmentsOpen, setSegmentsOpen] = useState(() => typeof window === "undefined" || !window.matchMedia?.("(max-width: 959px)").matches);
  const [panelOpen, setPanelOpen] = useState(false);
  const [saveRange, setSaveRange] = useState<SaveRange>();
  const [reopenBassline, setReopenBassline] = useState(false);
  const [rangeAnchor, setRangeAnchor] = useState<number>();
  const saveRangeRef = useRef(saveRange);
  saveRangeRef.current = saveRange;
  const keyboardMenuRef = useRef<{ cardId: string; at: number }>();
  const [hoverBar, setHoverBar] = useState<number>();
  const segmentDrag = useRef<{ segment: CorrectionSegment; edge: SegmentEdge; pointerId: number; x: number; moved: boolean; result?: EditResult }>();
  const [segmentTip, setSegmentTip] = useState<{ x: number; text: string }>();
  const [savedRanges, setSavedRanges] = useState<ReadonlySet<string>>(() => new Set());
  const [savedPresent, setSavedPresent] = useState<CorrectionModel>();
  const [savedCount, setSavedCount] = useState(0);
  const [pendingLeave, setPendingLeave] = useState<() => void>();
  const scrollRef = useRef<HTMLDivElement>(null);
  // P10.1 §6: the workspace takes focus back (no ring) after a mouse press and a shortcut.
  const rootRef = useRef<HTMLElement>(null);
  const pointerUsedRef = useRef(false);
  const [cardPreviewSound] = useCardPreviewSound();
  // P10.2 §1: the settings menu (押して鳴らす, 凡例を出す, 最初からやり直す) — no trailing ellipsis: the wording
  // names the command, and only a notice in progress wears 「…」 (V430-W7).
  const [settingsOpen, setSettingsOpen] = useState(false);
  const settingsRef = useRef<HTMLDivElement>(null);
  const [legendVisible, setLegendVisible] = useState(getLegendVisible);
  const [recommendedOpen, toggleRecommended] = useRecommendedOpen();
  // P10.2 §10.1: in the full-height layout the piano roll takes the room left, with more pitch rows.
  const bodyRef = useRef<HTMLDivElement>(null);
  const [rollRoom, setRollRoom] = useState(0);
  /** P26 C9k: 0 = the R9-11 range fills the room; each +/- adds 2px to one pitch row (the note bar stops at 24px). */
  const [rowZoom, setRowZoom] = useState(0);
  const keepRollCenter = useRef(false);
  const keepPitch = useRef<number>();

  const minPx = viewportWidth > 0 ? viewportWidth / Math.max(meter, present.totalBeats-firstBeat) : 8;
  const maxPx = viewportWidth > 0 ? viewportWidth / 8 : 60;
  const pxPerBeat = Math.min(maxPx, Math.max(minPx, zoom === "all" ? minPx
    : zoom === "16" ? viewportWidth / (16 * meter)
      : zoom === "8" ? viewportWidth / (8 * meter)
      : zoom === "4" ? viewportWidth / (4 * meter)
        : customPx)) || 8;
  const initialScroll=useRef(false);
  // P26 C6: the MIDI intake opens at the widest scale where at least 80% of the cards show their whole name.
  // Names are the priority; a card too narrow for its degree or 「N拍」 hides those instead of widening.
  const initialMidiZoom = useRef(false);
  useLayoutEffect(() => {
    if (progression || viewportWidth <= 0 || initialMidiZoom.current) return;
    initialMidiZoom.current = true;
    setZoom(bestInitialCardZoom(present.cards, viewportWidth, meter, minPx, maxPx));
  }, [maxPx, meter, minPx, present.cards, progression, viewportWidth]);
  useLayoutEffect(()=>{
    if(!progression || viewportWidth<=0 || !scrollRef.current)return;
    if(!initialScroll.current || zoom==='all') {scrollRef.current.scrollLeft=firstBeat*pxPerBeat;setScrollLeft(firstBeat*pxPerBeat);initialScroll.current=true;}
  },[Boolean(progression),viewportWidth,zoom,firstBeat,pxPerBeat]);
  const canvasWidth = Math.max(viewportWidth, present.totalBeats * pxPerBeat);
  // V410-01-fix-2: the roll opens on every sounding pitch in the whole progression (not only card 1), with at
  // least 5 semitones of air on each side. Near 0/127 the missing air moves to the other side; the span is always
  // at least 24 semitones, widened evenly (and toward the free side at an edge).
  const usedPitches = present.notes.filter((note) => note.used).map((note) => note.pitch);
  const soundingLow = usedPitches.length ? Math.min(...usedPitches) : present.pitchRange.low;
  const soundingHigh = usedPitches.length ? Math.max(...usedPitches) : present.pitchRange.high;
  const AIR = 5;
  const MIN_SPAN = 24;
  let rangeMin = soundingLow - AIR;
  let rangeMax = soundingHigh + AIR;
  if (rangeMin < 0) { rangeMax += -rangeMin; rangeMin = 0; }
  if (rangeMax > 127) { rangeMin -= rangeMax - 127; rangeMax = 127; }
  rangeMin = Math.max(0, rangeMin);
  if (rangeMax - rangeMin < MIN_SPAN) {
    let missing = MIN_SPAN - (rangeMax - rangeMin);
    const down = Math.min(rangeMin, Math.floor(missing / 2));
    rangeMin -= down;
    missing -= down;
    const up = Math.min(127 - rangeMax, missing);
    rangeMax += up;
    missing -= up;
    if (missing > 0) rangeMin = Math.max(0, rangeMin - missing);
  }
  const rangeRows = rangeMax - rangeMin + 1;
  /** 24px for the note bar plus its 1px gap. */
  const maxRollRowPx = 25;
  const baseRollRowPx = rollRoom > 0 ? rollRoom / rangeRows : ROW_PX;
  const rowPx = Math.max(1, Math.min(maxRollRowPx, baseRollRowPx + rowZoom));
  const zoomedRoll = rowZoom > 0;
  const low = zoomedRoll ? Math.max(0, Math.min(present.pitchRange.low, rangeMin)) : rangeMin;
  const high = zoomedRoll ? Math.min(127, Math.max(present.pitchRange.high, rangeMax)) : rangeMax;
  const rollHeight = (high - low + 1) * rowPx;
  const canGrowRoll = baseRollRowPx + rowZoom < maxRollRowPx - 0.01;

  /** P26 C9k: keep the pitch at the middle of the visible roll where it is while the rows grow or shrink. */
  const changeRowZoom = (delta: number) => {
    const body = bodyRef.current;
    const roll = body?.querySelector<HTMLElement>(".lv-cw-roll");
    if (body && roll) {
      const bodyBox = body.getBoundingClientRect();
      const rollBox = roll.getBoundingClientRect();
      keepPitch.current = high - (bodyBox.top + body.clientHeight / 2 - rollBox.top) / rowPx;
      keepRollCenter.current = true;
    }
    setRowZoom((current) => Math.max(0, Math.min(maxRollRowPx - baseRollRowPx, current + delta)));
  };
  useLayoutEffect(() => {
    if (!keepRollCenter.current) return;
    keepRollCenter.current = false;
    const body = bodyRef.current;
    const roll = body?.querySelector<HTMLElement>(".lv-cw-roll");
    const pitch = keepPitch.current;
    if (!body || !roll || pitch === undefined) return;
    const bodyBox = body.getBoundingClientRect();
    const rollBox = roll.getBoundingClientRect();
    body.scrollTop += rollBox.top + (high - pitch) * rowPx - (bodyBox.top + body.clientHeight / 2);
  }, [rowZoom, high, rowPx]);
  const selected = selectedId === undefined ? undefined : present.cards.find((card) => card.id === selectedId);
  const editorCard = nameEditor ? present.cards.find((card) => card.id === nameEditor.cardId) : undefined;
  const byCard = useMemo(() => notesByCard(shown.notes), [shown.notes]);
  const warnNoteIds = useMemo(() => new Set(present.cards.flatMap((card) => card.reviewReasons.flatMap((reason) => reason.noteIds))), [present.cards]);
  const range = visibleBeatRange(scrollLeft, viewportWidth, pxPerBeat, present.totalBeats);

  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (!element) return undefined;
    const update = () => setViewportWidth(element.clientWidth);
    update();
    if (typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const savedWorkspace = Boolean(progression);
  const [dockedSelectionLane, setDockedSelectionLane] = useState(false);
  useLayoutEffect(() => {
    const body = bodyRef.current;
    const workspace = rootRef.current;
    if (!body || typeof ResizeObserver === "undefined") return undefined;
    const media = window.matchMedia?.("(min-width: 1220px)");
    const dockWidth = window.matchMedia?.("(min-width: 720px)");
    const compact = window.matchMedia?.("(min-width: 720px) and (max-width: 899px) and (min-height: 580px) and (max-height: 780px)");
    const focusedWorkspace = savedWorkspace || body.closest("[data-capture-stage='result']") !== null;
    const main = focusedWorkspace ? body.closest("#main-content") : null;
    const skinRoot = body.ownerDocument.documentElement;
    const update = () => {
      const skin = skinRoot.dataset.appSkin;
      const fitWorkspace = skin === "paper" || (focusedWorkspace && skin === "moss" && compact?.matches === true);
      setDockedSelectionLane((savedWorkspace ? fitWorkspace : focusedWorkspace) && (dockWidth?.matches ?? window.innerWidth >= 720));
      const roll = body.querySelector<HTMLElement>(".lv-cw-roll");
      const scroll = scrollRef.current;
      if (main && roll && scroll && fitWorkspace) {
        // Measure both relative to the same scrollport; offsetTop can be relative to the canvas, not the body.
        const bodyBox = body.getBoundingClientRect();
        const mainBox = main.getBoundingClientRect();
        const bodyTop = bodyBox.top + main.scrollTop;
        const bottom = Math.min(window.innerHeight, mainBox.top + main.clientTop + main.clientHeight);
        const keys = body.querySelector<HTMLElement>(".lv-cw-keys");
        const contentTop = Math.max(roll.getBoundingClientRect().top,
          keys?.getBoundingClientRect().top ?? 0) + body.scrollTop + main.scrollTop;
        const scrollbar = scroll.offsetHeight - scroll.clientHeight;
        const edgeSpace = 4; // Both pitch columns have 1px borders; preserve the lowest key after subpixel rounding.
        if (compact?.matches || media?.matches) {
          const bodyBottom = bodyTop + body.clientTop + body.clientHeight;
          setRollRoom(Math.max(0, Math.floor(Math.min(bodyBottom, bottom) - contentTop - scrollbar - edgeSpace)));
          return;
        }
      }

      // Only where the workspace has a fixed height; elsewhere the page grows with the roll.
      if (!media?.matches || !roll || !scroll) { setRollRoom(0); return; }
      setRollRoom(body.clientHeight - roll.offsetTop - (scroll.offsetHeight - scroll.clientHeight));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(body);
    if (main && workspace) {
      observer.observe(main);
      observer.observe(workspace);
      // A warning or card/range row can shift the roll while the outer body retains the same fixed height.
      for (const region of workspace.querySelectorAll(".lv-cw-file, .lv-cw-suggestion, .lv-cw-bar, .lv-cw-ruler, .lv-cw-segments, .lv-cw-cards, .lv-cw-chips")) {
        observer.observe(region);
      }
    }
    const settle = main ? requestAnimationFrame(update) : undefined;
    const skinObserver = main && typeof MutationObserver !== "undefined" ? new MutationObserver(update) : undefined;
    skinObserver?.observe(skinRoot, { attributes: true, attributeFilter: ["data-app-skin"] });
    media?.addEventListener?.("change", update);
    dockWidth?.addEventListener?.("change", update);
    compact?.addEventListener?.("change", update);
    return () => {
      observer.disconnect();
      if (settle !== undefined) cancelAnimationFrame(settle);
      skinObserver?.disconnect();
      media?.removeEventListener?.("change", update);
      dockWidth?.removeEventListener?.("change", update);
      compact?.removeEventListener?.("change", update);
    };
  }, [savedWorkspace, segmentsOpen, selectedId, suggestion?.kind]);

  // ---- editing ---------------------------------------------------------------------------
  /** V430-W6: this screen's notices are the app's toast; the control bar no longer grows for them. */
  const notify = (message: string | undefined, tone: NotificationTone) => {
    if (message) props.onNotice(message, tone);
  };
  const apply = useCallback((result: EditResult) => {
    result = guardProgressionNotes(result);
    if (!result.changed) { notify(result.message, "warning"); return; }
    const before = new Map(historyRef.current.present.cards.map((card) => [card.id, card.name.label]));
    const renamed = result.kind === "name" ? [] : result.model.cards.filter((card) => before.has(card.id) && before.get(card.id) !== card.name.label);
    // P5.26.1: a span edit keeps the names; when the notes now read differently, say where to take it.
    const offered = result.kind === "name" ? [] : result.model.cards.filter((card) => card.suggestedName && card.suggestedName.label !== card.name.label && historyRef.current.present.cards.find((entry) => entry.id === card.id)?.suggestedName?.label !== card.suggestedName.label);
    if (result.message) notify(result.message, "warning");
    else if (renamed.length === 1) notify(`名前を ${renamed[0]!.name.label} にしました（音から）`, "success");    else if (renamed.length > 1) notify(`${renamed.length}枚の名前を音から変えました`, "success");
    else if (offered.length === 1) notify(`音からの判別：${offered[0]!.suggestedName!.label}（名前は変えていません。右の欄で選べます）`, "info");
    else if (offered.length > 1) notify(`${offered.length}枚に音からの判別があります（名前は変えていません）`, "info");
    setHistory((current) => commitEdit(current, result));
  }, [notify]);
  const edit = useCallback((run: (model: CorrectionModel) => EditResult) => {
    const result = run(history.present);
    apply(result);
    return result;
  }, [apply, history.present]);
  const selectNotes = useCallback((ids: string[], how: "replace" | "add" | "toggle") => {
    setSelectedNotes((current) => {
      if (how === "replace") return new Set(ids);
      const next = new Set(current);
      for (const id of ids) {
        if (how === "toggle" && next.has(id)) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  }, []);

  // P23-16 W4: the key help. `line` items are the one line under the workspace; 「?」 lists `all`.
  const keyHelp = (() => {
    const entries: [string, ReactNode, boolean][] = mode === "edit" ? [
      ["add", <>空いた所をクリック：足す</>, true],
      ["remove", <>右クリック・なぞる：外す</>, true],
      ["pitch", <>上下ドラッグ・<kbd>↑</kbd><kbd>↓</kbd>：高さ</>, true],
      ["delete", <><kbd>Delete</kbd> 外す・消す</>, true],
      ["restore", <><kbd>R</kbd> 戻す</>, false],
      ["marquee", <><kbd>Ctrl</kbd>＋ドラッグ 範囲で選ぶ</>, false],
      ["done", <><kbd>Enter</kbd> 直し終わる</>, true],
      ["undo", <><kbd>Ctrl</kbd>+<kbd>Z</kbd> 元に戻す</>, true],
    ] : [
      ["cards", <><kbd>←</kbd><kbd>→</kbd> 前後のカード</>, true],
      ...(!progression ? [["review", <><kbd>[</kbd><kbd>]</kbd> 前後の要確認</>, false] as [string, ReactNode, boolean]] : []),
      ["fix", <><kbd>N</kbd> {progression ? "音を編集" : "音を直す"}</>, true],
      ["join", <><kbd>M</kbd> つなぐ・<kbd>S</kbd> 分ける</>, false],
      ["delete", <><kbd>Delete</kbd> カードを消す</>, true],
      ["names", <><kbd>1</kbd>〜<kbd>4</kbd> {progression ? "コードを替える" : <>名前・<kbd>Y</kbd> このままでよい</>}</>, false],
      ["roll", <>{progression ? "音を直す：押して外す・空いた所で足す・上下にドラッグ" : "ロールの右クリック：外す・ダブルクリック：足す"}</>, false],
      ["menu", <>カードの右クリック：メニュー（消す・つなぐ・保存する範囲）</>, false],
      ...(!progression ? [["bar", <>小節の行の右クリック：その小節を消して詰める</>, false] as [string, ReactNode, boolean]] : []),
      ["ab", <><kbd>A</kbd><kbd>B</kbd> 聴き比べ</>, false],
      ["play", <><kbd>Space</kbd> 再生・停止（どこでも）</>, true],
      ["home", <><kbd>Home</kbd> 曲の先頭へ</>, false],
      ["enter", <><kbd>Enter</kbd> フォーカスのあるボタンを押す</>, false],
      ["undo", <><kbd>Ctrl</kbd>+<kbd>Z</kbd> 元に戻す</>, true],
      ["sheet", <><kbd>?</kbd> ショートカット一覧</>, false],
    ];
    const compactLine: Readonly<Record<string, ReactNode>> = progression && mode === "edit" ? {
      add: <>空白で足す</>,
      remove: <>右押し・なぞる：外す</>,
      pitch: <>上下にドラッグ・<kbd>↑</kbd><kbd>↓</kbd>：高さ</>,
      delete: <><kbd>Delete</kbd> 外す</>,
      done: <><kbd>Enter</kbd> 終了</>,
      undo: <><kbd>Ctrl</kbd>+<kbd>Z</kbd> 戻す</>,
    } : {};
    return {
      line: entries.filter(([, , inLine]) => inLine).map(([key, node]) => <span key={key} data-key-help={key}>{compactLine[key]
        ? <><span className="lv-cw-key-help-full">{node}</span><span className="lv-cw-key-help-compact">{compactLine[key]}</span></> : node}</span>),
      all: entries.map(([key, node]) => <span key={key}>{node}</span>),
    };
  })();

  const playheadRef = useRef<HTMLSpanElement>(null);
  const overviewPlayheadRef = useRef<HTMLSpanElement>(null);
  const followRef = useRef(follow);
  followRef.current = follow;

  // V411-01 §3-4: the timeline follows the way the Voicing Loop does — a 250ms easeOutCubic page turn when the
  // sounding card changes or the playhead leaves the safe area, never an instant jump (instant under reduced motion).
  // The frames scroll the pane themselves, so their onScroll must be recognised as ours, not as the user's move.
  const followFrameRef = useRef<number>();
  const followAnimatingRef = useRef(false);
  const followExpectedLeftRef = useRef<number>();
  const cancelFollowScroll = useCallback(() => {
    if (followFrameRef.current !== undefined) cancelAnimationFrame(followFrameRef.current);
    followFrameRef.current = undefined;
    followAnimatingRef.current = false;
    followExpectedLeftRef.current = undefined;
  }, []);
  const startFollowScroll = useCallback((element: HTMLElement, target: number) => {
    if (followFrameRef.current !== undefined) cancelAnimationFrame(followFrameRef.current);
    followFrameRef.current = undefined;
    const left = Math.max(0, target);
    const reduced = typeof window === "undefined"
      || (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false)
      || typeof requestAnimationFrame !== "function";
    if (reduced || Math.abs(element.scrollLeft - left) <= 1) {
      element.scrollLeft = left;
      setScrollLeft(left);
      return;
    }
    const from = element.scrollLeft;
    const startedAt = performance.now();
    followAnimatingRef.current = true;
    const tick = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / 250);
      const next = from + (left - from) * easeOutCubic(progress);
      element.scrollLeft = next;
      followExpectedLeftRef.current = next;
      if (progress < 1) { followFrameRef.current = requestAnimationFrame(tick); return; }
      followFrameRef.current = undefined;
      followAnimatingRef.current = false;
      followExpectedLeftRef.current = undefined;
    };
    followFrameRef.current = requestAnimationFrame(tick);
  }, []);
  const smoothScrollToBeat = useCallback((beat: number) => {
    const element = scrollRef.current;
    if (!element) return;
    startFollowScroll(element, beat * pxPerBeat);
  }, [pxPerBeat, startFollowScroll]);
  useEffect(() => () => { cancelFollowScroll(); }, [cancelFollowScroll]);
  /** The pane's scroll: one of our own page-turn frames is not the user taking the pane back. */
  const onTimelineScroll = (event: { currentTarget: HTMLDivElement }) => {
    const element = event.currentTarget;
    const expected = followExpectedLeftRef.current;
    if (followAnimatingRef.current && expected !== undefined && Math.abs(element.scrollLeft - expected) > 2) {
      // Something else moved the pane mid-turn (a hand scroll or another scroll request): stop fighting it.
      cancelFollowScroll();
    }
    setScrollLeft(element.scrollLeft);
  };

  const scrollToBeat = useCallback((beat: number, align: "center" | "left" = "center") => {
    const element = scrollRef.current;
    if (!element) return;
    const target = beat * pxPerBeat - (align === "center" ? element.clientWidth / 2 : element.clientWidth * 0.2);
    if (element.scrollTo) element.scrollTo({ left: Math.max(0, target), behavior: preferredScrollBehavior() });
    else element.scrollLeft = Math.max(0, target);
  }, [pxPerBeat]);


  /** V411-01 §3-3: choosing another card drops the 「next ▶ starts at the range's head」 intent. */
  const clearRewindRef = useRef<() => void>(() => undefined);
  const selectCard = useCallback((card: CorrectionCard | undefined, reveal = true) => {
    if (!card) return;
    clearRewindRef.current();
    setSelectedId(card.id);
    const element = scrollRef.current;
    if (!reveal || !element) return;
    const left = card.start * pxPerBeat;
    const right = (card.start + card.duration) * pxPerBeat;
    if (left < element.scrollLeft || right > element.scrollLeft + element.clientWidth) scrollToBeat(card.start + card.duration / 2);
  }, [pxPerBeat, scrollToBeat]);

  // P17-01 §3: picking a card by click or right-click drops any note selection, so Delete
  // cannot mean two things. The piano roll keeps its own note selection.
  const selectCardRow = useCallback((card: CorrectionCard, reveal = true) => {
    setSelectedNotes(new Set());
    selectCard(card, reveal);
  }, [selectCard]);
  const [insertAfter, setInsertAfter] = useState<string>();
  const dragCardId = useRef<string>();
  const [dragTarget, setDragTarget] = useState<string>();
  const clearDrag = () => { dragCardId.current = undefined; setDragTarget(undefined); };
  const insertAnchor = present.cards.find(card => card.id === insertAfter);
  const structureAnchor = selected ?? present.cards[0];
  const structureIndex = structureAnchor ? present.cards.indexOf(structureAnchor) : -1;
  const moveCard = (id: string, targetId: string) => {
    if (!progression || playingRef.current) return;
    const result = guardProgressionNotes(reorderProgressionChords(progression.base, historyRef.current.present, id, targetId));
    apply(result);
    const moved = result.changed ? result.model.cards.find(card => card.id === id) : undefined;
    if (moved) selectCardRow(moved, false);
  };
  const addProgressionChord = (id: string, name: string, beats: number) => {
    if (!progression || playingRef.current) return "再生を止めてから追加してください。";
    const current = historyRef.current.present;
    const result = guardProgressionNotes(insertProgressionChord(progression.base, current, id, name, beats));
    if (!result.changed) return result.message ?? "この位置にコードを追加できません。";
    apply(result);
    const added = result.model.cards.find(card => !current.cards.some(before => before.id === card.id));
    if (added) selectCardRow(added, false);
    setInsertAfter(undefined);
    return undefined;
  };
  const [cardMenu, setCardMenu] = useState<{ card: CorrectionCard; x: number; y: number }>();
  const cardMenuReturn = useRef<HTMLElement | null>(null);
  const closeCardMenu = useCallback((restoreFocus = false) => {
    setCardMenu(undefined);
    if (restoreFocus) cardMenuReturn.current?.focus?.();
  }, []);
  const openCardMenu = useCallback((card: CorrectionCard, x: number, y: number, from?: HTMLElement) => {
    setSelectedNotes(new Set());
    setSelectedId(card.id);
    cardMenuReturn.current = from ?? null;
    setCardMenu({ card, x, y });
  }, []);
  // P17-02 §10: the bar row's menu (right-click a bar number).
  const [barMenu, setBarMenu] = useState<{ bar: number; x: number; y: number }>();
  const closeBarMenu = useCallback(() => setBarMenu(undefined), []);
  /** Remove whole bars and close the gap; the selection, the range and the 保存済み marks follow. */
  const cut = useCallback((startBar: number, endBar: number) => {
    const before = historyRef.current.present;
    const result = cutBars(before, startBar, endBar);
    if (!result.changed) {
      notify(result.message, "warning");
      setBarMenu(undefined);
      setCardMenu(undefined);
      return;
    }
    const next = result.model;
    if (selectedId && !next.cards.some((card) => card.id === selectedId)) {
      const at = before.cards.findIndex((card) => card.id === selectedId);
      const beat = before.cards[at]?.start ?? 0;
      const fallback = next.cards.find((card) => card.start >= beat - 1e-6) ?? next.cards[next.cards.length - 1];
      setSelectedId(fallback?.id);
    }
    setSelectedNotes(new Set());
    if (saveRange) setSaveRange(shiftSaveRange(saveRange, startBar, endBar));
    setSavedRanges((current) => {
      const out = new Set<string>();
      for (const key of current) {
        const shifted = shiftRangeKey(key, startBar, endBar);
        if (shifted) out.add(shifted);
      }
      return out;
    });
    setBarMenu(undefined);
    setCardMenu(undefined);
    apply(result);
  }, [apply, saveRange, selectedId]);

  const selectedIndex = present.cards.findIndex((card) => card.id === selected?.id);
  const reviewIndex = reviewCards.findIndex((card) => card.id === selected?.id);
  const nextReview = useCallback((direction: 1 | -1) => {
    if (!reviewCards.length) return;
    const from = selected?.start ?? -1;
    const next = direction === 1
      ? reviewCards.find((card) => card.start > from) ?? reviewCards[0]
      : [...reviewCards].reverse().find((card) => card.start < from) ?? reviewCards[reviewCards.length - 1];
    selectCard(next);
  }, [reviewCards, selectCard, selected?.start]);

  // P10.2 §3: with no card selected, the song starts at the first card in view (「▶ ここから」).
  const playbackState = useCorrectionPlayback({
    present, sourceModel: props.model, progression, timeline, controller, fullSource, previewSound,
    onPlaybackError, selected, saveRange, meter, scrollLeft, viewportWidth, tempoMissing: props.tempoMissing,
    firstBeat, pxPerBeat, scrollRef, follow, smoothScrollToBeat, cancelFollowScroll,
    setSelectedId, setScrollLeft, setFollow, byCard,
  });
  const {
    songPlaying, startedAt, spanAudioStartTime, hasSongBpm, playBpm, playStartBeat,
    loop, setLoop, nextPlayFrom, completedBeat, stopPlayback, stopFollow, toggleSong, goToStart, playNotes,
    playCard, auditionCard, candidateNotes, auditionCandidate, isCandidatePlaying, stopCandidateAudition,
    cardNotesOf, cardPlaying, playingRef, playBeatRef, cueCard,
    spanEndBeatRef, clearRewindToStart, playRangeStart,
  } = playbackState;
  const candidateCard = candidateDialog ? present.cards.find(card => card.id === candidateDialog.cardId) : undefined;
  const closeCandidateDialog = () => { stopCandidateAudition(); setCandidateDialog(undefined); };
  useEffect(() => {
    if (candidateDialog && !candidateCard) {
      stopCandidateAudition();
      setCandidateDialog(undefined);
    }
  }, [candidateDialog, candidateCard, stopCandidateAudition]);
  clearRewindRef.current = clearRewindToStart;
  // V431h: the one shared clock — ms since the first note reached the ear, 0 until then.
  const audibleElapsed = useAudibleElapsed(startedAt, spanAudioStartTime);

  /** V430-FIX1 §2: the range's first bar sits one bar from the left (the おすすめの範囲's own scroll). */
  const scrollRangeHead = useCallback((next: SaveRange) => {
    stopFollow();
    const element = scrollRef.current;
    if (!element) return;
    const left = Math.max(0, (next.startBar - 2) * meter * pxPerBeat);
    if (element.scrollTo) element.scrollTo({ left, behavior: preferredScrollBehavior() });
    else element.scrollLeft = left;
  }, [meter, pxPerBeat, stopFollow]);
  /**
   * V430-FIX1 §2: every way a range is decided goes through here — ↻ ループ comes on with the range (the playback
   * hook does that for any range), the range's head becomes where ▶ starts, and a playing song starts over there.
   * A continuous drag calls this once, at its commit, never on each pointer move.
   */
  const decideRange = useCallback((next: SaveRange, options: { scroll?: boolean } = {}) => {
    clearRewindToStart();
    setRangeAnchor(undefined);
    setSaveRange(next);
    if (options.scroll) scrollRangeHead(next);
    if (playingRef.current) playRangeStart(next);
  }, [clearRewindToStart, playRangeStart, playingRef, scrollRangeHead]);

  function chooseRangeEnd(bar: number) {
    if (saveRange && bar >= saveRange.startBar && bar <= saveRange.endBar) {
      setRangeAnchor(undefined);
      setSaveRange(undefined);
      return;
    }
    if (rangeAnchor === undefined) {
      setRangeAnchor(bar);
      setAnnouncement(`範囲の始まりを ${bar} 小節にしました。終わりを選んでください。`);
      return;
    }
    decideRange({ startBar: Math.min(rangeAnchor, bar), endBar: Math.max(rangeAnchor, bar) });
  }

  const enterEdit = useCallback(() => {
    setMode("edit");
    if (selected && !progression) {
      const top = Math.max(...present.notes.filter((note) => note.cardId === selected.id).map((note) => note.pitch), low);
      setMelodyLine(top - 1);
    }
  }, [low, present.notes, selected, progression]);

  // ---- card edits (P10.0-04) -------------------------------------------------------------
  const pickName = useCallback((name: ChordSymbol, cardId: string, source: NameSource = "chosen") => {
    const before = present.cards.find((card) => card.id === cardId)?.name.label;
    const result = edit((model) => progression ? replaceProgressionName(model, cardId, name, alignNotes) : chooseName(model, cardId, name, source));
    if (result.changed && before) setRename({ cardId, before });
  }, [edit, present.cards, progression, alignNotes]);
  const markAndNext = useCallback(() => {
    if (!selected) return;
    const result = edit((model) => markReviewed(model, selected.id));
    selectCard(result.model.cards.find((card) => card.start > selected.start && card.reviewReasons.length > 0));
  }, [edit, selectCard, selected]);
  const openNameEditor = useCallback((cardId: string) => {
    const anchor = scrollRef.current?.querySelector<HTMLElement>(`[data-card-id="${cardId}"]`);
    if (anchor) setNameEditor({ cardId, anchor });
  }, []);
  const askMergeRuns = useCallback(() => {
    if (sameNotesGroups(present).length) setConfirm("runs");
    else notify("同じ音が続く所はありません", "warning");
  }, [present, notify]);
  const sameFix = useMemo(
    () => !progression && rename && selected && rename.cardId === selected.id ? sameFixTargets(present, selected.id, rename.before) : [],
    [present, rename, selected],
  );
  const runConfirm = useCallback(() => {
    if (confirm === "runs") apply(mergeSameNotes(present));
    else if (confirm === "same-fix" && selected) { apply(chooseName(present, sameFix, selected.name, selected.nameSource === "typed" ? "typed" : "chosen")); setRename(undefined); }
    setConfirm(undefined);
  }, [apply, confirm, present, sameFix, selected]);

  function startBoundary(event: ReactPointerEvent<HTMLSpanElement>, leftId: string) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    boundaryDrag.current = { leftId, pointerId: event.pointerId };
  }
  function dragBoundary(event: ReactPointerEvent<HTMLSpanElement>) {
    const drag = boundaryDrag.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const box = event.currentTarget.parentElement!.getBoundingClientRect();
    const step = !progression && event.altKey ? 0.25 : 1;
    const beat = Math.round((event.clientX - box.left) / pxPerBeat / step) * step;
    const result = moveBoundary(present, drag.leftId, beat);
    drag.result = result.changed ? result : undefined;
    setPreview(drag.result?.model);
    setBoundaryTip(drag.result ? { x: beat * pxPerBeat, text: positionLabel(beat, meter) } : undefined);
  }
  function endBoundary(event: ReactPointerEvent<HTMLSpanElement>) {
    const drag = boundaryDrag.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    boundaryDrag.current = undefined;
    setPreview(undefined);
    setBoundaryTip(undefined);
    if (drag.result) apply(drag.result);
  }

  const overviewRef = useRef<HTMLDivElement>(null);
  const moveFromOverview = (event: ReactPointerEvent<HTMLDivElement>) => {
    const box = overviewRef.current?.getBoundingClientRect();
    if (!box || box.width === 0) return;
    stopFollow();
    scrollToBeat(((event.clientX - box.left) / box.width) * present.totalBeats);
  };

  // P26-C7h (1-8): a segment's name shows only where it fits whole (name + 4px each side); never half-shown.
  useLayoutEffect(() => {
    const strip = overviewRef.current;
    if (!strip) return undefined;
    const fit = () => {
      const names = [...strip.querySelectorAll<HTMLElement>(".lv-cw-ov-seg-name")];
      for (const name of names) name.hidden = false;
      const fits = names.map((name) => {
        const segment = name.parentElement!;
        return name.getBoundingClientRect().right <= segment.getBoundingClientRect().right - parseFloat(getComputedStyle(segment).borderRightWidth || "0");
      });
      names.forEach((name, index) => { name.hidden = !fits[index]; });
    };
    fit();
    void document.fonts?.ready.then(fit);
    if (typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(fit);
    observer.observe(strip);
    return () => observer.disconnect();
  }, [shown.segments, present.totalBeats]);

  const closeSuggestion = (kind: string) => setClosedSuggestions((current) => new Set([...current, kind]));
  const barStep = pxPerBeat * meter < 18 ? 8 : pxPerBeat * meter < 36 ? 4 : 1;
  const viewStart = scrollLeft / pxPerBeat;
  const viewEnd = (scrollLeft + viewportWidth) / pxPerBeat;
  const cardAt = (beat: number) => present.cards.find((card) => beat >= card.start && beat < card.start + card.duration);
  const positionOf = (beat: number) => {
    const card = cardAt(beat);
    return card ? `${card.bar}.${card.beat}` : `${Math.floor(beat / meter) + 1}.1`;
  };
  const position = positionOf(nextPlayFrom);
  // Spec v2.5 §7.3: the playhead moves every frame (transform only; the workspace is not
  // re-rendered), and following scrolls in the same frame. Reduced motion keeps it moving:
  // it is position information, and following animates the pane for 250ms (instant under reduced motion).
  // V411-01 §3-3: the playhead is clamped to the span's endBeat, so the last card's right edge is never crossed.
  const cardAtRef = useRef(cardAt);
  cardAtRef.current = cardAt;
  useEffect(() => {
    if (startedAt === undefined) return undefined;
    // V431r B: the fixture build records every frame of this playback, not just the last one.
    if (import.meta.env.VITE_P527_E2E_FIXTURE === "1" && typeof window !== "undefined") {
      (window as typeof window & { __lvPlayheadFrames?: unknown[] }).__lvPlayheadFrames = [];
    }
    let frame = 0;
    let lastCard: string | undefined;
    let followCard: string | undefined;
    const canvas = scrollRef.current;
    const unmark = () => canvas?.querySelectorAll("[data-playing]").forEach((element) => element.removeAttribute("data-playing"));
    let frameElapsed = 0;
    const step = (frameTime: number) => {
      // V431f A-3: the cards and the line follow the clock the ear hears. Until the first note leaves the
      // speakers (15 ms of lead plus the device's delay) they hold at the start, then move with the sound.
      const at = audibleElapsed();
      // The audio clock describes callback time. Project it back to the frame timestamp
      // so a busy render does not advance the playhead before the first audible chord.
      const frameDelay = Math.max(0, performance.now() - frameTime);
      frameElapsed = Math.max(frameElapsed, at.ms - frameDelay);
      const sounding = at.sounding && (frameElapsed > 0 || at.ms >= frameDelay);
      // V431o: `at.ms` is milliseconds; the old line counted it as seconds, so 8ms at 240 BPM became 32
      // beats and the line jumped to the span's end on the first frame. An impossible value (a start time
      // from another playback) falls back to the press clock, which is what the editor used before V431h.
      const spanMs = Math.max(0, (spanEndBeatRef.current - playStartBeat) * 60_000 / Math.max(1, playBpm));
      const elapsedMs = frameElapsed <= spanMs + 1_000
        ? frameElapsed
        : Math.max(0, frameTime - startedAt);
      const beat = !sounding
        ? playStartBeat
        : playheadBeatFromElapsed(elapsedMs, playBpm, playStartBeat, spanEndBeatRef.current);
      playBeatRef.current = beat;
      const card = sounding ? cardAtRef.current(beat) : undefined;
      // V431q B / V431r B: the fixture build records every frame of the line, for the flicker measurement.
      if (import.meta.env.VITE_P527_E2E_FIXTURE === "1" && typeof window !== "undefined") {
        const scope = window as typeof window & { __lvPlayheadFrame?: unknown; __lvPlayheadFrames?: unknown[] };
        const record = {
          wall: performance.now(),
          at,
          beat,
          playStartBeat,
          end: spanEndBeatRef.current,
          bpm: playBpm,
          pxPerBeat,
          sounding,
          card: card?.id ?? null,
          scrollLeft: scrollRef.current?.scrollLeft ?? 0,
        };
        scope.__lvPlayheadFrame = record;
        (scope.__lvPlayheadFrames ??= []).push(record);
      }
      // P10.2 §5: the sounding card and its notes are marked only when the card changes
      // (or when its element is drawn again after scrolling), never by re-rendering.
      const cardElement = card ? canvas?.querySelector<HTMLElement>(`.lv-cw-card[data-card-id="${card.id}"]`) : null;
      if (card?.id !== lastCard || (cardElement && !cardElement.hasAttribute("data-playing"))) {
        unmark();
        lastCard = card?.id;
        if (card && canvas) {
          canvas.querySelectorAll(`.lv-cw-note[data-card="${card.id}"]`).forEach((element) => element.setAttribute("data-playing", ""));
          if (cardElement) {
            cardElement.style.setProperty("--lv-cw-play-ms", `${card.duration * 60000 / playBpm}ms`);
            cardElement.style.setProperty("--lv-cw-play-at", `${-(beat - card.start) * 60000 / playBpm}ms`);
            cardElement.setAttribute("data-playing", "");
          }
        }
      }
      // V431-A §1: the 2px line stays inside the song's right edge, so the last frames never widen the scroll box.
      const lineWidth = playheadRef.current?.offsetWidth ?? 0;
      if (playheadRef.current) playheadRef.current.style.transform = `translateX(${Math.max(0, Math.min(beat * pxPerBeat, present.totalBeats * pxPerBeat - lineWidth))}px)`;
      const overview = overviewPlayheadRef.current;
      const overviewWidth = overview?.parentElement?.clientWidth ?? 0;
      if (overview) overview.style.transform = `translateX(${(Math.min(beat, present.totalBeats) / Math.max(1, present.totalBeats)) * overviewWidth}px)`;
      const element = scrollRef.current;
      const activeRange = saveRangeRef.current;
      const rangeFitsView = activeRange && element
        && (activeRange.startBar - 1) * meter * pxPerBeat >= element.scrollLeft - 1
        && Math.min(activeRange.endBar * meter, present.totalBeats) * pxPerBeat <= element.scrollLeft + element.clientWidth + 1;
      if (followRef.current && element && !rangeFitsView && followFrameRef.current === undefined) {
        // V411-01 §3-4: a new sounding card pages the view to it; otherwise the playhead alone may leave the safe
        // area. Both use the Voicing Loop's 250ms easeOutCubic turn instead of jumping.
        // V430-W2: the content ends with the song, not with the padding the screen's labels leave behind.
        const contentWidth = present.totalBeats * pxPerBeat;
        let target: number | undefined;
        if (card && card.id !== followCard) {
          followCard = card.id;
          target = pageTurnTarget({
            chordStartBeat: card.start,
            chordDurationBeats: card.duration,
            pixelsPerBeat: pxPerBeat,
            viewportWidth: element.clientWidth,
            scrollLeft: element.scrollLeft,
            contentWidth,
          });
        }
        // V430-W2: while the last card is wholly in view the playhead need not be pulled anywhere.
        const lastCard = present.cards[present.cards.length - 1];
        const lastInView = lastCard === undefined
          || (lastCard.start * pxPerBeat >= element.scrollLeft - 1
            && (lastCard.start + lastCard.duration) * pxPerBeat <= element.scrollLeft + element.clientWidth + 1);
        if (target === undefined && !lastInView) target = playheadSafetyTarget(beat * pxPerBeat, element.clientWidth, element.scrollLeft, contentWidth);
        if (target !== undefined) startFollowScroll(element, target);
      }
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(frame); unmark(); };
  }, [audibleElapsed, playStartBeat, pxPerBeat, meter, present.totalBeats, playBpm, startedAt, spanAudioStartTime, spanEndBeatRef, startFollowScroll]);
  // P10.2 §10.2: the bars and the tempo are in the control bar, not repeated here.
  const fileMeta = [present.timeSignature ?? "4/4", props.analysisModeLabel, props.analysisTargetLabel]
    .filter(Boolean).join("・");
  const count = editCount(history);
  const last = lastEditLabel(history);
  const next = history.future[history.future.length - 1]?.label;
  const midiBpm = present.bpm ? Math.round(present.bpm) : PLAYER_DEFAULT_BPM;
  const tempoMissing = props.tempoMissing || !present.bpm;
  /** A tempo from the field, the drag, the wheel or ↺ MIDI: one edit; playing, it carries on from the sounding card. */
  const commitTempo = (bpm: number) => {
    // P23-16: with no BPM of its own the field shows the app-wide BPM; a typed BPM becomes the song's, even the default's value.
    if (!hasSongBpm) {
      apply({ model: { ...present, tempo: bpm }, changed: true, label: `テンポを ${playBpm} → ${bpm}`, kind: "tempo" });
      return;
    }
    const result = setTempo(present, bpm);
    if (!result.changed) return;
    apply(result); // playing at the song's BPM, the speed changes and carries on (the playBpm effect)
  };
  /** P10.2 §12: back to the workspace as it was right after the import; the history goes too. */
  const restart = () => {
    if (playingRef.current) stopPlayback();
    setRowZoom(0);
    setHistory(startHistory(props.model));
    setPreview(undefined);
    setSelectedId(undefined);
    setSelectedNotes(new Set());
    setSaveRange(undefined);
    setMode("check");
    setMelodyLine(undefined);
    setRename(undefined);
    if (scrollRef.current) scrollRef.current.scrollLeft = firstBeat*pxPerBeat;
    setScrollLeft(firstBeat*pxPerBeat);
    metricsRef.current.restarts = (metricsRef.current.restarts ?? 0) + 1;
    notify(progression ? "保存した時に戻しました" : "最初からやり直しました", "success");
  };
  useCorrectionShortcuts({
    pointerUsedRef, rootRef, confirm, nameEditor, cardMenu, barMenu, selectedNotes, selected, selectedId,
    selectedIndex, present, progression, mode, helpOpen, settingsOpen, saveRange, meter, totalBars,
    deleteFromProgression: (model, cardId) => deleteProgressionCard(progression!.base, model, cardId, "extend-previous"),
    setHelpOpen, setSettingsOpen, setSelectedNotes, setSaveRange, setSelectedId,
    setHistory, setPreview, setFollow, setMode, runConfirm, closeCardMenu, closeBarMenu, toggleSong, stopFollow,
    undoOnce, redo, selectNotes, edit, selectCard, nextReview, goToStart, enterEdit, askMergeRuns, markAndNext,
    openNameEditor, pickName, playCard, scrollRef, pxPerBeat, maxPx, minPx, setZoom, setCustomPx, decideRange,
  });
  // P10.3 §1: whichever way the range is set or dropped, it is announced (not shown: the frame and the chip show it).
  const announcedRange = useRef<SaveRange>();
  useEffect(() => {
    const before = announcedRange.current;
    announcedRange.current = saveRange;
    if (saveRange) setAnnouncement(`保存する範囲を ${barRangeLabel(saveRange.startBar, saveRange.endBar)}（${cardsInRange(historyRef.current.present, saveRange).length}コード）にしました`);
    else if (before) setAnnouncement("保存する範囲を外しました");
  }, [saveRange]);
  // The settings menu closes on a press outside it.
  useEffect(() => {
    if (!settingsOpen) return undefined;
    const close = (event: PointerEvent) => { if (!settingsRef.current?.contains(event.target as Node)) setSettingsOpen(false); };
    document.addEventListener("pointerdown", close, true);
    return () => document.removeEventListener("pointerdown", close, true);
  }, [settingsOpen]);
  useEffect(()=>{progression?.onSelectedCardChange?.(selectedId);},[selectedId,progression?.onSelectedCardChange]);
  useEffect(() => { progression?.onModelChange?.(present); }, [present, progression?.onModelChange]);
  const changedCards = progression ? changedProgressionCards(progression.base, present) : [];
  // V410-01: 「開始時」 — the chord and the notes the card had when this edit session began. A normal candidate
  // whose name is the start name is folded into the chip only when pressing it would leave exactly that state.
  const startCard = progression && selected ? progressionStartCard(progression.startModel, present, selected.id) : undefined;
  const inspectorNames = progression && selected
    ? progression.namesFor(present, selected).filter((name) =>
        !startNameWouldRestoreStart(progression.startModel, present, selected.id, name, alignNotes))
    : [];
  const dirty = progression ? Object.keys(progressionChanges(progression.base,present)).length>0 : count > 0 && savedContentDiffers(history.present, savedPresent);
  const unsavedCount = dirty ? Math.max(1, count - savedCount) : 0;
  const { onDirtyChange } = props;
  useEffect(() => { onDirtyChange?.(unsavedCount); }, [unsavedCount, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(0), [onDirtyChange]);
  useEffect(() => unsavedCount && !progression ? registerCloseBlocker({
    title: UNSAVED_TITLE,
    message: unsavedMessage(unsavedCount, "閉じる"),
    confirmLabel: "保存しない",
    cancelLabel: "戻る",
  }) : undefined, [unsavedCount]);
  const guarded = (action: () => void) => () => { if (dirty) setPendingLeave(() => action); else action(); };
  const inSaveRange = (card: CorrectionCard) => !saveRange || (card.start < saveRange.endBar * meter - 1e-6 && card.start + card.duration > (saveRange.startBar - 1) * meter + 1e-6);
  // V430-W5: with a range chosen, the cards (and their notes) outside it are dimmed.
  const outsideRangeCardIds = useMemo(() => saveRange
    ? new Set(present.cards.filter((card) => !inSaveRange(card)).map((card) => card.id))
    : undefined, [saveRange, present.cards]);
  const selectedNoteList = present.notes.filter((note) => selectedNotes.has(note.id));
  const selectionBar = selectedNoteList.length ? (
    <>
      <span>{selectedNoteList.length}音を選択中</span>
      {selectedNoteList.some((note) => note.used || note.provenance === "MANUAL_ADDED")
        ? <button type="button" className="lv-cw-btn" onClick={() => edit((model) => deleteNotes(model, selectedNoteList.map((note) => note.id)))}>外す <kbd>Delete</kbd></button> : null}
      {selectedNoteList.some((note) => !note.used && note.provenance === "SOURCE")
        ? <button type="button" className="lv-cw-btn" onClick={() => edit((model) => restoreNotes(model, selectedNoteList.map((note) => note.id)))}>戻す <kbd>R</kbd></button> : null}
      <button type="button" className="lv-cw-btn" onClick={() => setSelectedNotes(new Set())} data-testid="correction-selection-clear">選択をやめる <kbd>Esc</kbd></button>
    </>
  ) : undefined;
  const dockedSelection = dockedSelectionLane && mode === "edit" ? selectionBar : undefined;
  // P10.2 addendum 2 §1: with no range chosen, the whole song (first card's bar to last card's bar).
  const wholeRange = wholeSongRange(present);
  const formRange = saveRange ?? wholeRange;
  // V433 U19: with no card to save, Ctrl+Enter says so instead of doing nothing.
  const noSaveRange = !progression && formRange === undefined;
  useEffect(() => {
    if (!noSaveRange) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key !== "Enter" || event.shiftKey || event.altKey) return;
      if (event.repeat || event.isComposing || isBackgroundKeyBlocked(event) || document.querySelector("[role='menu']")) return;
      event.preventDefault();
      props.onNotice("保存できるカードがありません", "warning");
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [noSaveRange, props.onNotice]);
  /** Saved ranges get 「保存済み」; what is saved now is the last saved state (unsaved changes). */
  const markSaved = (ranges: readonly SaveRange[], kind: SaveKind) => {
    setSavedRanges((current) => new Set([...current, ...ranges.map(rangeKey)]));
    setSavedPresent(history.present);
    setSavedCount(editCount(history));
    for (let index = 0; index < ranges.length; index += 1) metricsRef.current.saves.push({ atMs: Date.now(), reviewMarks: reviewCards.length, kind });
  };
  /** P10.2 §9 / P10.3 §1: the range decided by right-clicks (the decided range is announced below). */
  /** P26 C9b: a recommended range scrolls its first bar to one bar from the left (zoom kept) and selects its first card without sound; the chosen one again drops it. */
  const pickRecommended = (next: SaveRange) => {
    if (saveRange?.startBar === next.startBar && saveRange.endBar === next.endBar) { setSaveRange(undefined); return; }
    selectCard(cardsInRange(present, next)[0], false);
    // V430-FIX1 §2: the same scroll as a section press, and the range decides where ▶ starts and loops.
    decideRange(next, { scroll: true });
  };
  /** P10.2 §8: the bar under the pointer on the bar row. */
  const barAtPointer = (event: { clientX: number; currentTarget: HTMLElement }) => {
    const box = event.currentTarget.getBoundingClientRect();
    return Math.min(totalBars, Math.max(1, Math.floor((event.clientX - box.left) / pxPerBeat / meter) + 1));
  };
  // V430-W5: the bar row is where a range is drawn — press a bar, move 4px sideways, and the bars between
  // the pressed one and the pointer become the range (the band follows the pointer while it moves).
  // V430-FIX1 §2: the drag only shows the range; the decision (loop, restart) is made once, on pointer up.
  const rulerDrag = useRef<{ startBar: number; startX: number; moved: boolean; pointerId: number; range?: SaveRange }>();
  function startRulerRange(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    rulerDrag.current = { startBar: barAtPointer(event), startX: event.clientX, moved: false, pointerId: event.pointerId };
  }
  function dragRulerRange(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = rulerDrag.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (!drag.moved && Math.abs(event.clientX - drag.startX) < 4) return;
    if (!drag.moved) { drag.moved = true; stopFollow(); }
    const bar = barAtPointer(event);
    drag.range = { startBar: Math.min(drag.startBar, bar), endBar: Math.max(drag.startBar, bar) };
    setSaveRange(drag.range);
  }
  function endRulerRange(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = rulerDrag.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    rulerDrag.current = undefined;
    if (drag.moved) { if (drag.range) decideRange(drag.range); return; }
    // Pressed without moving: the card sounding at that bar's first beat, as before.
    const card = cardForBar(present.cards, drag.startBar, meter);
    if (card) selectCard(card);
  }
  /** P10.2 §11: a segment edge moved; a save range that was this segment follows it. */
  const applySegment = (result: EditResult, segment: CorrectionSegment) => {
    if (!result.changed) return;
    apply(result);
    const moved = result.model.segments.find((entry) => entry.id === segment.id);
    if (moved && saveRange?.startBar === segment.startBar && saveRange.endBar === segment.endBar) setSaveRange({ startBar: moved.startBar, endBar: moved.endBar });
  };
  function startSegmentEdge(event: ReactPointerEvent<HTMLSpanElement>, segment: CorrectionSegment, edge: SegmentEdge) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    segmentDrag.current = { segment, edge, pointerId: event.pointerId, x: event.clientX, moved: false };
  }
  function dragSegmentEdge(event: ReactPointerEvent<HTMLSpanElement>) {
    const drag = segmentDrag.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (!drag.moved && Math.abs(event.clientX - drag.x) < 4) return;
    drag.moved = true;
    const box = event.currentTarget.parentElement!.getBoundingClientRect();
    const line = Math.round((event.clientX - box.left) / pxPerBeat / meter); // the bar line nearest the pointer
    const result = moveSegmentEdge(present, drag.segment.id, drag.edge, drag.edge === "end" ? line : line + 1);
    drag.result = result.changed ? result : undefined;
    setPreview(drag.result?.model);
    const moved = drag.result?.model.segments.find((entry) => entry.id === drag.segment.id);
    setSegmentTip(moved ? { x: (drag.edge === "end" ? moved.endBar : moved.startBar - 1) * meter * pxPerBeat, text: drag.edge === "end" ? `${moved.endBar}小節まで` : `${moved.startBar}小節から` } : undefined);
  }
  function endSegmentEdge(event: ReactPointerEvent<HTMLSpanElement>) {
    const drag = segmentDrag.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    segmentDrag.current = undefined;
    setPreview(undefined);
    setSegmentTip(undefined);
    // Pressed without moving: the segment becomes the save range, as a click on it does.
    if (!drag.moved) decideRange({ startBar: drag.segment.startBar, endBar: drag.segment.endBar });
    else if (drag.result) applySegment(drag.result, drag.segment);
  }
  // V430-W5: the band's two ends are the only handles; dragging one moves that end a bar at a time.
  // V430-FIX1 §2: as the bar row's drag, the range is decided once, on release.
  const rangeDrag=useRef<{end:'a'|'b';pointer:number;range?:SaveRange}>();
  const moveRange=(event:ReactPointerEvent<HTMLElement>)=>{
    const drag=rangeDrag.current;
    if(!drag||!saveRange||drag.pointer!==event.pointerId)return;
    const box=scrollRef.current?.querySelector('.lv-cw-canvas')?.getBoundingClientRect();if(!box)return;
    const bar=Math.max(Math.floor(firstBeat/meter)+1,Math.min(totalBars,Math.floor((event.clientX-box.left)/pxPerBeat/meter)+1));
    drag.range = drag.end==='a'?{...saveRange,startBar:Math.min(bar,saveRange.endBar)}:{...saveRange,endBar:Math.max(bar,saveRange.startBar)};
    setSaveRange(drag.range);
  };
  const endRangeGrip=()=>{
    const drag=rangeDrag.current;
    rangeDrag.current=undefined;
    if(drag?.range)decideRange(drag.range);
  };
  const startRangeGrip=(event:ReactPointerEvent<HTMLButtonElement>,end:'a'|'b')=>{
    if(!saveRange)return;
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    rangeDrag.current={end,pointer:event.pointerId};
  };
  const roomyCards = viewportWidth >= 660;
  const cardsRowHeight = roomyCards ? 108 : progression ? 76 : 80;
  const barNumbers = Array.from({ length: totalBars }, (_, index) => index + 1)
    .filter((bar) => (bar - 1) % barStep === 0 && overlaps((bar - 1) * meter, meter * barStep, range));
  // P17-02: the bars a card covers (the card menu's 「◯小節を消して詰める」).
  const cardMenuCutFrom = cardMenu ? Math.floor(cardMenu.card.start / meter + 1e-6) + 1 : 1;
  const cardMenuCutTo = cardMenu
    ? Math.max(cardMenuCutFrom, Math.floor((cardMenu.card.start + cardMenu.card.duration - 1e-6) / meter) + 1)
    : 1;
  const cardMenuCutDisabled = cardMenuCutTo >= totalBars;

  return (
    <section
      ref={rootRef}
      className="lv-cw"
      data-progression={progression ? true : undefined}
      tabIndex={-1}
      data-testid="correction-workspace"
      data-mode={mode}
      data-zoom={zoom}
      aria-label="進行エディタ"
      onPointerDownCapture={() => { pointerUsedRef.current = true; }}
      onKeyDownCapture={(event) => {
        if (event.key === "Escape" && rangeAnchor !== undefined && !cardMenu && !helpOpen && !settingsOpen && !confirm && !nameEditor) {
          event.preventDefault();
          setRangeAnchor(undefined);
          setAnnouncement("範囲の始まりを外しました");
        }
      }}
    >
      {progression ? progression.header(present, apply) : (
        <div className="lv-cw-file lv-r6-review-file">
          <div className="lv-r6-review-nav">
            {props.onPartSettings ? <button type="button" className="lv-cw-btn" onClick={guarded(props.onPartSettings)} data-testid="correction-part-settings">パートの再設定</button> : null}
            <span className="lv-r6-session-label">解析結果</span>
            <span className="lv-cw-spacer" />
            <button type="button" className="lv-cw-btn" onClick={guarded(props.onChooseAnotherMidi)} data-testid="correction-another-midi">別の MIDI</button>
          </div>
          <div className="lv-r6-editor-hero" data-testid="capture-record-hero">
            <ProgressionArtwork />
            <div className="lv-r6-hero-identity">
              <TruncText as="h2" className="lv-cw-file-name" text={props.fileName} />
              <div className="lv-r6-review-facts">
                <span className="lv-r6-review-song-facts" aria-label="曲の情報">
                  {props.harmonyKey ? `${displayKey(props.harmonyKey) ?? props.harmonyKey}・` : ""}
                  {totalBars} 小節
                </span>
                <span className="lv-cw-file-meta lv-tip-host" data-testid="capture-analysis-preset-summary">
                  <span className="lv-cw-file-summary">{fileMeta}</span>
                  <HoverTip start>{fileMeta}</HoverTip>
                </span>
                <span className="lv-cw-file-meta">{present.cards.length} コード</span>
                <button type="button" className="lv-cw-stat" data-kind="warn" onClick={() => nextReview(1)} disabled={!reviewCards.length} data-testid="correction-review-count">
                  要確認 <b>{reviewCards.length}</b>
                </button>
                <span className="lv-cw-stat" data-testid="correction-edit-count">直した回数 <b>{count}</b></span>
              </div>
            </div>
          </div>
        </div>
      )}


      {suggestion?.kind === "melody-voice" ? (
        <div className="lv-cw-suggestion" role="status" data-testid="correction-suggestion" data-kind={suggestion.kind}>
          <span>メロディの音が {suggestion.cardCount} 枚のカードに混ざっています。</span>
          <span className="lv-cw-actions">
            <button type="button" className="lv-cw-btn" data-kind="accent" onClick={() => edit((model) => deleteNotes(model, suggestion.noteIds))} data-testid="correction-exclude-melody">メロディの {suggestion.noteIds.length} 音を外す</button>
            <button type="button" className="lv-cw-btn" onClick={() => closeSuggestion(suggestion.kind)}>そのままにする</button>
          </span>
        </div>
      ) : suggestion?.kind === "same-notes-run" ? (
        <div className="lv-cw-suggestion" role="status" data-testid="correction-suggestion" data-kind={suggestion.kind}>
          <span>同じ音が続く所が {suggestion.count} か所あります。つなぐと 1 枚のカード（×n）になります。</span>
          <span className="lv-cw-actions">
            <button type="button" className="lv-cw-btn" data-kind="accent" onClick={askMergeRuns} data-testid="correction-confirm-runs">確認してつなぐ</button>
            <button type="button" className="lv-cw-btn" onClick={() => closeSuggestion(suggestion.kind)}>そのままにする</button>
          </span>
        </div>
      ) : null}

        <div className="lv-cw-bar" role="toolbar" aria-label="操作" data-testid="correction-control-bar" data-review={reviewCards.length ? true : undefined}>
          {/* P10.1 §1: 再生 and 表示 always share the first line. P10.2: the bar spans the workspace (one line from 1280). */}
          <div className="lv-cw-bar-lead">
          <PlaybackRow
            className="lv-cw-group"
            label="再生"
            status={songPlaying ? "playing" : "stopped"}
            pausable={false}
            onPrimary={toggleSong}
            onBeginning={goToStart}
            loop={loop}
            onLoop={setLoop}
            loopDisabled={!progression && !saveRange}
            loopTip={saveRange ? "選んだ範囲をくり返します" : progression ? "進行全体をくり返します" : "範囲を選ぶとくり返せます"}
            primaryProps={{
              "aria-pressed": songPlaying,
              "aria-label": songPlaying ? "停止（Space）" : `${position} から再生（Space）`,
              "data-testid": "correction-play-song",
            }}
            beginningProps={{ "aria-label": "曲の先頭へ（Home）", "data-testid": "correction-go-start" }}
            loopProps={{ "data-testid": "correction-loop" }}
          >
            <button type="button" className="lv-cw-btn" aria-pressed={follow} onClick={() => setFollow((value) => !value)} data-testid="correction-follow">追従</button>
            <CardPreviewSoundSwitch />
            {/* V434-RUN C: one field — the song's BPM (or, until it has one, the header's common BPM) — drawn
                like the header's BPM box. The old 曲/共通 choice is gone: ▶ always plays at this number. */}
            <TempoField look="header" label="曲" value={playBpm} onCommit={commitTempo} />
            {present.tempo !== undefined ? (
              <button type="button" className="lv-cw-btn lv-cw-tempo-midi lv-tip-host" onClick={() => commitTempo(midiBpm)}
                aria-label={`MIDI の BPM（${midiBpm}）に戻す${tempoMissing ? "。MIDI にテンポの情報がありません" : ""}`} data-testid="correction-tempo-midi">
                ↺ MIDI<HoverTip placement="bottom">{`MIDI の BPM（${midiBpm}）に戻す${tempoMissing ? "。MIDI にテンポの情報がありません" : ""}`}</HoverTip>
              </button>
            ) : null}
          </PlaybackRow>
          <div className="lv-cw-group" data-testid="correction-display-group">
            <SegmentedControl
              label="表示"
              className="lv-cw-zoom"
              value={zoom}
              onChange={(next) => setZoom(next)}
              options={[
                { value: "all", label: "全体", ariaLabel: "全体", testId: "correction-zoom-all" },
                { value: "16", label: "16", ariaLabel: "16小節", testId: "correction-zoom-16" },
                { value: "8", label: "8", ariaLabel: "8小節", testId: "correction-zoom-8" },
                { value: "4", label: "4", ariaLabel: "4小節", testId: "correction-zoom-4" },
              ]}
            />
            <small aria-hidden="true" className="lv-cw-zoom-unit">小節</small>
            {progression ? (
              <button type="button" className="lv-cw-btn lv-cw-section-toggle"
                aria-pressed={Boolean(saveRange || rangeAnchor !== undefined)} data-testid="correction-section-toggle"
                onClick={() => {
                  if (rangeAnchor !== undefined || saveRange) { setRangeAnchor(undefined); setSaveRange(undefined); }
                  else chooseRangeEnd(selected?.bar ?? cueCard?.bar ?? Math.floor(firstBeat / meter) + 1);
                }}>
                区切り・範囲
              </button>
            ) : (
              <button type="button" className="lv-cw-btn lv-cw-section-toggle"
                data-testid="correction-section-toggle" aria-expanded={segmentsOpen}
                aria-controls="correction-section-track" onClick={() => setSegmentsOpen((value) => !value)}>
                区切り・範囲
              </button>
            )}
            {rangeAnchor !== undefined || saveRange ? (
              <span className="lv-cw-range-state" data-testid="correction-range-state">
                {rangeAnchor !== undefined ? `A ${rangeAnchor}小節 · B を右クリック` : `A–B ${barRangeLabel(saveRange!.startBar, saveRange!.endBar)}`}
              </span>
            ) : null}
          </div>
          </div>
          {/* P10.2 §1: no review buttons when there is nothing to review (the file bar still says 0). */}
          {reviewCards.length ? (
            <div className="lv-cw-group" role="group" aria-label="要確認">
              <button type="button" className="lv-cw-btn lv-cw-icon lv-tip-host" onClick={() => nextReview(-1)} aria-label="前の要確認">◀<HoverTip>前の要確認（[）</HoverTip></button>
              <span className="lv-cw-nav-count"><span className="lv-cw-nav-word">要確認</span> <span data-testid="correction-review-position">{reviewIndex >= 0 ? reviewIndex + 1 : "–"} / {reviewCards.length}</span></span>
              <button type="button" className="lv-cw-btn lv-cw-icon lv-tip-host" onClick={() => nextReview(1)} aria-label="次の要確認">▶<HoverTip>次の要確認（]）</HoverTip></button>
            </div>
          ) : null}
          <div className="lv-cw-group" data-testid="correction-mode-group">
            <SegmentedControl
              label="モード"
              className="lv-cw-mode"
              value={mode}
              onChange={(next) => { if (next === "edit") { if (mode !== "edit") enterEdit(); } else setMode("check"); }}
              tooltip="styled"
              tipPlacement="bottom"
              options={[
                {
                  value: "check",
                  label: progression ? "コード" : "確かめる",
                  title: progression ? "コードの確認やカードの操作をします（Enter）" : "解析結果の確認やカードの操作をします（Enter）",
                  testId: "correction-mode-check",
                },
                {
                  value: "edit",
                  label: progression ? "音を編集" : "音を直す",
                  title: progression ? "ピアノロールの音を直接追加・移動します（N）" : "ピアノロールの音を直接追加・修正します（N）",
                  testId: "correction-mode-edit",
                },
              ]}
            />
            <span id="lv-cw-mode-help" className="sr-only">{progression ? "N で音を編集・Enter でコードに戻る" : "N で音を直す・Enter で確かめるに戻る"}</span>
          </div>
          {progression && structureAnchor ? (
            <div className="lv-cw-group lv-cw-structure" role="group" aria-label="カードの並べ替えと追加">
              <button type="button" className="lv-cw-btn" disabled={songPlaying} data-testid="progression-insert-chord"
                onClick={() => setInsertAfter(structureAnchor.id)}>＋ コード追加</button>
              <button type="button" className="lv-cw-btn lv-cw-icon lv-tip-host" disabled={songPlaying || structureIndex <= 0}
                aria-label="選択したカードを前に移動"
                onClick={() => moveCard(structureAnchor.id, present.cards[structureIndex - 1]!.id)}>←<HoverTip>選択したカードを前に移動</HoverTip></button>
              <button type="button" className="lv-cw-btn lv-cw-icon lv-tip-host" disabled={songPlaying || structureIndex >= present.cards.length - 1}
                aria-label="選択したカードを後ろに移動"
                onClick={() => moveCard(structureAnchor.id, present.cards[structureIndex + 1]!.id)}>→<HoverTip end>選択したカードを後ろに移動</HoverTip></button>
            </div>
          ) : null}
          <div className="lv-cw-group" role="group" aria-label="履歴">
            <button type="button" className="lv-cw-btn lv-cw-icon lv-tip-host" onClick={undoOnce} disabled={!history.past.length} aria-label={last ? `元に戻す：${last}（Ctrl+Z）` : "元に戻す（Ctrl+Z）"} data-testid="correction-undo"><UndoIcon size={15} /><HoverTip>元に戻す（Ctrl+Z）</HoverTip></button>
            <button type="button" className="lv-cw-btn lv-cw-icon lv-tip-host" onClick={() => setHistory(redo)} disabled={!history.future.length} aria-label={next ? `やり直す：${next}（Ctrl+Y）` : "やり直す（Ctrl+Y）"} data-testid="correction-redo"><UndoIcon size={15} className="lv-cw-mirror" /><HoverTip>やり直す（Ctrl+Y）</HoverTip></button>
          </div>
          <span className="sr-only" aria-live="polite" data-testid="correction-announce">{announcement}</span>
          {progression ? null : <div className="lv-cw-group lv-cw-settings" ref={settingsRef}>
            <button type="button" className="lv-cw-btn lv-cw-icon lv-tip-host" aria-haspopup="true" aria-expanded={settingsOpen} aria-label="この画面の設定" onClick={() => setSettingsOpen((value) => !value)} data-testid="correction-settings"><GearIcon size={15} /></button>
            {settingsOpen ? (
              <div className="lv-cw-menu" role="group" aria-label="この画面の設定" data-testid="correction-settings-menu">
                <label className="lv-cw-check">
                  <input
                    type="checkbox"
                    className="lv-cw-check-input"
                    checked={legendVisible}
                    data-testid="correction-legend-toggle"
                    onChange={(event) => { setLegendVisible(event.target.checked); storeLegendVisible(event.target.checked); }}
                  />
                  凡例を出す
                </label>
                <hr />
                <button type="button" className="lv-cw-menu-danger" disabled={history.present === props.model} onClick={() => { setSettingsOpen(false); setConfirm("restart"); }} data-testid="correction-restart">
                  最初からやり直す
                </button>
              </div>
            ) : null}
          </div>}
        </div>

      <div className="lv-cw-work">
        <div className="lv-cw-timeline">
          <div className="lv-cw-overview-row">
            <span className="lv-cw-label">曲全体</span>
            <div
              ref={overviewRef}
              className="lv-cw-overview"
              data-testid="correction-overview"
              onPointerDown={(event) => { event.currentTarget.setPointerCapture?.(event.pointerId); moveFromOverview(event); }}
              onPointerMove={(event) => { if (event.buttons === 1) moveFromOverview(event); }}
            >
              {shown.segments.map((segment, index) => (
                <span key={segment.id} className="lv-cw-ov-seg" data-alt={index % 2 === 1 || undefined}
                  style={{ left: pct((segment.startBar - 1) * meter, present.totalBeats), width: pct((segment.endBar - segment.startBar + 1) * meter, present.totalBeats) }}>
                  <span className="lv-cw-ov-seg-name">{segment.label}</span>
                </span>
              ))}
              {present.cards.map((card) => (
                <span key={card.id} className="lv-cw-ov-card" style={{ left: pct(card.start, present.totalBeats), width: pct(card.duration, present.totalBeats) }} />
              ))}
              {reviewCards.map((card) => (
                <span key={card.id} className="lv-cw-ov-mark" style={{ left: pct(card.start + card.duration / 2, present.totalBeats) }} />
              ))}
              {saveRange ? <span className="lv-cw-ov-range" data-testid="correction-overview-range" style={{ left: pct((saveRange.startBar - 1) * meter, present.totalBeats), width: pct((saveRange.endBar - saveRange.startBar + 1) * meter, present.totalBeats) }} /> : null}
              <span className="lv-cw-ov-view" style={{ left: pct(viewStart, present.totalBeats), width: pct(Math.min(present.totalBeats, viewEnd) - viewStart, present.totalBeats) }} />
              {startedAt !== undefined || completedBeat !== undefined ? <span ref={overviewPlayheadRef}
                className="lv-cw-ov-ph" data-testid="correction-overview-playhead"
                style={completedBeat === undefined ? undefined : { transform: "none", left: pct(completedBeat, present.totalBeats) }} /> : null}
            </div>
          </div>

          <div ref={bodyRef} className="lv-cw-body">
            <div className="lv-cw-left">
              <span className="lv-cw-label" style={{ height: 26 }}>小節</span>
              {!progression ? <span className="lv-cw-label" style={{ height: segmentsOpen ? 30 : 20 }}>区切り</span> : null}
              <span className="lv-cw-label" style={{ height: cardsRowHeight }}>コード</span>
              <span className="lv-cw-label lv-cw-chips-spacer" aria-hidden="true" />
              <div className="lv-cw-keys" style={{ height: rollHeight }}>
                {Array.from({ length: high - low + 1 }, (_, index) => {
                  const pitch = high - index;
                  const black = [1, 3, 6, 8, 10].includes(pitch % 12);
                  return (
                    <button
                      key={pitch}
                      type="button"
                      tabIndex={-1}
                      className="lv-cw-key"
                      data-black={black || undefined}
                      data-midi-note={pitch}
                      aria-label={`${noteLabel(pitch)} を鳴らす（Ctrl で曲全体のこの高さを選ぶ）`}
                      style={{ top: index * rowPx, height: rowPx }}
                      onClick={(event) => {
                        if (event.ctrlKey || event.metaKey) selectNotes(pitchIds(present, pitch), event.shiftKey ? "add" : "replace");
                        else if (selected) playNotes("key", selected, [pitch]);
                      }}
                    >
                      {pitch % 12 === 0 ? <span className="lv-cw-oct">{noteLabel(pitch)}</span> : null}
                    </button>
                  );
                })}
              </div>
            </div>
            <div ref={scrollRef} className="lv-cw-scroll" data-testid="correction-timeline-scroll" onScroll={onTimelineScroll}>
              <div className="lv-cw-canvas" style={{ width: canvasWidth, "--lv-cw-beat": `${pxPerBeat}px`, "--lv-cw-bar": `${pxPerBeat * meter}px` } as CSSProperties}>
                <div
                  className="lv-cw-ruler"
                  data-testid="correction-ruler"
                  onPointerDown={startRulerRange}
                  onPointerMove={(event) => { setHoverBar(barAtPointer(event)); dragRulerRange(event); }}
                  onPointerUp={endRulerRange}
                  onPointerCancel={endRulerRange}
                  onPointerLeave={() => setHoverBar(undefined)}
                  onContextMenu={(event) => {
                    // P17-02 §10: right-click a bar to remove it and close the gap (capture only).
                    if (progression) return;
                    event.preventDefault();
                    const bar = barAtPointer(event);
                    setHoverBar(bar);
                    setBarMenu({ bar, x: event.clientX, y: event.clientY });
                  }}
                >
                  {hoverBar ? <span className="lv-cw-bar-hover" style={{ left: (hoverBar - 1) * meter * pxPerBeat, width: meter * pxPerBeat }} /> : null}
                  {barNumbers.map((bar) => (
                    <span key={bar} className="lv-cw-bar-no" style={{ left: (bar - 1) * meter * pxPerBeat }}>{bar}</span>
                  ))}
                  {/* V430-W5: the one place the save range is drawn — a band on the bar row with two grips. */}
                  {saveRange ? (() => {
                    const left = (saveRange.startBar - 1) * meter * pxPerBeat;
                    const width = (saveRange.endBar - saveRange.startBar + 1) * meter * pxPerBeat;
                    return (
                      <span className="lv-cw-range-band" data-testid="correction-range-band" data-narrow={width < 48 || undefined}
                        style={{ left, width }} onPointerDown={(event) => event.stopPropagation()}>
                        <button type="button" className="lv-cw-range-grip" data-end="a" aria-label="範囲の始まり" data-testid="correction-range-grip-a"
                          onPointerDown={(event) => startRangeGrip(event, "a")} onPointerMove={moveRange}
                          onPointerUp={endRangeGrip} onPointerCancel={endRangeGrip} />
                        <button type="button" className="lv-cw-range-grip" data-end="b" aria-label="範囲の終わり" data-testid="correction-range-grip-b"
                          onPointerDown={(event) => startRangeGrip(event, "b")} onPointerMove={moveRange}
                          onPointerUp={endRangeGrip} onPointerCancel={endRangeGrip} />
                        <button type="button" className="lv-cw-range-clear" data-testid="correction-range-clear" aria-label="範囲を外す（Esc）"
                          onClick={() => setSaveRange(undefined)}>{"×"}</button>
                      </span>
                    );
                  })() : null}
                </div>
                <div id={progression ? undefined : "correction-section-track"} className="lv-cw-segments"
                  hidden={Boolean(progression)} data-open={segmentsOpen || undefined}>
                  {segmentsOpen ? shown.segments.map((segment, index, segments) => {
                    const width = (segment.endBar - segment.startBar + 1) * meter * pxPerBeat - 2;
                    const segmentLeft = (segment.startBar - 1) * meter * pxPerBeat + 1;
                    // The name sticks to the left edge of the view (spec v2.4 §4.3), within its band.
                    const shift = Math.max(0, Math.min(scrollLeft - segmentLeft, width - 160));
                    const previous = segments[index - 1];
                    const edge = (side: SegmentEdge, x: number) => (
                      <span
                        key={`${segment.id}-${side}`}
                        className="lv-cw-seg-edge"
                        role="separator"
                        aria-label={`${segment.label}の${side === "start" ? "始まり" : "終わり"}（ドラッグで小節ずつ）`}
                        data-testid="correction-segment-edge"
                        data-edge={side}
                        data-segment-id={segment.id}
                        style={{ left: x - 3 }}
                        onPointerDown={(event) => startSegmentEdge(event, segment, side)}
                        onPointerMove={dragSegmentEdge}
                        onPointerUp={endSegmentEdge}
                        onPointerCancel={endSegmentEdge}
                      />
                    );
                    return (
                      <Fragment key={segment.id}>
                      {/* A border shared with the segment before is moved from that segment's end. */}
                      {previous && previous.endBar !== segment.startBar - 1 ? edge("start", segmentLeft - 1) : null}
                      <button type="button" className="lv-cw-segment" data-testid="correction-segment"
                        aria-pressed={saveRange?.startBar === segment.startBar && saveRange.endBar === segment.endBar}
                        data-saved={savedRanges.has(rangeKey(segment)) || undefined}
                        style={{ left: segmentLeft, width }}
                        onClick={() => {
                          // V411-02 §3-4-6: pressing the chosen segment again lets the range go.
                          const chosen = saveRange?.startBar === segment.startBar && saveRange.endBar === segment.endBar;
                          if (chosen) { setSaveRange(undefined); return; }
                          // V430-FIX1 §2: a section press scrolls its head to one bar from the left, turns the
                          // loop on and starts a playing song there (as a recommended range does).
                          decideRange({ startBar: segment.startBar, endBar: segment.endBar }, { scroll: true });
                        }}
                        onKeyDown={(event) => {
                          // P10.2 §11: Alt+←/→ the right edge, Alt+Shift+←/→ the left edge, a bar at a time.
                          if (!event.altKey || (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return;
                          event.preventDefault();
                          event.stopPropagation();
                          const side: SegmentEdge = event.shiftKey ? "start" : "end";
                          const step = event.key === "ArrowRight" ? 1 : -1;
                          applySegment(moveSegmentEdge(present, segment.id, side, (side === "end" ? segment.endBar : segment.startBar) + step), segment);
                        }}>
                        <span className="lv-cw-segment-name" style={shift > 0 ? { transform: `translateX(${shift}px)` } : undefined}>
                          {segment.label}{segment.repeatCount ? (width < 140 ? ` ×${segment.repeatCount}` : ` · ${segment.repeatCount}回出てくる`) : ""}
                          {savedRanges.has(rangeKey(segment)) ? <span className="lv-cw-saved">保存済み</span> : null}
                        </span>
                      </button>
                      {index < segments.length - 1 ? edge("end", segmentLeft + width + 1) : null}
                      </Fragment>
                    );
                  }) : null}
                  {segmentTip ? <span className="lv-cw-pitch-tip" style={{ left: segmentTip.x, top: 12 }} data-testid="correction-segment-tip">{segmentTip.text}</span> : null}
                </div>
                <div className="lv-cw-cards" data-progression-card-stage={progression ? true : undefined} style={{ height: cardsRowHeight }}>
                  {shown.cards.filter((card) => overlaps(card.start, card.duration, range)).map((card) => (
                    <ChordCard
                      key={card.id}
                      card={card}
                      pxPerBeat={pxPerBeat}
                      presentation={roomyCards ? "roomy" : undefined}
                      meter={meter}
                      harmony={harmonyByCard.get(card.id)}
                      showDegree={props.showDegrees ?? true}
                      selected={card.id === selected?.id}
                      progression={Boolean(progression)}
                      change={progression && changedCards.some(c=>c.id===card.id) ? (props.model.cards.some(c=>c.id===card.id)?"変更":"追加") : undefined}
                      outOfRange={!inSaveRange(card)}
                      inRange={Boolean(saveRange && inSaveRange(card))}
                      startCue={!songPlaying && card.id === cueCard?.id}
                      reorder={progression && !songPlaying && present.cards.length > 1 ? {
                        dropTarget: dragTarget === card.id,
                        onDragStart: (event) => {
                          event.dataTransfer.setData("text/plain", card.name.label);
                          event.dataTransfer.effectAllowed = "move";
                          dragCardId.current = card.id;
                        },
                        onDragOver: (event) => {
                          if (!dragCardId.current || dragCardId.current === card.id) return;
                          event.preventDefault();
                          event.dataTransfer.dropEffect = "move";
                          setDragTarget(card.id);
                        },
                        onDragLeave: (event) => {
                          if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
                          setDragTarget(value => value === card.id ? undefined : value);
                        },
                        onDrop: (event) => {
                          const from = dragCardId.current;
                          if (!from) return;
                          event.preventDefault();
                          event.stopPropagation();
                          clearDrag();
                          moveCard(from, card.id);
                        },
                        onDragEnd: clearDrag,
                      } : undefined}
                      onPointerEnter={() => undefined}
                      onContextMenu={(event) => {
                        // P17-01 §3.2: the card's menu.
                        event.preventDefault();
                        const keyboard = keyboardMenuRef.current;
                        keyboardMenuRef.current = undefined;
                        if (event.detail === 0 && keyboard?.cardId === card.id && performance.now() - keyboard.at < 500) return;
                        if (event.button === 2 && !event.altKey) {
                          chooseRangeEnd(card.bar);
                          return;
                        }
                        openCardMenu(card, event.clientX, event.clientY, event.currentTarget);
                      }}
                      onKeyDown={(event) => {
                        if (event.key === "ContextMenu" || event.key === "Menu" || (event.shiftKey && event.key === "F10")) {
                          event.preventDefault();
                          event.stopPropagation();
                          keyboardMenuRef.current = { cardId: card.id, at: performance.now() };
                          const box = event.currentTarget.getBoundingClientRect();
                          openCardMenu(card, box.left + 24, box.bottom, event.currentTarget);
                        }
                      }}
                      onClick={(event) => {
                        selectCardRow(card, false);
                        // 「押して鳴らす」: only a plain click, never while the song plays; the last audition stops.
                        if (cardPreviewSound && !event.shiftKey && !songPlaying) auditionCard(card);
                      }}
                      onDoubleClick={() => openNameEditor(card.id)}
                    />
                  ))}
                  {shown.cards.map((card, index) => {
                    const next = shown.cards[index + 1];
                    if (!next || Math.abs(card.start + card.duration - next.start) > 1e-6 || next.start < range.from || next.start > range.to) return null;
                    // P23-16 W6: a thin card (tiny, bare) keeps its middle free: the 「＋」 is not drawn beside it, and the
                    // boundary handle reaches at most a fifth of its width into it (4px into a wider card, as before).
                    const leftWidth = card.duration * pxPerBeat - 2;
                    const rightWidth = next.duration * pxPerBeat - 2;
                    const thin = cardSize(leftWidth) === "tiny" || cardSize(leftWidth) === "bare" || cardSize(rightWidth) === "tiny" || cardSize(rightWidth) === "bare";
                    const leftReach = Math.min(4, Math.max(1, leftWidth / 5));
                    const rightReach = Math.min(4, Math.max(1, rightWidth / 5));
                    return (
                      <Fragment key={`edge-${card.id}`}>
                      {progression && !thin ? <button type="button" className="lv-cw-insert" aria-label={`${card.name.label}の後に2つに分割`} style={{left:next.start*pxPerBeat-9}} onClick={()=>edit(model=>splitCard(model,card.id))}>＋</button> : null}
                      <span
                        key={`edge-${card.id}`}
                        className="lv-cw-handle"
                        role="separator"
                        aria-label={`${positionLabel(next.start, meter)} の境目（ドラッグで動かす・Alt で ¼拍）`}
                        data-testid="correction-boundary"
                        data-left-card={card.id}
                        style={{ left: next.start * pxPerBeat - leftReach, width: leftReach + rightReach, ["--lv-cw-handle-mid" as string]: `${leftReach - 1}px` }}
                        onPointerDown={(event) => startBoundary(event, card.id)}
                        onPointerMove={dragBoundary}
                        onPointerUp={endBoundary}
                        onPointerCancel={endBoundary}
                      />
                      </Fragment>
                    );
                  })}
                  {boundaryTip ? <span className="lv-cw-pitch-tip" style={{ left: boundaryTip.x, top: 12 }}>{boundaryTip.text}</span> : null}
                </div>
                <div className="lv-cw-chips">
                  {dockedSelection ? (
                    <div className="lv-cw-selbar" data-docked role="group" aria-label="選んだ音"
                      data-testid="correction-selection-bar" style={{ left: scrollLeft + 8 }}>
                      {dockedSelection}
                    </div>
                  ) : null}
                  {present.cards.filter((card) => overlaps(card.start, card.duration, range) && card.reviewReasons.some((reason) => reason.kind === "same-chord-split")).map((card) => (
                    <button
                      key={card.id}
                      type="button"
                      className="lv-cw-chip"
                      data-testid="correction-merge-chip"
                      style={{ left: (card.start + card.duration) * pxPerBeat }}
                      onClick={() => { setSelectedId(card.id); edit((model) => mergeWithNext(model, card.id)); }}
                    >
                      つなぐ
                    </button>
                  ))}
                </div>
                {startedAt !== undefined || completedBeat !== undefined ? (
                  <span ref={playheadRef} className="lv-cw-playline" data-testid="correction-playhead"
                    data-completed-beat={completedBeat} style={{ background: PLAYHEAD_COLOR,
                      ...(completedBeat === undefined ? {} : { transform: `translateX(${Math.max(0, completedBeat * pxPerBeat - 2)}px)` }),
                    }} />
                ) : null}
                <PianoRoll
                  present={present}
                  shown={shown}
                  range={range}
                  pxPerBeat={pxPerBeat}
                  low={low}
                  high={high}
                  rowPx={rowPx}
                  rangeMin={rangeMin}
                  rangeMax={rangeMax}
                  mode={mode}
                  {...(outsideRangeCardIds ? { outsideRangeCardIds } : {})}
                  {...(selected ? { selectedCard: selected } : {})}
                  selectedNoteIds={selectedNotes}
                  warnNoteIds={warnNoteIds}
                  {...(melodyLine !== undefined ? { melodyLine } : {})}
                  onClearCard={() => { if (mode === "check") setSelectedId(undefined); }}
                  selectionBar={dockedSelection ? undefined : selectionBar}
                  leftEdge={scrollLeft}
                  onPreview={(model) => setPreview(model && progression && model.cards.some(c=>c.name.label!=="N.C."&&usedNotes(model,c.id).length<2) ? undefined : model)}
                  onCommit={apply}
                  onSelectNotes={selectNotes}
                  onSelectCard={(cardId) => setSelectedId(cardId)}
                  onCardClick={(cardId) => {
                    // V430-W1: the roll's press in the code mode picks the card; 押したら鳴らす adds its chord.
                    const card = present.cards.find((entry) => entry.id === cardId);
                    if (!card) return;
                    setSelectedId(cardId);
                    if (cardPreviewSound && !songPlaying) auditionCard(card);
                  }}
                  onPlayPitch={(pitch) => { if (selected && cardPreviewSound) playNotes("note", selected, [pitch]); }}
                  onAdd={(cardId, pitch) => { setSelectedId(cardId); edit((model) => addNote(model, cardId, pitch)); }}
                  onMelodyLine={setMelodyLine}
                />
              </div>
            </div>
          </div>

          {progression || legendVisible ? <div className="lv-cw-legend" aria-label="凡例" data-testid="correction-legend">
            {/* P26 C9k: 縦に縮める / 縦に広げる, 12px left of the first legend item. */}
            <span className="lv-cw-legend-lead">
              <span className="lv-cw-roll-zoom" role="group" aria-label="ロールの縦の大きさ">
                <button type="button" aria-label="縦に縮める" data-testid="correction-roll-shrink" disabled={rowZoom <= 0} onClick={() => changeRowZoom(-2)}>−</button>
                <button type="button" aria-label="縦に広げる" data-testid="correction-roll-grow" disabled={!canGrowRoll} onClick={() => changeRowZoom(2)}>+</button>
              </span>
              <span><i data-kind="harmony" />使っている和音の音</span>
            </span>
            <span><i data-kind="bass" />使っているベース</span>
            {!progression ? <span><i data-kind="warn" />要確認の原因</span> : null}
            <span><i data-kind="manual" />{progression ? <><span className="lv-cw-legend-long">変えた・足した音（まだ保存していない）</span><span className="lv-cw-legend-short" >変えた・足した音</span></> : "足した音"}</span>
            {!progression ? <span><i data-kind="moved" />高さを直した音</span> : null}
            {!progression ? <span><i data-kind="melody" />メロディとして使っていない音</span> : null}
            <span><i data-kind="off" />{progression ? "外した音（破線）" : "使っていない音（破線）"}</span>
          </div> : null}

        </div>

        <aside className="lv-cw-insp" data-open={panelOpen || undefined} aria-label="選んだカード">
          <button type="button" className="lv-cw-panel-toggle" aria-expanded={panelOpen} onClick={() => setPanelOpen((value) => !value)} data-testid="correction-panel-toggle">
            {selected ? `${selected.name.label}${selected.reviewReasons.length ? "・要確認" : ""}` : "カード"}（{panelOpen ? "閉じる" : "開く"}）
          </button>
          {!progression ? <RecommendedRanges
            candidates={recommendedCandidates}
            open={recommendedOpen}
            onToggle={toggleRecommended}
            {...(saveRange ? { current: saveRange } : {})}
            saved={savedRanges}
            onPick={pickRecommended}
          /> : null}
          <div className="lv-cw-insp-scroll">
            {selected ? (
              <CorrectionInspector
                progression={progression ? {
                  names:inspectorNames, alignNotes, onAlignNotes:(value)=>{setAlignNotes(value);setAlignProgressionNotes(value);},
                  ...(startCard ? { startChip: { name: startCard.name, onChoose: () => edit(model => restoreProgressionStartCard(model, progression.startModel, selected.id)) } } : {}),
                  singleCard:present.cards.length===1, changed:changedCards.some(c=>c.id===selected.id), onReset:()=>edit(model=>resetProgressionCard(progression.base,model,selected.id)),
                  onDeleteCard:kind=>edit(model=>deleteProgressionCard(progression.base,model,selected.id,kind)),
                } : undefined}
                card={selected}
                mode={mode}
                harmony={harmonyByCard.get(selected.id)}
                showDegree={props.showDegrees ?? true}
                notes={cardNotesOf(selected)}
                playing={cardPlaying}
                onPlaySource={() => playCard("source")}
                onPlayCard={() => playCard("card")}
                onDelete={(ids) => edit((model) => deleteNotes(model, ids))}
                onRestore={(ids) => edit((model) => restoreNotes(model, ids))}
                onAddPitchClass={(pc) => edit((model) => addNote(model, selected.id, chordRegisterPitch(pc)))}
                onSelectShortSame={(noteId) => selectNotes(sameShortPitchIds(present, noteId), "replace")}
                shortSameCount={(noteId) => sameShortPitchIds(present, noteId).length}
                onEditNotes={enterEdit}
                canUndo={history.past.length > 0}
                onUndo={undoOnce}
                onChooseName={(name) => pickName(name, selected.id)}
                {...(!progression ? { onOpenCandidates: (choices: readonly ChordSymbol[]) => setCandidateDialog({ cardId: selected.id, choices }) } : {})}
                onUseSuggestedName={(name) => pickName(name, selected.id, "auto")}
                onTypeName={() => openNameEditor(selected.id)}
                onReviewed={markAndNext}
                {...(selectedIndex > 0 ? { onMergePrevious: () => { const previous = present.cards[selectedIndex - 1]!; setSelectedId(previous.id); edit((model) => mergeWithNext(model, previous.id)); } } : {})}
                {...(selectedIndex < present.cards.length - 1 ? { onMergeNext: () => edit((model) => mergeWithNext(model, selected.id)) } : {})}
                onSplit={() => edit((model) => splitCard(model, selected.id))}
                cardCount={present.cards.length}
                cardPosition={selectedIndex + 1}
                {...(progression ? {} : { onDeleteCard: (mode: "extend-previous" | "extend-next") => edit((model) => deleteCard(model, selected.id, mode)) })}
                {...(sameFix.length ? { sameFix: { count: sameFix.length, onApply: () => setConfirm("same-fix") } } : {})}
              />
            ) : (
              <div className="lv-cw-insp-empty" data-testid="correction-inspector-empty">
                <p className="lv-cw-muted">{present.cards.length ? "カードを押すと、ここに音と名前が出ます。小節の番号を押すと、その小節の頭のカードを選べます。" : "カードがありません。"}</p>
                {reviewCards.length ? <button type="button" className="lv-cw-btn" data-kind="warn" onClick={() => nextReview(1)}>要確認 {reviewCards.length}</button> : null}
              </div>
            )}
          </div>
          {/* P10.2 §10.3: 保存する範囲 pinned to the bottom of the panel (おすすめ is on top, addendum 1 §2). */}
          <div className="lv-cw-insp-foot">
          {progression ? progression.save(present, saveRange, restart) : formRange ? (
            <WorkspaceSaveForm
              key={saveRange ? "range" : "whole"}
              model={present}
              timeline={timeline}
              range={formRange}
              whole={!saveRange}
              saved={savedRanges.has(rangeKey(formRange))}
              actions={props.save}
              {...(wholeRange && props.save.renderBassline ? {
                basslineRangeControls: {
                  bounds: wholeRange,
                  currentBar: selected?.bar ?? cueCard?.bar ?? wholeRange.startBar,
                  whole: !saveRange,
                  reopen: reopenBassline,
                  changeRange: (next) => {
                    const target = next ?? wholeRange;
                    if (!Number.isSafeInteger(target.startBar) || !Number.isSafeInteger(target.endBar)
                      || target.startBar < wholeRange.startBar || target.endBar > wholeRange.endBar || target.startBar > target.endBar) {
                      return "開始と終了の小節を正しい順に指定してください。";
                    }
                    const result = buildSaveCandidate(present, target, timeline);
                    if (!result.ok) return result.problems[0]?.text ?? "この範囲は保存できません。";
                    if (result.crossesCut) return "詰めた所をまたぐため、元のベースラインを保存できません。別の範囲を選んでください。";
                    setReopenBassline(true);
                    if (next) decideRange(next, { scroll: true });
                    else { setRangeAnchor(undefined); setSaveRange(undefined); }
                    return undefined;
                  },
                  close: () => setReopenBassline(false),
                },
              } : {})}
              onGoToCard={(cardId) => selectCard(present.cards.find((card) => card.id === cardId))}
              {...(props.leaveSave ? { leaveSave: props.leaveSave } : {})}
              onSaved={(kind) => {
                if (kind === "durable-range") {
                  // A saved excerpt is not a snapshot of the whole editor. Keep its undo and any other edits.
                  setSavedRanges((current) => new Set([...current, rangeKey(formRange)]));
                  metricsRef.current.saves.push({ atMs: Date.now(), reviewMarks: reviewCards.length, kind: "range" });
                } else markSaved([formRange], saveRange ? "range" : "whole");
              }}
              {...(props.initialSaveProblems ? { initialProblems: props.initialSaveProblems } : {})}
              {...(props.onSaveByShortcut ? { onSavedByShortcut: props.onSaveByShortcut } : {})}
            />
          ) : <NoSaveRange />}
          </div>
        </aside>
      </div>

      {/* P23-16 W4: the keys in one line; 「?」 shows them all (Esc or a click outside closes it). */}
      <div className="lv-cw-keys-help" data-testid="correction-keys-help">
        <Popover
          label="キーの操作"
          className="lv-cw-keys-all"
          trigger={(triggerProps) => (
            <button type="button" className="lv-cw-keys-more lv-tip-host" aria-label="キーの操作を全部見る" data-testid="correction-keys-more" {...triggerProps}>?<HoverTip>キーの操作を全部見る</HoverTip></button>
          )}
        >
          <div className="lv-cw-keys-list">{keyHelp.all}</div>
        </Popover>
        <span className="lv-cw-keys-line">{keyHelp.line}</span>
      </div>

      {candidateDialog && candidateCard ? <CorrectionCandidateDialog
        card={candidateCard}
        choices={candidateDialog.choices.map(chord => ({ chord, notes: candidateNotes(candidateCard, chord) }))}
        playing={chord => isCandidatePlaying(candidateCard, chord)}
        onPreview={(chord, notes) => auditionCandidate(candidateCard, chord, notes)}
        onApply={chord => { closeCandidateDialog(); pickName(chord, candidateCard.id); }}
        onClose={closeCandidateDialog}
      /> : null}
      {helpOpen ? <ShortcutSheet onClose={() => setHelpOpen(false)} /> : null}
      <ConfirmDialog
        open={Boolean(pendingLeave)}
        title={UNSAVED_TITLE}
        description={unsavedMessage(unsavedCount, "開く")}
        confirmLabel="保存しない"
        cancelLabel="戻る"
        tone="danger"
        changeCount={unsavedCount}
        onCancel={() => setPendingLeave(undefined)}
        onConfirm={() => { const action = pendingLeave; setPendingLeave(undefined); action?.(); }}
      />
      <ConfirmDialog
        open={confirm === "restart"}
        title={progression ? "保存した時に戻しますか？" : "最初からやり直しますか？"}
        description={progression ? "変更を捨てて保存した状態に戻します。元に戻すでは戻せません。" : "この曲で直した内容をすべて消して、MIDI を取り込んだ直後の状態に戻します。Deck に保存した進行は消えません。"}
        confirmLabel={progression ? "変更を捨てる" : "最初からやり直す"}
        cancelLabel="戻る"
        tone="danger"
        onConfirm={() => { setConfirm(undefined); restart(); }}
        onCancel={() => setConfirm(undefined)}
      />
      <ConfirmDialog
        open={confirm === "runs"}
        title="同じ音が続く所をつなぐ"
        description={confirm === "runs" ? runsDescription(present) : ""}
        confirmLabel="つなぐ"
        cancelLabel="やめる"
        confirmKey="enter"
        onConfirm={runConfirm}
        onCancel={() => setConfirm(undefined)}
      />
      <ConfirmDialog
        open={confirm === "same-fix" && Boolean(selected && rename)}
        title="同じ直しを他にも反映"
        description={selected && rename ? `同じ音で名前が「${rename.before}」の他の ${sameFix.length} か所も「${selected.name.label}」にします。` : ""}
        confirmLabel="反映する"
        cancelLabel="やめる"
        confirmKey="enter"
        onConfirm={runConfirm}
        onCancel={() => setConfirm(undefined)}
      />
      {progression && insertAnchor ? (
        <ProgressionInsertDialog anchorName={insertAnchor.name.label} maxBeats={progressionInsertionLimit(progression.base, insertAnchor)}
          keepsLength={progressionInsertionKeepsLength(progression.base)}
          onAdd={(name, beats) => addProgressionChord(insertAnchor.id, name, beats)} onClose={() => setInsertAfter(undefined)} />
      ) : null}
      {nameEditor && editorCard ? (
        <QuickChordEditor
          key={editorCard.id}
          slot={slotFor(editorCard, timeline)}
          slotIndex={present.cards.findIndex((card) => card.id === editorCard.id)}
          slotCount={present.cards.length}
          anchorElement={nameEditor.anchor}
          resetLabel="自動の名前に戻す"
          onPreview={(chord) => auditionCard(editorCard, chord)}
          onApply={(chord, source) => { pickName(chord, editorCard.id, source === "alternative" ? "chosen" : "typed"); setNameEditor(undefined); }}
          onReset={() => {
            const originalName = timeline[editorCard.timelineIndex]?.chord;
            if (originalName) edit((model) => chooseName(model, editorCard.id, originalName, "auto"));
            setNameEditor(undefined);
          }}
          onClose={() => setNameEditor(undefined)}
        />
      ) : null}
      {cardMenu ? (
        <CardContextMenu
          x={cardMenu.x}
          y={cardMenu.y}
          card={cardMenu.card}
          progression={Boolean(progression)}
          hasPrevious={present.cards.findIndex((card) => card.id === cardMenu.card.id) > 0}
          hasNext={present.cards.findIndex((card) => card.id === cardMenu.card.id) >= 0 && present.cards.findIndex((card) => card.id === cardMenu.card.id) < present.cards.length - 1}
          singleCard={present.cards.length <= 1}
          onClose={closeCardMenu}
          onMergePrevious={() => {
            const index = present.cards.findIndex((card) => card.id === cardMenu.card.id);
            const previous = present.cards[index - 1];
            if (!previous) return;
            setSelectedId(previous.id);
            edit((model) => mergeWithNext(model, previous.id));
          }}
          onMergeNext={() => edit((model) => mergeWithNext(model, cardMenu.card.id))}
          onSplit={() => edit((model) => splitCard(model, cardMenu.card.id))}
          onTypeName={() => openNameEditor(cardMenu.card.id)}
          onReset={progression ? () => edit((model) => resetProgressionCard(progression.base, model, cardMenu.card.id)) : undefined}
          onDelete={(kind) => {
            if (progression) { edit((model) => deleteProgressionCard(progression.base, model, cardMenu.card.id, kind)); return; }
            if (kind === "extend-previous" || kind === "extend-next") {
              const at = present.cards.findIndex((card) => card.id === cardMenu.card.id);
              const keep = kind === "extend-previous" ? present.cards[at - 1] ?? present.cards[at + 1] : present.cards[at + 1] ?? present.cards[at - 1];
              edit((model) => deleteCard(model, cardMenu.card.id, kind));
              if (keep) setSelectedId(keep.id);
            }
          }}
          {...(progression ? {} : {
            onCutBars: () => cut(cardMenuCutFrom, cardMenuCutTo),
            cutBarsLabel: `${barRangeLabel(cardMenuCutFrom, cardMenuCutTo)}を消して詰める`,
            cutBarsDisabled: cardMenuCutDisabled,
            cutBarsHint: cardMenuCutDisabled ? "最後の1小節は消せません" : "その小節を時間ごと消して、後ろを前に詰める",
          })}
        />
      ) : null}
      {barMenu ? (
        <BarContextMenu
          x={barMenu.x}
          y={barMenu.y}
          bar={barMenu.bar}
          disabled={barMenu.bar >= totalBars}
          onClose={closeBarMenu}
          onCut={() => cut(barMenu.bar, barMenu.bar)}
        />
      ) : null}
    </section>
  );
}

export type { CorrectionNote } from "../../domain/correction/correctionModel";
