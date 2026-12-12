import { isBackgroundKeyBlocked } from "../ui/backgroundKeys";
import { useEffect, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import { deleteCard, mergeWithNext, splitCard } from "../../domain/correction/cardEdits";
import { nameCandidatesFor } from "../../domain/correction/nameCandidates";
import { cardNoteIds, deleteNotes, movePitch, restoreNotes, type EditResult } from "../../domain/correction/edits";
import type { ChordSymbol } from "../../domain/types";
import type { CorrectionCard, CorrectionModel } from "../../domain/correction/correctionModel";
import type { CorrectionHistory } from "../../domain/correction/history";
import type { SaveRange } from "../../domain/correction/saveCandidate";
import { isEditable, isPressable, inDialog, verticalScroller } from "./correctionWorkspaceHelpers";
import { zoomScrollLeft } from "./workspaceGeometry";

type Mode = "check" | "edit";
type Zoom = "all" | "16" | "8" | "4" | "custom";

export interface CorrectionShortcutsOptions {
  readonly pointerUsedRef: MutableRefObject<boolean>;
  readonly rootRef: MutableRefObject<HTMLElement | null>;
  readonly confirm: "runs" | "same-fix" | "restart" | undefined;
  readonly nameEditor: { readonly cardId: string } | undefined;
  readonly cardMenu: { readonly card: CorrectionCard } | undefined;
  readonly barMenu: { readonly bar: number } | undefined;
  readonly selectedNotes: ReadonlySet<string>;
  readonly selected: CorrectionCard | undefined;
  readonly selectedId: string | undefined;
  readonly selectedIndex: number;
  readonly present: CorrectionModel;
  readonly progression: { readonly namesFor: (model: CorrectionModel, card: CorrectionCard) => readonly ChordSymbol[] } | undefined;
  readonly deleteFromProgression: (model: CorrectionModel, cardId: string) => EditResult;
  readonly mode: Mode;
  readonly helpOpen: boolean;
  readonly settingsOpen: boolean;
  readonly saveRange: SaveRange | undefined;
  /** V430-W5: the bar length and the song's bars, for Shift+←/→ extending the save range. */
  readonly meter: number;
  readonly totalBars: number;
  readonly setHelpOpen: Dispatch<SetStateAction<boolean>>;
  readonly setSettingsOpen: Dispatch<SetStateAction<boolean>>;
  readonly setSelectedNotes: Dispatch<SetStateAction<ReadonlySet<string>>>;
  readonly setSaveRange: Dispatch<SetStateAction<SaveRange | undefined>>;
  /** V430-FIX1 §2: Shift+←/→ decides a range like a press does (loop on, a playing song starting at its head). */
  readonly decideRange: (range: SaveRange) => void;
  readonly setSelectedId: Dispatch<SetStateAction<string | undefined>>;
  readonly setHistory: Dispatch<SetStateAction<CorrectionHistory>>;
  readonly setPreview: Dispatch<SetStateAction<CorrectionModel | undefined>>;
  readonly setFollow: Dispatch<SetStateAction<boolean>>;
  readonly setMode: Dispatch<SetStateAction<Mode>>;
  readonly runConfirm: () => void;
  readonly closeCardMenu: (restoreFocus?: boolean) => void;
  readonly closeBarMenu: () => void;
  readonly toggleSong: () => void;
  readonly stopFollow: () => void;
  readonly undoOnce: () => void;
  readonly redo: (history: CorrectionHistory) => CorrectionHistory;
  readonly selectNotes: (ids: string[], how: "replace" | "add" | "toggle") => void;
  readonly edit: (run: (model: CorrectionModel) => EditResult) => EditResult;
  readonly selectCard: (card: CorrectionCard | undefined, reveal?: boolean) => void;
  readonly nextReview: (direction: 1 | -1) => void;
  readonly goToStart: () => void;
  readonly enterEdit: () => void;
  readonly askMergeRuns: () => void;
  readonly markAndNext: () => void;
  readonly openNameEditor: (cardId: string) => void;
  readonly pickName: (name: ChordSymbol, cardId: string, source?: "chosen" | "auto") => void;
  readonly playCard: (kind: "source" | "card") => void;
  readonly scrollRef: MutableRefObject<HTMLDivElement | null>;
  readonly pxPerBeat: number;
  readonly maxPx: number;
  readonly minPx: number;
  readonly setZoom: Dispatch<SetStateAction<Zoom>>;
  readonly setCustomPx: Dispatch<SetStateAction<number>>;
}

/** P10.1 §5–§7 and P17-01/P17-02: the workspace's keys, and the wheel's sideways/zoom moves. */
export function useCorrectionShortcuts(options: CorrectionShortcutsOptions) {
  const {
    pointerUsedRef, rootRef, confirm, nameEditor, cardMenu, barMenu, selectedNotes, selected, selectedId,
    selectedIndex, present, progression, deleteFromProgression, mode, helpOpen, settingsOpen, saveRange, meter, totalBars,
    setHelpOpen, setSettingsOpen, setSelectedNotes, setSaveRange, setSelectedId,
    setHistory, setPreview, setFollow, setMode, runConfirm, closeCardMenu, closeBarMenu, toggleSong, stopFollow,
    undoOnce, redo, selectNotes, edit, selectCard, nextReview, goToStart, enterEdit, askMergeRuns, markAndNext,
    openNameEditor, pickName, playCard, scrollRef, pxPerBeat, maxPx, minPx, setZoom, setCustomPx, decideRange,
  } = options;

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const key = event.key;
      if (key === "Tab") { pointerUsedRef.current = false; return; }
      const releaseFocus = () => {
        const root = rootRef.current;
        const active = document.activeElement;
        if (pointerUsedRef.current && root && active instanceof HTMLElement && active !== root && root.contains(active) && !isEditable(active)) root.focus({ preventScroll: true });
      };
      const handled = () => { event.preventDefault(); if (key !== "Enter") releaseFocus(); };
      if (confirm) {
        // V434-R1 H-43: the confirmation dialog's buttons own Enter; taking it here ran the destructive action
        // while the safe default (cancel) had the focus.
        if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return;
        const active = document.activeElement;
        if (active instanceof HTMLButtonElement && active.closest('[role="dialog"]')) return;
        if (key === "Enter" && confirm !== "restart") { handled(); runConfirm(); }
        return;
      }
      if (nameEditor || event.defaultPrevented || event.isComposing || event.altKey || event.metaKey) return;
      if (cardMenu) { if (key === "Escape") { handled(); closeCardMenu(true); } return; }
      if (barMenu) { if (key === "Escape") { handled(); closeBarMenu(); } return; }
      // review #29: the workspace's own shortcut sheet keeps its keys (Escape / ?); any other dialog stops them.
      if (!helpOpen && isBackgroundKeyBlocked(event)) return;
      if (key === " " && !event.ctrlKey && !isEditable(event.target) && !inDialog(event.target)) { handled(); toggleSong(); return; }
      if (isEditable(event.target)) return;
      if (key === "Escape") releaseFocus();
      if (key === "Enter" && isPressable(event.target)) return;
      const ids = [...selectedNotes];
      if (event.ctrlKey) {
        const lower = key.toLowerCase();
        if (lower === "z" && !event.shiftKey) { handled(); undoOnce(); }
        else if ((lower === "z" && event.shiftKey) || lower === "y") { handled(); setHistory(redo); setPreview(undefined); }
        else if (lower === "a" && selected) { handled(); selectNotes(cardNoteIds(present, selected.id), "replace"); }
        else if ((key === "ArrowUp" || key === "ArrowDown") && ids.length) { handled(); edit((model) => movePitch(model, ids, key === "ArrowUp" ? 12 : -12)); }
        return;
      }
      if (event.shiftKey && (key === "ArrowRight" || key === "ArrowLeft") && !event.ctrlKey) {
        // V430-W5: the chosen card's bar starts the range; each press moves its end a bar (its start when it is
        // the first press). Escape drops the range, as before.
        if (!selected) return;
        handled();
        const bar = Math.floor(selected.start / meter + 1e-6) + 1;
        const delta = key === "ArrowRight" ? 1 : -1;
        const startBar = saveRange?.startBar ?? bar;
        const endBar = saveRange?.endBar ?? bar;
        decideRange({ startBar, endBar: Math.min(totalBars, Math.max(startBar, endBar + delta)) });
        return;
      }
      if (key === "ArrowUp" || key === "ArrowDown") {
        if (!ids.length) return;
        handled();
        edit((model) => movePitch(model, ids, key === "ArrowUp" ? 1 : -1));
      } else if (key === "ArrowRight") { handled(); stopFollow(); selectCard(present.cards[Math.min(present.cards.length - 1, selectedIndex + 1)]); }
      else if (key === "ArrowLeft") { handled(); stopFollow(); selectCard(present.cards[Math.max(0, selectedIndex - 1)]); }
      else if (key === "]") { handled(); stopFollow(); nextReview(1); }
      else if (key === "[") { handled(); stopFollow(); nextReview(-1); }
      else if (key === "f" || key === "F") { handled(); setFollow((value) => !value); }
      else if (key === "Home") { handled(); goToStart(); }
      else if (key === "End") { handled(); stopFollow(); selectCard(present.cards[present.cards.length - 1]); }
      else if (key === "?") { handled(); setHelpOpen((value) => !value); }
      else if (key === "Delete" && !ids.length && selected) {
        handled();
        if (progression) edit(model => deleteFromProgression(model, selected.id));
        else {
          const at = present.cards.findIndex((card) => card.id === selected.id);
          const keep = present.cards[at - 1] ?? present.cards[at + 1];
          edit((model) => deleteCard(model, selected.id, "extend-previous"));
          if (keep) setSelectedId(keep.id);
        }
      }
      else if ((key === "Delete" || key === "Backspace") && ids.length) { handled(); edit((model) => deleteNotes(model, ids)); }
      else if ((key === "r" || key === "R") && ids.length) { handled(); edit((model) => restoreNotes(model, ids)); }
      else if (key === "n" || key === "N") { handled(); if (progression && mode === "edit") setMode("check"); else enterEdit(); }
      else if ((key === "m" || key === "M") && event.shiftKey) { handled(); askMergeRuns(); }
      else if ((key === "m" || key === "M") && selected) { handled(); edit((model) => mergeWithNext(model, selected.id)); }
      else if ((key === "s" || key === "S") && selected) { handled(); edit((model) => splitCard(model, selected.id)); }
      else if (key === "y" || key === "Y") { handled(); markAndNext(); }
      else if (key === "F2" && selected) { handled(); openNameEditor(selected.id); }
      else if (/^[1-9]$/.test(key) && selected) {
        const name = (progression ? progression.namesFor(present, selected) : nameCandidatesFor(selected, present.notes.filter((note) => note.cardId === selected.id)))[Number(key) - 1];
        if (name) { handled(); pickName(name, selected.id); }
      }
      else if (key === "a" || key === "A") { handled(); playCard("source"); }
      else if (key === "b" || key === "B") { handled(); playCard("card"); }
      else if (key === "Enter") { handled(); setMode("check"); setSelectedNotes(new Set()); }
      else if (key === "Escape") {
        if (helpOpen) { handled(); setHelpOpen(false); }
        else if (settingsOpen) { handled(); setSettingsOpen(false); }
        else if (ids.length) { handled(); setSelectedNotes(new Set()); }
        else if (saveRange) { handled(); setSaveRange(undefined); }
        else if (selectedId !== undefined) { handled(); setSelectedId(undefined); }
      }
    }
    function onKeyUp(event: KeyboardEvent) {
      if (event.key === " " && !confirm && !nameEditor && !isEditable(event.target) && !inDialog(event.target)) event.preventDefault();
    }
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [askMergeRuns, barMenu, cardMenu, closeBarMenu, closeCardMenu, confirm, decideRange, edit, enterEdit, goToStart, helpOpen, markAndNext, nameEditor, nextReview, openNameEditor, pickName, playCard, present, progression, deleteFromProgression, runConfirm, selectCard, saveRange, settingsOpen, selectNotes, selected, selectedId, selectedIndex, selectedNotes, stopFollow, toggleSong, undoOnce, mode, redo, setFollow, setHelpOpen, setHistory, setMode, setPreview, setSaveRange, setSelectedId, setSelectedNotes, setSettingsOpen, meter, totalBars, pointerUsedRef, rootRef]);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return undefined;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey) {
        if (event.shiftKey) {
          event.preventDefault();
          verticalScroller(element).scrollBy({ top: event.deltaY || event.deltaX });
          return;
        }
        stopFollow();
        if (Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
        event.preventDefault();
        element.scrollLeft += event.deltaY;
        return;
      }
      event.preventDefault();
      const box = element.getBoundingClientRect();
      const pointerX = event.clientX - box.left;
      const beat = (element.scrollLeft + pointerX) / pxPerBeat;
      const next = Math.min(maxPx, Math.max(minPx, pxPerBeat * (event.deltaY < 0 ? 1.25 : 0.8)));
      setZoom("custom");
      setCustomPx(next);
      requestAnimationFrame(() => { element.scrollLeft = zoomScrollLeft(beat, pointerX, next); });
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, [maxPx, minPx, pxPerBeat, stopFollow, scrollRef, setZoom, setCustomPx]);
}
