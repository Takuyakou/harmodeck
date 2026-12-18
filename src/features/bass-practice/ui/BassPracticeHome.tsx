import album1 from "./album1.svg";
import album2 from "./album2.svg";
import album3 from "./album3.svg";
import album4 from "./album4.svg";
import album5 from "./album5.svg";
import { isBackgroundKeyBlocked } from "../../../components/ui/backgroundKeys";
import { useEffect, useRef, type ReactNode } from "react";
import { HoverTip, ResumeBand, ResumeGoButton, SegmentedControl } from "../../../components/ui";
import { STANDARD_BASS_TUNINGS } from "../domain/constants";
import { fretboardPositions } from "../domain/mapping";
import { noteName } from "../midi/noteName";
import "./bassPracticeHome.css";

/** The five practices, with the same names `BassPracticeModeView` uses. */
export type BassHomeMode = "degree" | "rhythm" | "bassline" | "root-motion" | "midi";

export interface BassHomeInstrument {
  readonly stringCount: 4 | 5;
  readonly handedness: "right" | "left";
  readonly fretRange: { readonly min: number; readonly max: number };
}

export interface BassHomeModeInfo {
  /** The last 7 days, oldest first, today last: true on a day this practice was done. */
  readonly week: readonly boolean[];
  /** When it was last done, already worded (「今日」「きのう」「3 日前」). Left out when never. */
  readonly lastLabel?: string;
}

export interface BassHomeWeekDay {
  /** The weekday (「月」) or 「今日」. */
  readonly label: string;
  /** How many practices were finished that day. */
  readonly count: number;
}

export interface BassPracticeHomeProps {
  /** The practices that are switched on, in the order to draw them. */
  readonly modes: readonly BassHomeMode[];
  readonly info?: Partial<Record<BassHomeMode, BassHomeModeInfo>>;
  /** The practice done last and when (「きのう 21:40」). Left out when there is no record. */
  readonly resume?: { readonly mode: BassHomeMode; readonly whenLabel: string };
  readonly midiResume?: { title: string; from: number; to:number; bpm:number };
  readonly onResumeMidi?: () => void;
  readonly settingsError?: string;
  readonly instrument: BassHomeInstrument;
  readonly onInstrumentChange: (next: BassHomeInstrument) => void;
  /** 7 days, oldest first, today last. */
  readonly week: readonly BassHomeWeekDay[];
  /** How many MIDI songs are in the library (the MIDI card's first tag). */
  readonly midiSongCount?: number;
  readonly onOpen: (mode: BassHomeMode) => void;
  /** The home is the screen in front. The practices stay mounted behind it, so the Enter key must stop here. */
  readonly active?: boolean;
}

export const BASS_HOME_MODE_NAMES: Readonly<Record<BassHomeMode, string>> = {
  degree: "度数",
  rhythm: "リズム",
  bassline: "コード進行のベース",
  "root-motion": "ルートの動き",
  midi: "MIDI のベースライン",
};

const albums = {
  degree: [album1, "INTERVALS", "基準音からの距離を聴く"],
  rhythm: [album2, "RHYTHM", "休符を含めてまねる"],
  "root-motion": [album3, "ROOT MOTION", "低音の動きを追う"],
  bassline: [album4, "CHANGES", "コードに合わせて弾く"],
  midi: [album5, "BASSLINES", "好きな曲のベースを、ドラムと一緒に。"],
};

/** P23-62: every practice is judged after the take now; the tags say what each one is about. */
const MODE_TAGS: Readonly<Record<Exclude<BassHomeMode, "midi">, readonly string[]>> = {
  degree: ["度数", "別のキーで"],
  rhythm: ["リズム", "3 つの難しさ"],
  bassline: ["進行の上で", "Deck の進行も使える"],
  "root-motion": ["ルートの動き", "Deck の進行も使える"],
};

