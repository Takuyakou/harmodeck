import { notesMatchChord } from "../voicingShapes";
import { DRILL_RULES } from "./rules";
import type { DrillHand, DrillTarget, DrillTimeline } from "./timeline";

/** One note-on, in ms from the start of the lap, the calibration offset already taken off. */
export interface DrillNoteOn { readonly atMs: number; readonly pitch: number; readonly velocity: number }

/** Note-ons of one hand that came together (within 50ms of the first): one strike at their median time. */
export interface DrillStrike { readonly hand: DrillHand; readonly atMs: number; readonly pitches: readonly number[]; readonly velocity: number }

export type DrillMarkKind = "just" | "early" | "late" | "miss" | "extra";

export interface DrillMark {
  readonly kind: DrillMarkKind;
  readonly hand: DrillHand;
  readonly bar: number;
  readonly slotInBar: number;
  /** Strike − target (ms); absent for a miss. For an extra, the nearest slot is used for bar / slotInBar. */
  readonly deviationMs?: number;
  /** True within ±70ms (「合った」). */
  readonly inWindow: boolean;
  /** False when the strike came on time but the notes were not the chord / pitch. */
  readonly pitchOk: boolean;
  readonly targetIndex?: number;
}

export interface DrillSlotStat {
  readonly hand: DrillHand;
  readonly slotInBar: number;
  readonly count: number;
  readonly meanDeviationMs: number;
  readonly misses: number;
}

export interface DrillLapResult {
  readonly passed: boolean;
  readonly targets: number;
  readonly just: number;
  /** Within ±70ms (just included). */
  readonly inWindow: number;
  readonly matched: number;
  readonly pitchOk: number;
  readonly misses: number;
  readonly extras: number;
  readonly timingRatio: number;
  readonly pitchRatio: number;
  readonly meanDeviationMs: number;
  readonly sdMs: number;
  /** Right hand mean − left hand mean (ms), when both were struck. */
  readonly handGapMs?: number;
  /** Strong (`>`) mean velocity ÷ normal (`X`) mean velocity (recorded only). */
  readonly accentRatio?: number;
  readonly marks: readonly DrillMark[];
  readonly slots: readonly DrillSlotStat[];
  /** The bar (of the chart) with the most misses + late/early outside the window; for the weak-spot loop. */
  readonly weakestBar?: number;
}

export interface JudgeOptions {
  /** Only these bars count (comping stage 5: the bars without the click). Default: all. */
  readonly countBar?: (bar: number) => boolean;
}

const mod12 = (n: number) => ((n % 12) + 12) % 12;

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

function mean(values: readonly number[]): number {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}

function sd(values: readonly number[]): number {
  if (values.length < 2) return 0;
  const average = mean(values);
  return Math.sqrt(values.reduce((sum, value) => sum + (value - average) ** 2, 0) / values.length);
}

/**
 * Which hand a note belongs to. A line is one hand. Comping splits at the lowest right-hand model note of the
 * right-hand target within half a slot (a `P` strike is the next chord's voicing), else of the chord sounding then.
 */
export function handOf(timeline: DrillTimeline, note: DrillNoteOn, sequence: boolean): DrillHand {
  if (sequence) return "line";
  const near = timeline.targets.filter((target) => target.expect.kind === "chord" && Math.abs(target.atMs - note.atMs) <= timeline.slotMs / 2);
  if (near.length) {
    const split = Math.min(...near.map((target) => target.expect.kind === "chord" ? Math.min(...target.expect.model) : Infinity));
    return note.pitch < split ? "lh" : "rh";
  }
  const slot = Math.max(0, Math.min(timeline.bars * timeline.slotsPerBar - 1, Math.round(note.atMs / timeline.slotMs)));
  let index = 0;
  for (let i = timeline.chords.length - 1; i >= 0; i -= 1) if (timeline.chords[i]!.startSlot <= slot) { index = i; break; }
  return note.pitch < timeline.voicings[index]!.split ? "lh" : "rh";
}

