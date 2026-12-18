import { memo, useEffect, useMemo, useRef, useState } from "react";
import {
  createPianoKeyboardGeometry,
  KEYBOARD_HEIGHT,
} from "./keyboardGeometry";
import { createKeyboardDisplayState, pianoKeyVisualState } from "./keyVisualState";
import { notesOutsideKeyboardRange } from "./keyboardRange";
import { formatMidiNoteForDisplay } from "./noteDisplay";
import { PianoKey } from "./PianoKey";
import type {
  NoteAccidentalStyle,
  KeyboardOctaveConvention,
  PianoKeyVisualState,
} from "./types";

export interface PianoKeyboardVisualizerProps {
  minMidiNote: number;
  maxMidiNote: number;
  guideNotes: readonly number[];
  leftHandGuideNotes?: readonly number[];
  rightHandGuideNotes?: readonly number[];
  heldNotes: readonly number[];
  sustainedNotes: readonly number[];
  allowedPitchClasses: readonly number[];
  requiredPitchClasses: readonly number[];
  guideBassNote?: number;
  heldBassNote?: number;
  showGuide: boolean;
  showCLabels: boolean;
  octaveConvention: KeyboardOctaveConvention;
  accidentalStyle?: NoteAccidentalStyle;
  matchState?: "idle" | "partial" | "match" | "wrong";
  concealNoteNames?: boolean;
  interactionMode?: "practice" | "neutral-monitor";
  centerWhenFitted?: boolean;
  fingerLabels?: ReadonlyMap<number, string>;
  /** Keep Voicing Loop's finger labels readable while its 88 keys fill a short pane. */
  readableFingerLabels?: boolean;
  fingerBadges?: boolean;
  layout?: "default" | "wide-61" | "wide-88";
  hideLegend?: boolean;
  /** P23-32 K1: fill the box's remaining height (only the wide 88-key layout). */
  fillHeight?: boolean;
  appearance?: "default" | "dojo";
  colorGuideHands?: boolean;
  /** V440: tint the keys themselves with the hand colour; `frameNotes` are the light octave frame. */
  guideTint?: boolean;
  /** R6: use the hand colour as the key face only for an unplayed, revealed guide. */
  studioGuideFill?: boolean;
  /** V440-U1-FIX: suppress the round answer dot (the 10-triad warm-up uses only the frame, fill and next border). */
  showGuideDots?: boolean;
  frameNotes?: readonly number[];
  nextGuideNotes?: readonly number[];
  completedGuideNotes?: readonly number[];
  markScale?: number;
  /** Dojo appearance only: the height the keys are drawn at, in pixels (128 as before). The drawing is not stretched: the
   * caller makes the `svg` this high, and the keys keep their proportions. */
  dojoHeight?: number;
  /** P23-51 (dojo only): a mark per MIDI note after a wrong answer (see PianoKey's `resultMark`). Absent: as before. */
  resultMarks?: ReadonlyMap<number, "hit" | "wrong" | "miss">;
  /** P25-10 I4: the play-along marks (default appearance only). */
  playAlongMarks?: ReadonlyMap<number, "ok" | "wrong">;
  /**
   * P23-23a B2: MIDI note numbers to draw as foreign (`held-foreign`), key by key, when the caller knows which
   * pressed keys are wrong. Absent: the picture is exactly what it was.
   */
  foreignNotes?: readonly number[];
  /** V410-01-fix-1: still-held notes from the previous card; drawn as held, never as foreign. */
  carryNotes?: readonly number[];
  commonGuideNotes?: readonly number[];
}

const copy = {
  ja: {
    guide: "お手本",
    leftGuide: "左手の目安",
    rightGuide: "右手の目安",
    held: "押鍵中",
    foreign: "構成外",
    sustain: "ペダル保持",
    outside: "範囲外の入力",
    outsideCount: (count: number) => `${count}音`,
    region: "ピアノ鍵盤",
    keyboard: (count: number, guide: number, held: number, foreign: number, sustained: number) =>
      `${count}鍵のピアノ鍵盤。お手本${guide}音、押鍵中${held}音、構成外${foreign}音、ペダル保持${sustained}音。`,
    neutralKeyboard: (count: number, guide: number, held: number, sustained: number) =>
      `${count}鍵のピアノ鍵盤。お手本${guide}音、押鍵中${held}音、ペダル保持${sustained}音。`,
  },
} as const;

