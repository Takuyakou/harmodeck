import { isBackgroundKeyBlocked } from "../ui/backgroundKeys";
import { useEffect, useMemo, useRef, useState, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import { createMidiInputPianoMonitor, type MidiInputPianoMonitor } from "../../audio/midiInputPianoMonitor";
import { connectMidiMonitorSoundEvents } from "../../audio/midiMonitorFeed";
import { defaultLiveMidiStore } from "../../liveMidi/defaultLiveMidiStore";
import { claimMidiMonitor } from "../../audio/midiMonitorClaims";
import { detectLiveChord } from "../../domain/liveMidi";
import { createChordLatch } from "../../domain/liveMidi/chordLatch";
import { liveNoteStateOf } from "../../domain/textCardRename";
import {
  addKeyboardSlot, appendKeyboardBar, emptyKeyboardBar, flushKeyboardBar, keyboardLengthInBeats, keyboardTextFits,
  pendingKeyboardBarText, type KeyboardBar, type KeyboardSlot,
} from "../../domain/textKeyboardEntry";
import type { KeyboardLengthChoice } from "./KeyboardEntryBand";
import { parseUnifiedText, type UnifiedTextResult } from "../../domain/textUnified";
import type { TextProgressionEvent } from "../../domain/textProgression";
import type { ChordSymbol, VoicingSnapshot } from "../../domain/types";
import { livePlayedSnapshot, type KeyboardSnapshot } from "./textCaptureHelpers";
import { textProgressionEventKey } from "../../domain/textProgressionDraft";
import { unifiedEvents } from "./textUnifiedView";

type ParseOptions = Parameters<typeof parseUnifiedText>[1];
type KeyboardLatchRef = MutableRefObject<ReturnType<typeof createChordLatch>>;

export interface TextKeyboardEntryOptions {
  readonly input: string;
  readonly setInput: Dispatch<SetStateAction<string>>;
  readonly unified: UnifiedTextResult;
  readonly result: { readonly events: readonly TextProgressionEvent[] };
  readonly keyboardOn: boolean;
  readonly setKeyboardOn: Dispatch<SetStateAction<boolean>>;
  readonly dockMidiOn: boolean;
  readonly setDockMidiOn: Dispatch<SetStateAction<boolean>>;
  readonly commitDockMidi: (notes: readonly number[]) => void;
  readonly draftActive: boolean;
  readonly helpOpen: boolean;
  readonly held: readonly number[];
  readonly keyboardLatch: KeyboardLatchRef;
  readonly setAttackVoicing: Dispatch<SetStateAction<ReadonlyMap<number, VoicingSnapshot>>>;
  readonly setSelectedEventKey: Dispatch<SetStateAction<string | undefined>>;
  readonly setSelectedAttackBeat: Dispatch<SetStateAction<number | undefined>>;
  readonly saveBtn: { reset: () => void };
  readonly setSaved: (value: boolean) => void;
  readonly setSaveFailed: (value: boolean) => void;
  readonly setFollowTick: Dispatch<SetStateAction<number>>;
  readonly parseOptions: () => ParseOptions;
  readonly addChordRef: MutableRefObject<(notes: readonly number[]) => void>;
}

export function useTextKeyboardEntry(options: TextKeyboardEntryOptions) {
  const {
    input, setInput, unified, result, keyboardOn, setKeyboardOn, dockMidiOn, setDockMidiOn,
    commitDockMidi, draftActive, helpOpen, held, keyboardLatch, setAttackVoicing, setSelectedEventKey,
    setSelectedAttackBeat, saveBtn, setSaved, setSaveFailed, setFollowTick, parseOptions, addChordRef,
  } = options;
  const monitorRef = useRef<MidiInputPianoMonitor>();
  const [keyboardLength, setKeyboardLength] = useState<1 | 2 | "bar">("bar");
  const [keyboardBar, setKeyboardBar] = useState<KeyboardBar>(emptyKeyboardBar);
  const [keyboardBase, setKeyboardBase] = useState("");
  const [keyboardStack, setKeyboardStack] = useState<readonly KeyboardSnapshot[]>([]);
  const [selectedPending, setSelectedPending] = useState<number>();
  const [heldChord, setHeldChord] = useState<{ readonly notes: readonly number[]; readonly chord?: ChordSymbol; readonly label?: string }>();

  // P24-06: one piano monitor while the keyboard entry is on; turning it off (or leaving) tidies it up.
  const listening = keyboardOn || dockMidiOn;
  // V430-FIX2 §1: the monitor is created asynchronously; this counts its arrivals so the keys below reach it.
  const [monitorGeneration, setMonitorGeneration] = useState(0);
  useMonitor(listening, monitorRef, keyboardLatch, setMonitorGeneration);
  useLatch(held, keyboardLatch, setHeldChord, addChordRef);
  // V431j: the keyboard sounds from the batch's events (velocity and fast presses included), not a note diff.
  useEffect(() => {
    const monitor = monitorRef.current;
    if (!monitor) return undefined;
    return connectMidiMonitorSoundEvents(monitor, { store: defaultLiveMidiStore });
  }, [monitorGeneration]);

  /** P24-06: a released chord becomes one slot of the open bar (and the bar joins the text when full). */
  function addKeyboardChord(notes: readonly number[]) {
    if (dockMidiOn) { commitDockMidi(notes); return; }
    if (!keyboardOn || draftActive) return;
    const detection = detectLiveChord(liveNoteStateOf(notes));
    if (detection.kind !== "chord") return;
    const beatsPerBar = unified.beatsPerBar;
    commitKeyboardSlot({
      kind: "chord",
      beats: keyboardLengthInBeats(keyboardLength, beatsPerBar),
      chord: detection.chord,
      notes: [...notes],
    });
  }
  addChordRef.current = addKeyboardChord;

  function commitKeyboardSlot(slot: KeyboardSlot) {
    const beatsPerBar = unified.beatsPerBar;
    const placed = addKeyboardSlot(keyboardBar, slot, beatsPerBar);
    if (placed.bar === keyboardBar) return;
    if (keyboardStack.length === 0) setKeyboardBase(input);
    if (placed.completed === undefined) {
      setKeyboardBar(placed.bar);
      setKeyboardStack((current) => [...current, { text: input, bar: placed.bar }]);
      setSelectedPending(placed.bar.slots.length - 1);
      setFollowTick((tick) => tick + 1);
      return;
    }
    if (!keyboardTextFits(input, placed.completed.tokens)) return;
    const nextText = appendKeyboardBar(input, placed.completed.tokens);
    appendKeyboardBarText(nextText, placed.completed.chords);
  }

  /** Applies a finished bar: the text grows, the bar empties, and the last new card is chosen. */
  function appendKeyboardBarText(nextText: string, chordNotes: readonly (readonly number[])[]) {
    const beforeLength = input.length;
    setKeyboardBar(emptyKeyboardBar());
    setSelectedPending(undefined);
    setKeyboardStack((current) => [...current, { text: nextText, bar: emptyKeyboardBar() }]);
    setInput(nextText);
    setSaved(false); saveBtn.reset(); setSaveFailed(false);
    assignKeyboardVoicings(nextText, beforeLength, chordNotes);
    setFollowTick((tick) => tick + 1);
  }

  /**
   * P24-fix-1: gives each appended attack the keys that were played for it. The sound is kept per attack
   * (absolute beat), so two presses of the same chord keep their own notes in the save.
   */
  function assignKeyboardVoicings(nextText: string, beforeLength: number, chordNotes: readonly (readonly number[])[]) {
    const next = parseUnifiedText(nextText, parseOptions());
    const nextEvents = unifiedEvents(next);
    const appended = next.slots.filter((slot) => (slot.kind === "attack" || slot.kind === "reattack")
      && slot.span.start >= beforeLength);
    const entries: Array<{ beat: number; event: TextProgressionEvent; chord: ChordSymbol; notes: readonly number[] }> = [];
    appended.forEach((slot, index) => {
      const span = next.spans.find((item) => slot.span.start >= item.sourceSpan.start
        && slot.span.start < Math.max(item.sourceSpan.end, item.sourceSpan.start + 1));
      const attack = span?.attacks.find((item) => item.span.start === slot.span.start);
      const event = nextEvents.find((item) => slot.span.start >= item.range.start
        && slot.span.start < Math.max(item.range.end, item.range.start + 1));
      const notes = chordNotes[index];
      if (span === undefined || attack === undefined || event === undefined
        || notes === undefined || notes.length < 2) return;
      entries.push({ beat: attack.beat, event, chord: span.chord, notes });
    });
    if (entries.length > 0) {
      setAttackVoicing((current) => {
        const map = new Map(current);
        for (const entry of entries) map.set(entry.beat, livePlayedSnapshot(entry.chord, entry.notes));
        return map;
      });
    }
    const last = entries[entries.length - 1];
    if (last !== undefined) {
      setSelectedEventKey(textProgressionEventKey(last.event));
      setSelectedAttackBeat(last.beat);
    }
    return entries;
  }

  /** Fills the open bar (the entry is closing or the Vault is being saved) and returns its new text. */
  function flushKeyboard(): { text: string; entries: readonly { beat: number; event: TextProgressionEvent; chord: ChordSymbol; notes: readonly number[] }[] } {
    const flushed = flushKeyboardBar(keyboardBar, unified.beatsPerBar);
    if (flushed === undefined || !keyboardTextFits(input, flushed.tokens)) return { text: input, entries: [] };
    const nextText = appendKeyboardBar(input, flushed.tokens);
    const beforeLength = input.length;
    setKeyboardBar(emptyKeyboardBar());
    setSelectedPending(undefined);
    setInput(nextText);
    setKeyboardStack((current) => [...current, { text: nextText, bar: emptyKeyboardBar() }]);
    const entries = assignKeyboardVoicings(nextText, beforeLength, flushed.chords);
    setFollowTick((tick) => tick + 1);
    return { text: nextText, entries };
  }

  /** P24-06: 「1 つ戻す」 — only while the input is still exactly what the keyboard wrote. */
  function undoKeyboard() {
    if (keyboardStack.length === 0) return;
    const current = keyboardStack[keyboardStack.length - 1]!;
    if (input !== current.text) return;
    const rest = keyboardStack.slice(0, -1);
    setKeyboardStack(rest);
    const previous = rest[rest.length - 1];
    if (previous === undefined) {
      setInput(keyboardBase);
      setKeyboardBar(emptyKeyboardBar());
      setSelectedPending(undefined);
    } else {
      setInput(previous.text);
      setKeyboardBar(previous.bar);
      setSelectedPending(previous.bar.slots.length > 0 ? previous.bar.slots.length - 1 : undefined);
    }
    setFollowTick((tick) => tick + 1);
  }

  const keyboardUndoEnabled = keyboardStack.length > 0
    && input === keyboardStack[keyboardStack.length - 1]!.text;

  function toggleKeyboard() {
    if (keyboardOn) {
      flushKeyboard();
      setKeyboardOn(false);
      setSelectedPending(undefined);
      setKeyboardStack([]);
      setKeyboardBase("");
      return;
    }
    setKeyboardOn(true);
    // C6: the two never listen at the same time.
    setDockMidiOn(false);
    setKeyboardStack([]);
    setKeyboardBase(input);
    setSelectedPending(undefined);
    setFollowTick((tick) => tick + 1);
  }

  const keyboardLengths = useMemo<readonly KeyboardLengthChoice[]>(() => {
    const beatsPerBar = unified.beatsPerBar;
    const remaining = beatsPerBar - keyboardBar.filled;
    const choices: KeyboardLengthChoice[] = [
      { value: "bar", label: "1 小節", keyCap: "1", disabled: beatsPerBar > remaining },
      { value: 1, label: "1 拍", keyCap: "3", disabled: remaining < 1 },
    ];
    if (beatsPerBar % 2 === 0) choices.splice(1, 0, { value: 2, label: "2 拍", keyCap: "2", disabled: remaining < 2 });
    return choices;
  }, [keyboardBar.filled, unified.beatsPerBar]);

  /** V20 もう一度 (R): the chord before, written as `%` — the same as typing `%` after it. */
  const repeatSource = [...keyboardBar.slots].reverse().find((slot) => slot.kind === "chord" && slot.chord !== undefined)?.chord
    ?? result.events[result.events.length - 1]?.chord;
  function repeatKeyboard() {
    if (repeatSource === undefined) return;
    commitKeyboardSlot({ kind: "chord", beats: keyboardLengthInBeats(keyboardLength, unified.beatsPerBar), chord: { ...repeatSource, label: "%" } });
  }
  const pendingText = keyboardOn ? pendingKeyboardBarText(keyboardBar, unified.beatsPerBar) : undefined;
  const pendingCards = keyboardBar.slots.map((slot) => slot.kind === "rest"
    ? { label: "_", rest: true }
    : slot.chord?.label === "%" ? { label: "%" } : { label: slot.chord?.label ?? "", voicing: "弾いた音" });

  useKeyboardShortcut({
    keyboardOn, helpOpen, keyboardLength, keyboardLengths, undoKeyboard, toggleKeyboard,
    commitKeyboardSlot, repeatKeyboard, setKeyboardLength, unified,
  });

  return {
    held, heldChord, keyboardLength, setKeyboardLength, keyboardBar, setKeyboardBar, keyboardBase, setKeyboardBase,
    keyboardStack, setKeyboardStack, selectedPending, setSelectedPending, keyboardLengths, keyboardUndoEnabled,
    repeatSource, repeatKeyboard, pendingText, pendingCards, addKeyboardChord, commitKeyboardSlot,
    assignKeyboardVoicings, flushKeyboard, undoKeyboard, toggleKeyboard,
  };
}

function useKeyboardShortcut(deps: {
  keyboardOn: boolean; helpOpen: boolean; keyboardLength: 1 | 2 | "bar"; keyboardLengths: readonly KeyboardLengthChoice[];
  undoKeyboard: () => void; toggleKeyboard: () => void; commitKeyboardSlot: (slot: KeyboardSlot) => void;
  repeatKeyboard: () => void; setKeyboardLength: Dispatch<SetStateAction<1 | 2 | "bar">>; unified: UnifiedTextResult;
}) {
  const { keyboardOn, helpOpen, keyboardLength, keyboardLengths, undoKeyboard, toggleKeyboard, commitKeyboardSlot, repeatKeyboard, setKeyboardLength, unified } = deps;
  useEffect(() => {
    if (!keyboardOn) return undefined;
    const inTypingField = (node: EventTarget | null) => node instanceof HTMLElement
      && node.closest("textarea, input, select, [contenteditable='true']") !== null;
    const onKey = (event: KeyboardEvent) => {
      // P25-05 D: the keys work only while the caret is not in a field the person is typing in.
      if (inTypingField(event.target) || inTypingField(document.activeElement) || isBackgroundKeyBlocked(event)) return;
      if (event.target instanceof Element && event.target.closest("[data-note-dock]")) return;
      if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "z") {
        event.preventDefault();
        undoKeyboard();
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === "Escape") {
        // 「?」 closes first (its own handler), then the entry stops.
        if (helpOpen) return;
        event.preventDefault();
        if (event.target instanceof Element) {
          event.target.closest(".lv-text-intake-pane")?.querySelector<HTMLButtonElement>("[data-text-keyboard-toggle]")
            ?.focus({ preventScroll: true });
        }
        toggleKeyboard();
        return;
      }
      if (event.key === "Backspace") {
        event.preventDefault();
        undoKeyboard();
        return;
      }
      if (event.key === "0") {
        event.preventDefault();
        commitKeyboardSlot({ kind: "rest", beats: keyboardLengthInBeats(keyboardLength, unified.beatsPerBar) });
        return;
      }
      if (event.key === "r" || event.key === "R") {
        event.preventDefault();
        repeatKeyboard();
        return;
      }
      const choice = keyboardLengths.find((item) => item.keyCap === event.key);
      if (choice !== undefined && !choice.disabled) {
        event.preventDefault();
        setKeyboardLength(choice.value);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });
}

function useMonitor(listening: boolean, monitorRef: MutableRefObject<MidiInputPianoMonitor | undefined>, keyboardLatch: KeyboardLatchRef, onCreated: Dispatch<SetStateAction<number>>) {
  useEffect(() => {
    if (!listening) {
      monitorRef.current?.dispose();
      monitorRef.current = undefined;
      keyboardLatch.current.reset();
      return undefined;
    }
    let cancelled = false;
    // V430-FIX3 §2: the text keyboard sounds the keys itself, so the app-wide sound steps aside.
    const releaseClaim = claimMidiMonitor();
    void createMidiInputPianoMonitor({
      onScheduled: (receivedAtMs) => defaultLiveMidiStore.getState().recordAudioScheduled(receivedAtMs),
    }).then((monitor) => {
      if (cancelled) { monitor.dispose(); return; }
      monitorRef.current?.dispose();
      monitorRef.current = monitor;
      onCreated((value) => value + 1);
    }).catch(() => undefined);
    return () => {
      cancelled = true;
      releaseClaim();
      monitorRef.current?.dispose();
      monitorRef.current = undefined;
    };
  }, [listening, keyboardLatch, monitorRef, onCreated]);
}

function useLatch(
  held: readonly number[],
  keyboardLatch: KeyboardLatchRef,
  setHeldChord: Dispatch<SetStateAction<{ readonly notes: readonly number[]; readonly chord?: ChordSymbol; readonly label?: string } | undefined>>,
  addChordRef: MutableRefObject<(notes: readonly number[]) => void>,
) {
  useEffect(() => {
    const update = keyboardLatch.current.update(held);
    if (held.length > 0) {
      const detection = detectLiveChord(liveNoteStateOf(held));
      setHeldChord({
        notes: [...update.candidate],
        ...(detection.kind === "chord" && detection.chord !== undefined
          ? { chord: detection.chord, label: detection.chord.label }
          : { label: detection.noteNames.join(" ") }),
      });
      return;
    }
    setHeldChord(undefined);
    if (update.committed !== undefined) addChordRef.current(update.committed);
  }, [held, keyboardLatch, setHeldChord, addChordRef]);
}