/** The order of the four Echo cards (2 × 2). */
const ECHO_ORDER: readonly Exclude<BassHomeMode, "midi">[] = ["degree", "rhythm", "root-motion", "bassline"];

const MODE_ORDER: readonly BassHomeMode[] = [...ECHO_ORDER, "midi"];

const FRET_RANGES: readonly { readonly min: number; readonly max: number }[] = [
  { min: 0, max: 7 },
  { min: 0, max: 12 },
  { min: 5, max: 17 },
];

function Chevron() {
  return (
    <svg className="lv-bh-chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}

/** The selected instrument and fret range, with playable reference notes derived from its real tuning. */
function Fretboard({ instrument }: { instrument: BassHomeInstrument }) {
  const width = 328;
  const start = 25;
  const end = 318;
  const firstStringY = 15;
  const stringGap = 17;
  const { min, max } = instrument.fretRange;
  const tuning = STANDARD_BASS_TUNINGS[instrument.stringCount];
  const top = firstStringY + (5 - tuning.length) * stringGap / 2;
  const bottom = top + stringGap * (tuning.length - 1);
  const fretWidth = (end - start) / (max - min + 1);
  const mirrored = instrument.handedness === "left";
  const mirrorX = (x: number) => mirrored ? width - x : x;
  const fretEdge = (fret: number) => start + (fret - min) * fretWidth;
  const fretCenter = (fret: number) => fretEdge(fret) + fretWidth / 2;
  const stringY = (index: number) => bottom - index * stringGap;
  const labeledFrets = [...new Set([min, 3, 5, 7, 9, 12, 15, max])].filter((fret) => fret >= min && fret <= max);
  const root = tuning[0]! + min;
  const examples = [root, root + 7, root + 12].flatMap((pitch) => {
    const position = fretboardPositions(pitch, tuning, instrument.fretRange)
      .reduce<ReturnType<typeof fretboardPositions>[number] | undefined>((best, candidate) =>
        !best || candidate.fret < best.fret ? candidate : best, undefined);
    return position ? [position] : [];
  });
  const tuningName = [...tuning].reverse().map(noteName).join("、");
  return (
    <svg className="lv-bh-fretboard" viewBox={`0 0 ${width} 114`} preserveAspectRatio="none" role="img"
      aria-label={`指板：${tuning.length}弦、${instrument.handedness === "left" ? "左利き" : "右利き"}、${min}〜${max}フレット。開放弦 高い順：${tuningName}`}
      focusable="false" data-handedness={instrument.handedness}>
      {Array.from({ length: max - min + 2 }, (_, step) => (
        <line key={step} className="lv-bh-fret-line" x1={mirrorX(fretEdge(min + step))} x2={mirrorX(fretEdge(min + step))}
          y1={top - 6} y2={bottom + 6} data-nut={(min === 0 && step === 1) || undefined} />
      ))}
      {tuning.map((pitch, string) => (
        <g key={pitch}>
          <line className="lv-bh-string" x1={mirrorX(start)} x2={mirrorX(end)} y1={stringY(string)} y2={stringY(string)} />
          <text className="lv-bh-open-label" data-open-note={pitch} x={mirrorX(start - 6)} y={stringY(string)}
            textAnchor={mirrored ? "start" : "end"} dominantBaseline="middle">{noteName(pitch)}</text>
        </g>
      ))}
      {examples.map((position) => (
        <g key={position.midiNote} className="lv-bh-preview-note" data-preview-pitch={position.midiNote}>
          <circle cx={mirrorX(fretCenter(position.fret))} cy={stringY(position.stringIndex)} r="7.5" />
          <text x={mirrorX(fretCenter(position.fret))} y={stringY(position.stringIndex)} textAnchor="middle"
            dominantBaseline="middle">{noteName(position.midiNote)}</text>
        </g>
      ))}
      {labeledFrets.map((fret) => (
        <text key={fret} className="lv-bh-fret-number" data-fret-label={fret} x={mirrorX(fretCenter(fret))} y={109}
          textAnchor="middle">{fret}</text>
      ))}
    </svg>
  );
}

/** V430-FIX1c §2-1: the app's shared switch, filling its cell so the three 楽器 rows end at the same edges. */
function Segment<T extends string>({ label, value, options, onChange }: {
  label: string;
  value: T;
  options: readonly { readonly value: T; readonly text: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="lv-bh-option">
      <span>{label}</span>
      <SegmentedControl<T>
        label={label}
        value={value}
        fill
        options={options.map((option) => ({ value: option.value, label: option.text }))}
        onChange={onChange}
      />
    </div>
  );
}

const MIDI_SLEEVE_VARIANTS = [
  { paper: "#d8a398", angle: 0 }, { paper: "#b6c99f", angle: -20 },
  { paper: "#aaa2c0", angle: 90 }, { paper: "#94b9b1", angle: -90 },
  { paper: "#d7bd8f", angle: 180 }, { paper: "#abc3d0", angle: 20 },
] as const;

/** Song jackets are decorative identifiers, not imported artwork. A stored ID survives sort/rename. */
function midiSleeveVariant(songId: string): number {
  let hash = 2166136261;
  for (const char of songId) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return (hash >>> 0) % MIDI_SLEEVE_VARIANTS.length;
}

/** The index and practice title share the same decorative sleeves. */
export function AlbumCover({ id }: { id: string }) {
  const mode = MODE_ORDER[midiSleeveVariant(id) % MODE_ORDER.length];
  return <span className="bass-art"><img alt="" src={albums[mode][0]} /></span>;
}

export function BassSleeve({ mode, songId }: { mode: BassHomeMode; songId?: string }) {
  const colors = {
    degree: "#b7cba1", rhythm: "#d88f79", "root-motion": "#97b2a8", bassline: "#ada6bf", midi: "#c2afa7",
  } as const;
  const shapes = {
    degree: <><path fill="#f3ead8" d="M8 46q0-14 14-14h10v27H8Zm30-10q0-19 19-19h13v13H60q-9 0-9 9v15H38Z"/><path fill="#3c2b38" d="M25 40q0-20 19-20h12v14H46q-8 0-8 8v15H25Z"/></>,
    rhythm: <>{[15,28,41,54,67].map((x,i)=><ellipse key={x} cx={x} cy={55-i*8} rx="13" ry="17" transform={`rotate(31 ${x} ${55-i*8})`} fill={i%2?"#382b32":"#f4e6d9"}/>)}</>,
    "root-motion": <>{Array.from({length:17},(_,i)=>{const h=16+Math.abs(Math.sin(i*.49))*34;return <rect key={i} x={5+i*4.3} y={39-h/2} width="2.6" height={h} fill={i%3===0?"#efe2cf":"#344b47"}/>;})}</>,
    bassline: <>{Array.from({length:10},(_,i)=><rect key={i} x={7+i*6.4} y={i%2?19:13} width="4.8" height={i%2?35:51} fill={i%2?"#47323f":"#f7eddf"}/>)}</>,
    midi: <>{[0,1,2,3,4].map((n)=><rect key={n} x={6+n*13} y={20+n*7} width="14" height="13" fill={n%2?"#3c2b34":"#f0e2d4"}/>)}</>,
  } satisfies Record<BassHomeMode, ReactNode>;
  const variantIndex = mode === "midi" && songId ? midiSleeveVariant(songId) : undefined;
  const variant = variantIndex === undefined ? undefined : MIDI_SLEEVE_VARIANTS[variantIndex];
  return <span className="bass-sleeve" aria-hidden="true" data-sleeve-variant={variantIndex}>
    <svg viewBox="0 0 78 78" focusable="false" aria-hidden="true">
      <rect width="78" height="78" fill={variant?.paper ?? colors[mode]} />
      <path d="M6 9H72 M6 69H72" opacity=".35" stroke="#402d3a"/>
      <g transform={variant && variant.angle !== 0 ? `rotate(${variant.angle} 39 39)` : undefined}>{shapes[mode]}</g>
    </svg>
  </span>;
}

function Card({ mode, info, tags, wide, onOpen }: {
  mode: BassHomeMode;
  info?: BassHomeModeInfo;
  tags: readonly string[];
  wide?: boolean;
  onOpen: (mode: BassHomeMode) => void;
}) {
  const week = info?.week ?? [];
  return (
    <button type="button" className="bass-album lv-tip-host" data-wide={wide || undefined} data-testid="bass-home-card" data-mode={mode} onClick={() => onOpen(mode)}>
      <HoverTip placement={wide ? "top" : "bottom"} className="lv-tip-wrap">{[...tags, info?.lastLabel ? `最後: ${info.lastLabel}` : "未演奏"].join(" · ")}</HoverTip>
      <span className="bass-art"><img alt="" src={albums[mode][0]} /></span>
      <span className="bass-description">
        <small>0{MODE_ORDER.indexOf(mode) + 1}{"\u3000/\u3000"}{albums[mode][1]}</small>
        <strong>{BASS_HOME_MODE_NAMES[mode]}</strong>
        <span>{albums[mode][2]}</span>
      </span>
      {wide && <Chevron />}
      <span className="sr-only">
          <span className="lv-bh-days" role="img" aria-label={`この 7 日のうち ${week.filter(Boolean).length} 日`} data-testid="bass-home-card-week">
            {Array.from({ length: 7 }, (_, day) => <i key={day} data-on={week[day] ? "true" : undefined} />)}
          </span>
          <span className="lv-bh-last">{info?.lastLabel ? `最後: ${info.lastLabel}` : "未演奏"}</span>
      </span>
    </button>
  );
}

/** P23-25: the screen that comes first in Bass Practice — pick a practice, set the instrument, see the week. */
export function BassPracticeHome({ midiResume, onResumeMidi, modes, info = {}, resume, settingsError, instrument, onInstrumentChange, week, midiSongCount, onOpen, active = true }: BassPracticeHomeProps) {
  const echoes = ECHO_ORDER.filter((mode) => modes.includes(mode));
  const midi = modes.includes("midi");
  const total = week.reduce((sum, day) => sum + day.count, 0);
  const highest = Math.max(1, ...week.map((day) => day.count));
  const resumeShown = resume && modes.includes(resume.mode) ? resume : undefined;
  const fretValue = `${instrument.fretRange.min}-${instrument.fretRange.max}`;

  // P23-36: Enter resumes, with the same contract as the Chord Dojo home. The practices stay mounted behind
  // this screen, and they keep their own keys; the home takes Enter only when nothing focused wants it.
  const resumePractice = (mode:BassHomeMode) => mode==="midi" && onResumeMidi ? onResumeMidi() : onOpen(mode);
  const openRef = useRef(resumePractice);
  openRef.current = resumePractice;
  const resumeModeRef = useRef<BassHomeMode | undefined>(resumeShown?.mode);
  resumeModeRef.current = resumeShown?.mode;
  useEffect(() => {
    if (!active) return undefined;
    const handler = (event: KeyboardEvent) => {
      if (event.key !== "Enter" || event.repeat || isBackgroundKeyBlocked(event)) return;
      const target = event.target instanceof HTMLElement ? event.target : undefined;
      if (target?.closest("input,select,textarea,button,a,summary,[contenteditable=true]")) return;
      const focused = document.activeElement;
      if (focused instanceof HTMLElement && focused !== document.body && focused.closest("input,select,textarea,button,a,summary,[contenteditable=true]")) return;
      const mode = resumeModeRef.current;
      if (!mode) return;
      event.preventDefault();
      openRef.current(mode);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [active]);

  return (
    <section data-testid="bass-practice-home" aria-label="Bass Practice">
      {settingsError ? <p role="alert" className="bass-settings-error">{settingsError}</p> : null}
    <div className="lv-bh" data-resume={resumeShown ? "true" : "false"}>
      {/* P23-43: the resume band is a full-width row (from column 1's left edge to the instrument panel's right
          edge); the cards and instrument share the row below it, and a missing band does not leave an empty row.
          P23-67: 「聴いてまねる」 and its empty top box are gone — the cards start at the top; 「弾いて確かめる」 stays. */}
      {resumeShown ? (
        <ResumeBand screen="bp" testId="bass-home-resume" label="続きから"
          title={resumeShown.mode==="midi" && midiResume ? midiResume.title : BASS_HOME_MODE_NAMES[resumeShown.mode]}
          tags={resumeShown.mode==="midi" && midiResume ? [midiResume.from+"〜"+midiResume.to+"小節",midiResume.bpm+" BPM"] : undefined}
          when={resumeShown.whenLabel}>
          <ResumeGoButton label="続ける" data-testid="bass-home-resume-open" onClick={() => resumePractice(resumeShown.mode)} />
        </ResumeBand>
      ) : null}

      <div className="lv-bh-main lv-bh-column">
        {echoes.length > 0 ? (
          <div className="lv-bh-grid">
            {echoes.map((mode) => <Card key={mode} mode={mode} info={info[mode]} tags={MODE_TAGS[mode]} onOpen={onOpen} />)}
          </div>
        ) : null}

        {midi ? (
          <>
            <p className="lv-bh-group sr-only">弾いて確かめる</p>
            <Card
              mode="midi"
              wide
              info={info.midi}
              tags={midiSongCount === undefined ? ["MIDI を読み込める"] : [`お手本 ${midiSongCount} 曲`, "MIDI を読み込める"]}
              onOpen={onOpen}
            />
          </>
        ) : null}
      </div>

      <div className="lv-bh-aside lv-bh-column">
        <section className="lv-bh-side" aria-labelledby="bass-home-instrument-title">
          <h2 id="bass-home-instrument-title">楽器<small>どの練習にも同じ設定を使います</small></h2>
          <div className="lv-bh-fretboard-box"><Fretboard instrument={instrument} /></div>
          <Segment
            label="弦"
            value={String(instrument.stringCount)}
            options={[{ value: "4", text: "4 弦" }, { value: "5", text: "5 弦" }]}
            onChange={(value) => onInstrumentChange({ ...instrument, stringCount: Number(value) === 5 ? 5 : 4 })}
          />
          <Segment<"right" | "left">
            label="利き手"
            value={instrument.handedness}
            options={[{ value: "right", text: "右利き" }, { value: "left", text: "左利き" }]}
            onChange={(handedness) => onInstrumentChange({ ...instrument, handedness })}
          />
          <Segment
            label="フレット"
            value={fretValue}
            options={FRET_RANGES.map((range) => ({ value: `${range.min}-${range.max}`, text: `${range.min}〜${range.max}` }))}
            onChange={(value) => {
              const range = FRET_RANGES.find((candidate) => `${candidate.min}-${candidate.max}` === value);
              if (range) onInstrumentChange({ ...instrument, fretRange: range });
            }}
          />
        </section>

        <section className="lv-bh-side" aria-labelledby="bass-home-week-title">
          <h2 id="bass-home-week-title">この 7 日<small>弾き終えた回数</small></h2>
          <div className="lv-bh-week" data-testid="bass-home-week">
            {week.map((day, index) => (
              <div key={index} className="lv-bh-week-day" data-today={index === week.length - 1 ? "true" : undefined} >
                <i style={{ height: `${Math.round((day.count / highest) * 100)}%` }} />
                <span>{day.label}</span>
              </div>
            ))}
          </div>
          <p className="lv-bh-week-sum" data-testid="bass-home-week-sum">
            {total > 0 ? <>この 7 日で <b>{total}</b> 回</> : "この 7 日は、まだ弾いていません"}
          </p>
        </section>
      </div>
    </div>
    </section>
  );
}