export const PianoKeyboardVisualizer = memo(function PianoKeyboardVisualizer({
  minMidiNote,
  maxMidiNote,
  guideNotes,
  leftHandGuideNotes = [],
  rightHandGuideNotes = [],
  heldNotes,
  sustainedNotes,
  allowedPitchClasses,
  requiredPitchClasses: _requiredPitchClasses,
  guideBassNote,
  heldBassNote,
  showGuide,
  showCLabels,
  octaveConvention,
  accidentalStyle = "flat",
  matchState = "idle",
  concealNoteNames = false,
  interactionMode = "practice",
  centerWhenFitted = false,
  fingerLabels,
  readableFingerLabels = false,
  fingerBadges = false,
  layout = "default",
  hideLegend = false,
  fillHeight = false,
  appearance = "default",
  colorGuideHands = false,
  guideTint = false,
  studioGuideFill = false,
  showGuideDots = true,
  frameNotes = [],
  nextGuideNotes = [],
  completedGuideNotes,
  markScale = 1,
  dojoHeight = 128,
  foreignNotes,
  resultMarks,
  playAlongMarks,
  carryNotes,
  commonGuideNotes,
}: PianoKeyboardVisualizerProps) {
  const text = copy.ja;
  const range = useMemo(
    () => ({ minMidiNote, maxMidiNote }),
    [maxMidiNote, minMidiNote],
  );
  const geometry = useMemo(() => createPianoKeyboardGeometry(range), [range]);
  const display = useMemo(
    () => createKeyboardDisplayState(
      heldNotes,
      sustainedNotes,
      showGuide ? guideNotes : [],
      allowedPitchClasses,
    ),
    [allowedPitchClasses, guideNotes, heldNotes, showGuide, sustainedNotes],
  );
  const guide = useMemo(() => new Set(display.guideNotes), [display.guideNotes]);
  const leftGuide = useMemo(() => new Set(leftHandGuideNotes), [leftHandGuideNotes]);
  const rightGuide = useMemo(() => new Set(rightHandGuideNotes), [rightHandGuideNotes]);
  const held = useMemo(() => new Set(display.heldNotes), [display.heldNotes]);
  const sustained = useMemo(() => new Set(display.sustainedNotes), [display.sustainedNotes]);
  const allowed = useMemo(
    () => new Set(allowedPitchClasses.map((pitchClass) => positiveModulo(pitchClass, 12))),
    [allowedPitchClasses],
  );
  // B2: keys named by the caller are foreign; nothing is named anywhere else, so the other keyboards are untouched.
  const forcedForeign = useMemo(
    () => (foreignNotes && foreignNotes.length ? new Set(foreignNotes) : undefined),
    [foreignNotes],
  );
  const commonGuide = useMemo(() => new Set(commonGuideNotes ?? []), [commonGuideNotes]);
  const frameGuide = useMemo(() => new Set(frameNotes), [frameNotes]);
  const nextGuide = useMemo(() => new Set(nextGuideNotes), [nextGuideNotes]);
  const carry = useMemo(
    () => (carryNotes && carryNotes.length ? new Set(carryNotes) : undefined),
    [carryNotes],
  );
  const outside = useMemo(
    () => notesOutsideKeyboardRange([...display.heldNotes, ...display.sustainedNotes], range),
    [display.heldNotes, display.sustainedNotes, range],
  );
  const dojoHost = useRef<HTMLDivElement>(null);
  const [dojoWidth, setDojoWidth] = useState(0);
  const keyboardSvg = useRef<SVGSVGElement>(null);
  const [labelViewport, setLabelViewport] = useState<{width:number;height:number}>();
  const usePhysicalLabels = readableFingerLabels && layout === "wide-88" && appearance === "default";
  useEffect(() => {
    if (!usePhysicalLabels || !keyboardSvg.current) return;
    const element = keyboardSvg.current;
    const measure = () => {
      const { width, height } = element.getBoundingClientRect();
      if (width > 0 && height > 0) setLabelViewport(previous =>
        previous?.width === width && previous.height === height ? previous : { width, height });
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [usePhysicalLabels]);
  const fingerLabelScale = useMemo(() => usePhysicalLabels && labelViewport
    ? { x: labelViewport.width / geometry.width, y: labelViewport.height / KEYBOARD_HEIGHT }
    : undefined, [usePhysicalLabels, labelViewport, geometry.width]);
  useEffect(() => {
    if (appearance !== "dojo" || !dojoHost.current) return;
    const host = dojoHost.current;
    const measure = () => setDojoWidth(host.getBoundingClientRect().width);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(host);
    return () => observer.disconnect();
  }, [appearance]);
  // Dojo uses physical pixels so answer circles and C labels keep their shape.
  // The existing visualizer geometry and defaults remain unchanged.
  const renderedGeometry = appearance === "dojo" ? {
    width: dojoWidth || geometry.width,
    keys: geometry.keys.map(key => ({...key,
      x: key.x * (dojoWidth || geometry.width) / geometry.width,
      width: key.width * (dojoWidth || geometry.width) / geometry.width,
      height: key.black ? Math.round(dojoHeight * 80 / 128) : dojoHeight,
    })),
  } : geometry;
  const visibleKeys = renderedGeometry.keys.filter((key) => !key.black);
  const blackKeys = renderedGeometry.keys.filter((key) => key.black);
  const ariaLabel = interactionMode === "neutral-monitor"
    ? text.neutralKeyboard(
      geometry.keys.length,
      display.guideNotes.length,
      display.heldNotes.length,
      display.sustainedNotes.length,
    )
    : text.keyboard(
      geometry.keys.length,
      display.guideNotes.length,
      display.heldNotes.length,
      display.foreignHeldNotes.length,
      display.sustainedNotes.length,
    );
  const wideLayout = layout !== "default";
  // P23-32 K1: the practice lets the keyboard take the rest of its box (only the wide 88-key layout).
  const fill = Boolean(fillHeight) && layout === "wide-88";
  const dojoFill = Boolean(fillHeight) && appearance === "dojo";

  return (
    <div className={wideLayout ? (fill ? "h-full w-full min-w-0" : "min-w-0") : dojoFill ? "w-full" : ""} data-match-state={matchState}>
      <div
        className={`relative overflow-x-auto overflow-y-hidden border border-[var(--lv-border)] bg-[#09090b]${fill || dojoFill ? " h-full p-1" : " p-2"}`}
        role="region"
        aria-label={text.region}
        tabIndex={0}
      >
        {outside.below.length > 0 ? (
          <OutsideIndicator
            octaveConvention={octaveConvention}
            direction="left"
            label={text.outside}
            notes={outside.below}
            accidentalStyle={accidentalStyle}
            concealNoteNames={concealNoteNames}
            countLabel={text.outsideCount}
          />
        ) : null}
        {outside.above.length > 0 ? (
          <OutsideIndicator
            octaveConvention={octaveConvention}
            direction="right"
            label={text.outside}
            notes={outside.above}
            accidentalStyle={accidentalStyle}
            concealNoteNames={concealNoteNames}
            countLabel={text.outsideCount}
          />
        ) : null}
        <div
          className={wideLayout
            ? `${fill ? "h-full " : ""}w-full ${layout === "wide-88" ? "min-w-[72rem]" : "min-w-[72rem]"}`
            : dojoFill ? "w-full"
              : centerWhenFitted ? "w-max min-w-full" : "w-max"}
          data-keyboard-alignment={centerWhenFitted ? "center-when-fitted" : "start"}
          data-keyboard-layout={layout}
          ref={dojoHost}
        >
          <svg
            ref={usePhysicalLabels ? keyboardSvg : undefined}
            role="img"
            aria-label={ariaLabel}
            viewBox={`0 0 ${renderedGeometry.width} ${appearance === "dojo" ? dojoHeight : KEYBOARD_HEIGHT}`}
            width={dojoFill ? "100%" : wideLayout ? "100%" : geometry.width}
            height={dojoFill ? dojoHeight : KEYBOARD_HEIGHT}
            className={layout === "wide-88"
              ? (fill ? "block h-full w-full max-w-none" : "block h-[clamp(160px,19dvh,200px)] w-full max-w-none")
              : dojoFill ? "block w-full"
                : wideLayout ? "block h-auto w-full max-w-none"
                  : `block h-[clamp(6rem,13vw,8rem)] max-w-none ${centerWhenFitted ? "mx-auto" : ""}`}
            style={wideLayout ? undefined : { minWidth: `${geometry.width}px` }}
            preserveAspectRatio={layout === "wide-88" ? "none" : wideLayout ? "xMidYMid meet" : "none"}
          >
          <g data-key-layer="white">
            {visibleKeys.map((key) => (
              <PianoKey
                key={key.note}
                geometry={key}
                octaveConvention={octaveConvention}
                visualState={pianoKeyVisualState(key.note, {
                  guideNotes: guide,
                  heldNotes: held,
                  sustainedNotes: sustained,
                  allowedPitchClasses: allowed,
                  ...(forcedForeign ? { foreignNotes: forcedForeign } : {}),
                  ...(carry ? { carryNotes: carry } : {}),
                })}
                showCLabel={showCLabels}
                {...(commonGuideNotes === undefined ? {} : { guideCommon: commonGuide.has(key.note) })}
                guideBass={showGuide && guideBassNote === key.note}
                heldBass={heldBassNote === key.note}
                guideHand={showGuide
                  ? leftGuide.has(key.note)
                    ? "left"
                    : rightGuide.has(key.note)
                      ? "right"
                      : undefined
                  : undefined}
                fingerLabel={showGuide ? fingerLabels?.get(key.note) : undefined}
                fingerLabelScale={showGuide && fingerLabels?.has(key.note) ? fingerLabelScale : undefined}
                fingerBadges={fingerBadges}
                accidentalStyle={accidentalStyle}
                concealNoteName={concealNoteNames}
                appearance={appearance}
                colorGuideHands={colorGuideHands}
                guideTint={guideTint}
                studioGuideFill={studioGuideFill}
                showGuideDots={showGuideDots}
                guideFrame={frameGuide.has(key.note)}
                guideBoth={leftGuide.has(key.note) && rightGuide.has(key.note)}
                isNextGuide={nextGuide.has(key.note)}
                completedGuide={showGuide && completedGuideNotes?.includes(key.note)}
                markScale={markScale}
                missingGuide={appearance === "dojo" && matchState === "wrong" && guide.has(key.note) && !held.has(key.note)}
                resultMark={appearance === "dojo" ? resultMarks?.get(key.note) : undefined}
                playAlongMark={appearance === "dojo" ? undefined : playAlongMarks?.get(key.note)}
              />
            ))}
          </g>
          <g data-key-layer="black">
            {blackKeys.map((key) => (
              <PianoKey
                key={key.note}
                geometry={key}
                octaveConvention={octaveConvention}
                visualState={pianoKeyVisualState(key.note, {
                  guideNotes: guide,
                  heldNotes: held,
                  sustainedNotes: sustained,
                  allowedPitchClasses: allowed,
                  ...(forcedForeign ? { foreignNotes: forcedForeign } : {}),
                  ...(carry ? { carryNotes: carry } : {}),
                })}
                showCLabel={showCLabels}
                {...(commonGuideNotes === undefined ? {} : { guideCommon: commonGuide.has(key.note) })}
                guideBass={showGuide && guideBassNote === key.note}
                heldBass={heldBassNote === key.note}
                guideHand={showGuide
                  ? leftGuide.has(key.note)
                    ? "left"
                    : rightGuide.has(key.note)
                      ? "right"
                      : undefined
                  : undefined}
                fingerLabel={showGuide ? fingerLabels?.get(key.note) : undefined}
                fingerLabelScale={showGuide && fingerLabels?.has(key.note) ? fingerLabelScale : undefined}
                fingerBadges={fingerBadges}
                accidentalStyle={accidentalStyle}
                concealNoteName={concealNoteNames}
                appearance={appearance}
                colorGuideHands={colorGuideHands}
                guideTint={guideTint}
                studioGuideFill={studioGuideFill}
                showGuideDots={showGuideDots}
                guideFrame={frameGuide.has(key.note)}
                guideBoth={leftGuide.has(key.note) && rightGuide.has(key.note)}
                isNextGuide={nextGuide.has(key.note)}
                completedGuide={showGuide && completedGuideNotes?.includes(key.note)}
                markScale={markScale}
                missingGuide={appearance === "dojo" && matchState === "wrong" && guide.has(key.note) && !held.has(key.note)}
                resultMark={appearance === "dojo" ? resultMarks?.get(key.note) : undefined}
                playAlongMark={appearance === "dojo" ? undefined : playAlongMarks?.get(key.note)}
              />
            ))}
          </g>
          </svg>
        </div>
      </div>
      {!hideLegend ? <div className={`${wideLayout ? "mt-1 gap-y-1" : "mt-2 gap-y-2"} flex flex-wrap gap-x-4 text-xs text-[var(--lv-text-muted)]`}>
        {showGuide && (leftHandGuideNotes.length > 0 || rightHandGuideNotes.length > 0) ? (
          <>
            {leftHandGuideNotes.length > 0 ? (
              <Legend visualState="guide" label={text.leftGuide} guideHand="left" />
            ) : null}
            {rightHandGuideNotes.length > 0 ? (
              <Legend visualState="guide" label={text.rightGuide} guideHand="right" />
            ) : null}
          </>
        ) : showGuide ? (
          <Legend visualState="guide" label={text.guide} />
        ) : null}
        <Legend visualState="held-correct" label={text.held} />
        {interactionMode === "practice" ? <Legend visualState="held-foreign" label={text.foreign} /> : null}
        <Legend visualState="sustained" label={text.sustain} />
      </div> : null}
    </div>
  );
});

function OutsideIndicator({
  octaveConvention,
  direction,
  label,
  notes,
  accidentalStyle,
  concealNoteNames,
  countLabel,
}: {
  octaveConvention: KeyboardOctaveConvention;
  direction: "left" | "right";
  label: string;
  notes: readonly number[];
  accidentalStyle: NoteAccidentalStyle;
  concealNoteNames: boolean;
  countLabel(count: number): string;
}) {
  return (
    <div
      data-outside-direction={direction}
      className={`pointer-events-none absolute top-3 z-10 border border-amber-300 bg-[#18181b]/95 px-2 py-1 text-xs text-amber-100 ${
        direction === "left" ? "left-3" : "right-3"
      }`}
    >
      {direction === "left" ? "← " : ""}
      {label}: {concealNoteNames
        ? countLabel(notes.length)
        : notes.map((note) => (
            formatMidiNoteForDisplay(note, octaveConvention, accidentalStyle)
          )).join(" · ")}
      {direction === "right" ? " →" : ""}
    </div>
  );
}

function Legend({
  visualState,
  label,
  guideHand,
}: {
  visualState: PianoKeyVisualState;
  label: string;
  guideHand?: "left" | "right";
}) {
  const className = visualState === "guide"
    ? guideHand === "right"
      ? "border-2 border-cyan-300 bg-cyan-300/30"
      : "border-2 border-amber-400 bg-amber-400/30"
    : visualState === "held-correct"
      ? "border-2 border-teal-100 bg-teal-300"
      : visualState === "held-foreign"
        ? "border-2 border-amber-100 bg-amber-300"
        : "border border-sky-200 bg-[repeating-linear-gradient(135deg,#0369a1_0_3px,#7dd3fc_3px_5px)]";
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden="true" className={`h-3 w-3 ${className}`} />
      {label}
    </span>
  );
}

function positiveModulo(value: number, divisor: number): number {
  return ((value % divisor) + divisor) % divisor;
}
