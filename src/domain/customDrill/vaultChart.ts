/** V420-CD-3: a Vault progression as a Custom Drill chart (the swap and the create screen's Vault pick). */
import { labelFromSymbol } from "../chords";
import type { SavedProgressionBlock } from "../types";
import { readDrillChart } from "./chart";
import type { DrillTimeSignature } from "./types";

export interface DrillVaultProgression {
  /** The block's id. */
  readonly id: string;
  readonly title: string;
  /** The drill's spelling ("C" / "Am" / "Bb"). */
  readonly key?: string;
  readonly bpm?: number;
  readonly timeSignature: DrillTimeSignature;
  /** "| Dm7 | G7 C7 |". */
  readonly chart: string;
  readonly bars: number;
}

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));

/** "C major" → "C", "A minor" → "Am", "Bb minor" → "Bbm", "F#" → "F#"; anything else undefined. */
export function drillKeyFromVault(key: string | undefined): string | undefined {
  if (key === undefined) return undefined;
  const match = /^([A-G](?:#|b)?)\s*([A-Za-z]*)$/.exec(key.trim());
  if (!match) return undefined;
  const suffix = match[2]!.toLowerCase();
  if (suffix !== "" && suffix !== "major" && suffix !== "minor" && suffix !== "m") return undefined;
  return suffix === "minor" || suffix === "m" ? `${match[1]}m` : match[1]!;
}

/**
 * The block's chords on a 16th-note grid, bar by bar (`=` keeps sounding, `_` is silent). Undefined when the
 * block cannot be written as a drill chart (no chords, an odd meter, notes off the grid, an unreadable chart).
 */
export function drillProgressionFromBlock(input: {
  readonly id: string;
  readonly title: string;
  readonly key?: string;
  readonly bpm?: number;
  readonly block: SavedProgressionBlock;
}): DrillVaultProgression | undefined {
  const { block } = input;
  const timeSignature = (block.timeSignature ?? "4/4").trim();
  if (timeSignature !== "4/4" && timeSignature !== "3/4") return undefined;
  const beats = timeSignature === "4/4" ? 4 : 3;
  const units = beats * 4;
  const chords = [...block.chords].sort((left, right) => left.bar - right.bar || left.beat - right.beat);
  if (!chords.length) return undefined;
  const firstBar = Math.min(...chords.map((chord) => chord.bar));
  const placed = chords.map((chord) => ({
    label: labelFromSymbol(chord.chord),
    start: ((chord.bar - firstBar) * beats + chord.beat - 1) * 4,
    length: chord.durationBeats * 4,
  }));
  for (const chord of placed) {
    if (!Number.isInteger(Math.round(chord.start)) || Math.abs(chord.start - Math.round(chord.start)) > 1e-6) return undefined;
    if (!Number.isInteger(Math.round(chord.length)) || Math.abs(chord.length - Math.round(chord.length)) > 1e-6) return undefined;
    chord.start = Math.round(chord.start);
    chord.length = Math.round(chord.length);
    if (chord.length <= 0) return undefined;
  }
  const totalBars = Math.max(...placed.map((chord) => Math.ceil((chord.start + chord.length) / units)));
  const bars = Math.min(totalBars, 16);
  const limit = bars * units;
  const inside = placed
    .filter((chord) => chord.start < limit)
    .map((chord) => ({ ...chord, end: Math.min(chord.start + chord.length, limit) }));
  const rows: string[] = [];
  for (let bar = 0; bar < bars; bar += 1) {
    const from = bar * units;
    const to = from + units;
    let step = units;
    for (const chord of inside) {
      for (const position of [chord.start, chord.end]) {
        if (position > from && position < to) step = gcd(step, position - from);
      }
    }
    const cells: string[] = [];
    for (let position = 0; position < units; position += step) {
      const at = from + position;
      const started = inside.find((chord) => chord.start === at);
      if (started) { cells.push(started.label); continue; }
      const sounding = inside.some((chord) => chord.start < at && at < chord.end);
      cells.push(sounding ? "=" : "_");
    }
    rows.push(cells.join(" "));
  }
  const chart = `| ${rows.join(" | ")} |`;
  if (readDrillChart(chart, timeSignature, 4, { minBars: 1, maxBars: 16 }).ok === false) return undefined;
  const key = drillKeyFromVault(input.key);
  const bpm = input.bpm === undefined ? undefined : Math.round(input.bpm);
  return {
    id: input.id,
    title: input.title,
    ...(key === undefined ? {} : { key }),
    ...(bpm === undefined || !Number.isFinite(bpm) || bpm < 30 || bpm > 240 ? {} : { bpm }),
    timeSignature,
    chart,
    bars,
  };
}
