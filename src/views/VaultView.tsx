import { displayChordLabel, displayDegreeLabel } from "../ui/chordText";
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type MutableRefObject, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject } from "react";
import { playbackController, samePlaybackSource, type PlayingSource } from "../audio/playbackController";
import type { PreviewSound } from "../audio/chordPreview";
import { FavoriteIcon, PlayIcon, SearchIcon, StopIcon } from "../components/icons";
import { FirstCaptureGuide } from "../components/FirstCaptureGuide";
import { usePreviewSound } from "../components/PreviewSoundProvider";
import { ProgressionMidiControl } from "../components/ProgressionMidiControl";
import { ProgressionChordCards } from "../components/ProgressionChordCards";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { ContextMenu, type ContextMenuItem } from "../components/ContextMenu";
import { Button, EmptyState, FavoriteDots, HoverTip, Popover, SegmentedControl, Select, useTransientFlag } from "../components/ui";
import { MenuTabs, ProgressionJacket } from "../components/progression-menu/ProgressionMenuParts";
import { TruncText } from "../components/ui/TruncText";
import { useGlobalBpm } from "../components/GlobalBpmProvider";
import { displayKey } from "../domain/displayLabels";
import { LoopRoll } from "./home/LoopRoll";
import { degreeOf } from "../domain/harmony/degrees";
import { beatsPerBar } from "../domain/midi";
import { buildProgressionMidi } from "../domain/midiExport";
import { ProgressionTagPills } from "../components/ProgressionTags";
import { useOptionalNotify, type NotificationTone } from "../components/notifications";
import { defaultVaultStore } from "../store/defaultVaultStore";
import { buildProgressionIndex, suppressAutoTag } from "../domain/progressionClassification/mod";
import { formatProgressionText } from "../domain/progressionText";
import { usePlaybackState } from "../hooks/usePlaybackState";
import { usePlayingSourceKey, useSourcePlaying, useSourceStartedAt } from "../hooks/usePlaybackSource";
import type { AppCopy } from "../i18n";
import type { SavedProgressionBlock, SongIdea, VaultFolder } from "../domain/types";
import { isProgressionMidiExportEnabled } from "../midiExport/featureFlag";
import { buildVaultChordContextSnapshot } from "../features/bass-practice/domain";
import { ArrowDownWideNarrow, AudioLines, Check, ChevronRight, Copy, Download, Folder, FolderOpen, FolderPlus, ListFilter, MoreHorizontal, Music2, Pencil, Piano, SkipBack, Trash2, X } from "lucide-react";
import { loadPracticeOpens } from "./home/practiceOpens";
import { useTimelinePlayhead } from "./home/timelinePlayhead";
import { auditionSavedChord } from "./chordAudition";
import { groupChords, type ChordBandGroup } from "./vault/chordBand";
import { previewRequestOf } from "./vault/progressionPreviewRequest";
import { playbackKey, restartedFromChord, restartPlayingTimeline, type CommonBpmRestart } from "./vault/commonBpmRestart";
import { progressionSourceLabels } from "./vault/progressionFacts";
import { useVaultKeyboardSelection, type VaultScreenItem } from "./vault/useVaultKeyboardSelection";
import { loadOpenFolders, saveOpenFolders } from "./vault/folderOpenState";
import { loadFolderOrder, moveVaultFolder, orderedVaultFolders, saveFolderOrder } from "./vault/folderOrder";
import { useVaultLibraryFilters } from "./vault/useVaultLibraryFilters";
import { buildDeckExport, flushBeforeDeckExport, type DeckExportRow } from "./vault/deckExport";
import { openLastDeckExportFolder, writeDeckExport } from "./vault/deckExportService";
import {
  lengthBucketLabels,
  lengthBuckets,
  sourceKinds,
  vaultSortLabels,
  type VaultMatch,
  type VaultRow,
  type VaultSort,
} from "./vault/vaultLibrary";
import { chordRoles, KEY_BAND, keyCellCounts, keysInCell, selectedKeyCell, tagLabel } from "./vault/vaultShape";

type Entry = { row: VaultRow; match?: VaultMatch };

/** Above this many rows only the rows in view are drawn. */
const progressionVirtualizationThreshold = 50;
/** P23-10 V2: one row is 58px. P23-59-fix-3 §1c: the date headings are gone, so every item is a row. */
const ROW_HEIGHT = 74;
/** v5.1: the folder headings, the 未分類 heading and an empty folder's line are 40px. */
const FOLDER_HEIGHT = 40;
/** v5.1: the row shows the first four chord frames, then 「+n」. */
const ROW_CHORD_GROUPS = 4;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
/** P26 C12a: a left-button press moves 6px before it becomes a drag. */
const DRAG_START_DISTANCE = 6;
/** P26 C12a: within 32px of the list's top or bottom edge the list scrolls 12px per frame. */
const LIST_EDGE_SCROLL = 32;
const LIST_EDGE_SCROLL_STEP = 12;
/** P26 C12a: the pointer ghost keeps 8px inside the window (154px wide, ~34px tall). */
const GHOST_MARGIN_WIDTH = 176;
const GHOST_MARGIN_HEIGHT = 52;

