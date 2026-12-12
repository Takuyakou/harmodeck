import type { ChordMatchSets } from "../voicingShapes";
import { beatsPerBarOf, chordIndexAtSlot, transposeChartChord, type ReadChart } from "./chart";
import { parseNoteName, parseVoicingNotes } from "./notes";
import { lineTokens, patternCells } from "./validate";
import { drillVoicings, type DrillChordVoicing } from "./voicing";
import type { DrillChartChord, DrillPackV1 } from "./types";

export type DrillHand = "rh" | "lh" | "line";

export type DrillExpect =
  | { readonly kind: "chord"; readonly sets: ChordMatchSets; readonly model: readonly number[] }
  | { readonly kind: "pc"; readonly pc: number; readonly model: number }
  | { readonly kind: "pitch"; readonly pitch: number };

export interface DrillTarget {
  readonly index: number;
  readonly hand: DrillHand;
  /** Bar within the lap (0-based; a repeated chart keeps counting). */
  readonly bar: number;
  readonly slotInBar: number;
  /** Slot from the start of the lap. */
  readonly slot: number;
  /** Milliseconds from the start of the lap (bar 1, beat 1), swing included. */
  readonly atMs: number;
  readonly chordIndex: number;
  readonly expect: DrillExpect;
  readonly accent: boolean;
  /** `P`: the next chord, struck early. */
  readonly push: boolean;
}

export interface DrillSound {
  readonly atMs: number;
  readonly durationMs: number;
  readonly notes: readonly number[];
  readonly velocity: number;
  readonly part: "rh" | "lh" | "line" | "pad";
}

export interface DrillClick { readonly atMs: number; readonly bar: number; readonly accent: boolean }

export interface DrillTimeline {
  readonly bpm: number;
  readonly beatsPerBar: number;
  readonly slotsPerBeat: number;
  readonly slotsPerBar: number;
  /** Bars in one lap (the chart's bars × repeat). */
  readonly bars: number;
  readonly chartBars: number;
  readonly beatMs: number;
  readonly slotMs: number;
  readonly lapMs: number;
  readonly chords: readonly DrillChartChord[];
  readonly voicings: readonly DrillChordVoicing[];
  readonly targets: readonly DrillTarget[];
  readonly sounds: readonly DrillSound[];
  readonly clicks: readonly DrillClick[];
  /** True when the pack's pattern has a left hand to judge (comping) . */
  readonly judgesLeftHand: boolean;
}

export interface DrillTimelineOptions {
  readonly bpm: number;
  /** comping stage 2: every bar on the chart's first chord. */
  readonly singleChord?: boolean;
  /** sequence stage 5: the line and the chords moved by this many semitones. */
  readonly transpose?: number;
  /** How many times the chart is played in one lap (stage 5 of comping: at least 4 bars). */
  readonly repeat?: number;
}

/** comping stage 5: of every 4 bars, the first 2 have the click and the last 2 do not. */
export function isSilentBar(bar: number): boolean {
  return bar % 4 >= 2;
}

/** How many times the chart repeats so a lap has at least 4 bars (comping stage 5). */
export function repeatForSilentStage(chartBars: number): number {
  return Math.ceil(4 / chartBars);
}

export function slotTimeMs(slot: number, slotMs: number, slotsPerBeat: number, swing: number): number {
  const sub = slot % slotsPerBeat;
  const offbeat = (slotsPerBeat === 2 && sub === 1) || (slotsPerBeat === 4 && (sub === 1 || sub === 3));
  return slot * slotMs + (offbeat ? slotMs * swing : 0);
}

