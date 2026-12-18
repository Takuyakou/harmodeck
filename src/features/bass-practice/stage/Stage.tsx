import { createContext, Fragment, useContext, type ButtonHTMLAttributes, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check } from "lucide-react";
import { SegmentedControl } from "../../../components/ui/controls";
import { useEchoActive } from "../ui/EchoPracticeFrame";
import { fretboardPositions } from "../domain/mapping";
import { STANDARD_BASS_TUNINGS } from "../domain/constants";
import type { FretboardPosition } from "../domain/types";
import "./stage.css";

/**
 * P23-62: the practice stage shared by every Bass practice. Pieces only — each practice decides what goes in
 * them. 1 聴く → 2 弾く → 3 結果, the お手本 / 自分 lane, the buttons right under the lane, the keys at the bottom.
 */

export type StageStep = 0 | 1 | 2;
const STEP_NAMES = ["聴く", "弾く", "結果"] as const;
const StageIdentificationContext = createContext<{ title: string; art: ReactNode } | null>(null);
export const StageIdentification = StageIdentificationContext.Provider;

export function StageFrame({ step, keys, footerDetail, tone, children, testId, state, meta }: {
  readonly step: StageStep;
  readonly meta?: string;
  /** The keys line at the very bottom (「Space 聴く · R 録って弾く」). */
  readonly keys?: string;
  readonly footerDetail?: ReactNode;
  /** "good" lights the stage green behind a good result; "perfect" lights it brighter. */
  readonly tone?: "good" | "perfect";
  readonly children: ReactNode;
  readonly testId?: string;
  /** Mirrors the practice's own state for tests (data-practice-state). */
  readonly state?: string;
}) {
  const identity = useContext(StageIdentificationContext);
  return (
    <div className="bp-frame" data-testid={testId} data-practice-state={state} data-stage-step={step}>
      <div className="bp-frame-scroll">
        {identity ? <header className="bp-identity">
          {identity.art}
          <div><h2>{identity.title}</h2>{meta ? <p className="bp-meta">{meta}</p> : null}</div>
        </header> : null}
        <ol className="bp-steps" aria-label="練習の段階">
          {STEP_NAMES.map((name, index) => (
            <Fragment key={name}>
              {index > 0 ? <li className="bp-step-line" aria-hidden="true" /> : null}
              <li className="bp-step" data-state={index === step ? "current" : index < step ? "done" : "todo"} aria-current={index === step ? "step" : undefined}>
                <span className="bp-step-no" aria-hidden="true">{index + 1}</span>{name}
              </li>
            </Fragment>
          ))}
        </ol>
        <div className="bp-stage" data-tone={tone}>{!identity && meta ? <p className="bp-meta">{meta}</p> : null}{children}</div>
        {keys ? <div className="bp-foot" data-detail={footerDetail ? "" : undefined}>
          {footerDetail ? <>{footerDetail}<span className="bp-foot-keys">{keys}</span></> : keys}
        </div> : null}
      </div>
    </div>
  );
}

