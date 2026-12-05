/** V420-CD-3: one bar of a pack as a 1-bar pack, for the weak-spot loop (requirements §2.5). */
import { practiceTempo } from "./rules";
import type { ReadChart } from "./chart";
import type { DrillPackV1 } from "./types";

export interface WeakLoop {
  readonly pack: DrillPackV1;
  readonly chart: ReadChart;
  readonly bar: number;
  readonly bpm: number;
}

/** The chart's bar `bar` (0-based) alone, as a 1-bar pack at 70%. */
export function weakLoopOf(
  pack: DrillPackV1,
  chart: ReadChart,
  bar: number,
  options: { readonly singleChord?: boolean } = {},
): WeakLoop {
  const bars = Math.max(1, chart.bars);
  const index = Math.min(bars - 1, Math.max(0, Math.floor(bar)));
  const slotsPerBar = chart.slotsPerBar;
  const from = index * slotsPerBar;
  const to = from + slotsPerBar;
  // The chords of the bar, moved to start at 0; the original position is remembered for the written right hands.
  const chords = options.singleChord
    ? [{ ...chart.chords[0]!, startSlot: 0, endSlot: slotsPerBar }]
    : chart.chords
      .map((entry, position) => ({ entry, position }))
      .filter(({ entry }) => entry.startSlot < to && entry.endSlot > from)
      .map(({ entry }) => ({
        ...entry,
        startSlot: Math.max(entry.startSlot, from) - from,
        endSlot: Math.min(entry.endSlot, to) - from,
      }));
  const positions = options.singleChord
    ? [0]
    : chart.chords
      .map((entry, position) => ({ entry, position }))
      .filter(({ entry }) => entry.startSlot < to && entry.endSlot > from)
      .map(({ position }) => position);

  const nextPack: DrillPackV1 = pack.kind === "comping"
    ? {
      ...pack,
      pattern: {
        rh: [pack.pattern.rh[index % pack.pattern.rh.length]!],
        ...(pack.pattern.lh ? { lh: [pack.pattern.lh[index % pack.pattern.lh.length]!] } : {}),
      },
      ...(pack.voicings ? { voicings: positions.map((position) => pack.voicings![position]!).filter((text) => text !== undefined) } : {}),
    }
    : { ...pack, lines: [pack.lines[index % pack.lines.length]!] };

  return {
    pack: nextPack,
    chart: { ok: true, bars: 1, slotsPerBar, chords },
    bar: index,
    bpm: practiceTempo(pack.bpm),
  };
}
