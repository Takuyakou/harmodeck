import { describe, expect, it } from "vitest";
import type { ReadChart } from "./chart";
import { clusterStrikes, judgeDrillLap, selfPacedPassed, stepSelfPaced, type DrillNoteOn } from "./judge";
import { SAMPLE_PACKS, SEQUENCE_SAMPLE } from "./samples";
import { buildDrillTimeline, isSilentBar, type DrillTimeline } from "./timeline";
import type { DrillPackV1 } from "./types";
import { readPastedPack } from "./validate";

function read(pack: DrillPackV1): ReadChart {
  const result = readPastedPack(JSON.stringify(pack), pack.kind);
  if (!result.ok || result.kind === "progression") throw new Error("unreadable");
  return result.chart;
}
const ANTICIPATION = SAMPLE_PACKS[0]!.pack;
const SHUFFLE = SAMPLE_PACKS[1]!.pack;
const lap = (pack: DrillPackV1, options: { bpm: number; repeat?: number } = { bpm: pack.bpm }) => buildDrillTimeline(pack, read(pack), options);

/** The model played back as note-ons, each target shifted by `shift(index)` ms. */
function played(timeline: DrillTimeline, shift: (index: number) => number = () => 0, skip: (index: number) => boolean = () => false): DrillNoteOn[] {
  return timeline.targets.flatMap((target) => {
    if (skip(target.index)) return [];
    const expect = target.expect;
    const pitches = expect.kind === "chord" ? expect.model : expect.kind === "pc" ? [expect.model] : [expect.pitch];
    return pitches.map((pitch) => ({ atMs: target.atMs + shift(target.index), pitch, velocity: target.accent ? 110 : 80 }));
  });
}

describe("clusterStrikes", () => {
  it("joins notes within 50ms of the first into one strike at their median time", () => {
    const strikes = clusterStrikes([{ atMs: 100, pitch: 60, velocity: 70 }, { atMs: 130, pitch: 64, velocity: 90 }, { atMs: 120, pitch: 67, velocity: 80 }, { atMs: 160, pitch: 72, velocity: 80 }], "rh");
    expect(strikes).toEqual([
      { hand: "rh", atMs: 120, pitches: [60, 64, 67], velocity: 90 },
      { hand: "rh", atMs: 160, pitches: [72], velocity: 80 },
    ]);
  });
});

