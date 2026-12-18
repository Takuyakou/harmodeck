import { GUIDE_HAND_COLORS } from "./handColors";
import { memo } from "react";
import { BLACK_KEY_HEIGHT, BLACK_KEY_WIDTH } from "./keyboardGeometry";
import { formatCLabel, formatMidiNoteForDisplay } from "./noteDisplay";
import type {
  NoteAccidentalStyle,
  KeyboardOctaveConvention,
  PianoGuideHand,
  PianoKeyGeometry,
  PianoKeyVisualState,
} from "./types";

interface PianoKeyProps {
  octaveConvention?: KeyboardOctaveConvention;
  geometry: PianoKeyGeometry;
  visualState: PianoKeyVisualState;
  showCLabel: boolean;
  guideBass: boolean;
  heldBass: boolean;
  guideHand?: PianoGuideHand;
  fingerLabel?: string;
  fingerLabelScale?: { readonly x: number; readonly y: number };
  fingerBadges?: boolean;
  accidentalStyle: NoteAccidentalStyle;
  concealNoteName?: boolean;
  appearance?: "default" | "dojo";
  colorGuideHands?: boolean;
  /** V440: tint the whole key with the hand colour; the octave frame is lighter than the two inner notes. */
  guideTint?: boolean;
  /** R6: use the hand colour as the key face only for an unplayed, revealed guide. */
  studioGuideFill?: boolean;
  /** V440-U1-FIX: draw the round answer dot on a guide key. */
  showGuideDots?: boolean;
  guideFrame?: boolean;
  /** V440: this key is the left hand's top frame and the right hand's bottom frame; the two halves take each colour. */
  guideBoth?: boolean;
  isNextGuide?: boolean;
  completedGuide?: boolean;
  /** Dojo appearance: how much larger the answer marks and the finger marks are drawn (1 as before). */
  markScale?: number;
  missingGuide?: boolean;
  guideCommon?: boolean;
  /** P23-51 (dojo only): the answer's mark on this key after a wrong answer — played and right, played and wrong, or a chord tone not played. */
  resultMark?: "hit" | "wrong" | "miss";
  /** P25-10 I4 (default appearance): the play-along's green ● / red ×, drawn over the guide colours. */
  playAlongMark?: "ok" | "wrong";
}

const stateColors: Record<PianoKeyVisualState, string | undefined> = {
  idle: undefined,
  guide: "#0f766e",
  "held-correct": "#5eead4",
  "held-foreign": "#fbbf24",
  sustained: undefined,
  "guide-and-held": "#5eead4",
  "guide-and-sustained": "#0f766e",
};

