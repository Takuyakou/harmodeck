/** V420-CD-4: the single line's lane — one row of note names per bar, the same parts as `DrillLane`. */
import type { CSSProperties } from "react";
import type { DrillMarkKind } from "../../domain/customDrill/judge";
import { noteName, parseNoteName } from "../../domain/customDrill/notes";
import { lineTokens } from "../../domain/customDrill/validate";

export interface SequenceLaneProps {
  readonly lines: readonly string[];
  readonly slotsPerBeat: number;
  readonly beatsPerBar: number;
  readonly hand: "rh" | "lh";
  /** Bars to show: "all", or 2 = the current bar and the next (practice). */
  readonly window: "all" | 2;
  /** -1 when idle. */
  readonly currentBar: number;
  readonly playSlot?: number;
  /** Stage 2's next note. */
  readonly activeSlot?: { readonly bar: number; readonly slotInBar: number };
  /** The lane marks (a drill mark or the practice lane's own shape). */
  readonly marks?: readonly { readonly bar: number; readonly slotInBar: number; readonly kind: DrillMarkKind }[];
  /** false: stage 5 (no note names). */
  readonly showNames: boolean;
  /** Stage 5's moved notes. */
  readonly transpose?: number;
  /** The spelling of the note names (the moved key's `keyPrefersFlats`). */
  readonly flats: boolean;
  readonly big?: boolean;
}

const SLOT_NAMES: Readonly<Record<number, readonly string[]>> = {
  2: ["1", "&"],
  3: ["1", "&", "a"],
  4: ["1", "e", "&", "a"],
};

function slotNames(slotsPerBeat: number, beatsPerBar: number): readonly string[] {
  const names = SLOT_NAMES[slotsPerBeat] ?? SLOT_NAMES[4]!;
  return Array.from({ length: beatsPerBar * slotsPerBeat }, (_, index) => (
    index % slotsPerBeat === 0 ? String(index / slotsPerBeat + 1) : names[index % slotsPerBeat]!
  ));
}

/** One bar's cells: the written tokens, padded with rests to the bar's slot count. */
function cellsOf(line: string | undefined, slotsPerBar: number): readonly string[] {
  const tokens = line === undefined ? [] : lineTokens(line);
  return Array.from({ length: slotsPerBar }, (_, index) => tokens[index] ?? ".");
}

export function SequenceLane({ lines, slotsPerBeat, beatsPerBar, hand, window, currentBar, playSlot, activeSlot, marks = [], showNames, transpose = 0, flats, big }: SequenceLaneProps) {
  const names = slotNames(slotsPerBeat, beatsPerBar);
  const slotsPerBar = names.length;
  const columns = { gridTemplateColumns: `repeat(${slotsPerBar}, minmax(0, 1fr))` } as CSSProperties;
  const from = window === "all" ? 0 : Math.max(0, currentBar < 0 ? 0 : currentBar);
  const count = window === "all" ? lines.length : Math.min(2, lines.length - from);
  const bars = Array.from({ length: Math.max(0, count) }, (_, index) => from + index);
  // V430-FIX2 §3b: one column per bar shown, so a single bar fills the lane.
  return <div className="cd-lane" data-big={big || undefined} style={{ "--cd-lane-bars": bars.length } as CSSProperties}>
    {bars.map((bar) => <div key={bar} className="cd-lane-bar" data-current={bar === currentBar || undefined}>
      <span className="cd-lane-barname">{bar + 1} 小節目</span>
      <div className="cd-lane-names" style={columns}>{names.map((name, index) => <span key={index} data-beat={index % slotsPerBeat === 0 || undefined}>{name}</span>)}</div>
      <div className="cd-lane-row" data-hand={hand}>
        <span className="cd-lane-hand">{hand === "rh" ? "右手" : "左手"}</span>
        <div className="cd-lane-cells" style={columns}>
          {cellsOf(lines[bar], slotsPerBar).map((token, slotInBar) => {
            const pitch = token === "~" || token === "." ? undefined : parseNoteName(token);
            const active = activeSlot?.bar === bar && activeSlot.slotInBar === slotInBar;
            // V420-UI-3: in stage 2 the slots already played fade; the one to press next is the bright one.
            const done = activeSlot !== undefined && !active
              && (bar < activeSlot.bar || (bar === activeSlot.bar && slotInBar < activeSlot.slotInBar));
            return <i key={slotInBar} data-beat={slotInBar % slotsPerBeat === 0 || undefined}
              data-on={pitch !== undefined || undefined} data-hold={token === "~" || undefined}
              data-done={done || undefined}
              data-active={active || undefined}>
              {showNames && pitch !== undefined ? <span className="cd-seq-name">{noteName(pitch + transpose, flats)}</span> : null}
              {marks.filter((mark) => mark.bar === bar && mark.slotInBar === slotInBar).map((mark, index) => <em key={index} data-kind={mark.kind} />)}
            </i>;
          })}
          {bar === currentBar && playSlot !== undefined ? <span className="cd-playhead" style={{ left: `${(playSlot + 0.35) / slotsPerBar * 100}%` }} /> : null}
        </div>
      </div>
    </div>)}
  </div>;
}
