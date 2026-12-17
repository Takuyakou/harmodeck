import { isBackgroundKeyBlocked } from "../ui/backgroundKeys";
import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { TextCardDock, type DockChip, type DockScope, type DockShapeButton } from "./TextCardDock";
import {
  buildDockCards, dockPositionText, requestedShapeName, SHAPE_KEY, SHAPE_LABEL, SHAPE_TITLE, usedShapeName, type DockCard,
} from "./textCardDockModel";
import {
  approachPrevious, CARD_MAX_NOTES, CARD_MIN_NOTES, cardKeyRoles, cardShapeMarkOf, cardSoundKindOf, createTextHandSnapshot,
  createTextShapeSnapshot, defaultCardNotes, invertDown, invertUp, shiftOctave,
} from "../../domain/textCardSound";
import {
  buildShapeVoicing, DEFAULT_GENERATED_SHAPE_OPTIONS, GENERATED_SHAPE_CHOICES, pickShapeForm, placementNotes,
  type GeneratedShapeChoice, type GeneratedShapeOptions, type VoicingShapeOptions,
} from "../../domain/voicingShapes";
import { displayChordLabel } from "../../ui/chordText";
import { keySignatureNoteName } from "../../domain/dockNoteSpelling";
import { renameForNotes } from "../../domain/textCardRename";
import { openMidiPanel } from "../../liveMidi/midiPanel";
import { textPreviewNotes } from "../../domain/textVoicingAvailability";
import { livePlayedSnapshot, typedChordEnd, addedTensionNoteName } from "./textCaptureHelpers";
import type { ChordSymbol, ChordVoicingMemory, VoicingSnapshot } from "../../domain/types";
import type { TextProgressionEvent } from "../../domain/textProgression";
import type { UnifiedTextResult } from "../../domain/textUnified";
import type { TextProgressionVoicingOverrides } from "../../domain/textProgressionDraft";
import { textProgressionEventKey } from "../../domain/textProgressionDraft";
import { roleColor as roleColorOf, splitShownChord } from "./TextUnifiedWorkspace";

interface DockHistoryEntry {
  readonly input: string;
  readonly attack: ReadonlyMap<number, VoicingSnapshot>;
  readonly overrides: TextProgressionVoicingOverrides;
  readonly selectedCardStart?: number;
  readonly selectedAttackBeat?: number;
  readonly selectedEventKey?: string;
}

export interface TextCardDockOptions {
  readonly input: string;
  readonly setInput: Dispatch<SetStateAction<string>>;
  readonly setReplacedFrom: Dispatch<SetStateAction<string | undefined>>;
  readonly unified: UnifiedTextResult;
  readonly result: { readonly events: readonly TextProgressionEvent[] };
  readonly selectedCardStart?: number | undefined;
  readonly setSelectedCardStart: Dispatch<SetStateAction<number | undefined>>;
  readonly dockOpen: boolean;
  readonly setDockOpen: (open: boolean) => void;
  readonly onReturnToCard: (start: number) => void;
  readonly selectedEventKey?: string | undefined;
  readonly setSelectedEventKey: Dispatch<SetStateAction<string | undefined>>;
  readonly selectedAttackBeat?: number | undefined;
  readonly setSelectedAttackBeat: Dispatch<SetStateAction<number | undefined>>;
  readonly attackVoicing: ReadonlyMap<number, VoicingSnapshot>;
  readonly setAttackVoicing: Dispatch<SetStateAction<ReadonlyMap<number, VoicingSnapshot>>>;
  readonly voicingOverrides: TextProgressionVoicingOverrides;
  readonly setVoicingOverrides: Dispatch<SetStateAction<TextProgressionVoicingOverrides>>;
  readonly memoryForAttack: (event: TextProgressionEvent | undefined, beat: number | undefined) => ChordVoicingMemory | undefined;
  readonly selectEvent: (event: TextProgressionEvent, beat?: number, cardStart?: number) => void;
  readonly transportState: { readonly status: string };
  readonly onStop: () => void;
  readonly onPreview: (event: TextProgressionEvent, memory: ChordVoicingMemory | undefined, bpm: number) => void;
  readonly playbackBpm: number;
  readonly saveBtn: { reset: () => void };
  readonly setSaved: (value: boolean) => void;
  readonly setSaveFailed: (value: boolean) => void;
  readonly notify?: ((notice: { message: string }) => void) | undefined;
  readonly midiView: { readonly connected: boolean };
  readonly harmony: ReadonlyMap<string, { readonly degree?: string; readonly role?: string }>;
  readonly confirmed: boolean;
  readonly showRomanNumerals: boolean;
  readonly keyDecision: { readonly key?: string | undefined };
  readonly held: readonly number[];
  readonly keyboardOn: boolean;
  readonly keyboardLatch: { current: { reset: () => void } };
  readonly suggestionOpenRef: { current: boolean };
  readonly helpOpen: boolean;
  readonly cardMenu: { readonly start: number } | undefined;
  readonly draftActive: boolean;
}