export const PianoKey = memo(function PianoKey({
  geometry,
  octaveConvention = "fl-studio",
  visualState,
  showCLabel,
  guideBass,
  heldBass,
  guideHand,
  fingerLabel,
  fingerLabelScale,
  fingerBadges = false,
  accidentalStyle,
  concealNoteName = false,
  appearance = "default",
  colorGuideHands = false,
  guideTint = false,
  studioGuideFill = false,
  showGuideDots = true,
  guideFrame = false,
  guideBoth = false,
  isNextGuide = false,
  completedGuide = false,
  markScale = 1,
  missingGuide = false,
  guideCommon,
  resultMark,
  playAlongMark,
}: PianoKeyProps) {
  const { black, height, note, width, x } = geometry;
  const label = showCLabel ? formatCLabel(note, octaveConvention) : undefined;
  const baseFill = black ? (studioGuideFill ? "#202127" : "#171717") : (studioGuideFill ? "#f4f2ed" : "#f5f5f4");
  const baseStroke = black ? "#525252" : "#737373";
  const guideColor = GUIDE_HAND_COLORS[guideHand ?? "unknown"];
  const overlayFill = isGuideState(visualState) ? guideColor : stateColors[visualState];
  const isHeld = visualState === "held-correct"
    || visualState === "held-foreign"
    || visualState === "guide-and-held";
  const isGuide = visualState === "guide"
    || visualState === "guide-and-held"
    || visualState === "guide-and-sustained";
  const commonRing = appearance === "dojo" && isGuide && guideCommon === true && !missingGuide;
  /** V420 2-7: `common` for a key the previous chord already holds, `move` for the others; absent when the stage did not say. */
  const guideKind = guideCommon === undefined || !isGuide ? undefined : guideCommon ? "common" : "move";
  const isSustained = visualState === "sustained"
    || visualState === "guide-and-sustained";

  const studioGuide = studioGuideFill && !guideTint && visualState === "guide" &&
    (guideHand === "left" || guideHand === "right") && !resultMark && !missingGuide;
  if (appearance === "dojo") {
    const answerColor = colorGuideHands ? guideColor : "#42d8c6";
    const passed = completedGuide && isGuide && !isNextGuide && !resultMark && !missingGuide;
    const fill = resultMark === "hit" || resultMark === "miss" ? black ? "#1f6b52" : "#bfeedd"
      : resultMark === "wrong" ? black ? "#7a2f36" : "#f6c5c9"
      : visualState === "held-foreign" ? black ? "#c4505a" : "#ffb3b8"
      : isHeld ? black ? "#4f7fd6" : "#8fb7ff" : studioGuideFill ? baseFill : black ? "#1a2230" : "#d5dce5";
    return <g data-midi-note={note} data-key-kind={black ? "black" : "white"} data-visual-state={visualState} data-guide-hand={guideHand} data-missing-guide={missingGuide || undefined} data-result-mark={resultMark} data-guide-kind={guideKind} data-studio-guide={studioGuide ? guideHand : undefined}>
      {!concealNoteName ? <title>{`${formatMidiNoteForDisplay(note, octaveConvention, accidentalStyle)}${fingerLabel ? `, ${fingerLabel}` : ""}`}</title> : null}
      <rect x={x} y={0} width={width} height={height} fill={studioGuide && !passed ? guideColor : fill} stroke="#0a1019" strokeWidth={1} rx={black ? 3 : 5}/>
      {guideTint && isGuide && guideHand ? (guideBoth
        ? <>
          <rect x={x + 2} y={2} width={Math.max(0, (width - 4) / 2)} height={Math.max(0, height - 4)} fill={GUIDE_HAND_COLORS.left} fillOpacity={0.5} rx={2}/>
          <rect x={x + 2 + (width - 4) / 2} y={2} width={Math.max(0, (width - 4) / 2)} height={Math.max(0, height - 4)} fill={GUIDE_HAND_COLORS.right} fillOpacity={0.5} rx={2}/>
        </>
        : <rect x={x + 2} y={2} width={Math.max(0, width - 4)} height={Math.max(0, height - 4)} fill={guideColor} fillOpacity={guideFrame ? 0.18 : 0.46} rx={black ? 3 : 4}/>) : null}
      {isNextGuide ? <rect data-next-guide x={x + 1.5} y={1.5} width={Math.max(0, width - 3)} height={Math.max(0, height - 3)} fill="none" stroke="#ffffff" strokeWidth={2.5} rx={black ? 3 : 4}/> : null}
      {resultMark !== undefined ? <ResultMarkGlyph mark={resultMark} black={black} cx={x + width / 2} cy={whiteMarkY(height, black, markScale)} r={(black ? 7 : 9) * markScale}/> : null}
      {passed && studioGuide ? <rect x={x + 1} y={1} width={width - 2} height={height - 2} rx={3} fill={guideColor} fillOpacity={.22} /> : null}
      {passed ? (
        <g data-completed-guide aria-hidden="true" transform={`translate(${x + width / 2} ${whiteMarkY(height, black, markScale)}) scale(${markScale})`}>
          <circle r={black ? 7 : 8} fill="#1c2320" stroke="#f4f2ed" strokeWidth={1} />
          <path d="M-3.5 0l2.3 2.5L3.8 -3" fill="none" stroke="#f4f2ed" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
        </g>
      ) : null}
      {isGuide && showGuideDots && !passed && resultMark === undefined ? <circle data-answer-marker aria-hidden="true" cx={x + width / 2} cy={whiteMarkY(height, black, markScale)} r={(black ? 5 : 6) * markScale} fill={missingGuide || commonRing ? "none" : answerColor} stroke={missingGuide || commonRing ? answerColor : "#0a1019"} strokeWidth={2} opacity={commonRing ? 0.75 : undefined} strokeDasharray={missingGuide ? "3 2" : undefined}/> : null}
      {fingerBadges && guideHand && fingerLabel && /^[1-5]$/.test(fingerLabel)
        ? <FingerBadge label={fingerLabel} geometry={geometry} hand={guideHand} active={isNextGuide} />
        : <FingerLabel label={fingerLabel} geometry={geometry} hand={guideHand} dojo scale={markScale} studioGuideFace={studioGuide && !passed}/>}
      {isSustained ? <line aria-hidden="true" x1={x+3} x2={x+width-3} y1={height-10} y2={height-10} stroke="#8bd7ff" strokeWidth={2}/> : null}
      {label && !black ? <text data-c-label={label} x={x+width/2} y={height-4} textAnchor="middle" fontSize={10} fill="#45536a">{label}</text> : null}
    </g>;
  }

  return (
    <g
      data-midi-note={note}
      data-key-kind={black ? "black" : "white"}
      data-visual-state={visualState}
      data-guide-hand={guideHand}
      data-guide-kind={guideKind}
      data-studio-guide={studioGuide ? guideHand : undefined}
    >
      {!concealNoteName ? (
        <title>{`${formatMidiNoteForDisplay(note, octaveConvention, accidentalStyle)} (${note})${fingerLabel ? `, ${fingerLabel}` : ""}${guideBass ? "、ベースの参考音" : ""}`}</title>
      ) : null}
      <rect
        x={x}
        y={0}
        width={width}
        height={height}
        fill={baseFill}
        stroke={baseStroke}
        strokeWidth={1}
        rx={black ? 1.5 : 0.75}
      />
      {overlayFill ? (
        <rect
          x={x + 1}
          y={1}
          width={Math.max(0, width - 2)}
          height={Math.max(0, height - 2)}
          fill={overlayFill}
          fillOpacity={studioGuide ? 0.92 : isHeld ? 0.96 : guideHand ? (guideTint ? (guideFrame ? 0.18 : 0.46) : 0.34) : 0.7}
          stroke={isGuide ? guideColor : overlayFill}
          strokeWidth={isHeld || guideHand ? 2 : 1}
          rx={black ? 1 : 0}
          className="transition-[fill,stroke] duration-[40ms]"
        />
      ) : null}
      {isSustained ? (
        <g aria-hidden="true">
          <rect
            x={x + 1}
            y={height * 0.74}
            width={Math.max(0, width - 2)}
            height={height * 0.25 - 1}
            fill="#38bdf8"
            fillOpacity={0.72}
          />
          {Array.from({ length: Math.max(1, Math.floor(width / 5)) }, (_, index) => (
            <line
              key={index}
              x1={x + index * 5}
              y1={height - 1}
              x2={x + Math.min(width, index * 5 + 5)}
              y2={height * 0.74}
              stroke="#bae6fd"
              strokeWidth={0.8}
              opacity={0.8}
            />
          ))}
        </g>
      ) : null}
      {playAlongMark ? (
        <g aria-hidden="true" data-play-along={playAlongMark}>
          <rect x={x + 1} y={1} width={Math.max(0, width - 2)} height={Math.max(0, height - 2)}
            fill={playAlongMark === "ok" ? "#36c990" : "#ee6b73"} rx={black ? 1 : 0} />
          <text x={x + width / 2} y={fingerLabelScale ? height * .32 : height - (black ? 6 : 16)}
            textLength={fingerLabelScale ? Math.max(3, width - (black ? 4 : BLACK_KEY_WIDTH + 1)) : undefined}
            lengthAdjust={fingerLabelScale ? "spacingAndGlyphs" : undefined} textAnchor="middle" fontSize={black ? 11 : 13} fontWeight={800}
            fill={playAlongMark === "ok" ? "#05271a" : "#2a0508"}>{playAlongMark === "ok" ? "●" : "×"}</text>
        </g>
      ) : null}
      {isGuide && isHeld && !playAlongMark ? (
        <circle
          aria-hidden="true"
          cx={x + width / 2}
          cy={fingerLabelScale ? height * .32 : Math.min(height - 9, height * 0.78)}
          r={2.5}
          fill="#134e4a"
        />
      ) : null}
      {guideBass || heldBass ? (
        <g aria-hidden="true" data-bass-reference={guideBass ? "guide" : "held"}>
          <line
            x1={x + 3}
            y1={height - 7}
            x2={x + width - 3}
            y2={height - 7}
            stroke={heldBass ? "#0f766e" : "#14b8a6"}
            strokeWidth={heldBass ? 3 : 1.5}
          />
        </g>
      ) : null}
      {label && !black ? (
        <text
          data-c-label={label}
          x={x + width / 2}
          y={height - 3}
          textAnchor="middle"
          fontSize={10}
          fontWeight={600}
          fill={isHeld ? "#042f2e" : "#525252"}
        >
          {label}
        </text>
      ) : null}
      {fingerLabel && fingerLabelScale
        ? <ScreenFingerMark label={fingerLabel} geometry={geometry} scale={fingerLabelScale} />
        : <FingerLabel label={fingerLabel} geometry={geometry} hand={guideHand}/>}
    </g>
  );
});