export function clusterStrikes(notes: readonly DrillNoteOn[], hand: DrillHand): DrillStrike[] {
  const sorted = [...notes].sort((a, b) => a.atMs - b.atMs || a.pitch - b.pitch);
  const strikes: DrillStrike[] = [];
  let group: DrillNoteOn[] = [];
  const close = () => {
    if (!group.length) return;
    strikes.push({ hand, atMs: median(group.map((note) => note.atMs)), pitches: [...new Set(group.map((note) => note.pitch))].sort((a, b) => a - b), velocity: Math.max(...group.map((note) => note.velocity)) });
    group = [];
  };
  for (const note of sorted) {
    if (group.length && note.atMs - group[0]!.atMs > DRILL_RULES.clusterMs) close();
    group.push(note);
  }
  close();
  return strikes;
}

function pitchMatches(target: DrillTarget, strike: DrillStrike): boolean {
  const expect = target.expect;
  if (expect.kind === "chord") return notesMatchChord(expect.sets, strike.pitches);
  if (expect.kind === "pc") return strike.pitches.some((pitch) => mod12(pitch) === expect.pc);
  return strike.pitches.includes(expect.pitch);
}

/**
 * One lap judged (requirements §4.2–4.4). Each target takes the nearest unused strike of its hand within half a
 * slot (the closest pairs first). Strikes outside the lap window and the left hand of a pack without one are ignored.
 */