export function VaultView({
  ideas, storedIdeas = ideas, openProgression, openCapture, openTextCapture, updateProgressionBlock, setToast, copy, showRomanNumerals, setShowRomanNumerals,
  openVoicingLoop, openChordDojo, openBassPractice, keyRequest, onKeyRequestDone, onAddSamples,
  folders = [], createFolder = () => ({ ok: false as const, reason: "readonly" as const }), renameFolder = () => ({ ok: false as const, reason: "readonly" as const }),
  deleteFolder = () => false, moveProgressionToFolder = () => false, placeProgression = () => false, chosenRowRef,
  requestDeleteProgression, folderRequest,
}: {
  ideas: SongIdea[];
  storedIdeas?: SongIdea[];
  openProgression?: (ideaId: string, blockId: string) => void;
  openCapture: () => void;
  openTextCapture?: () => void;
  /** P24-03: the empty-Vault guide's sample button. */
  onAddSamples?: () => void;
  updateIdea: (id: string, changes: Partial<SongIdea>) => boolean | "pending";
  updateProgressionBlock: (ideaId: string, blockId: string, changes: Partial<SavedProgressionBlock>) => boolean | "pending";
  /** P26 C5 R18: the one-level folders and their mutations. */
  folders?: VaultFolder[];
  createFolder?: (name: string) => { ok: true; id: string } | { ok: false; reason: "empty" | "duplicate" | "readonly" };
  renameFolder?: (id: string, name: string) => { ok: true } | { ok: false; reason: "empty" | "duplicate" | "missing" | "readonly" };
  deleteFolder?: (id: string) => boolean | "pending";
  moveProgressionToFolder?: (ideaId: string, blockId: string, folderId: string | undefined) => boolean | "pending";
  /** P26 C8: 自分で並べた順 — put a progression just before / after another one. */
  placeProgression?: (ideaId: string, blockId: string, anchor: { ideaId: string; blockId: string }, edge: "before" | "after") => boolean | "pending";
  /** V401-01: 進行を削除 — the app's stop-then-undo flow, the same one the progression page uses. */
  requestDeleteProgression?: (idea: SongIdea, block: SavedProgressionBlock) => void;
  /** V433 U20: 「開く」 after a text batch save opens the folder it went to (undefined = 未分類). */
  folderRequest?: { readonly id: string };
  setToast: (toast: string) => void;
  copy: AppCopy;
  showRomanNumerals: boolean;
  /** v5.1: the list's コード／度数 switch writes the same display setting as Settings. */
  setShowRomanNumerals?: (value: boolean) => void;
  /** V8: 「Voicing Loop で弾く」. */
  openVoicingLoop?: (reference: { ideaId: string; blockId: string }) => void;
  /** V8: 「Chord Dojo で覚える」. */
  openChordDojo?: (reference: { ideaId: string; blockId: string }) => void;
  /** P23-58 B3: 「Bass Practice でベースを弾く」. */
  openBassPractice?: (reference: { ideaId: string; blockId: string }) => void;
  /** V12: open with the key filter on this key band cell (`major:0` …). */
  keyRequest?: string;
  onKeyRequestDone?: () => void;
  /** P26 C9e: the chosen row's id, kept by the app while the Vault is not shown; coming back chooses it again. */
  chosenRowRef?: MutableRefObject<string | undefined>;
}) {
  const { sound: previewSound } = usePreviewSound();
  // V431s D: the one BPM this screen's ▶ plays at — the header's common BPM. The row's 「◯ BPM」 stays the
  // song's own BPM (only the picture and the sound follow this value; see `requestOf` and the rows below).
  const { bpm: commonBpm } = useGlobalBpm();
  const progressionIndex = useMemo(() => buildProgressionIndex(ideas), [ideas]);
  const library = useVaultLibraryFilters(ideas, progressionIndex);
  const { query, setQuery } = library;
  // v5.1: すべて・お気に入り・最近使った. お気に入り is the library's own favourite filter; 最近使った keeps the
  // progressions opened in a practice (this PC's practice log), in the library's order.
  const [recentOnly, setRecentOnly] = useState(false);
  const recentIds = useMemo(() => new Set(loadPracticeOpens().map((open) => `${open.ideaId}:${open.blockId}`)), []);
  const isRecent = useCallback((entry: Entry) => recentIds.has(`${entry.row.idea.id}:${entry.row.block.id}`), [recentIds]);
  const visible = useMemo(() => recentOnly ? library.visible.filter(isRecent) : library.visible, [isRecent, library.visible, recentOnly]);
  const recentCount = useMemo(() => library.rows.filter((row) => recentIds.has(`${row.idea.id}:${row.block.id}`)).length, [library.rows, recentIds]);
  const tab: "all" | "favorites" | "recent" = recentOnly ? "recent" : library.filters.favorite ? "favorites" : "all";
  const chooseTab = (next: "all" | "favorites" | "recent") => {
    setRecentOnly(next === "recent");
    library.setFavorite(next === "favorites");
  };
  const [autoPlay, setAutoPlay] = useState(false);

  // P26 R13: leaving the Vault fades its own preview out (100ms) instead of leaving it sounding.
  useEffect(() => () => { playbackController.stop(0.1); }, []);

  // V12: the Home's 「ほか n 件を Vault で見る」 opens the Vault on one key.
  const { rows: allRows, setKeys } = library;
  useEffect(() => {
    if (!keyRequest) return;
    setKeys(keysInCell(keyRequest, new Set(allRows.flatMap((row) => (row.key ? [row.key] : [])))));
    onKeyRequestDone?.();
  }, [allRows, keyRequest, onKeyRequestDone, setKeys]);

  /**
   * V431s D: while a Vault progression plays, a common-BPM change restarts it from the chord it is sounding,
   * at the new BPM, on the same source (the editor does the same). The restart is recorded with its own
   * `startedAt`, so only that playback's line and roll count from its chord head.
   *
   * A layout effect: the new BPM has already rendered the rows, and the restart must begin in this commit so
   * the line never counts the old playback at the new speed.
   */
  const [bpmRestart, setBpmRestart] = useState<CommonBpmRestart>();
  const previousCommonBpm = useRef(commonBpm);
  useLayoutEffect(() => {
    const previous = previousCommonBpm.current;
    previousCommonBpm.current = commonBpm;
    if (previous === commonBpm) return;
    const playing = playbackController.getState();
    const source = playing.source;
    if (source === undefined || source.kind !== "vault") return;
    const key = playbackKey(source);
    const row = allRows.find((candidate) => playbackKey(sourceOf(candidate)) === key);
    if (!row) return;
    const fromChord = bpmRestart !== undefined && bpmRestart.key === key && bpmRestart.startedAt === playing.startedAt
      ? bpmRestart.fromChord
      : 0;
    restartPlayingTimeline(row.block, commonBpm, previewSound, fromChord, setBpmRestart, (error) => {
      setToast(error instanceof Error ? error.message : copy.toast.chordPreviewFailed);
    });
  }, [allRows, bpmRestart, commonBpm, copy.toast.chordPreviewFailed, previewSound, setToast]);

  const togglePlayback = useCallback(async ({ row }: Entry) => {
    try {
      await playbackController.toggle(sourceOf(row), requestOf(row, previewSound, commonBpm));
    } catch (error) {
      setToast(error instanceof Error ? error.message : copy.toast.chordPreviewFailed);
    }
  }, [commonBpm, copy.toast.chordPreviewFailed, previewSound, setToast]);

  const openEntry = useCallback(({ row }: Entry) => {
    openProgression?.(row.idea.id, row.block.id);
  }, [openProgression]);

  const togglePin = useCallback(({ row }: Entry) => {
    const block = storedIdeas.find((idea) => idea.id === row.idea.id)
      ?.progressionBlocks?.find((candidate) => candidate.id === row.block.id);
    if (!block) return;
    updateProgressionBlock(row.idea.id, block.id, { pinned: !block.pinned });
  }, [storedIdeas, updateProgressionBlock]);

  const copyProgression = useCallback(async ({ row }: Entry): Promise<boolean> => {
    if (!navigator.clipboard?.writeText) {
      setToast(copy.library.copyFailed);
      return false;
    }
    try {
      await navigator.clipboard.writeText(formatProgressionText(row.block.chords));
      setToast(copy.library.copiedProgression);
      return true;
    } catch {
      setToast(copy.library.copyFailed);
      return false;
    }
  }, [copy.library.copiedProgression, copy.library.copyFailed, setToast]);

  const filtered = library.activeCount > 0 || query.trim() !== "" || recentOnly;
  const [openFolders, setOpenFolders] = useState<ReadonlySet<string>>(loadOpenFolders);
  const [folderOrder, setFolderOrder] = useState(loadFolderOrder);
  const movedFolderFocus = useRef<string>();

  // V433 U20: a batch save's 「開く」 opens the folder it went to (the row set is then on screen).
  useEffect(() => {
    if (folderRequest === undefined) return;
    if (!folders.some((folder) => folder.id === folderRequest.id)) return;
    setOpenFolders((current) => current.has(folderRequest.id) ? current : new Set([...current, folderRequest.id]));
  }, [folderRequest, folders]);
  const [renamingFolderId, setRenamingFolderId] = useState<string>();
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [folderDraft, setFolderDraft] = useState("");
  const [folderError, setFolderError] = useState<string>();
  const [draggingEntry, setDraggingEntry] = useState<Entry>();
  const [dropTarget, setDropTarget] = useState<string | "unclassified">();
  // P26 C8: in 自分で並べた順 without a filter, a row dragged within its folder (or 未分類) is placed between rows.
  const [orderDrop, setOrderDrop] = useState<{ rowId: string; edge: "before" | "after" }>();
  const reorderable = library.sort === "manual" && !filtered;
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; items: readonly ContextMenuItem[]; anchor?: HTMLButtonElement }>();
  const [deleteTarget, setDeleteTarget] = useState<VaultFolder>();
  /** V401-01-fix-1: a progression is deleted only after the same kind of confirmation a folder gets. */
  const [deleteProgressionTarget, setDeleteProgressionTarget] = useState<Entry>();
  const knownFolderIds = useMemo(() => new Set(folders.map((folder) => folder.id)), [folders]);
  const byFolder = useMemo(() => {
    const map = new Map<string | undefined, Entry[]>();
    for (const entry of visible) {
      const folderId = entry.row.folderId && knownFolderIds.has(entry.row.folderId) ? entry.row.folderId : undefined;
      map.set(folderId, [...(map.get(folderId) ?? []), entry]);
    }
    return map;
  }, [visible, knownFolderIds]);
  const sortedFolders = useMemo(() => orderedVaultFolders(folders, folderOrder), [folders, folderOrder]);
  // V433 U18: 「書き出す」 writes what the screen shows — filters and search included, and the rows of closed
  // folders too — into a new folder the person picks. The JSON's chord times are the MIDI file's own model.
  const notify = useOptionalNotify();
  const showDeckToast = useCallback((message: string, tone: NotificationTone = "info", action?: { label: string; onClick: () => void }) => {
    if (notify) notify({ message, tone, ...(action ? { action } : {}) });
    else setToast(message);
  }, [notify, setToast]);
  const [exporting, setExporting] = useState(false);
  const exportRunning = useRef(false);
  const exportProgressions = useCallback(async (rows: readonly DeckExportRow[]) => {
    if (exportRunning.current) return;
    if (rows.length === 0) {
      showDeckToast("書き出す進行がありません");
      return;
    }
    exportRunning.current = true;
    setExporting(true);
    try {
      // V433 U18 §2-1: the same flush as the Deck's own export; a change the flush could not save stops here.
      const flushed = await flushBeforeDeckExport({
        flush: () => defaultVaultStore.getState().flush(),
        getState: () => defaultVaultStore.getState(),
      });
      if (!flushed.ok) {
        showDeckToast(flushed.message, "error");
        return;
      }
      const plan = buildDeckExport({ rows, folders });
      const written = await writeDeckExport(plan);
      if (written.status === "cancelled") return;
      const skipped = plan.midiSkipped > 0 ? `（MIDI にできなかった物 ${plan.midiSkipped} 件は JSON だけ）` : "";
      showDeckToast(`${plan.total} 件を書き出しました${skipped}`, "success", {
        label: "開く",
        onClick: () => {
          void openLastDeckExportFolder()
            .catch(() => showDeckToast("書き出したフォルダを開けませんでした", "error"));
        },
      });
    } catch (error) {
      // V433 U18 §2-5: a folder left half written stays where it is; the toast says where it stopped.
      showDeckToast(`書き出しが途中で止まりました（${error instanceof Error ? error.message : String(error)}）`, "error");
    } finally {
      exportRunning.current = false;
      setExporting(false);
    }
  }, [folders, showDeckToast]);
  const exportVisibleProgressions = useCallback(() => {
    void exportProgressions(visible.map((entry) => entry.row));
  }, [exportProgressions, visible]);
  const exportFolderProgressions = (folder: VaultFolder) => {
    void exportProgressions((byFolder.get(folder.id) ?? []).map((entry) => entry.row));
  };
  const { items, groupedItems } = useMemo(() => {
    const nextItems: VaultListItem[] = [];
    const nextGroupedItems: VaultListItem[] = [];
    const push = (item: VaultListItem, open = true) => {
      nextGroupedItems.push(item);
      if (open) nextItems.push(item);
    };
    const indexOf = new Map(visible.map((entry, index) => [entry.row.id, index]));
    const pushRow = (entry: Entry, folderId?: string, open = true) => {
      push({ kind: "row", entry, index: indexOf.get(entry.row.id) ?? 0, ...(folderId ? { folderId } : {}), height: ROW_HEIGHT }, open);
    };
    for (const folder of sortedFolders) {
      const children = byFolder.get(folder.id) ?? [];
      if (filtered && children.length === 0) continue;
      const open = filtered || openFolders.has(folder.id);
      push({ kind: "folder", folder, open, count: children.length, height: FOLDER_HEIGHT });
      if (children.length === 0) push({ kind: "empty-folder", folder, height: FOLDER_HEIGHT }, open);
      for (const entry of children) pushRow(entry, folder.id, open);
    }
    const unclassified = byFolder.get(undefined) ?? [];
    if (unclassified.length > 0 || (!filtered && library.total > 0) || draggingEntry !== undefined) {
      push({ kind: "unclassified", count: unclassified.length, height: FOLDER_HEIGHT });
      for (const entry of unclassified) pushRow(entry);
    }
    return { items: nextItems, groupedItems: nextGroupedItems };
  }, [byFolder, draggingEntry, filtered, library.total, openFolders, sortedFolders, visible]);

  // P26 C12m: for a virtual list, the zone's real height replaces the old fixed 560px.
  const listZoneRef = useRef<HTMLDivElement>(null);
  const [listViewportHeight, setListViewportHeight] = useState(560);
  // Base the rendering mode on the uncollapsed list, so expanding a folder cannot switch renderers and remount rows.
  const virtualized = groupedItems.length > progressionVirtualizationThreshold;
  useLayoutEffect(() => {
    const element = listZoneRef.current;
    if (!element || typeof ResizeObserver === "undefined") return undefined;
    const update = () => { if (element.clientHeight > 0) setListViewportHeight(element.clientHeight); };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [virtualized]);

  // V433 U26: ↑↓ walk the rows as drawn (folder order, their headers, open ones' rows, then 未分類), not
  // `visible`'s sort order. The folder headers take the selection too; 未分類 and an open folder's empty
  // message stay skipped.
  const screenItems = useMemo(() => items.flatMap((item): VaultScreenItem[] => {
    if (item.kind === "folder") return [{ kind: "folder", id: item.folder.id, open: item.open }];
    if (item.kind === "row") return [{ kind: "row", index: item.index, ...(item.folderId === undefined ? {} : { folderId: item.folderId }) }];
    return [];
  }), [items]);
  const screenOrder = useMemo(() => screenItems.flatMap((item) => item.kind === "row" ? [item.index] : []), [screenItems]);
  const { selectedIndex, selectedFolder, setSelectedIndex, setSelectedFolder, searchRef } = useVaultKeyboardSelection({
    visible,
    screenItems,
    enabled: true,
    onPlay: (entry) => void togglePlayback(entry),
    onOpen: openEntry,
    onCopy: (entry) => void copyProgression(entry),
    onPin: togglePin,
    onMove: reorderable ? (entry, direction) => moveByOne(entry, direction) : undefined,
    onFolderToggle: (id) => toggleFolder(id),
    onFolderMenu: (id) => openFolderMenuFromKeyboard(id),
    initialIndex: () => Math.max(0, visible.findIndex((entry) => entry.row.id === chosenRowRef?.current)),
  });
  // P26 C12m: with the zone as the scroller, the keyboard's chosen row is brought into the frame.
  useEffect(() => {
    const zone = listZoneRef.current;
    if (!zone || zone.querySelector("[data-virtualized]")) return;
    const row = zone.querySelector<HTMLElement>('.lv-vault-row[data-selected="true"]');
    if (!row || row.closest("[inert]")) return;
    const frame = zone.getBoundingClientRect();
    const box = row.getBoundingClientRect();
    if (box.top < frame.top) zone.scrollTop -= frame.top - box.top;
    else if (box.bottom > frame.bottom) zone.scrollTop += box.bottom - frame.bottom;
  }, [selectedIndex]);
  const selected = visible[selectedIndex];
  useEffect(() => { if (chosenRowRef && selected) chosenRowRef.current = selected.row.id; }, [chosenRowRef, selected]);
  // V432-2 U17: when the chosen row leaves the screen (its folder closed), the next shown row below takes it, else the
  // one above, else none. A choice that was never on screen (kept from before, P26 C9e) stays as it is.
  const lastScreen = useRef<{ ids: string[]; chosen?: string }>({ ids: [] });
  useLayoutEffect(() => {
    const ids = screenOrder.map((index) => visible[index]!.row.id);
    const { ids: before, chosen } = lastScreen.current;
    const current = visible[selectedIndex]?.row.id;
    lastScreen.current = { ids, chosen: current };
    // V433 U26: a chosen folder header is the selection; a row hidden by its folder's closing does not take it over.
    if (selectedFolder !== undefined) return;
    if (current === undefined || ids.includes(current) || chosen === undefined || !before.includes(chosen)) return;
    const at = before.indexOf(chosen);
    const next = before.slice(at + 1).find((id) => ids.includes(id)) ?? before.slice(0, at).reverse().find((id) => ids.includes(id));
    setSelectedIndex(next === undefined ? -1 : visible.findIndex((entry) => entry.row.id === next));
  }, [screenOrder, selectedFolder, selectedIndex, setSelectedIndex, visible]);
  // P26 C8: a reorder re-sorts `visible`; the chosen progression stays chosen.
  const followRow = useRef<string>();
  useLayoutEffect(() => {
    const id = followRow.current;
    if (!id) return;
    followRow.current = undefined;
    const index = visible.findIndex((entry) => entry.row.id === id);
    if (index >= 0) setSelectedIndex(index);
  }, [setSelectedIndex, visible]);
  const keepSelection = () => { followRow.current = visible[selectedIndex]?.row.id; };
  const previousSelection = useRef<{ id: string; entry: Entry }>();
  const [heldEntry, setHeldEntry] = useState<Entry>();
  useEffect(() => {
    const previous = previousSelection.current;
    if (!selected) {
      if (!previous) return undefined;
      setHeldEntry(previous.entry);
      const timer = setTimeout(() => setHeldEntry(undefined), 120);
      return () => clearTimeout(timer);
    }
    const removed = previous && previous.id !== selected.row.id && !visible.some((entry) => entry.row.id === previous.id);
    previousSelection.current = { id: selected.row.id, entry: selected };
    if (!removed) { setHeldEntry(undefined); return undefined; }
    // P26 C4 R15: when the filter removes the chosen row, its contents stay readable for 120ms while the next row takes over.
    setHeldEntry(previous.entry);
    const timer = setTimeout(() => setHeldEntry(undefined), 120);
    return () => clearTimeout(timer);
  }, [selected?.row.id, visible]);
  const previewEntry = heldEntry ?? selected;

  // V6: while 「選ぶと鳴らす」 is on, choosing a row (click or ↑↓) plays it. Switching on does not play:
  // the row chosen at that moment counts as already heard, so only a new selection sounds.
  const selectedId = selected?.row.id;
  const autoPlayTarget = useRef({ selected, previewSound });
  autoPlayTarget.current = { selected, previewSound };
  const lastAutoPlayed = useRef<string>();
  const autoPlayWasOn = useRef(false);
  useEffect(() => {
    if (!autoPlay) {
      autoPlayWasOn.current = false;
      lastAutoPlayed.current = undefined;
      return;
    }
    if (!autoPlayWasOn.current) {
      autoPlayWasOn.current = true;
      lastAutoPlayed.current = selectedId;
      return;
    }
    const { selected: target, previewSound: sound } = autoPlayTarget.current;
    if (!target || lastAutoPlayed.current === selectedId) return;
    lastAutoPlayed.current = selectedId;
    void playbackController.play(sourceOf(target.row), requestOf(target.row, sound, commonBpm))
      .catch((error: unknown) => setToast(error instanceof Error ? error.message : copy.toast.chordPreviewFailed));
  }, [autoPlay, commonBpm, copy.toast.chordPreviewFailed, selectedId, setToast]);

  const clearAll = () => {
    library.clearFilters();
    setRecentOnly(false);
    setQuery("");
  };
  useEffect(() => { saveOpenFolders(openFolders); }, [openFolders]);
  // V401-01-fix-1: entering the Vault only brings a chosen row that is already on screen into view. A folder the
  // player closed stays closed (its saved state is the only word on it); the right pane still shows the choice.
  const rootRef = useRef<HTMLDivElement>(null);
  const revealOnEntry = useRef(true);
  useEffect(() => {
    if (!revealOnEntry.current || !selected) return;
    revealOnEntry.current = false;
    rootRef.current?.querySelector('.lv-vault-row[data-selected="true"]')?.scrollIntoView?.({ block: "nearest" });
  }, [selected]);
  const currentFolderOf = (entry: Entry | undefined): string | undefined => {
    const id = entry?.row.folderId;
    return id && knownFolderIds.has(id) ? id : undefined;
  };
  const groupOf = (entry: Entry) => byFolder.get(currentFolderOf(entry)) ?? [];
  const placeEntry = (entry: Entry, anchor: Entry, edge: "before" | "after") => {
    keepSelection();
    placeProgression(entry.row.idea.id, entry.row.block.id, { ideaId: anchor.row.idea.id, blockId: anchor.row.block.id }, edge);
  };
  /** Alt+↑ / Alt+↓: one place up or down inside the row's folder (or 未分類). */
  const moveByOne = (entry: Entry, direction: -1 | 1) => {
    const group = groupOf(entry);
    const neighbour = group[group.findIndex((candidate) => candidate.row.id === entry.row.id) + direction];
    if (neighbour) placeEntry(entry, neighbour, direction < 0 ? "before" : "after");
  };
  /**
   * P26 C12a: the rows move by pointer, not HTML5 drag (Windows WebView2 stops in-page HTML5 drags while Tauri
   * listens for file drops). The logic below is the C8 HTML5 logic, driven by elementFromPoint instead.
   */
  const rowPointer = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    entry: Entry;
    started: boolean;
    element?: HTMLElement;
  }>();
  const dragPoint = useRef<{ x: number; y: number }>();
  const suppressRowClick = useRef(false);
  const [dragGhost, setDragGhost] = useState<{ x: number; y: number; name: string }>();
  /** V401-01: a whole-window grabbing pointer while a progression is on the move (removed on drop, Esc and unmount). */
  const setVaultDragging = (active: boolean) => {
    document.body.classList.toggle("lv-vault-dragging", active);
  };
  useEffect(() => () => { document.body.classList.remove("lv-vault-dragging"); }, []);
  const canDropInto = (entry: Entry | undefined, folderId: string | undefined) => Boolean(entry && currentFolderOf(entry) !== folderId);
  const canDrop = (folderId: string | undefined) => canDropInto(draggingEntry, folderId);
  const orderEdgeFor = (entry: Entry | undefined, target: Entry, box: { top: number; height: number }, clientY: number): "before" | "after" | undefined => {
    if (!reorderable || !entry || currentFolderOf(entry) !== currentFolderOf(target)) return undefined;
    const edge = clientY < box.top + box.height / 2 ? "before" : "after";
    const group = groupOf(target);
    const from = group.findIndex((candidate) => candidate.row.id === entry.row.id);
    const at = group.findIndex((candidate) => candidate.row.id === target.row.id) + (edge === "after" ? 1 : 0);
    return at === from || at === from + 1 ? undefined : edge;
  };
  /** Folder and 未分類 headers accept moves between groups. Row edges reorder within a group. */
  const dropTargetAt = (x: number, y: number, entry: Entry | undefined) => {
    const element = typeof document.elementFromPoint === "function" ? document.elementFromPoint(x, y) : null;
    if (!element) return {};
    let target: string | "unclassified" | undefined;
    const folderNode = element.closest<HTMLElement>("[data-drop-folder]");
    const rawFolder = folderNode?.dataset.dropFolder;
    const folderId = rawFolder === "unclassified" ? undefined : rawFolder;
    // Moving between folders is targeted at the header, not the rows inside its drawer.
    if (rawFolder && (rawFolder === "unclassified" || folderNode?.matches(".lv-folder-row, .lv-folder-header"))
      && canDropInto(entry, folderId)) target = rawFolder;
    let order: { rowId: string; edge: "before" | "after" } | undefined;
    const rowNode = element.closest<HTMLElement>(".lv-vault-row[data-row-id]");
    const rowId = rowNode?.dataset.rowId;
    const targetEntry = rowId ? visible.find((candidate) => candidate.row.id === rowId) : undefined;
    if (rowNode && targetEntry) {
      const edge = orderEdgeFor(entry, targetEntry, rowNode.getBoundingClientRect(), y);
      if (edge) order = { rowId: targetEntry.row.id, edge };
    }
    return { target, order };
  };
  const clearRowPointerDrag = () => {
    const current = rowPointer.current;
    rowPointer.current = undefined;
    if (current?.element?.hasPointerCapture?.(current.pointerId)) current.element.releasePointerCapture(current.pointerId);
    if (current?.started) {
      // The click that follows the release must not open the row; it is dropped once.
      suppressRowClick.current = true;
      window.setTimeout(() => { suppressRowClick.current = false; }, 0);
    }
    setVaultDragging(false);
    setDraggingEntry(undefined);
    setDropTarget(undefined);
    setOrderDrop(undefined);
    setDragGhost(undefined);
    dragPoint.current = undefined;
  };
  const beginRowPointerDrag = (entry: Entry) => (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    // A press on a button (play, pin, edit, date), a text field or a link keeps its own action.
    if ((event.target as Element | null)?.closest("button, input, textarea, select, a")) return;
    rowPointer.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, entry, started: false, element: event.currentTarget };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };
  const moveRowPointerDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const current = rowPointer.current;
    if (!current || current.pointerId !== event.pointerId) return;
    if (!current.started) {
      if (Math.hypot(event.clientX - current.startX, event.clientY - current.startY) < DRAG_START_DISTANCE) return;
      current.started = true;
      suppressRowClick.current = true;
      window.getSelection()?.removeAllRanges();
      setVaultDragging(true);
      setDraggingEntry(current.entry);
    }
    dragPoint.current = { x: event.clientX, y: event.clientY };
    setDragGhost({ x: event.clientX, y: event.clientY, name: current.entry.row.name });
    const { target, order } = dropTargetAt(event.clientX, event.clientY, current.entry);
    setDropTarget(target);
    setOrderDrop(order);
  };
  const finishRowPointerDrag = (commit: boolean) => (event: ReactPointerEvent<HTMLDivElement>) => {
    const current = rowPointer.current;
    if (!current || current.pointerId !== event.pointerId) return;
    rowPointer.current = undefined;
    if (current.element?.hasPointerCapture?.(event.pointerId)) current.element.releasePointerCapture(event.pointerId);
    // Under 6px it was a press, not a drag: the row's own click still runs.
    if (!current.started) return;
    const inside = event.clientX >= 0 && event.clientY >= 0 && event.clientX <= window.innerWidth && event.clientY <= window.innerHeight;
    if (commit && inside) {
      const { target, order } = dropTargetAt(event.clientX, event.clientY, current.entry);
      if (order) {
        const anchor = visible.find((candidate) => candidate.row.id === order.rowId);
        if (anchor) placeEntry(current.entry, anchor, order.edge);
      } else if (target && currentFolderOf(current.entry) !== (target === "unclassified" ? undefined : target)) {
        keepSelection();
        moveProgressionToFolder(current.entry.row.idea.id, current.entry.row.block.id, target === "unclassified" ? undefined : target);
      }
    }
    setVaultDragging(false);
    setDraggingEntry(undefined);
    setDropTarget(undefined);
    setOrderDrop(undefined);
    setDragGhost(undefined);
    dragPoint.current = undefined;
    window.setTimeout(() => { suppressRowClick.current = false; }, 0);
  };
  useEffect(() => {
    if (!draggingEntry) return undefined;
    const cancel = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229 || event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      clearRowPointerDrag();
    };
    document.addEventListener("keydown", cancel, true);
    return () => document.removeEventListener("keydown", cancel, true);
  }, [draggingEntry]);
  useEffect(() => {
    if (!draggingEntry) return undefined;
    let frame = 0;
    const scrollEdge = () => {
      const point = dragPoint.current;
      const zone = rootRef.current?.querySelector<HTMLElement>(".lv-vault-list-zone");
      // P26 C12m: with the virtual list the inner list scrolls inside the zone.
      const inner = zone?.querySelector<HTMLElement>(".lv-vault-list[data-virtualized]");
      const main = rootRef.current?.closest<HTMLElement>("#main-content");
      const scroller = inner && inner.scrollHeight > inner.clientHeight + 1
        ? inner
        : zone && zone.scrollHeight > zone.clientHeight + 1
          ? zone
          : main && main.scrollHeight > main.clientHeight + 1
            ? main
            : document.scrollingElement instanceof HTMLElement ? document.scrollingElement : undefined;
      if (point && scroller) {
        const box = scroller.getBoundingClientRect();
        if (point.y >= box.top && point.y <= box.top + LIST_EDGE_SCROLL) scroller.scrollTop -= LIST_EDGE_SCROLL_STEP;
        else if (point.y >= box.bottom - LIST_EDGE_SCROLL && point.y <= box.bottom) scroller.scrollTop += LIST_EDGE_SCROLL_STEP;
      }
      frame = window.requestAnimationFrame(scrollEdge);
    };
    frame = window.requestAnimationFrame(scrollEdge);
    return () => window.cancelAnimationFrame(frame);
  }, [draggingEntry]);
  const toggleFolder = (id: string) => {
    const closing = openFolders.has(id);
    setOpenFolders((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
    // V433 U26: closing a folder whose progression is chosen leaves the folder's header chosen (U17 took the
    // row just below instead).
    if (closing && currentFolderOf(selected) === id) setSelectedFolder(id);
  };
  const allFolderIds = folders.map((folder) => folder.id);
  const openAllFolders = () => setOpenFolders(new Set(allFolderIds));
  const closeAllFolders = () => setOpenFolders(new Set());
  const folderCreate = () => {
    const result = createFolder(folderDraft);
    if (result.ok) { setCreatingFolder(false); setFolderDraft(""); setFolderError(undefined); setOpenFolders((current) => new Set([...current, result.id])); return; }
    setFolderError(result.reason === "duplicate" ? "同じ名前のフォルダがあります" : result.reason === "empty" ? "フォルダ名を入れてください" : "フォルダを作れませんでした");
  };
  const folderRename = (folder: VaultFolder, name: string) => {
    if (name.trim() === folder.name) { setRenamingFolderId(undefined); return; }
    const result = renameFolder(folder.id, name);
    if (result.ok) { setRenamingFolderId(undefined); return; }
    setToast(result.reason === "duplicate" ? "同じ名前のフォルダがあります" : result.reason === "empty" ? "フォルダ名を入れてください" : "フォルダ名を変えられませんでした");
  };
  const confirmDeleteFolder = (folder: VaultFolder) => {
    const result = deleteFolder(folder.id);
    if (result === false) setToast("フォルダを削除できませんでした");
    else setOpenFolders((current) => { const next = new Set(current); next.delete(folder.id); return next; });
    setDeleteTarget(undefined);
  };
  const openMenuAtButton = (event: MouseEvent<HTMLButtonElement>, items: readonly ContextMenuItem[]) => {
    event.stopPropagation();
    const anchor = event.currentTarget;
    const rect = anchor.getBoundingClientRect();
    setContextMenu({ x: Math.max(8, rect.right - 224), y: rect.bottom + 4, items, anchor });
  };
  const rowMenuItems = (entry: Entry) => {
    const current = currentFolderOf(entry);
    const menu: ContextMenuItem[] = [
      { label: "進行を開く（編集）", hint: "Enter", onSelect: () => openEntry(entry) },
      { separator: true },
      ...sortedFolders.map((folder) => ({ label: `「${folder.name}」へ移動`, hint: current === folder.id ? "現在地" : undefined, disabled: current === folder.id, onSelect: () => { keepSelection(); moveProgressionToFolder(entry.row.idea.id, entry.row.block.id, folder.id); } })),
    ];
    if (current !== undefined) {
      menu.push({ separator: true }, { label: "フォルダから外す（未分類へ）", onSelect: () => { keepSelection(); moveProgressionToFolder(entry.row.idea.id, entry.row.block.id, undefined); } });
    }
    if (requestDeleteProgression) {
      menu.push({ separator: true }, { label: "進行を削除", danger: true, onSelect: () => setDeleteProgressionTarget(entry) });
    }
    return menu;
  };
  const rowMenu = (entry: Entry) => (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    setContextMenu({ x: event.clientX, y: event.clientY, items: rowMenuItems(entry) });
  };
  const moveFolder = (id: string, direction: -1 | 1) => {
    if (filtered) return;
    const next = moveVaultFolder(sortedFolders, id, direction);
    if (!next) return;
    movedFolderFocus.current = id;
    setSelectedFolder(id);
    setFolderOrder(next);
    if (!saveFolderOrder(next)) showDeckToast("フォルダの順番はこの画面を閉じるまで保持されます。", "warning");
  };
  const folderMenuAnchor = useCallback((id: string) => rootRef.current?.querySelector<HTMLButtonElement>(
    `.lv-folder-header[data-drop-folder="${CSS.escape(id)}"] [data-testid="vault-folder-menu"]`,
  ) ?? undefined, []);
  useEffect(() => {
    const id = movedFolderFocus.current;
    if (!id) return undefined;
    let frame: number;
    let retries = 5;
    const restore = () => {
      const anchor = folderMenuAnchor(id);
      if (!anchor && retries-- > 0) { frame = requestAnimationFrame(restore); return; }
      movedFolderFocus.current = undefined;
      (anchor ?? searchRef.current)?.focus({ preventScroll: true });
      anchor?.scrollIntoView({ block: "nearest" });
    };
    frame = requestAnimationFrame(restore);
    return () => cancelAnimationFrame(frame);
  }, [folderMenuAnchor, folderOrder, searchRef]);
  const folderMenuItems = (folder: VaultFolder, open: boolean): ContextMenuItem[] => [
    { label: open ? "フォルダを閉じる" : "フォルダを開く", hint: "クリック", onSelect: () => toggleFolder(folder.id) },
    { label: "名前を変更", onSelect: () => setRenamingFolderId(folder.id) },
    { separator: true },
    // V433 U18 §1: only what is shown of this folder (a filter narrowed it), never the whole folder.
    { label: "このフォルダを書き出す", onSelect: () => exportFolderProgressions(folder) },
    { label: "上に移動", disabled: filtered || !moveVaultFolder(sortedFolders, folder.id, -1), onSelect: () => moveFolder(folder.id, -1) },
    { label: "下に移動", disabled: filtered || !moveVaultFolder(sortedFolders, folder.id, 1), onSelect: () => moveFolder(folder.id, 1) },
    { label: "フォルダを削除", hint: "中身は未分類へ", danger: true, onSelect: () => setDeleteTarget(folder) },
  ];
  const folderMenu = (folder: VaultFolder, open: boolean) => (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    setContextMenu({ x: event.clientX, y: event.clientY, items: folderMenuItems(folder, open), anchor: folderMenuAnchor(folder.id) });
  };
  // V433 U26: Shift+F10 / the menu key on a folder header opens the same window at the header's corner.
  const openFolderMenuFromKeyboard = (id: string) => {
    const folder = folders.find((entry) => entry.id === id);
    if (!folder) return;
    const anchor = folderMenuAnchor(id);
    const box = anchor?.getBoundingClientRect();
    setContextMenu({ x: (box?.left ?? 120) + 16, y: (box?.top ?? 120) + 16, items: folderMenuItems(folder, filtered || openFolders.has(id)), anchor });
  };
  useLayoutEffect(() => {
    if (!contextMenu?.anchor) return;
    const menu = rootRef.current?.querySelector<HTMLElement>('[data-testid="vault-context-menu"]');
    if (!menu) return;
    const box = menu.getBoundingClientRect();
    menu.style.left = `${Math.max(8, Math.min(contextMenu.x, window.innerWidth - box.width - 10))}px`;
    menu.style.top = `${Math.max(8, Math.min(contextMenu.y, window.innerHeight - box.height - 10))}px`;
    menu.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true });
  }, [contextMenu]);
  const closeContextMenu = () => {
    contextMenu?.anchor?.focus({ preventScroll: true });
    setContextMenu(undefined);
  };
  const emptyMenu = (event: MouseEvent) => {
    if (event.target !== event.currentTarget) return;
    event.preventDefault();
    setContextMenu({
      x: event.clientX,
      y: event.clientY,
      items: [
        { label: "新しいフォルダ", onSelect: () => setCreatingFolder(true) },
        { label: "すべて開く", onSelect: openAllFolders },
        { label: "すべて閉じる", onSelect: closeAllFolders },
      ],
    });
  };
  const keyCounts = useMemo(() => keyCellCounts(library.counts.keys), [library.counts.keys]);
  const keyCell = selectedKeyCell(library.filters.keys);
  const chooseKeyCell = (cell: string) => setKeys(cell === keyCell ? [] : keysInCell(cell, library.counts.keys.keys()));
  const renderVaultItem = (item: VaultListItem) => {
    if (item.kind === "folder") {
      return (
        <FolderRow
          folder={item.folder}
          open={item.open}
          count={item.count}
          selected={selectedFolder === item.folder.id}
          renaming={renamingFolderId === item.folder.id}
          dropState={dropTarget === item.folder.id ? "over" : undefined}
          onToggle={() => toggleFolder(item.folder.id)}
          onSelect={() => setSelectedFolder(item.folder.id)}
          onRename={(name) => folderRename(item.folder, name)}
          onCancelRename={() => setRenamingFolderId(undefined)}
          onContextMenu={folderMenu(item.folder, item.open)}
          onOpenMenu={(event) => openMenuAtButton(event, folderMenuItems(item.folder, item.open))}
        />
      );
    }
    if (item.kind === "empty-folder") {
      return (
        <div
          className="lv-vault-folder-child"
          data-drop-folder={item.folder.id}
        >
          <EmptyFolderRow folder={item.folder} />
        </div>
      );
    }
    if (item.kind === "unclassified") {
      return (
        <UnclassifiedHeader
          count={item.count}
          dropState={draggingEntry && canDrop(undefined) ? (dropTarget === "unclassified" ? "over" : "hint") : undefined}
          onContextMenu={emptyMenu}
        />
      );
    }
    const row = (
      <ProgressionRow
        entry={item.entry}
        selected={item.index === selectedIndex && selectedFolder === undefined}
        bpm={commonBpm}
        restart={bpmRestart}
        dragging={draggingEntry?.row.id === item.entry.row.id}
        dropEdge={orderDrop?.rowId === item.entry.row.id ? orderDrop.edge : undefined}
        showDegrees={showRomanNumerals}
        copy={copy}
        suppressClick={suppressRowClick}
        onSelect={() => setSelectedIndex(item.index)}
        onOpen={() => openEntry(item.entry)}
        folderChosen={selectedFolder !== undefined}
        onPin={() => togglePin(item.entry)}
        onPreviewError={(error) => setToast(error instanceof Error ? error.message : copy.toast.chordPreviewFailed)}
        onPointerDown={beginRowPointerDrag(item.entry)}
        onPointerMove={moveRowPointerDrag}
        onPointerUp={finishRowPointerDrag(true)}
        onPointerCancel={finishRowPointerDrag(false)}
        onLostPointerCapture={clearRowPointerDrag}
        onContextMenu={rowMenu(item.entry)}
        onOpenMenu={(event) => openMenuAtButton(event, rowMenuItems(item.entry))}
      />
    );
    if (item.folderId === undefined) return row;
    return (
      <div
        className="lv-vault-folder-child"
        data-drop-folder={item.folderId}
      >
        {row}
      </div>
    );
  };
  const previewFolder = previewEntry?.row.folderId ? folders.find((folder) => folder.id === previewEntry.row.folderId) : undefined;


  const conditionChips = [
    ...(keyCell ? [{ id: "key", label: keyCellLabel(keyCell), clear: () => setKeys([]) }] : []),
    ...library.filters.sources.map((source) => ({ id: `source:${source}`, label: progressionSourceLabels[source], clear: () => library.toggle("sources", source) })),
    ...library.filters.lengths.map((length) => ({ id: `length:${length}`, label: lengthBucketLabels[length], clear: () => library.toggle("lengths", length) })),
    ...library.filters.tags.map((tag) => ({ id: `tag:${tag}`, label: `#${tagLabel(tag)}`, clear: () => library.toggle("tags", tag) })),
  ];
  const narrowFilters = conditionChips.length;

  return (
    <div ref={rootRef} className="lv-vault lv-pm-deck lv-pm-screen">
      <div className="lv-vault-layout lv-pm" data-preview={previewEntry ? "true" : undefined}>
        <div className="lv-vault-main lv-pm-library">
          <div className="lv-vault-toolbar lv-pm-tools">
            <label className="lv-vault-search lv-pm-search" htmlFor="vault-search">
              <span className="sr-only">進行を検索</span>
              <SearchIcon size={16} className="lv-vault-search-icon" />
              <input
                id="vault-search"
                name="vault-search"
                type="text"
                autoComplete="off"
                ref={searchRef}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229 || event.key !== "Escape") return;
                  setQuery("");
                  event.currentTarget.blur();
                }}
                placeholder="タイトル、コード、度数（2-5-1）で検索"
              />
              {/* P23-47-fix-4: the key that jumps to this box, while it is empty and not focused. */}
              <kbd className="lv-kbd lv-vault-search-key" aria-hidden="true">/</kbd>
            </label>
            {library.total ? (
              <Popover
                animateInline
                label="絞り込み"
                className="lv-pm-filter-panel"
                trigger={(props) => (
                  <button type="button" className="lv-pm-tool" data-testid="vault-filter-open" data-active={narrowFilters ? "" : undefined} {...props}>
                    <ListFilter aria-hidden="true" size={16} />絞り込み{narrowFilters ? <b className="lv-pm-tool-count">{narrowFilters}</b> : null}
                  </button>
                )}
              >
                <KeyBand counts={keyCounts} active={keyCell} onChoose={chooseKeyCell} onClear={() => setKeys([])} />
                <div className="lv-vault-facets lv-pm-facets" data-testid="vault-facets">
                  <FacetOptions
                    name="取り込み元"
                    values={sourceKinds.map((source) => ({ value: source, label: progressionSourceLabels[source], count: library.counts.sources.get(source) ?? 0 }))}
                    selected={library.filters.sources}
                    onToggle={(value) => library.toggle("sources", value as (typeof sourceKinds)[number])}
                  />
                  <FacetOptions
                    name="長さ"
                    values={lengthBuckets.map((bucket) => ({ value: bucket, label: lengthBucketLabels[bucket], count: library.counts.lengths.get(bucket) ?? 0 }))}
                    selected={library.filters.lengths}
                    onToggle={(value) => library.toggle("lengths", value as (typeof lengthBuckets)[number])}
                  />
                  <FacetOptions
                    name="タグ"
                    values={[...library.counts.tags.entries()]
                      .sort((left, right) => right[1] - left[1] || tagLabel(left[0]).localeCompare(tagLabel(right[0]), "ja"))
                      .map(([tag, count]) => ({ value: tag, label: tagLabel(tag), count }))}
                    selected={library.filters.tags}
                    onToggle={(value) => library.toggle("tags", value)}
                  />
                </div>
              </Popover>
            ) : null}
            <button type="button" className="lv-vault-new-folder lv-pm-tool" onClick={() => { setCreatingFolder(true); setFolderError(undefined); setFolderDraft(""); }}>
              <FolderPlus aria-hidden="true" size={16} />フォルダを作る
            </button>
            {/* V433 U18 §1: the toolbar's right end; a symbol only, the words ride on the hover chip. */}
            <button
              type="button"
              className="lv-vault-export lv-pm-tool lv-tip-host"
              data-icon-only=""
              data-testid="vault-export"
              aria-label="書き出す"
              aria-busy={exporting || undefined}
              disabled={exporting}
              onClick={exportVisibleProgressions}
            >
              <Download aria-hidden="true" size={16} />
              {/* V433 FIX1: under the button — above it the header's band covered the words. */}
              <HoverTip placement="bottom" end>{`表示中の ${visible.length} 件を書き出す`}</HoverTip>
            </button>
          </div>

          {/* The tab line (and its order) stays while the Deck is empty, as the old order control did. */}
          <div className="lv-pm-tabline">
            <MenuTabs
              label="一覧"
              value={tab}
              onChange={chooseTab}
              testId="vault-tabs"
              tabs={[
                { value: "all", label: "すべて", count: library.total },
                { value: "favorites", label: "お気に入り", count: library.counts.favorite },
                { value: "recent", label: "最近使った", count: recentCount },
              ]}
            />
            <div className="lv-pm-tabline-end">
              {setShowRomanNumerals ? (
                <SegmentedControl
                  label="コードの表示"
                  size="compact"
                  value={showRomanNumerals ? "degree" : "chord"}
                  onChange={(value) => setShowRomanNumerals(value === "degree")}
                  options={[{ value: "chord", label: "コード" }, { value: "degree", label: "度数" }]}
                />
              ) : null}
              <label className="lv-vault-sort lv-pm-sort" htmlFor="vault-sort">
                <ArrowDownWideNarrow aria-hidden="true" size={16} />
                <span className="sr-only">並び順</span>
                <Select
                  id="vault-sort"
                  name="vault-sort"
                  className="lv-input"
                  value={library.sort}
                  onChange={(event) => library.setSort(event.target.value as VaultSort)}
                >
                  {(Object.keys(vaultSortLabels) as VaultSort[]).map((sort) => (
                    <option key={sort} value={sort}>{vaultSortLabels[sort]}</option>
                  ))}
                </Select>
              </label>
            </div>
          </div>

          {conditionChips.length || query.trim() ? (
            <div className="lv-pm-chips" data-testid="vault-conditions">
              {conditionChips.map((chip) => (
                <button key={chip.id} type="button" className="lv-pm-chip" aria-label={`${chip.label} の条件を外す`} onClick={chip.clear}>
                  {chip.label}<X aria-hidden="true" size={16} />
                </button>
              ))}
              {query.trim() ? (
                <button type="button" className="lv-pm-chip" aria-label="検索語を消す" onClick={() => setQuery("")}>
                  「{query.trim()}」<X aria-hidden="true" size={16} />
                </button>
              ) : null}
              <button type="button" className="lv-pm-chip lv-pm-chips-clear" onClick={clearAll}>条件をリセット</button>
            </div>
          ) : null}

          {creatingFolder ? (
            <div className="lv-vault-folder-create" data-testid="vault-folder-create">
              <input
                autoFocus
                className="lv-input"
                aria-label="新しいフォルダの名前"
                placeholder="フォルダ名（40文字まで）"
                maxLength={40}
                value={folderDraft}
                onChange={(event) => { setFolderDraft(event.target.value); setFolderError(undefined); }}
                onKeyDown={(event) => {
                  // V5.0.1 review D5-M03: the Enter that confirms an IME conversion is not a submit.
                  if (event.nativeEvent.isComposing || event.keyCode === 229) return;
                  if (event.key === "Enter") { event.preventDefault(); folderCreate(); }
                  else if (event.key === "Escape") { event.preventDefault(); setCreatingFolder(false); setFolderDraft(""); setFolderError(undefined); }
                }} autoComplete="off" />
              <button type="button" className="lv-vault-facet-clear" onClick={folderCreate}>作成</button>
              <button type="button" className="lv-vault-folder-cancel" onClick={() => { setCreatingFolder(false); setFolderDraft(""); setFolderError(undefined); }}>キャンセル</button>
              {folderError ? <span className="lv-vault-folder-error" role="alert">{folderError}</span> : null}
            </div>
          ) : null}

          {items.length ? (
            <div ref={listZoneRef} className="lv-vault-list-zone lv-pm-rows" data-testid="vault-list-zone" onContextMenu={emptyMenu}>
              <VaultList items={virtualized ? items : groupedItems} selectedIndex={selectedIndex} selectedFolder={selectedFolder} viewportHeight={listViewportHeight} virtualized={virtualized} renderItem={renderVaultItem} onContextMenu={emptyMenu} />
            </div>
          ) : library.total ? (
            <EmptyState
              className="lv-vault-empty"
              title="条件に合う進行はありません"
              description="絞り込みや検索の条件を外すと、ほかの進行が見つかります。"
              action={<Button variant="neutral" onClick={clearAll}>条件をすべて解除</Button>}
            />
          ) : (
            <FirstCaptureGuide onMidi={openCapture} onText={openTextCapture} {...(onAddSamples ? { onSamples: onAddSamples } : {})} />
          )}

          {/* The foot (count and 「選ぶと鳴らす」) stays while the Deck is empty, as the old toolbar switch did. */}
          <div className="lv-pm-foot">
            <span className="lv-vault-count" role="status" aria-live="polite" aria-atomic="true">
              {visible.length === library.total ? `${library.total}件` : `${visible.length} / ${library.total}件`}
            </span>
            {folders.length ? <span aria-hidden="true">・ {folders.length}フォルダ</span> : null}
            <span className="lv-pm-foot-spacer" />
            {filtered || !library.total ? null : <span className="lv-pm-foot-hint">{copy.library.shortcuts}</span>}
            <button
              type="button"
              className="lv-vault-auto lv-pm-auto"
              aria-pressed={autoPlay}
              onClick={() => setAutoPlay((value) => !value)}
            >
              選ぶと鳴らす<span className="lv-pm-auto-track" aria-hidden="true" />
            </button>
          </div>
        </div>
        {previewEntry ? (
          <ProgressionPreview
            key={previewEntry.row.id}
            entry={previewEntry}
            folder={previewFolder}
            bpm={commonBpm}
            restart={bpmRestart}
            fading={heldEntry !== undefined}
            showDegrees={showRomanNumerals}
            sound={previewSound}
            onOpen={() => openEntry(previewEntry)}
            onCopy={() => copyProgression(previewEntry)}
            onVoicingLoop={openVoicingLoop ? () => openVoicingLoop({ ideaId: previewEntry.row.idea.id, blockId: previewEntry.row.block.id }) : undefined}
            onChordDojo={openChordDojo ? () => openChordDojo({ ideaId: previewEntry.row.idea.id, blockId: previewEntry.row.block.id }) : undefined}
            onBassPractice={openBassPractice ? () => openBassPractice({ ideaId: previewEntry.row.idea.id, blockId: previewEntry.row.block.id }) : undefined}
            onUpdateBlock={(changes) => { updateProgressionBlock(previewEntry.row.idea.id, previewEntry.row.block.id, changes); }}
            setToast={setToast}
            onPreviewError={(error) => setToast(error instanceof Error ? error.message : copy.toast.chordPreviewFailed)}
            onPin={() => togglePin(previewEntry)}
            {...(requestDeleteProgression ? { onDelete: () => setDeleteProgressionTarget(previewEntry) } : {})}
          />
        ) : null}
      </div>
      {contextMenu ? <ContextMenu x={contextMenu.x} y={contextMenu.y} items={contextMenu.items} onClose={closeContextMenu} /> : null}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`「${deleteTarget?.name ?? ""}」を削除しますか？`}
        description={`フォルダだけを削除します。中の進行（${deleteTarget ? (byFolder.get(deleteTarget.id)?.length ?? 0) : 0}件）は未分類に戻ります。進行は消えません。`}
        confirmLabel="フォルダを削除"
        cancelLabel="戻る"
        tone="danger"
        onConfirm={() => { if (deleteTarget) confirmDeleteFolder(deleteTarget); }}
        onCancel={() => setDeleteTarget(undefined)}
      />
      {/* V401-01-fix-1: the same stop-and-confirm as a folder delete; the undo toast still follows the delete. */}
      <ConfirmDialog
        open={Boolean(deleteProgressionTarget)}
        title={`「${deleteProgressionTarget?.row.name ?? ""}」を削除しますか？`}
        description="この進行を Deck から削除します。削除直後は右下の「元に戻す」から戻せます。"
        confirmLabel="進行を削除"
        cancelLabel="戻る"
        tone="danger"
        onConfirm={() => {
          if (deleteProgressionTarget && requestDeleteProgression) {
            requestDeleteProgression(deleteProgressionTarget.row.idea, deleteProgressionTarget.row.block);
          }
          setDeleteProgressionTarget(undefined);
        }}
        onCancel={() => setDeleteProgressionTarget(undefined)}
      />
      {dragGhost ? (
        <span
          className="lv-midi-drag-ghost"
          style={{
            left: Math.max(8, Math.min(dragGhost.x + 14, window.innerWidth - GHOST_MARGIN_WIDTH)),
            top: Math.max(8, Math.min(dragGhost.y + 12, window.innerHeight - GHOST_MARGIN_HEIGHT)),
          }}
          aria-hidden="true"
        >
          <span className="lv-midi-drag-ghost-name">{dragGhost.name}</span>
        </span>
      ) : null}
    </div>
  );
}

