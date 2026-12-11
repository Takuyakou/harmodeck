/** V420-CD: the shape of a pack (the list's miniature) and the lane of its pattern. */
import { memo, type CSSProperties } from "react";
import { previewChord } from "../../audio/chordPreview";
import type { PreviewSound } from "../../audio/chordPreview";
import { beatsPerBarOf } from "../../domain/customDrill/chart";
import type { DrillChartChord, DrillPackV1 } from "../../domain/customDrill/types";
import type { DrillMarkKind } from "../../domain/customDrill/judge";
import type { DrillChordVoicing } from "../../domain/customDrill/voicing";
import { lineTokens, patternCells } from "../../domain/customDrill/validate";
import { degreeOf } from "../../domain/harmony/degrees";
import { degreeFunctionKinds } from "../../domain/earPractice/degreeFunction";
import { keyPrefersFlats, noteName, parseDrillKey, parseNoteName } from "../../domain/customDrill/notes";
import { displayDegreeLabel } from "../../ui/chordText";
import { PracticeCard } from "../chord-dojo/PracticeFrame";

/** V433 U21: how many bars the list's small staff shows. */
export const MINI_BARS = 4;

/** The small staff on a card: right hand (X > P) and left hand (B 5) strikes, the first bars of the pattern. */
export function MiniPattern({ pattern, slotsPerBeat, bars = MINI_BARS }: {
  readonly pattern: { readonly rh: readonly string[]; readonly lh?: readonly string[] };
  readonly slotsPerBeat: number;
  readonly bars?: number;
}) {
  const shown = Math.max(1, Math.min(bars, pattern.rh.length));
  const rows = [
    pattern.rh.slice(0, shown).join(" | "),
    ...(pattern.lh === undefined ? [] : [pattern.lh.slice(0, shown).join(" | ")]),
  ];
  return <span className="cd-mini" aria-hidden="true">
    {rows.map((row, r) => <span key={r} className="cd-mini-row" data-row={r}>
      {patternCells(row).map((ch, i) => <i key={i}
        data-on={(r === 0 ? "X>P" : "B5").includes(ch) || undefined}
        data-accent={(r === 0 && ch === ">") || undefined}
        data-beat={i % slotsPerBeat === 0 || undefined} />)}
    </span>)}
  </span>;
}

/** V420-CD-4: the single line as a miniature — the pitch as the height, `~` keeps it, `.` is a rest. */
export function MiniLine({ lines, beatsPerBar, slotsPerBeat, bars = MINI_BARS }: {
  readonly lines: readonly string[];
  readonly beatsPerBar: number;
  readonly slotsPerBeat: number;
  readonly bars?: number;
}) {
  const slotsPerBar = beatsPerBar * slotsPerBeat;
  const shown = Math.max(1, Math.min(bars, lines.length));
  const tokens = lines.flatMap(lineTokens).slice(0, slotsPerBar * shown);
  const pitches = tokens.map((token) => (token === "~" || token === "." ? undefined : parseNoteName(token)));
  const known = pitches.filter((pitch): pitch is number => pitch !== undefined);
  const lowest = known.length ? Math.min(...known) : 0;
  let last = 0;
  return <span className="cd-mini cd-mini-line" aria-hidden="true">
    {tokens.map((token, index) => {
      if (token === ".") return <i key={index} data-rest />;
      const pitch = pitches[index];
      if (pitch !== undefined) last = Math.max(0, Math.min(20, pitch - lowest));
      return <i key={index} style={{ "--y": last } as CSSProperties} />;
    })}
  </span>;
}

/**
 * V433 U21: the list's small staff. Resting it is grey; on the card's hover / focus-visible a line runs across the
 * four bars at the drill's own BPM and the notes it has passed turn gold. Drawn twice (a grey bed and the same
 * staff in gold, clipped at the line) so a hover never re-renders the card: the motion is CSS only, and the drawing
 * is memoised by the pack so a list of 50 cards builds each staff once.
 */