function isGuideState(state: PianoKeyVisualState): boolean {
  return state === "guide"
    || state === "guide-and-held"
    || state === "guide-and-sustained";
}

/** Where the mark of a pressed key is centred; a larger mark on a white key sits a little lower, so that its label can stand under the black keys. */
/** P23-51 (mock ⑤): ✓ on a green disc, ✕ on a red disc, or a dashed ring where a chord tone was not played. */
/** P24-02 I-3: a missing tone is painted like a hit, so the ring has to stay visible on the green key. */
function ResultMarkGlyph({ mark, black, cx, cy, r }: { mark: "hit" | "wrong" | "miss"; black: boolean; cx: number; cy: number; r: number }) {
  if (mark === "miss") return <circle data-result-glyph="miss" aria-hidden="true" cx={cx} cy={cy} r={r} fill="none" stroke={black ? "#e9fff8" : "#0b5546"} strokeWidth={2} strokeDasharray="4 3"/>;
  const d = r * 0.42;
  return <g data-result-glyph={mark} aria-hidden="true">
    <circle cx={cx} cy={cy} r={r} fill={mark === "hit" ? "#36c990" : "#ee6b73"} stroke="#0a1019" strokeWidth={1.5}/>
    {mark === "hit"
      ? <path d={`M${cx - d} ${cy + 0.1 * r}l${d * 0.75} ${d * 0.75}l${d * 1.35} ${-d * 1.45}`} fill="none" stroke="#06261b" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"/>
      : <path d={`M${cx - d * 0.8} ${cy - d * 0.8}l${d * 1.6} ${d * 1.6}M${cx + d * 0.8} ${cy - d * 0.8}l${-d * 1.6} ${d * 1.6}`} stroke="#2a0a0d" strokeWidth={2} strokeLinecap="round"/>}
  </g>;
}
const whiteMarkY=(height:number,black:boolean,scale:number)=>height-(black?15:24)*scale+(black||scale<=1?0:(scale-1)*20);