/** V1: the 24 keys with their progression counts; one key at a time. */
function KeyBand({ counts, active, onChoose, onClear }: {
  counts: ReadonlyMap<string, number>;
  active?: string;
  onChoose: (cell: string) => void;
  onClear: () => void;
}) {
  const most = Math.max(1, ...counts.values());
  return (
    <div className="lv-vault-keys" role="group" aria-label="キーで絞る" data-testid="vault-key-band">
      {(["major", "minor"] as const).map((mode) => (
        <div key={mode} className="lv-vault-key-row">
          <span className="lv-vault-key-cap">{mode === "major" ? "メジャー" : "マイナー"}</span>
          <div className="lv-vault-key-cells">
            {KEY_BAND[mode].map((cell) => {
              const count = counts.get(cell.id) ?? 0;
              return (
                // V411-01 §2-3: the chip's host is the wrapper, so a 0-count (disabled) cell still shows its count.
                <span key={cell.id} className="lv-vault-key-host">
                  <button
                    type="button"
                    className="lv-vault-key-cell"
                    data-key-cell={cell.id}
                    aria-pressed={active === cell.id}
                    aria-label={`${cell.name} ${count}件`}
                    disabled={count === 0 && active !== cell.id}
                    style={{ "--lv-key-weight": count ? 0.12 + 0.5 * (count / most) : 0 } as CSSProperties}
                    onClick={() => onChoose(cell.id)}
                  >
                    {cell.label}
                    {count ? <small>{count}</small> : null}
                  </button>
                </span>
              );
            })}
          </div>
          {mode === "major" && active ? (
            <button type="button" className="lv-vault-key-clear" onClick={onClear}>キーを外す</button>
          ) : <span className="lv-vault-key-clear-space" />}
        </div>
      ))}
    </div>
  );
}

