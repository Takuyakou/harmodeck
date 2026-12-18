import { memo, useMemo } from "react";
import { useStore } from "zustand";
import {
  formatMidiNoteForDisplay,
  PianoKeyboardVisualizer,
  type KeyboardRange,
  type KeyboardOctaveConvention,
  type NoteAccidentalStyle,
} from "../music-keyboard";
import { createLiveNoteState, heldNotes, sustainedNotes } from "../../domain/liveMidi";
import type {
  PracticeMatchState,
  PracticeSessionLevel,
} from "../../domain/practice";
import { defaultLiveMidiStore } from "../../liveMidi/defaultLiveMidiStore";

interface PracticeKeyboardProps {
  range: KeyboardRange;
  octaveConvention?: KeyboardOctaveConvention;
  guideNotes: readonly number[];
  referenceBassNote?: number;
  leftHandGuideNotes?: readonly number[];
  rightHandGuideNotes?: readonly number[];
  allowedPitchClasses: readonly number[];
  requiredPitchClasses: readonly number[];
  level: PracticeSessionLevel;
  accidentalStyle?: NoteAccidentalStyle;
  matchState?: PracticeMatchState;
  concealNoteNames?: boolean;
  interactionMode?: "practice" | "neutral-monitor";
  centerWhenFitted?: boolean;
  fingerLabels?: ReadonlyMap<number, string>;
  readableFingerLabels?: boolean;
  fingerBadges?: boolean;
  keyboardLayout?: "default" | "wide-61" | "wide-88";
  compactSummary?: boolean;
  hideLegend?: boolean;
  /** A frozen result backdrop still shows the allowed guide but never reflects new live presses. */
  monitorLiveInput?: boolean;
  /** P23-32 K1: fill the box's remaining height (only the wide 88-key layout). */
  fillHeight?: boolean;
  appearance?: "default" | "dojo";
  colorGuideHands?: boolean;
  markScale?: number;
  /** Dojo appearance: the height the keys are drawn at, in pixels (128 when not given). */
  dojoHeight?: number;
  /** P23-23a B2: MIDI note numbers to draw red (the pressed keys the caller knows are wrong). Not given: as before. */
  foreignNotes?: readonly number[];
  /** P23-51: marks after a wrong answer (dojo appearance). */
  resultMarks?: ReadonlyMap<number, "hit" | "wrong" | "miss">;
  /** P25-10 I4: Voicing Loop's play-along — a right key green with ●, a wrong key red with × (default appearance). */
  playAlongMarks?: ReadonlyMap<number, "ok" | "wrong">;
  /**
   * V410-01-fix-1: keys still held from the card just passed. They are not foreign to the new card until the
   * player lifts them; after a note-off they leave this set and a fresh press is judged as usual.
   */
  /** V440: tint the keys with the hand colours (the 10-triad warm-up) and mark the frame/next key. */
  guideTint?: boolean;
  /** R6: use the hand colour as the key face only for an unplayed, revealed guide. */
  studioGuideFill?: boolean;
  /** V440-U1-FIX: draw the round answer dot on each guide key (off for the 10-triad warm-up). */
  showGuideDots?: boolean;
  frameNotes?: readonly number[];
  nextGuideNotes?: readonly number[];
  completedGuideNotes?: readonly number[];
  carryNotes?: readonly number[];
  commonGuideNotes?: readonly number[];
}

const copy = {
  ja: {
    input: "入力",
    missing: "あと",
    matched: "一致",
    foreign: "構成外音があります",
    notes: (count: number) => `${count}音`,
  },
} as const;
const NO_LIVE_INPUT = createLiveNoteState();
const ALL_PITCH_CLASSES = Object.freeze(Array.from({ length: 12 }, (_, index) => index));

