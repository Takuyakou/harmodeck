import { labelFromSymbol } from "../chords";
import { parseExtendedTextProgression } from "../extendedTextProgression";
import type { ChordSymbol } from "../types";
import type { DrillChartChord, DrillTimeSignature, SlotsPerBeat } from "./types";

export interface DrillIssue {
  /** Where, as the JSON path the LLM wrote (`pattern.rh[1]`), or a plain place (`chart の 2 小節目`). */
  readonly path: string;
  readonly message: string;
}

export const SLOT_LABEL: Readonly<Record<SlotsPerBeat, string>> = { 2: "8分", 3: "3連", 4: "16分" };
export const CHORD_SPELLING_HINT = "C・Cm・C7・Cmaj7・Cm7・Cm7b5・Cdim7・C6・C6/9・C9・Cm9・Cmaj9・C11・Cm11・C13・C7sus4・C7b9・C7#9・C7#11・C7b13・C7alt・C7(b9,b13)・Cmaj7#11・C/E";

export function beatsPerBarOf(timeSignature: DrillTimeSignature): number {
  return timeSignature === "3/4" ? 3 : 4;
}

export interface ReadChart {
  readonly ok: true;
  readonly bars: number;
  readonly slotsPerBar: number;
  readonly chords: readonly DrillChartChord[];
}

/**
 * The chart through today's text intake grammar. Every chord change must fall on a slot of the pack's grid.
 * `maxBars` is 16 for a drill and 64 for a progression import.
 */
export function readDrillChart(
  chart: string, timeSignature: DrillTimeSignature, slotsPerBeat: SlotsPerBeat, limits: { minBars: number; maxBars: number },
): ReadChart | { readonly ok: false; readonly errors: readonly DrillIssue[] } {
  const beatsPerBar = beatsPerBarOf(timeSignature);
  const parsed = parseExtendedTextProgression(chart, { beat: timeSignature });
  const barOf = (offset: number) => {
    const index = parsed.barSourceSpans.findIndex((span) => offset >= span.start && offset <= span.end);
    return index >= 0 ? index + 1 : undefined;
  };
  if (parsed.state !== "VALID") {
    const errors = parsed.diagnostics.filter((d) => d.severity === "ERROR").map((d): DrillIssue => {
      const bar = barOf(d.span.start);
      const where = bar ? `chart の ${bar} 小節目` : "chart";
      return d.reasonCode === "UNKNOWN_CHORD" || d.reasonCode === "UNKNOWN_TOKEN"
        ? { path: where, message: `${d.rawToken.trim() || "この書き方"} は読めません（使える書き方: ${CHORD_SPELLING_HINT}）` }
        : { path: where, message: "読めません。「| Dm7 | G7 | Cmaj7 |」のように、小節を | で区切って書いてください" };
    });
    return { ok: false, errors: errors.length ? errors : [{ path: "chart", message: "読めません。「| Dm7 | G7 | Cmaj7 |」のように書いてください" }] };
  }
  const bars = parsed.bars.length;
  if (bars < limits.minBars || bars > limits.maxBars) {
    return { ok: false, errors: [{ path: "chart", message: `${limits.minBars}〜${limits.maxBars} 小節にしてください（今は ${bars} 小節）` }] };
  }
  const slotsPerBar = beatsPerBar * slotsPerBeat;
  const errors: DrillIssue[] = [];
  const chords: DrillChartChord[] = [];
  for (const span of parsed.harmonicSpans) {
    const start = span.startBeat * slotsPerBeat;
    const end = (span.startBeat + span.durationBeats) * slotsPerBeat;
    if (Math.abs(start - Math.round(start)) > 1e-6 || Math.abs(end - Math.round(end)) > 1e-6) {
      errors.push({ path: `chart の ${Math.floor(span.startBeat / beatsPerBar) + 1} 小節目`, message: `${span.writtenChord} の替わり目が ${SLOT_LABEL[slotsPerBeat]} のマスに乗っていません` });
      continue;
    }
    chords.push({ chord: span.chord, label: span.writtenChord, startSlot: Math.round(start), endSlot: Math.round(end) });
  }
  if (errors.length) return { ok: false, errors };
  if (!chords.length) return { ok: false, errors: [{ path: "chart", message: "コードが 1 つもありません" }] };
  return { ok: true, bars, slotsPerBar, chords };
}

const mod12 = (n: number) => ((n % 12) + 12) % 12;

/** The chord moved by `semitones` (root and slash bass); the label is rewritten from the symbol. */
export function transposeChartChord(chord: DrillChartChord, semitones: number): DrillChartChord {
  if (semitones === 0) return chord;
  const moved: ChordSymbol = {
    ...chord.chord,
    root: mod12(chord.chord.root + semitones),
    ...(chord.chord.bass === undefined ? {} : { bass: mod12(chord.chord.bass + semitones) }),
  };
  const label = labelFromSymbol(moved);
  return { ...chord, chord: { ...moved, label }, label };
}

/** The chord sounding at a slot (the last one when the slot is past the end). */
export function chordIndexAtSlot(chords: readonly DrillChartChord[], slot: number): number {
  for (let index = chords.length - 1; index >= 0; index -= 1) if (chords[index]!.startSlot <= slot) return index;
  return 0;
}