/** v5.1: one facet (取り込み元・長さ・タグ) inside 「絞り込み」, its values listed with their counts. */
function FacetOptions({ name, values, selected, onToggle }: {
  name: string;
  values: { value: string; label: string; count: number }[];
  selected: readonly string[];
  onToggle: (value: string) => void;
}) {
  return (
    <section className="lv-pm-facet lv-vault-facet-menu" aria-label={name}>
      <h3 className="lv-pm-facet-name">{name}</h3>
      <div className="lv-vault-facet-options">
        {values.length ? values.map((entry) => (
          <button
            key={entry.value}
            type="button"
            className="lv-vault-option"
            aria-pressed={selected.includes(entry.value)}
            disabled={entry.count === 0 && !selected.includes(entry.value)}
            onClick={() => onToggle(entry.value)}
          >
            <span className="lv-vault-check" aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate text-left">{entry.label}</span>
            <span className="lv-vault-option-count">{entry.count}</span>
          </button>
        )) : <p className="px-2 py-1 text-xs text-[var(--lv-text-muted)]">まだありません</p>}
      </div>
    </section>
  );
}

/** 「C メジャー」 for a key cell id (`major:0`). */
function keyCellLabel(cell: string): string {
  return [...KEY_BAND.major, ...KEY_BAND.minor].find((entry) => entry.id === cell)?.name ?? cell;
}