export const PracticeKeyboard = memo(function PracticeKeyboard({
  range,
  octaveConvention = "fl-studio",
  guideNotes,
  referenceBassNote,
  leftHandGuideNotes = [],
  rightHandGuideNotes = [],
  allowedPitchClasses,
  requiredPitchClasses,
  level,
  accidentalStyle = "flat",
  matchState = "empty",
  concealNoteNames = false,
  interactionMode = "practice",
  centerWhenFitted = false,
  fingerLabels,
  readableFingerLabels = false,
  fingerBadges = false,
  keyboardLayout = "default",
  compactSummary = false,
  hideLegend = false,
  monitorLiveInput = true,
  fillHeight = false,
  appearance = "default",
  colorGuideHands = false,
  markScale = 1,
  dojoHeight,
  foreignNotes: forcedForeignNotes,
  resultMarks,
  playAlongMarks,
  carryNotes,
  commonGuideNotes,
  guideTint = false,
  studioGuideFill = false,
  showGuideDots = true,
  frameNotes = [],
  nextGuideNotes = [],
  completedGuideNotes,
}: PracticeKeyboardProps) {
  const liveNoteState = useStore(defaultLiveMidiStore, (state) => monitorLiveInput ? state.notes : NO_LIVE_INPUT);
  const currentHeldNotes = useMemo(() => heldNotes(liveNoteState), [liveNoteState]);
  const currentSustainedNotes = useMemo(
    () => sustainedNotes(liveNoteState),
    [liveNoteState],
  );
  const carry = useMemo(() => new Set(carryNotes ?? []), [carryNotes]);
  const heldPitchClasses = useMemo(
    () => new Set(currentHeldNotes.map(positivePitchClass)),
    [currentHeldNotes],
  );
  const missingPitchClasses = interactionMode === "neutral-monitor" ? [] : requiredPitchClasses.filter(
    (pitchClass) => !heldPitchClasses.has(positivePitchClass(pitchClass)),
  );
  const foreignHeldNotes = interactionMode === "neutral-monitor" ? [] : currentHeldNotes.filter(
    (note) => !carry.has(note) && !allowedPitchClasses.includes(positivePitchClass(note)),
  );
  const heldBassNote = currentHeldNotes[0];
  const displayGuideNotes = useMemo(() => referenceBassNote === undefined ? guideNotes
    : [...new Set([...guideNotes, referenceBassNote])], [guideNotes, referenceBassNote]);
  const guideBassNote = referenceBassNote ?? (guideNotes.length > 0 ? Math.min(...guideNotes) : undefined);
  const visualMatchState = matchState === "empty" ? "idle" : matchState;

  const compactWideLayout = keyboardLayout !== "default";
  // P23-32 K1: the wrapper has to pass the box's height down too, otherwise `h-full` inside the visualizer
  // resolves against an auto height and the keyboard falls back to its intrinsic 160–200px picture.
  const fillsHeight = fillHeight && keyboardLayout === "wide-88";
  return (
    <div className={compactWideLayout ? (fillsHeight ? "h-full min-w-0" : "min-w-0") : ""}>
      <PianoKeyboardVisualizer
        minMidiNote={range.minMidiNote}
        maxMidiNote={range.maxMidiNote}
        guideNotes={displayGuideNotes}
        leftHandGuideNotes={leftHandGuideNotes}
        rightHandGuideNotes={rightHandGuideNotes}
        heldNotes={currentHeldNotes}
        sustainedNotes={currentSustainedNotes}
        {...(carryNotes === undefined ? {} : { carryNotes })}
        {...(commonGuideNotes === undefined ? {} : { commonGuideNotes })}
        allowedPitchClasses={interactionMode === "neutral-monitor" ? ALL_PITCH_CLASSES : allowedPitchClasses}
        requiredPitchClasses={interactionMode === "neutral-monitor" ? [] : requiredPitchClasses}
        guideBassNote={guideBassNote}
        heldBassNote={heldBassNote}
        showGuide={level === 1}
        showCLabels
        octaveConvention={octaveConvention}
        accidentalStyle={accidentalStyle}
        matchState={visualMatchState}
        concealNoteNames={concealNoteNames}
        interactionMode={interactionMode}
        centerWhenFitted={centerWhenFitted}
        fingerLabels={fingerLabels}
        readableFingerLabels={readableFingerLabels}
        fingerBadges={fingerBadges}
        layout={keyboardLayout}
        hideLegend={hideLegend}
        fillHeight={fillHeight}
        appearance={appearance}
        colorGuideHands={colorGuideHands}
        guideTint={guideTint}
        studioGuideFill={studioGuideFill}
        showGuideDots={showGuideDots}
        frameNotes={frameNotes}
        nextGuideNotes={nextGuideNotes}
        completedGuideNotes={completedGuideNotes}
        markScale={markScale}
        {...(dojoHeight === undefined ? {} : { dojoHeight })}
        {...(forcedForeignNotes === undefined ? {} : { foreignNotes: forcedForeignNotes })}
        {...(resultMarks === undefined ? {} : { resultMarks })}
        {...(playAlongMarks === undefined ? {} : { playAlongMarks })}
      />
      {level === 1 && referenceBassNote !== undefined ? (
        <p className={`${compactWideLayout ? "mt-1" : "mt-2"} text-xs text-[var(--lv-text-muted)]`} data-testid="slash-bass-reference">
          {"BASS：独立したベース参照（左手の練習対象外）"}
          {` · ${formatMidiNoteForDisplay(referenceBassNote, "fl-studio", accidentalStyle)}`}
        </p>
      ) : null}
      <p
        className={`${compactSummary ? "sr-only" : compactWideLayout ? "mt-1 min-h-4 text-xs" : "mt-3 min-h-5 text-sm"} ${
          foreignHeldNotes.length > 0 ? "text-amber-200" : "text-[var(--lv-text-muted)]"
        }`}
        aria-live="polite"
      >
        {inputSummary({
          octaveConvention,
          accidentalStyle,
          foreignCount: foreignHeldNotes.length,
          guideNotes,
          heldNotes: currentHeldNotes,
          level,
          matchState,
          missingPitchClasses,
          neutralMonitor: interactionMode === "neutral-monitor",
        })}
      </p>
    </div>
  );
});