export function judgeDrillLap(timeline: DrillTimeline, notes: readonly DrillNoteOn[], sequence: boolean, options: JudgeOptions = {}): DrillLapResult {
  const half = timeline.slotMs / 2;
  const counts = options.countBar ?? (() => true);
  const inLap = notes.filter((note) => note.atMs >= -half && note.atMs < timeline.lapMs - half);
  const byHand = new Map<DrillHand, DrillNoteOn[]>();
  for (const note of inLap) {
    const hand = handOf(timeline, note, sequence);
    if (hand === "lh" && !timeline.judgesLeftHand) continue;
    byHand.set(hand, [...(byHand.get(hand) ?? []), note]);
  }
  const strikes = [...byHand.entries()].flatMap(([hand, list]) => clusterStrikes(list, hand));
  const pairs: { target: DrillTarget; strike: number; distance: number }[] = [];
  for (const target of timeline.targets) {
    strikes.forEach((strike, index) => {
      const distance = Math.abs(strike.atMs - target.atMs);
      if (strike.hand === target.hand && distance <= half) pairs.push({ target, strike: index, distance });
    });
  }
  pairs.sort((a, b) => a.distance - b.distance || a.target.index - b.target.index || a.strike - b.strike);
  const targetTaken = new Map<number, number>();
  const strikeTaken = new Set<number>();
  for (const pair of pairs) {
    if (targetTaken.has(pair.target.index) || strikeTaken.has(pair.strike)) continue;
    targetTaken.set(pair.target.index, pair.strike);
    strikeTaken.add(pair.strike);
  }

  const marks: DrillMark[] = [];
  const counted = timeline.targets.filter((target) => counts(target.bar));
  const deviations: number[] = [];
  const handDeviations: Record<DrillHand, number[]> = { rh: [], lh: [], line: [] };
  let just = 0; let inWindow = 0; let matched = 0; let pitchOk = 0; let misses = 0;
  const accentVelocities: number[] = []; const normalVelocities: number[] = [];
  const slotStats = new Map<string, { hand: DrillHand; slotInBar: number; deviations: number[]; misses: number }>();
  const slotStat = (target: DrillTarget) => {
    const key = `${target.hand}:${target.slotInBar}`;
    const found = slotStats.get(key) ?? { hand: target.hand, slotInBar: target.slotInBar, deviations: [], misses: 0 };
    slotStats.set(key, found);
    return found;
  };
  const barTrouble = new Map<number, number>();
  for (const target of timeline.targets) {
    const strikeIndex = targetTaken.get(target.index);
    const isCounted = counts(target.bar);
    if (strikeIndex === undefined) {
      marks.push({ kind: "miss", hand: target.hand, bar: target.bar, slotInBar: target.slotInBar, inWindow: false, pitchOk: false, targetIndex: target.index });
      if (isCounted) { misses += 1; slotStat(target).misses += 1; barTrouble.set(target.bar % timeline.chartBars, (barTrouble.get(target.bar % timeline.chartBars) ?? 0) + 1); }
      continue;
    }
    const strike = strikes[strikeIndex]!;
    const deviation = strike.atMs - target.atMs;
    const within = Math.abs(deviation) <= DRILL_RULES.okMs;
    const ok = pitchMatches(target, strike);
    const kind: DrillMarkKind = Math.abs(deviation) <= DRILL_RULES.justMs ? "just" : deviation < 0 ? "early" : "late";
    marks.push({ kind, hand: target.hand, bar: target.bar, slotInBar: target.slotInBar, deviationMs: deviation, inWindow: within, pitchOk: ok, targetIndex: target.index });
    if (!isCounted) continue;
    matched += 1;
    if (kind === "just") just += 1;
    if (within) inWindow += 1;
    if (ok) pitchOk += 1;
    if (!within || !ok) barTrouble.set(target.bar % timeline.chartBars, (barTrouble.get(target.bar % timeline.chartBars) ?? 0) + 1);
    deviations.push(deviation);
    handDeviations[target.hand].push(deviation);
    slotStat(target).deviations.push(deviation);
    if (target.hand === "rh") (target.accent ? accentVelocities : normalVelocities).push(strike.velocity);
  }
  let extras = 0;
  strikes.forEach((strike, index) => {
    if (strikeTaken.has(index)) return;
    const slot = Math.max(0, Math.round(strike.atMs / timeline.slotMs));
    const bar = Math.min(timeline.bars - 1, Math.floor(slot / timeline.slotsPerBar));
    marks.push({ kind: "extra", hand: strike.hand, bar, slotInBar: slot % timeline.slotsPerBar, deviationMs: 0, inWindow: false, pitchOk: false });
    if (counts(bar)) { extras += 1; barTrouble.set(bar % timeline.chartBars, (barTrouble.get(bar % timeline.chartBars) ?? 0) + 1); }
  });
  const targets = counted.length;
  const timingRatio = targets ? inWindow / targets : 0;
  const pitchRatio = matched ? pitchOk / matched : 0;
  const weakest = [...barTrouble.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
  return {
    passed: targets > 0 && timingRatio >= DRILL_RULES.timingPassRatio && pitchRatio >= DRILL_RULES.pitchPassRatio && extras <= DRILL_RULES.maxExtras,
    targets, just, inWindow, matched, pitchOk, misses, extras, timingRatio, pitchRatio,
    meanDeviationMs: mean(deviations), sdMs: sd(deviations),
    ...(handDeviations.rh.length && handDeviations.lh.length ? { handGapMs: mean(handDeviations.rh) - mean(handDeviations.lh) } : {}),
    ...(accentVelocities.length && normalVelocities.length && mean(normalVelocities) > 0
      ? { accentRatio: mean(accentVelocities) / mean(normalVelocities) }
      : {}),
    marks: marks.sort((a, b) => a.bar - b.bar || a.slotInBar - b.slotInBar),
    slots: [...slotStats.values()].map((stat) => ({ hand: stat.hand, slotInBar: stat.slotInBar, count: stat.deviations.length, meanDeviationMs: mean(stat.deviations), misses: stat.misses }))
      .sort((a, b) => a.hand.localeCompare(b.hand) || a.slotInBar - b.slotInBar),
    ...(weakest && weakest[1] > 0 ? { weakestBar: weakest[0] } : {}),
  };
}

/** sequence stage 2 (self-paced): the next pitch must be pressed; a wrong pitch counts. */
export interface SelfPacedState { readonly position: number; readonly wrong: number; readonly done: boolean }

export function stepSelfPaced(timeline: DrillTimeline, state: SelfPacedState, pitch: number): SelfPacedState {
  if (state.done) return state;
  const target = timeline.targets[state.position];
  if (!target || target.expect.kind !== "pitch") return { ...state, done: true };
  if (pitch !== target.expect.pitch) return { ...state, wrong: state.wrong + 1 };
  const position = state.position + 1;
  return { position, wrong: state.wrong, done: position >= timeline.targets.length };
}

export function selfPacedPassed(state: SelfPacedState): boolean {
  return state.done && state.wrong <= DRILL_RULES.selfPacedMaxWrong;
}