/** P26 C5 R18: the list mixes 48px folder rows, 58px progression rows and the 未分類 heading. */
export type VaultListItem =
  | { kind: "folder"; folder: VaultFolder; open: boolean; count: number; height: number }
  | { kind: "row"; entry: Entry; index: number; folderId?: string; height: number }
  | { kind: "empty-folder"; folder: VaultFolder; height: number }
  | { kind: "unclassified"; count: number; height: number };

function VaultList({ items, selectedIndex, selectedFolder, viewportHeight, virtualized, renderItem, onContextMenu }: {
  items: readonly VaultListItem[];
  selectedIndex: number;
  /** V433 U26: the chosen folder header, kept in view by the virtual list too. */
  selectedFolder?: string;
  viewportHeight: number;
  virtualized: boolean;
  renderItem: (item: VaultListItem, width: number | undefined) => ReactNode;
  onContextMenu?: (event: MouseEvent) => void;
}) {
  // P26 C4 R15: one measurement for the whole list; rows never run their own ResizeObserver.
  const listRef = useRef<HTMLDivElement>(null);
  const width = useElementWidth(listRef);
  const render = (item: VaultListItem) => (
    <div
      key={itemKey(item)}
      className="lv-vault-list-item"
      /* V401-01: an 未分類 row is a drop lane by itself, so a folder's row can be dropped on any of them.
         The row stays the direct child of this wrapper (the list's own selectors read it that way). */
      data-drop-folder={isUnclassifiedRow(item) ? "unclassified" : undefined}
      style={{ height: item.height }}
    >
      {renderItem(item, width)}
    </div>
  );
  if (!virtualized) {
    return (
      <div ref={listRef} className="lv-vault-list" onContextMenu={onContextMenu}>
        {folderGroups(items).map((group) => group.folder === undefined
          ? render(group.rows[0]!)
          : (
            <Fragment key={itemKey(group.folder)}>
              {render(group.folder)}
              <FolderDrawer open={group.folder.open}>{group.rows.map(render)}</FolderDrawer>
            </Fragment>
          ))}
      </div>
    );
  }
  return <div ref={listRef} className="lv-vault-list-frame"><VirtualizedVaultList items={items} selectedIndex={selectedIndex} selectedFolder={selectedFolder} viewportHeight={viewportHeight} render={render} onContextMenu={onContextMenu} /></div>;
}