export const DrillMini = memo(function DrillMini({ pack }: { readonly pack: DrillPackV1 }) {
  const beatsPerBar = beatsPerBarOf(pack.timeSignature);
  // Four bars at the drill's BPM, within the 1.6–4 s the list allows.
  const bars = pack.kind === "comping" ? Math.min(MINI_BARS, pack.pattern.rh.length) : Math.min(MINI_BARS, pack.lines.length);
  const seconds = Math.min(4, Math.max(1.6, (bars * beatsPerBar * 60) / pack.bpm));
  const staff = () => (pack.kind === "comping"
    ? <MiniPattern pattern={pack.pattern} slotsPerBeat={pack.slotsPerBeat} />
    : <MiniLine lines={pack.lines} beatsPerBar={beatsPerBar} slotsPerBeat={pack.slotsPerBeat} />);
  return <span className="cd-mini-wrap" data-mini-bars={bars} style={{ "--cd-mini-dur": `${seconds}s` } as CSSProperties}>
    <span className="cd-mini-base">{staff()}</span>
    <span className="cd-mini-lit">{staff()}</span>
    <span className="cd-mini-head" aria-hidden="true" />
  </span>;
});

export interface ChartCardsProps {
  readonly pack: DrillPackV1;
  readonly chords: readonly DrillChartChord[];
  readonly voicings: readonly DrillChordVoicing[];
  readonly sound: PreviewSound;
  readonly current?: number;
  readonly done?: number;
  readonly disabled?: boolean;
  /** V420-UI-2: the right hand's notes on the card (stages 1–3 and the create screen; not the stages without a model). */
  readonly showNotes?: boolean;
  /** V430-FIX1b 2-2: cards in one page. The practice screen keeps the page's height to two card rows. */
  readonly page?: number;
  /** V430-FIX1d §1: the page's first card. Defaults to the page that holds `current`. */
  readonly start?: number;
}

/** The chart as PracticeCards: degree (in the pack's key) and function (T / SD / D), the model voicing on press. */
export function ChartCards({ pack, chords, voicings, sound, current, done, disabled = false, showNotes = true, page, start }: ChartCardsProps) {
  const degrees = chords.map((entry) => displayDegreeLabel(degreeOf(entry.chord, pack.key)?.label ?? ""));
  const functions = degreeFunctionKinds(degrees, pack.key.trim().endsWith("m") ? "minor" : "major");
  // V420-UI-2: the same names the 和声ラボ uses — sharps in the sharp keys, flats in C / Am and the flat keys.
  const key = parseDrillKey(pack.key);
  const flats = key ? keyPrefersFlats(key) : false;
  // V430-FIX1b 2-2: only the page that holds `current` is drawn; `current` / `done` count inside that page.
  const first = page === undefined ? 0 : start ?? Math.floor((current ?? 0) / page) * page;
  const last = page === undefined ? chords.length : first + page;
  const pageCurrent = current === undefined ? undefined : current - first;
  const pageDone = done === undefined ? undefined : done - first;
  return <div className="cd-chart">
    {chords.map((entry, index) => {
      if (index < first || index >= last) return null;
      const local = index - first;
      const voicing = voicings[index];
      return <PracticeCard
        key={`${entry.label}-${index}`}
        className="hl-card cd-chart-card"
        label={`${entry.label} の押さえ方を聴く`}
        onPress={() => {
          if (voicing) void previewChord(entry.chord, sound, {}, [voicing.bass, ...voicing.rh]);
        }}
        disabled={disabled}
        degree={degrees[index] ?? ""}
        name={entry.label}
        notes={showNotes && voicing?.rh.length ? voicing.rh.map((note) => noteName(note, flats)).join(" ") : undefined}
        fn={functions[index]?.kind || undefined}
        fnBorrowed={functions[index]?.borrowedDominant || undefined}
        state={pageDone !== undefined && local < pageDone ? "done" : local === pageCurrent ? "current" : "todo"}
        sound={false}
        extra={{ "data-current": local === pageCurrent || undefined }}
      />;
    })}
  </div>;
}