function FingerBadge({ label, geometry, hand, active }: {
  label: string; geometry: PianoKeyGeometry; hand: PianoGuideHand; active: boolean;
}) {
  const { x, width, height, black } = geometry;
  const cx = x + width / 2;
  // On a white key use the space below the black keys and above the octave label.
  const cy = black ? height * 0.65 : (Math.round(height * 80 / 128) + height - 14) / 2;
  const radius = Math.max(1, Math.min(width / 2 - 2, black ? 12 : 15, height * 0.10));
  const color = hand === "left" ? "#ffb856" : "#54d6f1";
  return <g data-finger-badge={hand} pointerEvents="none">
    <circle cx={cx} cy={cy} r={radius} fill="#101b29" stroke={active ? "#fff" : color} strokeWidth={active ? 2 : 1} />
    <text data-finger-label={label} x={cx} y={cy} fontSize={Math.round(radius * 1.4)}
      textAnchor="middle" dominantBaseline="central" fontWeight={800} fill={color}>{label}</text>
  </g>;
}

/** The production finger-label renderer is shared by both keyboard appearances. */
function FingerLabel({label,geometry,hand,dojo=false,scale=1,studioGuideFace=false}:{
 label?:string;geometry:PianoKeyGeometry;hand?:PianoGuideHand;dojo?:boolean;scale?:number;studioGuideFace?:boolean;
}){
 if(!label)return null;const {x,width,height,black}=geometry;
 // Studio fills an unplayed guide's entire key with the hand colour, even on a black key.
 // Choose ink for that painted face; the ordinary dark key and played/tinted states keep their original ink.
 const lightInk=black&&!studioGuideFace;
 const ink=hand==='left'?lightInk?'#fef3c7':'#451a03':hand==='right'?lightInk?'#cffafe':'#083344':lightInk?'#ccfbf1':'#042f2e';
 return <text data-finger-label={label} x={x+width/2} y={black?dojo?height*.60:height-8:scale>1?whiteMarkY(height,false,scale)-6*scale-5:height*.68} textAnchor="middle" fontSize={(black?7:9)*scale} fontWeight={800} fill={ink}>{label}</text>;
}

/** Paint in physical pixels without narrowing, translating or replacing the piano keys. */
function ScreenFingerMark({ label, geometry, scale }: {
  label:string; geometry:PianoKeyGeometry; scale:{readonly x:number;readonly y:number};
}) {
  const { x,width,height,black } = geometry;
  const lines = label.split("/");
  const top = black ? height * .38 : BLACK_KEY_HEIGHT;
  const bottom = black ? height - 5 : height - 12;
  const room = (bottom - top) * scale.y;
  const fontSize = Math.min(12, (room - 2) / lines.length);
  if (fontSize < 5) return <FingerLabel label={label} geometry={geometry} />;
  const start = top + (room - fontSize * lines.length) / 2 / scale.y;
  return <g data-readable-finger={label} pointerEvents="none"
    transform={`translate(${x + width / 2} ${start}) scale(${1 / scale.x} ${1 / scale.y})`}>
    <text data-finger-label={label} fontFamily="var(--font-mono)" fontSize={fontSize} fontWeight={800} textAnchor="middle"
      dominantBaseline="central" fill="#19201e" stroke="#fff7ec" strokeWidth=".55" paintOrder="stroke fill">
      {lines.map((line,i) => <tspan key={`${line}:${i}`} x={0} y={fontSize * (i + .5)}
        textLength={Math.min(Math.max(2, width * scale.x - 1.5), line.length * fontSize * .64)}
        lengthAdjust="spacingAndGlyphs">{line}</tspan>)}
    </text>
  </g>;
}