function isUnclassifiedRow(item: VaultListItem): boolean {
  return item.kind === "row" && item.folderId === undefined;
}

interface VaultFolderGroup {
  folder?: Extract<VaultListItem, { kind: "folder" }>;
  rows: VaultListItem[];
}

/**
 * V401-01: in the usual (non-virtual) list a folder's heading and the rows under it become one group, so the rows can
 * fold away under the heading. The virtual list keeps its flat rows for speed and draws no drawer.
 */
function folderGroups(items: readonly VaultListItem[]): VaultFolderGroup[] {
  const groups: VaultFolderGroup[] = [];
  for (const item of items) {
    const previous = groups[groups.length - 1];
    const underFolder = item.kind === "empty-folder" || (item.kind === "row" && item.folderId !== undefined);
    if (underFolder && previous?.folder !== undefined) {
      previous.rows.push(item);
      continue;
    }
    if (item.kind === "folder") groups.push({ folder: item, rows: [] });
    else groups.push({ rows: [item] });
  }
  return groups;
}

/** Closed rows stay mounted after first open, but are outside the tab order and drop hit-testing. */
function FolderDrawer({ open, children }: { open: boolean; children: ReactNode }) {
  const hasOpened = useRef(open);
  if (open) hasOpened.current = true;
  return (
    <div className="lv-folder-drawer" data-presence={open ? "shown" : "exit"}
      aria-hidden={!open || undefined} {...(!open ? { inert: "" } : {})}>
      <div className="lv-folder-drawer-inner">{hasOpened.current ? children : null}</div>
    </div>
  );
}

function itemKey(item: VaultListItem): string {
  if (item.kind === "folder") return `folder:${item.folder.id}`;
  if (item.kind === "empty-folder") return `empty-folder:${item.folder.id}`;
  if (item.kind === "row") return `row:${item.entry.row.id}`;
  return "unclassified";
}

/** Only the items in view are drawn; the offsets are the prefix sums of the 48/58px heights. */
function VirtualizedVaultList({ items, selectedIndex, selectedFolder, viewportHeight, render, onContextMenu }: {
  items: readonly VaultListItem[];
  selectedIndex: number;
  selectedFolder?: string;
  /** P26 C12m: measured from `.lv-vault-list-zone` (not the old fixed 560px). */
  viewportHeight: number;
  render: (item: VaultListItem) => ReactNode;
  onContextMenu?: (event: MouseEvent) => void;
}) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const { offsets, total, shown } = useMemo(() => {
    const nextOffsets: number[] = [];
    let top = 0;
    for (const item of items) { nextOffsets.push(top); top += item.height; }
    const overscan = 6 * ROW_HEIGHT;
    const visible = items.map((item, position) => ({ item, top: nextOffsets[position]! }))
      .filter(({ item, top: itemTop }) => itemTop + item.height >= scrollTop - overscan && itemTop <= scrollTop + viewportHeight + overscan);
    return { offsets: nextOffsets, total: top, shown: visible };
  }, [items, scrollTop, viewportHeight]);

  // Keep the keyboard-selected row in view.
  useEffect(() => {
    const viewport = viewportRef.current;
    const position = selectedFolder === undefined
      ? items.findIndex((item) => item.kind === "row" && item.index === selectedIndex)
      : items.findIndex((item) => item.kind === "folder" && item.folder.id === selectedFolder);
    if (!viewport || position < 0) return;
    const rowTop = offsets[position]!;
    const height = items[position]!.height;
    if (rowTop < viewport.scrollTop) viewport.scrollTop = rowTop;
    else if (rowTop + height > viewport.scrollTop + viewportHeight) viewport.scrollTop = rowTop + height - viewportHeight;
  }, [items, offsets, selectedFolder, selectedIndex, viewportHeight]);

  return (
    <div
      ref={viewportRef}
      className="lv-vault-list overflow-y-auto"
      style={{ height: viewportHeight }}
      onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
      onContextMenu={onContextMenu}
      data-virtualized="true"
      data-row-height={ROW_HEIGHT}
    >
      <div className="relative" style={{ height: total }}>
        {shown.map(({ item, top }) => (
          <div key={itemKey(item)} className="absolute inset-x-0" style={{ top, height: item.height }}>{render(item)}</div>
        ))}
      </div>
    </div>
  );
}

function FolderRow({ folder, open, count, selected, renaming, dropState, onToggle, onSelect, onRename, onCancelRename, onContextMenu, onOpenMenu }: {
  folder: VaultFolder;
  open: boolean;
  count: number;
  selected: boolean;
  renaming?: boolean;
  dropState: "hint" | "over" | undefined;
  onToggle: () => void;
  /** V433 FIX3: a mouse click chooses the header as well as opening it, so ↑↓ carries on from there. */
  onSelect?: () => void;
  onRename: (name: string) => void;
  onCancelRename: () => void;
  onContextMenu: (event: MouseEvent) => void;
  onOpenMenu: (event: MouseEvent<HTMLButtonElement>) => void;
}) {
  return (
    <div className="lv-folder-header" data-drop-folder={folder.id}>
    <div
      className="lv-folder-row"
      role="button"
      tabIndex={0}
      data-open={open || undefined}
      data-selected={selected || undefined}
      data-drop={dropState}
      data-drop-folder={folder.id}
      aria-expanded={open}
      onClick={(event) => { if (!renaming) { event.stopPropagation(); onSelect?.(); onToggle(); } }}
      onKeyDown={(event) => {
        // V433 FIX3: only the chosen header answers its own keys; a header that still holds the focus after the
        // cursor moved on must not open or close (the window-level list handler acts on the chosen one).
        if (renaming || !selected) return;
        if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onToggle(); }
        else if (event.key === "ArrowRight" && !open) { event.preventDefault(); onToggle(); }
        else if (event.key === "ArrowLeft" && open) { event.preventDefault(); onToggle(); }
      }}
      onContextMenu={onContextMenu}
    >
      <span className="lv-folder-chevron" data-open={open || undefined} aria-hidden="true"><ChevronRight size={16} aria-hidden="true" /></span>
      <span className="lv-folder-icon" aria-hidden="true">{open ? <FolderOpen size={16} aria-hidden="true" /> : <Folder size={16} aria-hidden="true" />}</span>
      <span className="lv-folder-name">
        {renaming
          ? <input
              className="lv-folder-rename"
              aria-label="フォルダ名"
              autoFocus
              defaultValue={folder.name}
              maxLength={40}
              onClick={(event) => event.stopPropagation()}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
                if (event.key === "Enter") { event.preventDefault(); onRename(event.currentTarget.value); }
                else if (event.key === "Escape") {
                  event.preventDefault();
                  event.stopPropagation();
                  event.currentTarget.dataset.cancelled = "true";
                  onCancelRename();
                }
              }}
              onBlur={(event) => { if (!event.currentTarget.dataset.cancelled) onRename(event.currentTarget.value); }} autoComplete="off" />
          : <TruncText className="lv-folder-label" text={folder.name} />}
      </span>
      {dropState === "over" ? <span className="lv-folder-drop">ここへ移動</span> : null}
      <span className="lv-folder-count">{count}</span>
    </div>
    <button type="button" className="lv-deck-menu-button lv-deck-folder-menu"
      aria-label={`「${folder.name}」のメニュー`} aria-haspopup="menu" data-testid="vault-folder-menu" onClick={onOpenMenu}>
      <MoreHorizontal size={16} aria-hidden="true" />
    </button>
    </div>
  );
}