describe("judgeDrillLap", () => {
  it("the model itself passes with everything 「ぴったり」", () => {
    const timeline = lap(ANTICIPATION);
    const result = judgeDrillLap(timeline, played(timeline), false);
    expect(result).toMatchObject({ passed: true, targets: timeline.targets.length, just: timeline.targets.length, misses: 0, extras: 0, timingRatio: 1, pitchRatio: 1 });
    expect(result.weakestBar).toBeUndefined();
  });

  it("50ms late is still 「合った」; 80ms late is not", () => {
    const timeline = lap(SHUFFLE);
    const late50 = judgeDrillLap(timeline, played(timeline, () => 50), false);
    expect(late50.passed).toBe(true);
    expect(late50.marks.every((mark) => mark.kind === "late" && mark.inWindow)).toBe(true);
    expect(late50.meanDeviationMs).toBeCloseTo(50);
    const late80 = judgeDrillLap(timeline, played(timeline, () => 80), false);
    expect(late80.passed).toBe(false);
    expect(late80.timingRatio).toBe(0);
    expect(late80.inWindow).toBe(0);
  });

  it("counts misses and extras, and names the weakest bar of the chart", () => {
    const timeline = lap(ANTICIPATION);
    const rhInBar2 = timeline.targets.filter((target) => target.hand === "rh" && target.bar === 2).map((target) => target.index);
    const notes = [...played(timeline, () => 0, (index) => rhInBar2.includes(index)), { atMs: timeline.slotMs * 9, pitch: 72, velocity: 80 }];
    const result = judgeDrillLap(timeline, notes, false);
    expect(result.misses).toBe(rhInBar2.length);
    expect(result.extras).toBe(1);
    expect(result.weakestBar).toBe(2);
    // 17 of 20 on time is exactly 85%: still a pass (the line is inclusive).
    expect(result.timingRatio).toBe(0.85);
    expect(result.passed).toBe(true);
  });

  it("splits the hands at the right hand's lowest model note and judges each by its own rule", () => {
    const timeline = lap(ANTICIPATION);
    // Every bass played a fifth too high in pitch class (G instead of C on Cmaj7 …): the left hand's notes are wrong.
    const notes = played(timeline).map((note) => note.pitch < 48 ? { ...note, pitch: note.pitch + 7 > 47 ? note.pitch - 5 : note.pitch + 7 } : note);
    const result = judgeDrillLap(timeline, notes, false);
    expect(result.timingRatio).toBe(1);
    const lhMarks = result.marks.filter((mark) => mark.hand === "lh");
    expect(lhMarks.every((mark) => !mark.pitchOk)).toBe(true);
    expect(result.marks.filter((mark) => mark.hand === "rh").every((mark) => mark.pitchOk)).toBe(true);
    expect(result.pitchRatio).toBeLessThan(0.9);
  });

  it("a right-hand chord voiced differently but correct still matches", () => {
    const timeline = lap(ANTICIPATION);
    const notes = played(timeline).map((note) => note.pitch >= 48 ? { ...note, pitch: note.pitch + 12 } : note);
    expect(judgeDrillLap(timeline, notes, false).pitchRatio).toBe(1);
  });

  it("stage 5 counts only the bars without the click", () => {
    const timeline = lap(SHUFFLE, { bpm: 104, repeat: 1 });
    const silent = timeline.targets.filter((target) => isSilentBar(target.bar)).length;
    // Bars 1–2 all missed (clicked bars), bars 3–4 played: still passes.
    const notes = played(timeline, () => 0, (index) => !isSilentBar(timeline.targets[index]!.bar));
    const result = judgeDrillLap(timeline, notes, false, { countBar: isSilentBar });
    expect(result.targets).toBe(silent);
    expect(result.passed).toBe(true);
  });

  it("ignores the left hand of a pack without one, and notes outside the lap", () => {
    const pack: DrillPackV1 = { ...ANTICIPATION, pattern: { rh: ["X.X.|X.X."] } } as DrillPackV1;
    const timeline = lap(pack);
    const notes = [...played(timeline), { atMs: 0, pitch: 36, velocity: 80 }, { atMs: timeline.lapMs + 5, pitch: 72, velocity: 80 }];
    expect(judgeDrillLap(timeline, notes, false)).toMatchObject({ passed: true, extras: 0 });
  });

  it("records the accent ratio and the right − left gap", () => {
    const timeline = lap(ANTICIPATION);
    const notes = played(timeline).map((note) => note.pitch < 48 ? { ...note, atMs: note.atMs - 20 } : note);
    expect(judgeDrillLap(timeline, notes, false).handGapMs).toBeCloseTo(20);
  });

  it("a sequence matches exact pitches", () => {
    const timeline = lap(SEQUENCE_SAMPLE);
    const octave = played(timeline).map((note) => ({ ...note, pitch: note.pitch + 12 }));
    expect(judgeDrillLap(timeline, played(timeline), true).passed).toBe(true);
    expect(judgeDrillLap(timeline, octave, true).pitchRatio).toBe(0);
  });
});

describe("self-paced (sequence stage 2)", () => {
  it("moves on with the right pitch and counts the wrong ones", () => {
    const timeline = lap(SEQUENCE_SAMPLE);
    let state = { position: 0, wrong: 0, done: false };
    for (const target of timeline.targets) {
      if (target.index === 3) state = stepSelfPaced(timeline, state, 1);
      if (target.expect.kind === "pitch") state = stepSelfPaced(timeline, state, target.expect.pitch);
    }
    expect(state).toEqual({ position: timeline.targets.length, wrong: 1, done: true });
    expect(selfPacedPassed(state)).toBe(true);
    expect(selfPacedPassed({ ...state, wrong: 3 })).toBe(false);
  });
});