export function useTextCardDock(options: TextCardDockOptions) {
  const {
    input, setInput, setReplacedFrom, unified, result, selectedCardStart, setSelectedCardStart,
    dockOpen, setDockOpen, onReturnToCard, selectedEventKey, setSelectedEventKey, selectedAttackBeat, setSelectedAttackBeat, attackVoicing,
    setAttackVoicing, voicingOverrides, setVoicingOverrides, memoryForAttack, selectEvent, transportState, onStop, onPreview,
    playbackBpm, saveBtn, setSaved, setSaveFailed, notify, midiView, harmony, confirmed, showRomanNumerals,
    keyDecision, held, keyboardOn, keyboardLatch, suggestionOpenRef, helpOpen, cardMenu, draftActive,
  } = options;
  const [dockScope, setDockScope] = useState<DockScope>("one");
  const [dockMidiOn, setDockMidiOn] = useState(false);
  /** P25-04 C7: the band's sentence about the card's name (shown while that card is chosen). */
  const [dockNotice, setDockNotice] = useState<{ readonly start: number; readonly text: string; readonly color: string }>();
  /** C7: the chosen card only moved because its name was rewritten; keep the range (C5) and the sentence. */
  const dockStartShifted = useRef(false);
  const dockHistory = useRef<DockHistoryEntry[]>([]);
  const [dockHistorySize, setDockHistorySize] = useState(0);
  /** P26 1-5: the notes added on the band's keyboard, by the card's beat (they are named by the key signature). */
  const [keyAdded, setKeyAdded] = useState<ReadonlyMap<number, ReadonlySet<number>>>(new Map());

  const dockCards = useMemo(() => buildDockCards(unified, result.events), [unified, result.events]);
  const dockIndex = selectedCardStart === undefined ? -1 : dockCards.findIndex((card) => card.start === selectedCardStart);
  const dockCard = dockIndex < 0 ? undefined : dockCards[dockIndex];
  const chordCards = dockCards.filter((card) => !card.rest && card.event !== undefined);
  const sameCards = dockCard?.event === undefined ? []
    : chordCards.filter((card) => card.event!.canonical === dockCard.event!.canonical);
  const dockTargets: readonly DockCard[] = dockCard === undefined || dockCard.rest ? []
    : dockScope === "all" ? chordCards
    : dockScope === "same" && sameCards.length > 1 ? sameCards : [dockCard];

  // C5: another card means 「このカード」 again; C1: the chosen card is scrolled into view above the band.
  useEffect(() => {
    if (dockStartShifted.current) { dockStartShifted.current = false; return; }
    setDockScope("one");
    setDockNotice(undefined);
    if (dockCard === undefined) return;
    const node = document.querySelector<HTMLElement>(`[data-card-start="${dockCard.start}"]`);
    node?.scrollIntoView?.({ block: "nearest" });
  }, [dockCard?.start]);
  // C6: the entry stops when there is no card to enter into.
  useEffect(() => { if (dockCard === undefined || dockCard.rest) setDockMidiOn(false); }, [dockCard]);

  function dockSnapshotOf(card: DockCard): VoicingSnapshot | undefined {
    return card.event === undefined ? undefined : memoryForAttack(card.event, card.beat)?.practiceVoicingOverride;
  }
  function dockNotesOf(card: DockCard): number[] {
    return card.event === undefined ? [] : [...textPreviewNotes(card.event.chord, memoryForAttack(card.event, card.beat))];
  }
  function previousChordCard(card: DockCard): DockCard | undefined {
    const index = dockCards.indexOf(card);
    for (let i = index - 1; i >= 0; i -= 1) if (!dockCards[i]!.rest && dockCards[i]!.event !== undefined) return dockCards[i];
    return undefined;
  }
  /** The choice a card's buttons mark (C4); a card with no shape snapshot marks 基本. */
  function dockShapeOf(card: DockCard): GeneratedShapeOptions {
    if (card.event === undefined) return DEFAULT_GENERATED_SHAPE_OPTIONS;
    const snapshot = dockSnapshotOf(card);
    const kind = cardSoundKindOf(snapshot);
    if (kind === "hand" || kind === "live") return DEFAULT_GENERATED_SHAPE_OPTIONS;
    return cardShapeMarkOf(snapshot, card.event.chord).options;
  }
  /** C4 / N2「最初から」: the card holds a shape other than 基本, hand-edited notes or played notes. */
  function dockHasOwnSound(card: DockCard): boolean {
    const snapshot = dockSnapshotOf(card);
    if (snapshot === undefined || card.event === undefined) return false;
    if (cardSoundKindOf(snapshot) !== "shape") return true;
    return cardShapeMarkOf(snapshot, card.event.chord).options.shape !== "basic";
  }

  function selectDockCardStart(start: number) {
    setSelectedCardStart(start);
    setDockOpen(true);
  }
  function chooseDockCard(card: DockCard, audition = true) {
    if (card.event !== undefined && audition) { selectEvent(card.event, card.beat, card.start); return; }
    setSelectedCardStart(card.start);
    if (card.event !== undefined) { setSelectedEventKey(textProgressionEventKey(card.event)); setSelectedAttackBeat(card.beat); }
  }
  function moveDock(step: 1 | -1) {
    if (dockIndex < 0) return;
    const next = dockCards[dockIndex + step];
    if (next !== undefined) chooseDockCard(next);
  }
  function closeDock() {
    if (dockCard !== undefined) onReturnToCard(dockCard.start);
    setDockMidiOn(false);
    setDockOpen(false);
  }

  function auditionDock(card: DockCard, snapshot: VoicingSnapshot | undefined) {
    if (card.event === undefined || transportState.status === "playing") return;
    const memory = snapshot === undefined ? undefined : { practiceVoicingOverride: snapshot };
    if (textPreviewNotes(card.event.chord, memory).length === 0) return;
    onStop();
    onPreview(card.event, memory, playbackBpm);
  }
  /** C8: one step of the band (the text and every card's sound). */
  function pushDockHistory() {
    dockHistory.current = [...dockHistory.current, {
      input, attack: attackVoicing, overrides: voicingOverrides,
      selectedCardStart, selectedAttackBeat, selectedEventKey,
    }].slice(-40);
    setDockHistorySize(dockHistory.current.length);
  }
  function resetDockHistory() {
    dockHistory.current = [];
    setDockHistorySize(0);
  }
  function undoDock() {
    const last = dockHistory.current[dockHistory.current.length - 1];
    if (last === undefined) return;
    dockHistory.current = dockHistory.current.slice(0, -1);
    setDockHistorySize(dockHistory.current.length);
    setInput(last.input);
    setAttackVoicing(last.attack);
    setVoicingOverrides(last.overrides);
    setSelectedCardStart(last.selectedCardStart);
    setSelectedAttackBeat(last.selectedAttackBeat);
    setSelectedEventKey(last.selectedEventKey);
    setSaved(false); saveBtn.reset(); setSaveFailed(false);
  }
  /** Writes the cards' own sounds (undefined = back to the recommendation) as one undo step. */
  function writeDockSounds(updates: ReadonlyMap<number, VoicingSnapshot | undefined>): boolean {
    if (updates.size === 0) return false;
    pushDockHistory();
    setAttackVoicing((current) => {
      const next = new Map(current);
      updates.forEach((snapshot, beat) => { if (snapshot === undefined) next.delete(beat); else next.set(beat, snapshot); });
      return next;
    });
    setSaved(false); saveBtn.reset(); setSaveFailed(false);
    return true;
  }

  /** C4 / C5: a shape (or its parts) on the range's cards. 基本 means the card keeps nothing of its own. */
  function applyDockShape(make: (card: DockCard, selected: GeneratedShapeOptions) => GeneratedShapeOptions) {
    if (dockCard?.event === undefined || dockMidiOn) return;
    const selected = dockShapeOf(dockCard);
    const updates = new Map<number, VoicingSnapshot | undefined>();
    let fellBack = 0;
    for (const card of dockTargets) {
      const options = make(card, selected);
      if (options.shape === "basic") {
        if (dockSnapshotOf(card) !== undefined) updates.set(card.beat, undefined);
        continue;
      }
      const shapeOptions = options as VoicingShapeOptions;
      const snapshot = createTextShapeSnapshot(card.event!.chord, shapeOptions);
      if (snapshot === undefined) continue;
      if (buildShapeVoicing(card.event!.chord, shapeOptions).fellBack) fellBack += 1;
      updates.set(card.beat, snapshot);
    }
    if (!writeDockSounds(updates)) return;
    auditionDock(dockCard, updates.has(dockCard.beat) ? updates.get(dockCard.beat) : dockSnapshotOf(dockCard));
    if (dockScope === "all" && fellBack > 0) notify?.({ message: `${fellBack} 枚は、この形にできないので近い形で鳴らしています` });
  }
  function chooseDockShape(shape: GeneratedShapeChoice) {
    applyDockShape((_card, selected) => shape === "basic" ? DEFAULT_GENERATED_SHAPE_OPTIONS
      : { shape, tension: selected.tension, spread: selected.spread, rootlessOrder: "auto" });
  }
  function toggleDockPart(part: "tension" | "spread") {
    if (dockCard?.event === undefined) return;
    const selected = dockShapeOf(dockCard);
    if (selected.shape === "basic") return;
    const value = !selected[part];
    applyDockShape((card) => {
      const own = dockShapeOf(card);
      const base = own.shape === "basic" ? selected : own;
      return { ...base, [part]: value };
    });
  }
  function chooseDockForm(form: "A" | "B") {
    if (dockCard?.event === undefined || dockMidiOn) return;
    const options: VoicingShapeOptions = { ...(dockShapeOf(dockCard) as VoicingShapeOptions), shape: "rootless", rootlessOrder: form };
    const targets = dockScope === "same" && sameCards.length > 1 ? sameCards : [dockCard];
    const updates = new Map<number, VoicingSnapshot | undefined>();
    for (const card of targets) {
      const snapshot = createTextShapeSnapshot(card.event!.chord, options);
      if (snapshot !== undefined) updates.set(card.beat, snapshot);
    }
    if (writeDockSounds(updates)) auditionDock(dockCard, updates.get(dockCard.beat));
  }

  /** C4: inversion / height / approach — notes moved from each card's own notes, kept as hand-edited notes. */
  function applyDockNotes(move: (notes: readonly number[], card: DockCard, previous: readonly number[]) => number[] | undefined) {
    if (dockCard?.event === undefined || dockMidiOn) return;
    const updates = new Map<number, VoicingSnapshot | undefined>();
    const moved = new Map<number, number[]>();
    const notesNow = (card: DockCard): number[] => moved.get(card.beat) ?? dockNotesOf(card);
    if (dockScope === "same" && sameCards.length > 1) {
      const previous = previousChordCard(dockCard);
      const result = move(dockNotesOf(dockCard), dockCard, previous === undefined ? [] : dockNotesOf(previous));
      if (result === undefined) return;
      for (const card of sameCards) {
        const snapshot = createTextHandSnapshot(card.event!.chord, result);
        if (snapshot !== undefined) updates.set(card.beat, snapshot);
      }
    } else {
      for (const card of dockTargets) {
        const previous = previousChordCard(card);
        const result = move(notesNow(card), card, previous === undefined ? [] : notesNow(previous));
        if (result === undefined) continue;
        moved.set(card.beat, result);
        const snapshot = createTextHandSnapshot(card.event!.chord, result);
        if (snapshot !== undefined) updates.set(card.beat, snapshot);
      }
    }
    if (writeDockSounds(updates)) auditionDock(dockCard, updates.get(dockCard.beat) ?? dockSnapshotOf(dockCard));
  }
  function invertDock(direction: 1 | -1) {
    applyDockNotes((notes, card) => direction === 1 ? invertUp(notes, card.event!.chord) : invertDown(notes, card.event!.chord));
  }
  function octaveDock(direction: 1 | -1) {
    applyDockNotes((notes) => shiftOctave(notes, direction));
  }
  function approachDock() {
    applyDockNotes((notes, card, previous) => approachPrevious(notes, previous, card.event!.chord));
  }
  function resetDock() {
    if (dockCard?.event === undefined || dockMidiOn) return;
    const updates = new Map<number, VoicingSnapshot | undefined>();
    for (const card of dockTargets) if (dockHasOwnSound(card)) updates.set(card.beat, undefined);
    if (writeDockSounds(updates)) auditionDock(dockCard, undefined);
  }

  /**
   * C3 / C6 / C7: new notes for the chosen card (and its same-name cards in 「同じ」). The name is read again
   * from the notes; a new name rewrites the typed text of those cards. Sounds and text are one undo step.
   * Returns how far a card that starts at `start` moved in the text.
   */
  function applyDockPlayedNotes(notes: readonly number[], make: (chord: ChordSymbol, notes: readonly number[]) => VoicingSnapshot | undefined): (start: number) => number {
    const card = dockCard!;
    const event = card.event!;
    const targets = dockScope === "same" && sameCards.length > 1 ? sameCards : [card];
    const rename = renameForNotes(event.chord, dockNotesOf(card), notes);
    const updates = new Map<number, VoicingSnapshot | undefined>();
    for (const target of targets) {
      const snapshot = make(rename.kind === "rename" ? rename.chord : target.event!.chord, notes);
      if (snapshot !== undefined) updates.set(target.beat, snapshot);
    }
    const unchanged = () => 0;
    if (updates.size === 0) return unchanged;
    pushDockHistory();
    setAttackVoicing((current) => {
      const next = new Map(current);
      updates.forEach((snapshot, beat) => { if (snapshot !== undefined) next.set(beat, snapshot); });
      return next;
    });
    setSaved(false); saveBtn.reset(); setSaveFailed(false);
    const oldName = displayChordLabel(event.canonical);
    if (rename.kind !== "rename") {
      setDockNotice(rename.kind === "unread"
        ? { start: card.start, text: `音から名前を決められません(${oldName} のまま)`, color: "#ffd166" }
        : undefined);
      return unchanged;
    }
    // Each typed place once (a repeat like `x2` shares its characters), rewritten from the end.
    const places = [...new Map(targets.map((target) => [target.start, typedChordEnd(input, target.start, target.end)])).entries()]
      .sort((left, right) => right[0] - left[0]);
    let text = input;
    for (const [start, end] of places) text = text.slice(0, start) + rename.label + text.slice(end);
    const shift = (start: number) => places.reduce((sum, [from, to]) => sum + (to <= start ? rename.label.length - (to - from) : 0), 0);
    setInput(text);
    setReplacedFrom(undefined);
    const movedStart = card.start + shift(card.start);
    if (movedStart !== card.start) { dockStartShifted.current = true; setSelectedCardStart(movedStart); }
    setSelectedEventKey(undefined);
    setDockNotice({ start: movedStart, text: `入力の ${oldName} を ${displayChordLabel(rename.label)} に書き換えました`, color: "#8bd7ff" });
    return shift;
  }

  /** C3: a key adds or removes one note on the chosen card (and its same-name cards in 「同じ」). */
  function toggleDockKey(note: number) {
    if (dockCard?.event === undefined || dockMidiOn) return;
    const notes = dockNotesOf(dockCard);
    const next = notes.includes(note) ? notes.filter((value) => value !== note) : [...notes, note].sort((a, b) => a - b);
    if (next.length < CARD_MIN_NOTES || next.length > CARD_MAX_NOTES) return;
    const adding = !notes.includes(note);
    const beats = (dockScope === "same" && sameCards.length > 1 ? sameCards : [dockCard]).map((card) => card.beat);
    setKeyAdded((current) => {
      const map = new Map(current);
      for (const beat of beats) {
        const set = new Set(map.get(beat));
        if (adding) set.add(note); else set.delete(note);
        map.set(beat, set);
      }
      return map;
    });
    applyDockPlayedNotes(next, (chord, values) => createTextHandSnapshot(chord, values));
    auditionDock(dockCard, createTextHandSnapshot(dockCard.event.chord, next));
  }

  /** C6: a released chord of 2–10 notes enters the chosen card and the next card is chosen. */
  function commitDockMidi(notes: readonly number[]) {
    if (dockCard?.event === undefined || notes.length < CARD_MIN_NOTES || notes.length > CARD_MAX_NOTES) return;
    const sortedNotes = [...notes].sort((a, b) => a - b);
    const shift = applyDockPlayedNotes(sortedNotes, (chord, values) => livePlayedSnapshot(chord, values));
    const next = chordCards.find((card) => card.beat > dockCard.beat);
    if (next === undefined) { setDockMidiOn(false); return; }
    setSelectedCardStart(next.start + shift(next.start));
    setSelectedAttackBeat(next.beat);
    if (next.event !== undefined) setSelectedEventKey(textProgressionEventKey(next.event));
  }
  function toggleDockMidi() {
    if (keyboardOn || !dockOpen || dockCard?.event === undefined) return;
    keyboardLatch.current.reset();
    setDockMidiOn((on) => !on);
  }

  // C9: the band's keys, only outside text fields and while no dialog or menu is open. P25 V23: the panel's
  // history still answers Ctrl+Z outside the fields when the band is closed (the proposal's §6.3).
  useEffect(() => {
    if (draftActive || suggestionOpenRef.current) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || isBackgroundKeyBlocked(event) || event.altKey) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      // Selecting a preview card also selects its span in the source textarea.
      // Let Esc return to that card without taking editing/IME shortcuts.
      const leavePreview = event.key === "Escape" && !event.isComposing && !suggestionOpenRef.current
        && target?.matches('[data-testid="text-progression-input"]') && !document.querySelector("[role='menu']");
      if (!leavePreview && target?.closest("textarea, input, select, [contenteditable='true']")) return;
      // Existing shortcuts belong to the left entry while it is listening, unless focus is in the right note editor.
      if (keyboardOn && !target?.closest("[data-note-dock]")) return;
      if (event.key === "Escape") {
        if (!dockOpen || dockCard === undefined || helpOpen || cardMenu !== undefined) return;
        event.preventDefault();
        if (dockMidiOn) setDockMidiOn(false); else closeDock();
        return;
      }
      if (helpOpen || cardMenu !== undefined || document.querySelector("[role='menu']")) return;
      const ctrl = event.ctrlKey || event.metaKey;
      if (ctrl) {
        if (!event.shiftKey && event.key.toLowerCase() === "z" && dockHistory.current.length > 0) { event.preventDefault(); undoDock(); }
        return;
      }
      const key = event.key;
      if (!dockOpen || dockCard === undefined) return;
      if (key === "ArrowLeft" || key === "ArrowRight") { event.preventDefault(); moveDock(key === "ArrowLeft" ? -1 : 1); return; }
      if (dockCard.rest) return;
      if (key === "ArrowUp" || key === "ArrowDown") {
        event.preventDefault();
        const direction = key === "ArrowUp" ? 1 : -1;
        if (event.shiftKey) octaveDock(direction); else invertDock(direction);
        return;
      }
      if (/^[1-5]$/.test(key)) { event.preventDefault(); chooseDockShape(GENERATED_SHAPE_CHOICES[Number(key) - 1]!); return; }
      if (key === "s" || key === "S") { event.preventDefault(); approachDock(); return; }
      if (key === "m" || key === "M") { event.preventDefault(); toggleDockMidi(); return; }
      if (key === "Enter") {
        if (target?.closest("button, a, [role='button']")) return;
        event.preventDefault();
        auditionDock(dockCard, dockSnapshotOf(dockCard));
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });

  function renderDock(card: DockCard) {
    const event = card.event;
    if (card.rest || event === undefined) {
      return <TextCardDock {...dockBaseProps(card)} rest />;
    }
    const chord = event.chord;
    const snapshot = dockSnapshotOf(card);
    const kind = cardSoundKindOf(snapshot);
    const notes = dockNotesOf(card);
    const previous = previousChordCard(card);
    const shape = dockShapeOf(card);
    const ownShape = kind !== "hand" && kind !== "live";
    const basic = shape.shape === "basic";
    const result = basic ? undefined : buildShapeVoicing(chord, shape as VoicingShapeOptions);
    const form = (() => {
      if (result === undefined) return null;
      const parsed = snapshot?.extractorVersion?.match(/:(A|B)$/)?.[1] as "A" | "B" | undefined;
      return parsed ?? pickShapeForm(result, shape.rootlessOrder)?.form ?? null;
    })();
    const sourceText = kind === "live" ? "鍵盤で弾いた音" : kind === "hand" ? "手で直した音"
      : `おすすめの形 · ${result?.fellBack ? usedShapeName(result.used) : requestedShapeName(shape)}${result?.used.startsWith("rootless") && form ? ` ${form}` : ""}`;
    const sourceColor = kind === "live" ? "#8bd7ff" : kind === "hand" ? "#c9b7ff" : "#a5b2c6";
    // V15: the fallback reads 「代わり:<the shape it plays>」 on one line; the long words are its title.
    const notice = dockNotice !== undefined && dockNotice.start === card.start ? { text: dockNotice.text, color: dockNotice.color, title: dockNotice.text }
      : !ownShape || result === undefined ? undefined
      : result.used === "legacy" ? { text: `代わり:${usedShapeName(result.used)}`, color: "#a5b2c6", title: "このコードは形で作れないので、今までの作り方の音で鳴らしています" }
      : result.fellBack ? { text: `代わり:${usedShapeName(result.used)}`, color: "#a5b2c6", title: `${displayChordLabel(event.canonical)} は ${SHAPE_LABEL[shape.shape]} にできないので、${usedShapeName(result.used)} で鳴らしています` }
      : undefined;
    const shapes: DockShapeButton[] = GENERATED_SHAPE_CHOICES.map((id) => {
      const on = ownShape && shape.shape === id;
      if (id === "basic") {
        return { id, label: SHAPE_LABEL[id], key: SHAPE_KEY[id], on, direct: true, title: SHAPE_TITLE[id], notes: defaultCardNotes(chord) };
      }
      const built = buildShapeVoicing(chord, { tension: shape.tension, spread: shape.spread, rootlessOrder: shape.rootlessOrder, shape: id });
      const choice = pickShapeForm(built, shape.rootlessOrder);
      return {
        id, label: SHAPE_LABEL[id], key: SHAPE_KEY[id], on, direct: !built.fellBack,
        title: `${SHAPE_TITLE[id]}${built.fellBack ? `(このコードでは ${usedShapeName(built.used)} で鳴る)` : ""}`,
        notes: choice === undefined ? [] : placementNotes(choice.staticChoice),
      };
    });
    const added = shape.shape === "shell" ? buildShapeVoicing(chord, { ...(shape as VoicingShapeOptions), tension: true }).addedTension : undefined;
    const addedName = added === undefined ? undefined
      : `+${added.replace(/b/g, "♭").replace(/#/g, "♯")}(${addedTensionNoteName(chord, added)})`;
    const tension: DockChip = {
      on: ownShape && shape.tension && shape.shape === "shell" && added !== undefined,
      disabled: shape.shape !== "shell" || added === undefined,
      sub: basic ? "—" : shape.shape !== "shell" ? "入り済み" : addedName ?? "なし",
      title: basic ? "基本は今までどおりの音なので、部品は付けられません"
        : shape.shape !== "shell" ? `${SHAPE_LABEL[shape.shape]} は、はじめからテンションが入っています`
        : addedName !== undefined ? `このコードには ${addedName.slice(1)} を 1 音足します(9・11・13 のうち合う音)`
        : "コード名にもうテンションがあるので、足す音はありません",
    };
    const spreadOk = shape.shape === "shell" || shape.shape === "rootless";
    const spread: DockChip = {
      on: ownShape && shape.spread && spreadOk, disabled: !spreadOk, sub: "左 R・5",
      title: spreadOk ? "左手をルート+5 度に広げ、右手を上に離す" : "シェルとルートレスの時だけ使えます",
    };
    const forms = ownShape && result !== undefined && shape.shape === "rootless" && result.used.startsWith("rootless")
      ? (["A", "B"] as const).map((name) => {
          const placeable = result.forms.some((item) => item.form === name);
          return { form: name, on: form === name, disabled: !placeable, ...(placeable ? {} : { title: `このコードでは ${name} の並びは範囲に入りません` }) };
        })
      : undefined;
    // P26 1-5: a hand card's notes written in `{ }` keep the written name; notes added on the keyboard follow the key signature.
    const written = kind === "hand" ? unified.normalized.voicings.find((voicing) => voicing.rawStart === event.range.start)?.names : undefined;
    const keyed = kind === "hand" ? keyAdded.get(card.beat) : undefined;
    const noteNames = new Map<number, string>();
    for (const note of notes) {
      const name = keyed?.has(note) ? keySignatureNoteName(note, keyDecision.key ?? "C major") : written?.get(note);
      if (name !== undefined) noteNames.set(note, name);
    }
    const scopeTargets = dockScope === "all" ? chordCards : dockScope === "same" && sameCards.length > 1 ? sameCards : [card];
    return <TextCardDock {...dockBaseProps(card)} rest={false}
      notes={notes} heldNotes={held} previousNotes={previous === undefined ? [] : dockNotesOf(previous)}
      chord={chord}
      {...(previous?.event === undefined ? {} : { previousName: displayChordLabel(previous.event.canonical) })}
      noteNames={noteNames}
      roles={cardKeyRoles(chord)} sourceText={sourceText} sourceColor={sourceColor}
      {...(notice === undefined ? {} : { notice })}
      shapes={shapes} tension={tension} spread={spread} {...(forms === undefined ? {} : { forms })}
      approachDisabled={dockScope !== "all" && previous === undefined}
      resetEnabled={scopeTargets.some(dockHasOwnSound)} />;
  }

  function dockBaseProps(card: DockCard) {
    const event = card.event;
    const own = event !== undefined && confirmed && showRomanNumerals ? harmony.get(String(event.range.start)) : undefined;
    const label = event === undefined ? "" : displayChordLabel(event.canonical);
    const split = splitShownChord(label);
    const name = label;
    return {
      ...(own?.degree ? { degree: own.degree } : {}),
      degreeColor: roleColorOf(own?.role),
      root: split.root, quality: split.quality, position: dockPositionText(card),
      screenKey: keyDecision.key ?? "C major",
      scope: dockScope,
      scopes: [
        { id: "one" as const, label: "このカード", title: "このカードだけを直します" },
        ...(sameCards.length > 1 ? [{ id: "same" as const, label: `同じ ${name} · ${sameCards.length} 枚`, shortLabel: `同じ ${name}`, title: `同じ ${name} を、このカードの音にそろえて直します` }] : []),
        { id: "all" as const, label: `ぜんぶ · ${chordCards.length} 枚`, shortLabel: "ぜんぶ", title: `形・転回・高さが ${chordCards.length} 枚ぜんぶに効きます(1 枚ずつ、今の音から動きます)。鍵盤での足し引きは、このカードだけです` },
      ],
      undoEnabled: dockHistorySize > 0,
      midiOn: dockMidiOn, midiConnected: midiView.connected, midiInputBusy: keyboardOn,
      notes: [] as number[], heldNotes: [] as number[], previousNotes: [] as number[],
      sourceText: "", sourceColor: "#a5b2c6",
      shapes: [] as DockShapeButton[],
      tension: { on: false, disabled: true, sub: "", title: "" }, spread: { on: false, disabled: true, sub: "", title: "" },
      approachDisabled: true, resetEnabled: false,
      onPrev: () => moveDock(-1), onNext: () => moveDock(1),
      onScope: (scope: DockScope) => setDockScope(scope),
      onUndo: undoDock, onToggleMidi: toggleDockMidi,
      onConnectMidi: () => openMidiPanel(),
      onPlay: () => auditionDock(card, dockSnapshotOf(card)),
      onClose: closeDock, onKey: toggleDockKey,
      onShape: chooseDockShape, onTension: () => toggleDockPart("tension"), onSpread: () => toggleDockPart("spread"),
      onForm: chooseDockForm, onInvert: invertDock, onOctave: octaveDock, onApproach: approachDock, onReset: resetDock,
    };
  }

  return {
    dockCards, dockIndex, dockCard, chordCards, sameCards, dockTargets,
    dockScope, dockMidiOn, dockNotice, dockHistorySize,
    setDockScope, setDockMidiOn, resetDockHistory, pushDockHistory, undoDock,    selectDockCardStart, closeDock, commitDockMidi, toggleDockMidi, renderDock, dockBaseProps,
  };
}