/** The lap of a pack at a tempo: every target, model sound and click, in milliseconds from bar 1 beat 1. */
export function buildDrillTimeline(pack: DrillPackV1, chart: ReadChart, options: DrillTimelineOptions): DrillTimeline {
  const beatsPerBar = beatsPerBarOf(pack.timeSignature);
  const slotsPerBeat = pack.slotsPerBeat;
  const slotsPerBar = beatsPerBar * slotsPerBeat;
  const repeat = Math.max(1, Math.floor(options.repeat ?? 1));
  const chartSlots = chart.bars * slotsPerBar;
  const bars = chart.bars * repeat;
  const totalSlots = bars * slotsPerBar;
  const beatMs = 60_000 / options.bpm;
  const slotMs = beatMs / slotsPerBeat;
  const swing = slotsPerBeat === 3 ? 0 : pack.swing ?? 0;
  const at = (slot: number) => slotTimeMs(slot, slotMs, slotsPerBeat, swing);
  const lapMs = totalSlots * slotMs;

  const baseChords = options.singleChord
    ? [{ ...chart.chords[0]!, startSlot: 0, endSlot: chartSlots }]
    : chart.chords.map((entry) => transposeChartChord(entry, options.transpose ?? 0));
  const chords: DrillChartChord[] = [];
  for (let round = 0; round < repeat; round += 1) {
    for (const entry of baseChords) chords.push({ ...entry, startSlot: entry.startSlot + round * chartSlots, endSlot: entry.endSlot + round * chartSlots });
  }
  // V420-UI-1: the pack's own right hands, chord by chord (stage 2 keeps the first; a repeat repeats them).
  const ownRh = pack.kind === "comping" && pack.voicings ? pack.voicings.map(parseVoicingNotes) : [];
  const baseWritten = options.singleChord ? [ownRh[0]] : chart.chords.map((_, index) => ownRh[index]);
  const written = Array.from({ length: repeat }, () => baseWritten).flat();
  const voicings = drillVoicings(chords, pack.kind === "comping" ? pack.voicing : { shape: "shell" }, written);
  const targets: DrillTarget[] = [];
  const sounds: DrillSound[] = [];
  const clicks: DrillClick[] = [];
  for (let beat = 0; beat < bars * beatsPerBar; beat += 1) {
    clicks.push({ atMs: beat * beatMs, bar: Math.floor(beat / beatsPerBar), accent: beat % beatsPerBar === 0 });
  }
  /** Slots a sound holds: itself and the `~` after it, inside the lap. */
  const holdSlots = (cells: readonly string[][], slot: number) => {
    let length = 1;
    // Laps follow each other, so a hold at the end of the lap goes on into its first slots.
    while (length < totalSlots) {
      const next = (slot + length) % totalSlots;
      if (cells[Math.floor(next / slotsPerBar)]![next % slotsPerBar] !== "~") break;
      length += 1;
    }
    return length;
  };
  const duration = (slot: number, length: number) => Math.max(60, (at(slot + length) - at(slot)) * 0.92);
  /** V432-R J: a chord held for its chord's length sounds up to the next chord's head, as every run-through does. */
  const chordSpan = (slot: number, length: number) => Math.max(60, at(slot + length) - at(slot));

  if (pack.kind === "comping") {
    const rhRows = Array.from({ length: bars }, (_, bar) => patternCells(pack.pattern.rh[bar % pack.pattern.rh.length]!));
    const lhRows = pack.pattern.lh ? Array.from({ length: bars }, (_, bar) => patternCells(pack.pattern.lh![bar % pack.pattern.lh!.length]!)) : undefined;
    for (let slot = 0; slot < totalSlots; slot += 1) {
      const bar = Math.floor(slot / slotsPerBar); const slotInBar = slot % slotsPerBar;
      const here = chordIndexAtSlot(chords, slot);
      const rh = rhRows[bar]![slotInBar]!;
      if (rh === "X" || rh === ">" || rh === "P") {
        const push = rh === "P";
        const later = chords.findIndex((entry) => entry.startSlot > slot);
        const chordIndex = push ? (later >= 0 ? later : 0) : here;
        const voicing = voicings[chordIndex]!;
        targets.push({ index: 0, hand: "rh", bar, slotInBar, slot, atMs: at(slot), chordIndex, expect: { kind: "chord", sets: voicing.rhSets, model: voicing.rh }, accent: rh === ">", push });
        sounds.push({ atMs: at(slot), durationMs: duration(slot, holdSlots(rhRows, slot)), notes: voicing.rh, velocity: rh === ">" ? 0.85 : 0.62, part: "rh" });
      }
      const lh = lhRows?.[bar]![slotInBar];
      if (lh === "B" || lh === "5") {
        const voicing = voicings[here]!;
        const model = lh === "B" ? voicing.bass : voicing.fifth;
        targets.push({ index: 0, hand: "lh", bar, slotInBar, slot, atMs: at(slot), chordIndex: here, expect: { kind: "pc", pc: model % 12, model }, accent: false, push: false });
        sounds.push({ atMs: at(slot), durationMs: duration(slot, holdSlots(lhRows!, slot)), notes: [model], velocity: 0.7, part: "lh" });
      }
    }
    if (!lhRows) {
      // No left hand written: the model plays the bass where a chord starts (not judged).
      for (const [index, entry] of chords.entries()) {
        sounds.push({ atMs: at(entry.startSlot), durationMs: chordSpan(entry.startSlot, entry.endSlot - entry.startSlot), notes: [voicings[index]!.bass], velocity: 0.55, part: "lh" });
      }
    }
  } else {
    const transpose = options.transpose ?? 0;
    const cells = Array.from({ length: bars }, (_, bar) => lineTokens(pack.lines[bar % chart.bars]!));
    for (let slot = 0; slot < totalSlots; slot += 1) {
      const bar = Math.floor(slot / slotsPerBar); const slotInBar = slot % slotsPerBar;
      const pitch = parseNoteName(cells[bar]![slotInBar]!);
      if (pitch === undefined) continue;
      const moved = pitch + transpose;
      // V434-R1 M-23: after transposition the line must stay on the practice piano (A0–C8).
      if (moved < 21 || moved > 108) continue;
      targets.push({ index: 0, hand: "line", bar, slotInBar, slot, atMs: at(slot), chordIndex: chordIndexAtSlot(chords, slot), expect: { kind: "pitch", pitch: moved }, accent: false, push: false });
      sounds.push({ atMs: at(slot), durationMs: duration(slot, holdSlots(cells, slot)), notes: [moved], velocity: 0.75, part: "line" });
    }
    for (const [index, entry] of chords.entries()) {
      let pad = [...voicings[index]!.rh];
      while (pad.length && pad[pad.length - 1]! > 62 && pad[0]! - 12 >= 40) pad = pad.map((note) => note - 12);
      const notes = pack.hand === "rh" ? [voicings[index]!.bass, ...pad] : pad;
      sounds.push({ atMs: at(entry.startSlot), durationMs: chordSpan(entry.startSlot, entry.endSlot - entry.startSlot), notes, velocity: 0.32, part: "pad" });
    }
  }
  targets.sort((a, b) => a.atMs - b.atMs || (a.hand === b.hand ? 0 : a.hand === "rh" ? -1 : 1));
  sounds.sort((a, b) => a.atMs - b.atMs);
  return {
    bpm: options.bpm, beatsPerBar, slotsPerBeat, slotsPerBar, bars, chartBars: chart.bars, beatMs, slotMs, lapMs,
    chords, voicings, targets: targets.map((target, index) => ({ ...target, index })), sounds, clicks,
    judgesLeftHand: pack.kind === "comping" && pack.pattern.lh !== undefined,
  };
}

/** sequence stage 5: a perfect fourth up, or a perfect fourth down when the line would leave A0–C8. */
export function otherKeyShift(pack: DrillPackV1): number {
  if (pack.kind !== "sequence") return 0;
  const pitches = pack.lines.flatMap((row) => lineTokens(row).map(parseNoteName).filter((pitch): pitch is number => pitch !== undefined));
  return pitches.every((pitch) => pitch + 5 <= 108) ? 5 : -5;
}
