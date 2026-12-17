import { useLayoutEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { paletteBounds, type SuggestionAnchor, type SuggestionLength } from "./NextChordPalette";
import { estimateKeyForSuggestions } from "../../domain/nextChordSuggestions/estimateKey";
import { keyChordsFor, textureOfChords } from "../../domain/nextChordSuggestions/harmonyTables";
import { parseSuggestionKey, suggestNextChords } from "../../domain/nextChordSuggestions/suggestNextChords";
import { planAppendTokens } from "../../domain/nextChordSuggestions/appendPlan";
import { buildTasteProfile, tasteHintsFor, type TasteBlock } from "../../domain/nextChordSuggestions/tasteProfile";
import {
  addKeyboardSlot,
  emptyKeyboardBar,
  flushKeyboardBar,
  followedSuggestionBeats,
  keyboardLengthInBeats,
  previousBarItems,
  type KeyboardBar,
  type KeyboardSlot,
} from "../../domain/textKeyboardEntry";
import type { ChordSymbol, ChordVoicingMemory } from "../../domain/types";
import { defaultCardNotes } from "../../domain/textCardSound";
import { parseUnifiedText, type UnifiedTextResult } from "../../domain/textUnified";
import type { TextProgressionEvent } from "../../domain/textProgression";

type ParseOptions = Parameters<typeof parseUnifiedText>[1];

export interface NextChordSuggestionsOptions {
  readonly input: string;
  readonly setInput: Dispatch<SetStateAction<string>>;
  readonly unified: UnifiedTextResult;
  readonly result: { readonly events: readonly TextProgressionEvent[] };
  readonly transportState: { readonly status: string };
  readonly playbackBpm: number;
  readonly keyDecision: { readonly key?: string | undefined };
  readonly vaultTasteBlocks?: readonly TasteBlock[] | undefined;
  readonly keyboardOn: boolean;
  readonly draftActive: boolean;
  readonly dockHistorySize: number;
  readonly saveBtn: { reset: () => void };
  readonly setSaved: (value: boolean) => void;
  readonly setSaveFailed: (value: boolean) => void;
  readonly setFollowTick: Dispatch<SetStateAction<number>>;
  readonly assignKeyboardVoicings: (nextText: string, beforeLength: number, chordNotes: readonly (readonly number[])[]) => unknown;
  readonly pushDockHistory: () => void;
  readonly parseOptions: () => ParseOptions;
  readonly onStop: () => void;
  readonly onPreview: (event: TextProgressionEvent, memory: ChordVoicingMemory | undefined, bpm: number) => void;
}

/** P25 V23 Stage 1: the 「次のコード」 palette, its open bar and its undo step (shared with the band's history). */
export function useNextChordSuggestions(options: NextChordSuggestionsOptions) {
  const {
    input, setInput, unified, result, transportState, playbackBpm, keyDecision, vaultTasteBlocks,
    keyboardOn, draftActive, dockHistorySize, saveBtn, setSaved, setSaveFailed, setFollowTick,
    assignKeyboardVoicings, pushDockHistory, parseOptions, onStop, onPreview,
  } = options;
  const [suggestionOpen, setSuggestionOpen] = useState(false);
  const [suggestionAnchor, setSuggestionAnchor] = useState<SuggestionAnchor>();
  const [suggestionBar, setSuggestionBar] = useState<KeyboardBar>(emptyKeyboardBar);
  const [suggestionLength, setSuggestionLength] = useState<SuggestionLength>("bar");
  const [suggestionRejected, setSuggestionRejected] = useState(false);
  // V26-3: until the person picks a length, it follows the bar before (beat by beat); a pick is kept while the palette is open.
  const [suggestionPinned, setSuggestionPinned] = useState(false);
  const suggestionLengthBeats = keyboardLengthInBeats(suggestionLength, unified.beatsPerBar);
  const previousItems = useMemo(() => previousBarItems(unified.slots), [unified.slots]);
  const previousItemsKey = previousItems.map((item) => `${item.start}:${item.beats}`).join(",");
  useLayoutEffect(() => {
    if (!suggestionOpen || suggestionPinned) return;
    const perBar = unified.beatsPerBar;
    setSuggestionLength((current) => {
      const beats = followedSuggestionBeats(previousItems, perBar, suggestionBar.filled, keyboardLengthInBeats(current, perBar));
      const next: SuggestionLength = beats === perBar ? "bar" : beats === 2 ? 2 : 1;
      return next === current ? current : next;
    });
  }, [suggestionOpen, suggestionPinned, suggestionBar.filled, previousItemsKey, unified.beatsPerBar]);
  const suggestionChords = useMemo(() => [
    ...unified.spans.map((span) => span.chord),
    ...suggestionBar.slots.filter((slot) => slot.kind === "chord" && slot.chord !== undefined).map((slot) => slot.chord!),
  ], [unified, suggestionBar]);
  // V25-4: the palette reads ONE key: the screen's key when it is decided, otherwise the estimate's first place.
  const screenSuggestionKey = useMemo(() => parseSuggestionKey(keyDecision.key), [keyDecision.key]);
  const suggestionKey = useMemo(() => screenSuggestionKey ?? estimateKeyForSuggestions(suggestionChords), [screenSuggestionKey, suggestionChords]);
  const suggestionTexture = useMemo(() => textureOfChords(suggestionChords), [suggestionChords]);
  const suggestionKeyChords = useMemo(() => suggestionKey === undefined ? [] : keyChordsFor(suggestionKey, suggestionTexture), [suggestionKey, suggestionTexture]);
  const suggestionCandidates = useMemo(() => {
    if (!suggestionOpen || suggestionChords.length === 0) return [];
    const tasteProfile = buildTasteProfile(vaultTasteBlocks ?? []);
    const hints = suggestionKey === undefined ? undefined : tasteHintsFor(tasteProfile, suggestionKey.mode);
    return suggestNextChords({
      chords: suggestionChords,
      ...(suggestionKey === undefined ? {} : { keySignature: `${["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"][suggestionKey.tonic]} ${suggestionKey.mode}` }),
      nextBarNumber: unified.bars.length + 1,
      beatsPerBar: unified.beatsPerBar,
      filledBeats: suggestionBar.filled,
      lengthBeats: suggestionLengthBeats,
      ...(hints === undefined ? {} : { taste: hints }),
    });
  }, [suggestionOpen, suggestionChords, suggestionKey, vaultTasteBlocks, unified.bars.length, unified.beatsPerBar, suggestionBar.filled, suggestionLengthBeats]);
  const suggestionVisible = unified.canConvert && unified.spans.length > 0 && !keyboardOn && !draftActive;

  const suggestionTrigger = useRef<HTMLElement>();

  function openSuggestions(rect: DOMRect, trigger?: HTMLElement) {
    suggestionTrigger.current = trigger;
    // V24-5/V26-1: the palette's sides are the preview's frame; its height is the whole working area.
    const frame = paletteBounds();
    setSuggestionAnchor({
      left: rect.left, top: rect.top, bottom: rect.bottom,
      viewportWidth: window.innerWidth, viewportHeight: window.innerHeight,
      ...(frame === undefined ? {} : { frame }),
    });
    setSuggestionPinned(false);
    setSuggestionLength("bar");
    setSuggestionOpen(true);
    setSuggestionRejected(false);
  }
  function closeSuggestions(flush = true) {
    if (flush && suggestionBar.slots.length > 0) flushSuggestionBar();
    setSuggestionOpen(false);
    setSuggestionBar(emptyKeyboardBar());
    setSuggestionRejected(false);
    const trigger = suggestionTrigger.current;
    suggestionTrigger.current = undefined;
    requestAnimationFrame(() => {
      const fallback = document.querySelector<HTMLElement>("[data-testid='text-suggestion-ghost']");
      const target = trigger?.isConnected ? trigger : fallback;
      target?.focus({ preventScroll: true });
    });
  }
  /** Closes: the open bar (its remaining beats held with `=`) goes into the text through the same five checks. */
  function flushSuggestionBar() {
    const flushed = flushKeyboardBar(suggestionBar, unified.beatsPerBar);
    if (flushed === undefined) return;
    const plan = planAppendTokens(input, flushed.tokens, parseOptions());
    if (plan === null) return;
    pushDockHistory();
    appendSuggestionBarText(plan.nextText, flushed.chords);
  }
  function appendSuggestionBarText(nextText: string, chordNotes: readonly (readonly number[])[]) {
    const beforeLength = input.length;
    setSuggestionBar(emptyKeyboardBar());
    setInput(nextText);
    setSaved(false); saveBtn.reset(); setSaveFailed(false);
    assignKeyboardVoicings(nextText, beforeLength, chordNotes);
    setFollowTick((tick) => tick + 1);
  }
  function addSuggestion(entry: { readonly chord: ChordSymbol; readonly label: string }) {
    const slot: KeyboardSlot = { kind: "chord", beats: suggestionLengthBeats, chord: entry.chord, notes: defaultCardNotes(entry.chord) };
    const placed = addKeyboardSlot(suggestionBar, slot, unified.beatsPerBar);
    if (placed.bar === suggestionBar) { setSuggestionRejected(true); return; }
    setSuggestionRejected(false);
    if (placed.completed === undefined) {
      setSuggestionBar(placed.bar);
      const remaining = unified.beatsPerBar - placed.bar.filled;
      if (remaining > 0 && remaining < suggestionLengthBeats) setSuggestionLength(remaining >= 2 ? 2 : 1);
      return;
    }
    const plan = planAppendTokens(input, placed.completed.tokens, parseOptions());
    if (plan === null) { setSuggestionRejected(true); return; }
    pushDockHistory();
    appendSuggestionBarText(plan.nextText, placed.completed.chords);
  }
  function previewSuggestion(entry: { readonly chord: ChordSymbol }) {
    const template = result.events[result.events.length - 1];
    if (template === undefined || transportState.status === "playing") return;
    onStop();
    onPreview({ ...template, chord: entry.chord, canonical: entry.chord.label }, undefined, playbackBpm);
  }
  const suggestionKeyLabel = suggestionKey === undefined ? "このキーのコード"
    : `${["C", "D♭", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"][suggestionKey.tonic]} ${suggestionKey.mode === "major" ? "メジャー" : "マイナー"}のコード`;

  return {
    suggestionOpen, suggestionAnchor, suggestionBar, suggestionLength, suggestionRejected, suggestionPinned,
    suggestionKey, suggestionKeyChords, suggestionCandidates, suggestionVisible, suggestionKeyLabel, dockHistorySize,
    openSuggestions, closeSuggestions, addSuggestion, previewSuggestion,
    setSuggestionLength, setSuggestionPinned,
  };
}