function inputSummary({
  octaveConvention,
  accidentalStyle,
  foreignCount,
  guideNotes,
  heldNotes: currentHeldNotes,
  level,
  matchState,
  missingPitchClasses,
  neutralMonitor,
}: {
  octaveConvention: KeyboardOctaveConvention;
  accidentalStyle: NoteAccidentalStyle;
  foreignCount: number;
  guideNotes: readonly number[];
  heldNotes: readonly number[];
  level: PracticeSessionLevel;
  matchState: PracticeMatchState;
  missingPitchClasses: readonly number[];
  neutralMonitor: boolean;
}): string {
  const text = copy.ja;
  if (neutralMonitor) {
    const input = currentHeldNotes.length > 0
      ? currentHeldNotes
        .map((note) => formatMidiNoteForDisplay(note, octaveConvention, accidentalStyle))
        .join(" · ")
      : "-";
    return `${text.input}: ${input}`;
  }
  if (foreignCount > 0 || matchState === "wrong") return text.foreign;
  if (matchState === "match") return text.matched;

  if (level === 1) {
    const input = currentHeldNotes.length > 0
      ? currentHeldNotes
        .map((note) => formatMidiNoteForDisplay(note, octaveConvention, accidentalStyle))
        .join(" · ")
      : "-";
    const missing = missingPitchClasses
      .map((pitchClass) => guideNotes.find(
        (note) => positivePitchClass(note) === positivePitchClass(pitchClass),
      ))
      .filter((note): note is number => note !== undefined)
      .map((note) => formatMidiNoteForDisplay(note, octaveConvention, accidentalStyle));
    return `${text.input}: ${input}${
      missing.length > 0 ? ` · ${text.missing}: ${missing.join(" · ")}` : ""
    }`;
  }

  if (level >= 4) {
    return `${text.input}: ${text.notes(currentHeldNotes.length)}`;
  }

  return `${text.input}: ${text.notes(currentHeldNotes.length)}${
    missingPitchClasses.length > 0
      ? ` · ${text.missing}: ${text.notes(missingPitchClasses.length)}`
      : ""
  }`;
}

function positivePitchClass(note: number): number {
  return ((note % 12) + 12) % 12;
}
