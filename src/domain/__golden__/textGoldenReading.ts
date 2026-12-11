import { parseUnifiedText } from "../textUnified";

/**
 * V433 FIX5: one input's reading, reduced to what must not change — the state, the bars and every span's chord
 * label, beat, length in beats and ticks, and its semantic alterations. The golden file is made of these.
 */
export interface GoldenReading {
  readonly state: string;
  readonly canConvert: boolean;
  readonly beatsPerBar: number;
  readonly scoreLengthBeats: number;
  readonly bars: readonly (readonly string[])[];
  readonly spans: readonly {
    readonly label: string;
    readonly written: string;
    readonly startBeat: number;
    readonly durationBeats: number;
    readonly startTick: number;
    readonly durationTicks: number;
    readonly alterations?: readonly string[];
  }[];
}

export function readForGolden(input: string): GoldenReading {
  const parsed = parseUnifiedText(input, { beat: "4/4" });
  return {
    state: parsed.state,
    canConvert: parsed.canConvert,
    beatsPerBar: parsed.beatsPerBar,
    scoreLengthBeats: parsed.scoreLengthBeats,
    bars: parsed.bars,
    spans: parsed.spans.map((span) => ({
      label: span.chord.label,
      written: span.writtenChord,
      startBeat: span.startBeat,
      durationBeats: span.durationBeats,
      startTick: span.startTick,
      durationTicks: span.durationTicks,
      ...(span.semanticAlterations === undefined ? {} : { alterations: span.semanticAlterations }),
    })),
  };
}

export interface GoldenEntry {
  readonly input: string;
  readonly reading: GoldenReading;
}