export interface LaneMark {
  readonly bar: number;
  readonly slotInBar: number;
  readonly kind: DrillMarkKind;
  readonly hand: "rh" | "lh";
  readonly wrong?: boolean;
}

const SLOT_NAMES: Readonly<Record<number, readonly string[]>> = {
  2: ["1", "&"],
  3: ["1", "&", "a"],
  4: ["1", "e", "&", "a"],
};

/** The lane's cell names for a bar: the beat numbers (bold), then e & a / & / & a inside the beat. */
function slotNames(slotsPerBeat: number, beatsPerBar: number): readonly string[] {
  const names = SLOT_NAMES[slotsPerBeat] ?? SLOT_NAMES[4]!;
  return Array.from({ length: beatsPerBar * slotsPerBeat }, (_, index) => (
    index % slotsPerBeat === 0 ? String(index / slotsPerBeat + 1) : names[index % slotsPerBeat]!
  ));
}

export interface DrillLaneProps {
  readonly pattern: { readonly rh: readonly string[]; readonly lh?: readonly string[] };
  readonly slotsPerBeat: number;
  readonly beatsPerBar: number;
  /** The bar of the pattern being played (already modded by the caller); -1 when idle. */
  readonly currentBar: number;
  readonly playSlot?: number;
  readonly marks?: readonly LaneMark[];
  readonly big?: boolean;
  /** V420-CD-3: the bar's name in the lane (default 「型 n 小節目」). */
  readonly barLabel?: (bar: number) => string;
}

export function DrillLane({ pattern, slotsPerBeat, beatsPerBar, currentBar, playSlot, marks = [], big, barLabel }: DrillLaneProps) {
  const names = slotNames(slotsPerBeat, beatsPerBar);
  const slotsPerBar = names.length;
  const bars = pattern.rh.length;
  const columns = { gridTemplateColumns: `repeat(${slotsPerBar}, minmax(0, 1fr))` } as CSSProperties;
  // V430-FIX2 §3b: the lane's columns are its bars, so a one-bar pattern fills the width instead of half of it.
  return <div className="cd-lane" data-big={big || undefined} style={{ "--cd-lane-bars": bars } as CSSProperties}>
    {Array.from({ length: bars }, (_, bar) => <div key={bar} className="cd-lane-bar" data-current={bar === currentBar || undefined}>
      <span className="cd-lane-barname">{barLabel ? barLabel(bar) : `型 ${bar + 1} 小節目`}</span>
      <div className="cd-lane-names" style={columns}>{names.map((name, i) => <span key={i} data-beat={i % slotsPerBeat === 0 || undefined}>{name}</span>)}</div>
      {(["rh", "lh"] as const).map((hand) => {
        const row = hand === "rh" ? pattern.rh[bar] : pattern.lh?.[bar];
        if (row === undefined) return null;
        return <div key={hand} className="cd-lane-row" data-hand={hand}>
          <span className="cd-lane-hand">{hand === "rh" ? "右手" : "左手"}</span>
          <div className="cd-lane-cells" style={columns}>
            {patternCells(row).map((ch, i) => <i key={i} data-beat={i % slotsPerBeat === 0 || undefined} data-on={ch !== "." || undefined} data-hold={ch === "~" || undefined} data-accent={ch === ">" || undefined}>
              {ch === ">" ? <b>&gt;</b> : null}
              {marks.filter((mark) => mark.bar === bar && mark.slotInBar === i && mark.hand === hand).map((mark, k) => <em key={k} data-kind={mark.wrong ? "wrong" : mark.kind} />)}
            </i>)}
            {bar === currentBar && playSlot !== undefined ? <span className="cd-playhead" style={{ left: `${(playSlot + 0.35) / slotsPerBar * 100}%` }} /> : null}
          </div>
        </div>;
      })}
    </div>)}
  </div>;
}