/** A quiet button; `tone` makes it the main (teal) one or the red 「止める」. */
export function StageButton({ tone, keyHint, children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & {
  readonly tone?: "primary" | "record";
  readonly keyHint?: string;
}) {
  return (
    <button type="button" className="bp-btn" data-tone={tone} {...props}>
      {children}{keyHint ? <kbd aria-hidden="true">{keyHint}</kbd> : null}
    </button>
  );
}

export function StagePlayButton({ playing, label, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & {
  readonly playing: boolean;
  readonly label: string;
}) {
  return (
    <button type="button" className="bp-play" aria-label={label} aria-pressed={playing} {...props}>
      {playing
        ? <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><rect x="5" y="5" width="12" height="12" rx="2" fill="currentColor" /></svg>
        : <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true"><path d="M8 5.5v15l12-7.5z" fill="currentColor" /></svg>}
      <span>{label}</span>
    </button>
  );
}

export type LaneNoteKind = "hide" | "ref" | "ok" | "pitch" | "early" | "late" | "miss" | "extra";
export interface LaneNote {
  readonly startBeat: number;
  readonly durationBeats: number;
  readonly kind: LaneNoteKind;
  /** The big text (度数・✓・✗). */
  readonly text?: string;
  /** The small text after it (音名・ms). */
  readonly sub?: string;
  /** Rhythm timing fits as a whole signed value, or stays in the accessible label and title. */
  readonly signedTiming?: boolean;
  /** What a screen reader hears for the note. */
  readonly label: string;
  /** Compact string–fret label for a reference row with a visible key. */
  readonly compactPosition?: string;
}
export interface LaneRow {
  readonly label: "お手本" | "自分";
  readonly notes: readonly LaneNote[];
  readonly fitReference?: boolean;
  readonly positionLegend?: string;
}

const COMPACT_JUDGMENT_MARKS: Readonly<Partial<Record<LaneNoteKind, string>>> = {
  ok: "✓", pitch: "✗", early: "早", late: "遅", miss: "抜", extra: "＋",
};

function FittingJudgmentLabel({ note, compact }: { readonly note: LaneNote; readonly compact: string }) {
  const wordMark = note.text && note.text !== compact;
  return <span className="bp-judgment-label" data-word-mark={wordMark ? "" : undefined}
    data-signed-timing={note.signedTiming ? "" : undefined} aria-hidden="true">
    <span className="bp-judgment-wide-mark">{note.text ?? compact}</span>
    <span className="bp-judgment-compact-mark">{compact}</span>
    {note.sub ? <small className="bp-judgment-detail"
      data-detail-size={note.signedTiming ? "signed-timing" : note.sub.endsWith("ms") ? "timing" : /^[A-G]\d$/u.test(note.sub) ? "short" : [...note.sub].length > 3 ? "long" : undefined}
      data-timing-length={note.signedTiming ? note.sub.length : undefined}>{note.sub}</small> : null}
  </span>;
}

/**
 * The lane. Beats are spread over the width; a long phrase scrolls sideways (at least `minBeatPx` a beat).
 * `beatsPerBar` draws the stronger bar lines and the numbers on top (「1 2 3 4」 for one bar, 「1 小節 2 小節」 for more).
 */
export function StageLane({ lengthBeats, beatsPerBar, rows, playhead, wide, minBeatPx = 40, chords, fitJudgmentLabels }: {
  readonly lengthBeats: number;
  readonly beatsPerBar: number;
  readonly rows: readonly LaneRow[];
  /** The chord names above the rows (コード進行のベース, the MIDI bassline's accompaniment). */
  readonly chords?: readonly { readonly startBeat: number; readonly label: string }[];
  readonly playhead?: number;
  readonly wide?: boolean;
  readonly minBeatPx?: number;
  /** Judged take: keep complete labels or use a compact mark/full detail fallback. */
  readonly fitJudgmentLabels?: boolean;
}) {
  const beats = Math.max(1, lengthBeats);
  const bars = Math.ceil(beats / beatsPerBar);
  const percent = (beat: number) => `${(beat / beats) * 100}%`;
  const labels = bars <= 1
    ? Array.from({ length: Math.ceil(beats) }, (_, beat) => ({ at: beat, text: String(beat + 1) }))
    : Array.from({ length: bars }, (_, bar) => ({ at: bar * beatsPerBar, text: `${bar + 1} 小節` }));
  const grid = Array.from({ length: Math.ceil(beats) }, (_, beat) => beat);
  return (
    <div className="bp-lane" data-wide={wide ? "true" : undefined} data-testid="bp-lane">
      <div className="bp-lane-scroll" tabIndex={0} role="group" aria-label="レーン(横にスクロールできます)">
        <div className="bp-lane-inner" style={{ minWidth: `${76 + beats * minBeatPx}px` }}>
          <div className="bp-lane-beats" aria-hidden="true">
            {labels.map((label) => <span key={label.at} style={{ left: percent(label.at) }}>{label.text}</span>)}
          </div>
          {chords?.length ? (
            <div className="bp-lane-row" data-row="chords" role="group" aria-label="コードの段">
              <em>コード</em>
              <div className="bp-lane-track">
                {chords.map((chord) => <span key={`${chord.startBeat}-${chord.label}`} className="bp-lane-chord" style={{ left: `calc(${percent(chord.startBeat)} + 2px)` }}>{chord.label}</span>)}
              </div>
            </div>
          ) : null}
          {rows.map((row) => (
            <div key={row.label} className="bp-lane-row" role="group" aria-label={`${row.label}の段`}>
              <em>{row.label}{row.positionLegend ? <small className="bp-reference-legend">{row.positionLegend}</small> : null}</em>
              <div className="bp-lane-track">
                {grid.map((beat) => <span key={beat} className="bp-lane-grid" data-bar={beat % beatsPerBar === 0 ? "true" : undefined} style={{ left: percent(beat) }} aria-hidden="true" />)}
                {row.notes.map((note, index) => {
                  const width = (Math.max(0.12, note.durationBeats) / beats) * 100;
                  const compact = fitJudgmentLabels && row.label === "自分" ? COMPACT_JUDGMENT_MARKS[note.kind] : undefined;
                  return (
                    <span
                      key={`${index}-${note.startBeat}`}
                      className="bp-note"
                      data-kind={note.kind}
                      data-fit-judgment={compact ? "" : undefined}
                      data-fit-reference={row.fitReference ? "" : undefined}
                      role="img"
                      aria-label={note.label}
                      style={{ left: `calc(${percent(note.startBeat)} + 2px)`, width: `calc(${width}% - 4px)` }}
                    >
                      {compact ? <FittingJudgmentLabel note={note} compact={compact} /> : row.fitReference ? (
                        <span className="bp-reference-detail" aria-hidden="true">
                          {note.text ? <span className="bp-reference-pitch" data-short={note.text.length <= 2 ? "" : undefined}>{note.text}</span> : null}
                          {note.sub ? <small className="bp-reference-position">{note.sub}</small> : null}
                          {note.compactPosition ? <small className="bp-reference-position-compact">{note.compactPosition}</small> : null}
                        </span>
                      ) : <>
                        {note.text ? <span>{note.text}</span> : null}{note.sub ? <small>{note.sub}</small> : null}
                      </>}
                    </span>
                  );
                })}
                {playhead !== undefined ? <span className="bp-playhead" style={{ left: percent(Math.min(beats, playhead)) }} aria-hidden="true" /> : null}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export interface HintChip { readonly id: string; readonly label: string; readonly openLabel?: string; }

/** The hints, opened one at a time and in order. `open` is how many are open. */
export function StageHints({ chips, open, disabled, onOpen }: {
  readonly chips: readonly HintChip[];
  readonly open: number;
  readonly disabled?: boolean;
  readonly onOpen: () => void;
}) {
  return (
    <div className="bp-hints" role="group" aria-label="ヒント">
      <span aria-hidden="true">ヒント</span>
      {chips.map((chip, index) => {
        const state = index < open ? "open" : index === open ? "next" : "locked";
        return (
          <button
            key={chip.id}
            type="button"
            className="bp-hint"
            data-state={state}
            data-hint={chip.id}
            aria-pressed={index < open}
            disabled={state !== "next" || disabled}
            onClick={state === "next" ? onOpen : undefined}
          >
            {index < open ? chip.openLabel ?? chip.label : chip.label}
          </button>
        );
      })}
    </div>
  );
}

/** The input level while a take runs: four bars, lit up to the level. */
export function StageMeter({ level }: { readonly level: number }) {
  const lit = Math.min(4, Math.round(Math.min(1, level * 4) * 4));
  return <span className="bp-meter" aria-hidden="true">{[0, 1, 2, 3].map((bar) => <i key={bar} data-on={bar < lit ? "true" : undefined} />)}</span>;
}

/** 「1 2 3 4」 with the current count in white. */
export function StageCount({ beats, current }: { readonly beats: number; readonly current: number }) {
  return (
    <p className="bp-count" aria-live="polite" aria-label={`カウント ${current}`}>
      {Array.from({ length: beats }, (_, index) => index + 1).map((n) => n === current ? <b key={n}>{n}</b> : <span key={n}>{n}</span>)}
    </p>
  );
}

export interface ResultFact { readonly text: string; readonly tone?: "ok" | "ng" | "warn" | "mute"; }

/** V430-FIX1b §3-3: 「全部合いました」 for a perfect take, 「よく合っています」 for a good one. */
export type StageVerdict = "perfect" | "good";
const VERDICT_WORDS: Readonly<Record<StageVerdict, string>> = { perfect: "全部合いました", good: "よく合っています" };

/**
 * V430-FIX1b §3-3: the numbers and words, with the verdict band above them. The band appears with the result
 * itself (never added later), so nothing under it moves when it arrives.
 */
export function StageResultFacts({ facts }: { readonly facts: readonly ResultFact[] }) {
  return (
    <ul className="bp-facts" data-testid="bp-result-facts">
      {facts.map((fact) => <li key={fact.text}>{fact.tone ? <i data-tone={fact.tone} aria-hidden="true" /> : null}{fact.text}</li>)}
    </ul>
  );
}

export function StageResultHead({ big, label, facts, verdict }: { readonly big: string; readonly label: string; readonly facts?: readonly ResultFact[]; readonly verdict?: StageVerdict }) {
  return (
    <>
      {verdict ? (
        <p className="bp-verdict" data-testid="bp-verdict" data-verdict={verdict} role="status">
          <span className="bp-verdict-mark" aria-hidden="true"><Check size={20} /></span>
          <b>{VERDICT_WORDS[verdict]}</b>
        </p>
      ) : null}
      <p className="bp-big" data-testid="bp-result-big" data-verdict={verdict}><b>{big}</b><span>{label}</span></p>
      {facts ? <StageResultFacts facts={facts} /> : null}
    </>
  );
}

export type StageRating = "again" | "hard" | "good" | "easy";
const RATING_LABELS: Readonly<Record<StageRating, string>> = { again: "もう一度", hard: "難しい", good: "良い", easy: "簡単" };
export const STAGE_RATINGS: readonly StageRating[] = ["again", "hard", "good", "easy"];

/** 「評価」 and the four choices. With a judged take one is chosen already; it can be changed (1–4). */
export function StageRatingChoice({ value, onChange, prompt, disabled = false }: {
  readonly disabled?: boolean;
  readonly value?: StageRating;
  readonly onChange: (rating: StageRating) => void;
  readonly prompt: string;
}) {
  return (
    <div className="bp-rating">
      <span>{prompt}</span>
      <SegmentedControl<StageRating>
        label="評価"
        value={value}
        options={STAGE_RATINGS.map((rating, index) => ({
          value: rating,
          label: <>{RATING_LABELS[rating]}<span className="sr-only"> ({index + 1})</span></>,
          disabled,
          data: { "data-review-rating": rating },
        }))}
        onChange={onChange}
      />
    </div>
  );
}

export interface FretDot { readonly midiNote: number; readonly label: string; readonly tone?: "warn" | "next"; }
export type PlacedFretDot = FretDot & { readonly position: FretboardPosition };

/**
 * A small fretboard (0–12 or the chosen range). Strings top to bottom from the highest; left-handed mirrors it.
 * Callers that also show a tab guide can supply the very same section placements, even when highlighting a subset.
 */
export function StageFretboard({ dots, placedDots, stringCount, fretRange, handedness }: {
  readonly stringCount: 4 | 5;
  readonly fretRange: { readonly min: number; readonly max: number };
  readonly handedness: "right" | "left";
} & ({ readonly dots: readonly FretDot[]; readonly placedDots?: never } |
     { readonly dots?: never; readonly placedDots: readonly PlacedFretDot[] })) {
  const tuning = STANDARD_BASS_TUNINGS[stringCount];
  const first = Math.max(0, fretRange.min);
  const last = Math.max(first + 4, fretRange.max);
  const span = last - first + 1;
  const x = (fret: number) => {
    const at = ((fret - first) + 0.5) / span * 100;
    return `${handedness === "left" ? 100 - at : at}%`;
  };
  const wire = (fret: number) => {
    const at = (fret - first) / span * 100;
    return `${handedness === "left" ? 100 - at : at}%`;
  };
  let placed = placedDots;
  if (dots) {
    const positions = recommendFretPositions(dots.map((dot) => dot.midiNote), tuning, { min: first, max: last });
    placed = dots.flatMap((dot, index) => {
      const position = positions[index];
      return position ? [{ ...dot, position }] : [];
    });
  }
  const shown = placed ?? [];
  const strings = [...tuning.keys()].reverse();
  return (
    <div className="bp-fret" role="img" aria-label={`指板: ${shown.map((dot) => `${dot.label} ${stringCount - dot.position.stringIndex}弦 ${dot.position.fret}フレット`).join("、")}`} data-testid="bp-fretboard">
      {strings.map((stringIndex) => (
        <div key={stringIndex} className="bp-fret-string">
          {Array.from({ length: span + 1 }, (_, i) => first + i).map((fret) => <span key={fret} className="bp-fret-wire" data-nut={fret === 0 && first === 0 ? "true" : undefined} style={{ left: wire(fret) }} />)}
          {shown.filter((dot) => dot.position.stringIndex === stringIndex).map((dot, index) => (
            <i key={`${dot.label}-${index}`} className="bp-fret-dot" data-tone={dot.tone} style={{ left: x(dot.position.fret) }}>{dot.label}</i>
          ))}
        </div>
      ))}
      <div className="bp-fret-numbers" aria-hidden="true">
        {[3, 5, 7, 9, 12].filter((fret) => fret >= first && fret <= last).map((fret) => <span key={fret} style={{ left: x(fret) }}>{fret}</span>)}
      </div>
    </div>
  );
}

const ToolsSlotContext = createContext<HTMLElement | null>(null);
/** P23-62: the place in the top band where the open practice puts its own chips (条件 など). */
export const StageToolsSlot = ToolsSlotContext.Provider;
/** Draws `children` in the top band while this practice is the one on screen. */
export function StageTools({ children }: { readonly children: ReactNode }) {
  const slot = useContext(ToolsSlotContext);
  const active = useEchoActive();
  return slot && active ? createPortal(children, slot) : null;
}

/**
 * Choose the lowest five-fret window that fits the entire section, then the lowest fret inside it.
 * With no common window each pitch uses its lowest playable fret. Keep indices, even for unplayable notes.
 */
export function recommendFretPositions(midiNotes: readonly number[], tuning: readonly number[], fretRange: {
  readonly min: number;
  readonly max: number;
}): readonly (FretboardPosition | undefined)[] {
  const options = midiNotes.map((pitch) => [...fretboardPositions(pitch, tuning, fretRange)]
    .sort((a, b) => a.fret - b.fret || a.stringIndex - b.stringIndex));
  for (let low = fretRange.min; low <= fretRange.max; low += 1) {
    const inHand = options.map((choices) => choices.find((choice) => choice.fret >= low && choice.fret <= low + 4));
    if (inHand.every((choice) => choice !== undefined)) return inHand;
  }
  return options.map((choices) => choices[0]);
}

/** 「C♯2」: a MIDI note spelled with sharps (noteName spells with flats). */
export function sharpNoteName(midiNote: number): string {
  return ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"][midiNote % 12] + String(Math.floor(midiNote / 12) - 1);
}

/** 「E♭3」: the app's flat and sharp signs in a note name. */
export function displayNoteName(name: string): string {
  return name.replace(/^([A-G])b/, "$1♭").replace(/^([A-G])#/, "$1♯");
}

/** 「C メジャー」 from the practice's key and scale (Bb → B♭). */
export function keyLabel(key: string, scale: "major" | "minor"): string {
  return `${key.replace(/b$/, "♭").replace(/#$/, "♯")} ${scale === "major" ? "メジャー" : "マイナー"}`;
}