function EmptyFolderRow({ folder }: { folder: VaultFolder }) {
  return <div className="lv-folder-empty" data-folder-id={folder.id}>まだ進行がありません。フォルダの見出しにドラッグして追加できます</div>;
}

function UnclassifiedHeader({ count, dropState, onContextMenu }: {
  count: number;
  dropState: "hint" | "over" | undefined;
  onContextMenu: (event: MouseEvent) => void;
}) {
  return (
    <div className="lv-unclassified-head" data-drop={dropState} data-drop-folder="unclassified" onContextMenu={onContextMenu}>
      <span className="lv-unclassified-name">未分類</span>
      <span className="lv-unclassified-count">{count}</span>
      <span className="lv-unclassified-hint">{dropState ? "ここへ落とすと未分類へ戻ります" : "フォルダの外にある進行"}</span>
    </div>
  );
}

function ProgressionRow({ entry, selected, bpm, restart, dragging, dropEdge, showDegrees, copy, suppressClick, onSelect, onOpen, folderChosen, onPin, onPreviewError, onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onLostPointerCapture, onContextMenu, onOpenMenu }: {
  entry: Entry;
  selected: boolean;
  /** V431s D: the screen's one BPM — the header's common BPM — for the ▶ and for this row's line. */
  bpm: number;
  /** V431s D: the playback a common-BPM change restarted, and the chord head it began at. */
  restart?: CommonBpmRestart;
  dragging?: boolean;
  /** P26 C8: the 2px line where the dragged row would go. */
  dropEdge?: "before" | "after";
  showDegrees: boolean;
  copy: AppCopy;
  /** P26 C12a: the click that follows a pointer drag is dropped once. */
  suppressClick?: MutableRefObject<boolean>;
  onSelect: () => void;
  onOpen: () => void;
  /** V433 FIX3: a folder header holds the list's selection, so a click on this row opens it (and takes the selection back). */
  folderChosen?: boolean;
  onPin: () => void;
  onPreviewError: (error: unknown) => void;
  onPointerDown?: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerMove?: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerUp?: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerCancel?: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onLostPointerCapture?: () => void;
  onContextMenu?: (event: MouseEvent) => void;
  onOpenMenu: (event: MouseEvent<HTMLButtonElement>) => void;
}) {
  const { row, match } = entry;
  const { sound: previewSound } = usePreviewSound();
  const source = sourceOf(row);
  // P26 C4 R15: subscribe to this source only, never to the whole playback state.
  const playing = useSourcePlaying(source);
  const startedAt = useSourceStartedAt(source);
  const fromChord = restartedFromChord(restart, source, startedAt);
  const current = useTimelinePlayhead(source, row.block.chords, bpm, beatsPerBar(row.block.timeSignature), fromChord);
  const chords = row.block.chords;
  const degrees = chords.map((item) => degreeOf(item.chord, row.key)?.label);
  const roles = useMemo(() => chordRoles(row.block, row.key), [row.block, row.key]);
  const allChords = chords.map((item) => item.chord.label).join(" · ");
  // v5.1: key · BPM · bars, the order the detail uses (the source moved to the detail's facts).
  const meta = [row.key ? keyName(row.key) : "キーなし", row.bpm ? `${row.bpm} BPM` : undefined, `${row.bars}小節`].filter(Boolean).join(" · ");
  const pinned = Boolean(row.block.pinned);
  const [favPop, triggerFavPop, clearFavPop] = useTransientFlag(300);
  // V410-01-fix-2: the row's chips flip below when the row is at the top of the scrolled list zone.
  const rowRef = useRef<HTMLDivElement>(null);
  const [tipPlacement, setTipPlacement] = useState<"top" | "bottom">("top");
  const aimTip = () => {
    const element = rowRef.current;
    if (!element) return;
    const zone = element.closest(".lv-vault-list-zone")?.getBoundingClientRect();
    const box = element.getBoundingClientRect();
    setTipPlacement((zone ? box.top - zone.top : box.top) < 36 ? "bottom" : "top");
  };
  // V2: the first click chooses the row (its contents show on the right); a click on the chosen row, or a double click, opens it.
  const press = (event: MouseEvent) => {
    if (suppressClick?.current) { suppressClick.current = false; return; }
    if (event.detail > 1) return;
    if (selected) onOpen();
    else if (folderChosen && !(event.target as HTMLElement | null)?.closest("button, [role='button'], a")) {
      // The click is on the row itself (a folder header held the selection): open it and take the selection back.
      onSelect();
      onOpen();
    } else onSelect();
  };
  const degreeMatch = match?.kind === "degree" ? {
    sequence: "度数で一致：" + degrees.slice(match.start, match.end + 1).map(displayDegreeLabel).join(" → "),
    position: `（${match.start + 1}〜${match.end + 1}番目のコード）`,
  } : undefined;

  return (
    <div
      ref={rowRef}
      onPointerEnter={aimTip}
      onFocus={aimTip}
      data-selected={selected}
      data-playing={playing}
      data-row-id={row.id}
      data-folder={row.folderId ?? undefined}
      data-dragging={dragging || undefined}
      data-drop-edge={dropEdge}
      className="lv-vault-row lv-pm-row"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onLostPointerCapture={onLostPointerCapture}
      onContextMenu={onContextMenu}
      onClick={press}
      onDoubleClick={onOpen}
    >
      {/* The grip shows on hover; a press anywhere outside the row's buttons also starts a move. */}
      <span className="lv-vault-drag" aria-hidden="true">⋮⋮</span>
      <ProgressionJacket seed={row.block.id} playing={playing}>
        <button
          type="button"
          className="lv-vault-play-button lv-pm-listen"
          aria-label={playing ? copy.common.stop : copy.common.preview}
          aria-pressed={playing}
          onClick={(event) => { event.stopPropagation(); void playbackController.toggle(source, requestOf(row, previewSound, bpm)).catch(onPreviewError); }}
          onDoubleClick={(event) => event.stopPropagation()}
        >
          {playing ? <StopIcon size={16} className="lv-vault-play-icon" /> : <PlayIcon size={16} className="lv-vault-play-icon" />}
        </button>
      </ProgressionJacket>
      <button
        type="button"
        className="lv-vault-progression lv-pm-name"
        aria-current={selected ? "true" : undefined}
        onKeyDown={(event) => {
          if (event.key !== "Enter") return;
          event.preventDefault();
          event.stopPropagation();
          onOpen();
        }}
      >
        <TruncText className="lv-vault-progression-primary lv-pm-name-title" text={row.name} />
        {degreeMatch ? (
          <span className="lv-vault-match" data-testid="vault-degree-match">
            <span className="lv-vault-match-sequence">{degreeMatch.sequence}</span>
            <span className="lv-vault-match-position">{degreeMatch.position}</span>
          </span>
        ) : (
          <span className="lv-vault-progression-secondary lv-pm-name-facts">
            <span className="lv-vault-progression-facts">{meta}</span>
          </span>
        )}
      </button>
      <ChordBand
        row={row}
        match={match}
        current={playing ? current : -1}
        degrees={showDegrees ? degrees : undefined}
        roles={roles}
        label={`コード: ${allChords}`}
        sound={previewSound}
        onPreviewError={onPreviewError}
      />
      <div className="lv-vault-actions lv-pm-end" onClick={(event) => event.stopPropagation()} onDoubleClick={(event) => event.stopPropagation()}>
        {/* Row actions stay separate from the selection and audition targets (R6: 開いて編集 → ♥ → メニュー). */}
        <button
          type="button"
          className="lv-vault-edit lv-pm-icon"
          aria-label="開いて編集"
          onClick={(event) => {
            if (event.detail > 1) return;
            onOpen();
          }}
        >
          <Pencil size={16} />
        </button>
        <button
          type="button"
          className="lv-vault-fav lv-pm-icon lv-tip-host"
          data-pop={favPop ? "true" : undefined}
          aria-pressed={pinned}
          aria-label={pinned ? copy.library.removeFavorite : copy.library.addFavorite}
          onClick={() => {
            if (!pinned) triggerFavPop();
            else clearFavPop();
            onPin();
          }}
        >
          <FavoriteIcon size={16} fill={pinned ? "currentColor" : "none"} />
          <FavoriteDots />
          <HoverTip placement={tipPlacement} end>{pinned ? copy.library.removeFavorite : copy.library.addFavorite}</HoverTip>
        </button>
        <button type="button" className="lv-deck-menu-button lv-pm-icon" aria-label={`「${row.name}」のメニュー`}
          aria-haspopup="menu" data-testid="vault-row-menu" onClick={onOpenMenu}>
          <MoreHorizontal size={16} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

/** One line of chord frames (v5.1: the first four, then 「+n」 for the chords left); a click auditions, the role colours the frame's line. */
function ChordBand({ row, match, current, degrees, roles, label, sound, onPreviewError }: {
  row: VaultRow;
  match?: VaultMatch;
  /** Index of the chord the row's timeline is on, -1 when it is not playing. */
  current: number;
  degrees?: (string | undefined)[];
  roles: string[];
  label: string;
  sound: PreviewSound;
  onPreviewError: (error: unknown) => void;
}) {
  const groups = useMemo(() => groupChords(row.block.chords), [row.block.chords]);
  const degreeOfGroup = (group: ChordBandGroup) => degrees?.[group.first];
  const shownGroups = groups.slice(0, ROW_CHORD_GROUPS);
  const restChords = row.block.chords.length - shownGroups.reduce((sum, group) => sum + group.indices.length, 0);
  const playingKey = usePlayingSourceKey();
  return (
    <div className="lv-vault-chips lv-pm-strip" aria-label={label} data-degrees={Boolean(degrees) || undefined}>
      {shownGroups.map((group) => {
        const source: PlayingSource = { kind: "vault", id: `vault-chord:${row.id}:${group.first}` };
        const auditioning = playingKey === `${source.kind}:${source.id}`;
        const degree = degreeOfGroup(group);
        const chordText = displayChordLabel(group.label);
        const repeatText = group.indices.length > 1 ? `×${group.indices.length}` : "";
        const degreeText = degree ? displayDegreeLabel(degree) : "";
        return (
          <button
            key={group.first}
            type="button"
            className="lv-vault-chip lv-pm-strip-chord"
            data-fn={roles[group.first] || undefined}
            data-current={group.indices.includes(current) || auditioning}
            data-match={Boolean(match && group.indices.some((index) => index >= match.start && index <= match.end))}
            aria-label={[`${chordText}${repeatText}`, degreeText, "を試聴"].filter(Boolean).join(" ")}
            onClick={(event) => {
              event.stopPropagation();
              void auditionSavedChord(row.block, group.first, source, sound).catch(onPreviewError);
            }}
            onDoubleClick={(event) => event.stopPropagation()}
          >
            <b className="lv-vault-chip-label">
              {chordText}
              {repeatText && <small className="lv-pm-strip-repeat">{repeatText}</small>}
            </b>
            {/* The degree follows the name in the reading order (as before) and is drawn above it. */}
            {degreeText && <small className="lv-vault-chip-degree"> {degreeText}</small>}
          </button>
        );
      })}
      {restChords > 0 ? <span className="lv-vault-chip-more lv-pm-strip-more" aria-label={`ほか ${restChords} コード`}>+{restChords}</span> : null}
    </div>
  );
}

/** V2・V7・V8: the chosen progression's contents on the right. */
function ProgressionPreview({ entry, folder, bpm, restart, fading, showDegrees, sound, onOpen, onCopy, onVoicingLoop, onChordDojo, onBassPractice, onUpdateBlock, setToast, onPreviewError, onDelete, onPin }: {
  entry: Entry;
  folder?: VaultFolder;
  /** V431s D: the screen's one BPM — the header's common BPM — for the ▶, the line and the roll. */
  bpm: number;
  /** V431s D: the playback a common-BPM change restarted, and the chord head it began at. */
  restart?: CommonBpmRestart;
  fading?: boolean;
  showDegrees: boolean;
  sound: PreviewSound;
  onOpen: () => void;
  onCopy: () => boolean | Promise<boolean> | void;
  onVoicingLoop?: () => void;
  onChordDojo?: () => void;
  onBassPractice?: () => void;
  /** P26 C3 R10: a tag change in the Vault is saved at once (no notice, no undo). */
  onUpdateBlock: (changes: Partial<SavedProgressionBlock>) => void;
  setToast: (toast: string) => void;
  onPreviewError: (error: unknown) => void;
  /** V401-01: 進行を削除 beside the folder tag. */
  onDelete?: () => void;
  /** V410-01: the same favourite toggle as the list row. */
  onPin?: () => void;
}) {
  const { row } = entry;
  const source = sourceOf(row);
  const playback = usePlaybackState();
  const playing = playback.status !== "idle" && samePlaybackSource(playback.source, source);
  const fromChord = restartedFromChord(restart, source, playback.status === "idle" ? undefined : playback.startedAt);
  const current = useTimelinePlayhead(source, row.block.chords, bpm, beatsPerBar(row.block.timeSignature), fromChord);
  const [copied, triggerCopied, clearCopied] = useTransientFlag(1100);
  useEffect(() => { clearCopied(); }, [row.id, clearCopied]);
  const roles = useMemo(() => chordRoles(row.block, row.key), [row.block, row.key]);
  const opens = useMemo(() => {
    const since = Date.now() - WEEK_MS;
    return loadPracticeOpens().filter((open) => open.ideaId === row.idea.id && open.blockId === row.block.id && Date.parse(open.at) > since).length;
  }, [row.block.id, row.idea.id]);
  // P26 C3 R9-3/R10: the same pills as the progression page; a press saves at once.
  const mine = row.block.tags;
  const tagEntries = [
    ...mine.map((tag) => ({ id: tag, label: tagLabel(tag), mine: true })),
    ...row.tags.filter((tag) => !mine.includes(tag)).map((tag) => ({ id: tag, label: tagLabel(tag), mine: false })),
  ];
  const removeTag = (tag: { id: string; mine: boolean }) => {
    if (tag.mine) onUpdateBlock({ tags: mine.filter((entry) => entry !== tag.id) });
    else onUpdateBlock({ suppressedAutoTags: suppressAutoTag(row.block.suppressedAutoTags, tag.id) });
  };
  const addTag = (tag: string) => {
    if (!tag || tagEntries.some((entry) => entry.label === tag)) return false;
    onUpdateBlock({ tags: [...mine, tag] });
    return true;
  };
  const [midiExportEnabled] = useState(isProgressionMidiExportEnabled);
  const midiExport = useMemo(() => {
    if (!midiExportEnabled) return undefined;
    try {
      return { result: buildProgressionMidi(row.block, { ideaBpm: row.idea.bpm }) };
    } catch {
      return { disabledReason: "この進行はMIDIに書き出せません。" };
    }
  }, [midiExportEnabled, row.block, row.idea.bpm]);
  const bassPracticeUsable = useMemo(() => {
    if (!onBassPractice) return false;
    return buildVaultChordContextSnapshot({
      sourceReference: { ideaId: row.idea.id, blockId: row.block.id },
      block: row.block,
    }).ok;
  }, [onBassPractice, row.block, row.idea.id]);
  const meta = [
    row.key ? keyName(row.key) : "キーなし",
    row.bpm ? `${row.bpm} BPM` : "BPM なし",
    `${row.bars}小節`,
    `${row.block.chords.length} コード`,
    progressionSourceLabels[row.source],
  ].join(" · ");
  const pinned = Boolean(row.block.pinned);
  return (
    <aside className="lv-vault-preview lv-pm-detail" aria-label="選んだ進行" data-testid="vault-preview" data-fading={fading || undefined}>
      <div className="lv-vault-preview-body">
        <div className="lv-vault-preview-head lv-pm-detail-head">
          <ProgressionJacket seed={row.block.id} size="detail" playing={playing} />
          <div className="lv-r6-vault-identity lv-pm-detail-info">
            <div className="lv-pm-kicker">
              <span className="lv-vault-preview-folder lv-pm-kicker-text" data-none={folder ? undefined : true}>{folder?.name ?? "未分類"}</span>
              <span className="lv-pm-kicker-actions">
                {onPin ? (
                  <button
                    type="button"
                    className="lv-vault-preview-pin lv-pm-icon lv-tip-host"
                    data-testid="vault-preview-pin"
                    aria-pressed={pinned}
                    aria-label={pinned ? "お気に入りを外す" : "お気に入りに追加"}
                    onClick={onPin}
                  >
                    <FavoriteIcon size={16} fill={pinned ? "currentColor" : "none"} />
                    <HoverTip end>{pinned ? "お気に入りを外す" : "お気に入りに追加"}</HoverTip>
                  </button>
                ) : null}
                {onDelete ? (
                  <button
                    type="button"
                    className="lv-vault-preview-delete lv-pm-icon lv-tip-host"
                    data-testid="vault-preview-delete"
                    aria-label="この進行を削除"
                    onClick={onDelete}
                  >
                    <Trash2 aria-hidden="true" size={16} />
                    {/* V410-01: the shared chip, right-aligned so it stays inside the pane. */}
                    <HoverTip end>このコード進行を削除する</HoverTip>
                  </button>
                ) : null}
              </span>
            </div>
            <h2 className="lv-vault-preview-title lv-pm-title">{row.name}</h2>
            <p className="lv-vault-preview-meta-row lv-pm-facts">
              <span className="lv-vault-preview-meta">{meta}</span>
              <span className="lv-vault-preview-week">今週 {opens}回</span>
            </p>
          </div>
        </div>
        <div className="lv-pm-eyebrow"><span>コード進行 / <b>{row.bars} 小節</b></span></div>
        <ProgressionChordCards
          cards={row.block.chords.map((item, index) => {
            const degree = degreeOf(item.chord, row.key)?.label;
            return {
              key: item.eventId ?? `${item.bar}:${item.beat}:${index}`,
              label: item.chord.label,
              ...(showDegrees && degree ? { degree } : {}),
              ...(roles[index] ? { fn: roles[index] } : {}),
              current: playing && current === index,
            };
          })}
          ariaLabel={(label) => `${label} を鳴らす`}
          onAudition={(index) => void auditionSavedChord(row.block, index, { kind: "vault", id: `vault-preview:${row.id}:${index}` }, sound).catch(onPreviewError)}
        />
        <div className="lv-vault-preview-roll">
          <LoopRoll block={row.block} limit={row.block.chords.length} source={source} current={current} bpm={bpm} fromChord={fromChord} beatsPerBar={beatsPerBar(row.block.timeSignature)} />
        </div>
        <div className="lv-vault-preview-play lv-vault-preview-transport">
          <div className="lv-vault-preview-play-pair">
            <button
              type="button"
              className="lv-vault-preview-play-button"
              aria-label={playing ? "この進行を停止" : "この進行を再生"}
              aria-pressed={playing}
              onClick={() => void playbackController.toggle(source, requestOf(row, sound, bpm)).catch(onPreviewError)}
            >
              {playing ? <StopIcon size={16} className="lv-vault-play-icon" /> : <PlayIcon size={16} className="lv-vault-play-icon" />}
              <span>{playing ? "停止" : "再生"}</span>
            </button>
            <button type="button" className="lv-vault-preview-play-button"
              aria-label="先頭から再生" onClick={() => void playbackController.play(source, requestOf(row, sound, bpm)).catch(onPreviewError)}>
              <SkipBack aria-hidden="true" size={16} className="lv-vault-play-icon" />
              <span>先頭から</span>
            </button>
          </div>
        </div>
        <section aria-label="タグ" className="lv-pm-tags">
          <ProgressionTagPills tags={tagEntries} onRemove={removeTag} onAdd={addTag} testId="vault-preview-tags"/>
        </section>
      </div>
      <div className="lv-vault-preview-actions">
        {onVoicingLoop || onChordDojo || (bassPracticeUsable && onBassPractice) ? (
          <div className="lv-vault-go-group lv-pm-links" role="group" aria-label="練習で使う">
            {onVoicingLoop ? (
              <button type="button" className="lv-vault-go" onClick={onVoicingLoop}>
                <span className="lv-vault-go-mark" data-kind="vl" aria-hidden="true"><AudioLines size={16} /></span>
                <span className="lv-vault-go-name">Voicing Loop</span><span className="lv-vault-go-verb">繰り返し弾く</span><ChevronRight aria-hidden="true" size={16} />
              </button>
            ) : null}
            {onChordDojo ? (
              <button type="button" className="lv-vault-go" onClick={onChordDojo}>
                <span className="lv-vault-go-mark" data-kind="cd" aria-hidden="true"><Piano size={16} /></span>
                <span className="lv-vault-go-name">Chord Dojo</span><span className="lv-vault-go-verb">覚える</span><ChevronRight aria-hidden="true" size={16} />
              </button>
            ) : null}
            {bassPracticeUsable && onBassPractice ? (
              <button type="button" className="lv-vault-go" data-testid="vault-go-bass" onClick={onBassPractice}>
                <span className="lv-vault-go-mark" data-kind="bp" aria-hidden="true"><Music2 size={16} /></span>
                <span className="lv-vault-go-name">Bass Practice</span><span className="lv-vault-go-verb">ベースを弾く</span><ChevronRight aria-hidden="true" size={16} />
              </button>
            ) : null}
          </div>
        ) : null}
        {/* The DAW drag, 開いて編集 and コードをコピー keep the faces the Voicing Loop and the editor share. */}
        {midiExport ? (
          <ProgressionMidiControl
            label="MIDI を DAW へドラッグ"
            ariaLabel="MIDI を DAW へドラッグ。クリックでこのコード進行をMIDIとして保存"
            progressionName={row.name}
            result={midiExport.result}
            setToast={(message) => setToast(message)}
          />
        ) : null}
        <div className="lv-vault-preview-two">
          <Button variant="neutral" onClick={onOpen}>
            <Pencil aria-hidden="true" size={16} />開いて編集
          </Button>
          <Button
            variant="neutral"
            data-copied={copied ? "true" : undefined}
            onClick={() => {
              void Promise.resolve(onCopy()).then((ok) => {
                if (ok !== false) triggerCopied();
              });
            }}
          >
            <span className="lv-copy-icon" aria-hidden="true">
              {copied ? <Check className="lv-copy-icon-ok" size={16} /> : <Copy size={16} />}
            </span>
            コードをコピー
          </Button>
        </div>
      </div>
    </aside>
  );
}

/** The element's content width, kept current; undefined until measured (and without ResizeObserver). */
function useElementWidth(ref: RefObject<HTMLElement | null>): number | undefined {
  const [width, setWidth] = useState<number>();
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const update = () => setWidth(element.clientWidth);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return width;
}

/** V411-02 §2-2: a saved date as `2026/12/3` (no zero padding), or "" when the value is not a date. */

function sourceOf(row: VaultRow): PlayingSource { return { kind: "vault", id: `idea:${row.idea.id}:block:${row.block.id}` }; }
/** V431s D: the ▶ request at the screen's one BPM (the header's common BPM), not the song's saved BPM. */
function requestOf(row: VaultRow, sound: PreviewSound, bpm: number) {
  return previewRequestOf(row.block, bpm, sound);
}

/** P23-15 Z2: 「E♭メジャー」「F♯マイナー」, as the key band shows the names. */
function keyName(key: string): string {
  return displayChordLabel(displayKey(key) ?? key);
}
