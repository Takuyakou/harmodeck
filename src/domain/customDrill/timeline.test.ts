import { describe, expect, it } from "vitest";
import { notesMatchChord } from "../voicingShapes";
import type { ReadChart } from "./chart";
import { buildCreatePrompt } from "./prompt";
import { SAMPLE_PACKS, SEQUENCE_SAMPLE } from "./samples";
import { buildDrillTimeline, isSilentBar, otherKeyShift, repeatForSilentStage, slotTimeMs } from "./timeline";
import type { DrillPackV1 } from "./types";
import { extractPastedJson, readPastedPack } from "./validate";

function read(pack: DrillPackV1): ReadChart {
  const result = readPastedPack(JSON.stringify(pack), pack.kind);
  if (!result.ok || result.kind === "progression") throw new Error("unreadable");
  return result.chart;
}
const example = (kind: "comping" | "sequence") => {
  const extracted = extractPastedJson(buildCreatePrompt(kind, ""));
  if (!extracted.ok) throw new Error("no example");
  return extracted.value as DrillPackV1;
};
const ANTICIPATION = SAMPLE_PACKS[0]!.pack;
const SHUFFLE = SAMPLE_PACKS[1]!.pack;

describe("slot times", () => {
  it("swing delays the off slots only (8ths: the 2nd; 16ths: the 2nd and 4th)", () => {
    expect(slotTimeMs(1, 100, 2, 0.2)).toBeCloseTo(120);
    expect(slotTimeMs(2, 100, 2, 0.2)).toBe(200);
    expect([0, 1, 2, 3].map((slot) => slotTimeMs(slot, 100, 4, 0.1))).toEqual([0, 110, 200, 310]);
    expect(slotTimeMs(1, 100, 3, 0.3)).toBe(100);
  });
});

describe("buildDrillTimeline", () => {
  it("lays out the comping example: right and left targets in time order, swing applied", () => {
    const pack = example("comping");
    const timeline = buildDrillTimeline(pack, read(pack), { bpm: 82 });
    expect(timeline.slotsPerBar).toBe(16);
    expect(timeline.lapMs).toBeCloseTo(4 * 4 * 60_000 / 82);
    const rh = timeline.targets.filter((target) => target.hand === "rh");
    const lh = timeline.targets.filter((target) => target.hand === "lh");
    expect(rh.length).toBe(4 * 5);
    expect(lh.length).toBe(4 * 2);
    expect(rh[1]!.slotInBar).toBe(3);
    expect(rh[1]!.atMs).toBeCloseTo((3 + 0.14) * (60_000 / 82 / 4));
    expect(timeline.targets.map((target) => target.index)).toEqual(timeline.targets.map((_, index) => index));
    expect(timeline.targets.every((target, index, all) => index === 0 || all[index - 1]!.atMs <= target.atMs)).toBe(true);
    expect(timeline.judgesLeftHand).toBe(true);
  });

  it("P strikes the next chord, and the last bar's P the first chord (laps follow each other)", () => {
    const timeline = buildDrillTimeline(ANTICIPATION, read(ANTICIPATION), { bpm: 96 });
    const pushes = timeline.targets.filter((target) => target.push);
    expect(pushes.map((target) => target.chordIndex)).toEqual([1, 2, 3, 0]);
    // The push's sound holds over the next bar's first slot (the ~).
    const lastPush = timeline.sounds.find((sound) => sound.part === "rh" && Math.abs(sound.atMs - pushes[3]!.atMs) < 1)!;
    expect(lastPush.durationMs).toBeGreaterThan(timeline.slotMs * 1.5);
  });

  it("stage 2 plays every bar on the first chord", () => {
    const timeline = buildDrillTimeline(ANTICIPATION, read(ANTICIPATION), { bpm: 67, singleChord: true });
    expect(timeline.chords.map((entry) => entry.label)).toEqual(["Cmaj7"]);
    expect(new Set(timeline.targets.map((target) => target.chordIndex))).toEqual(new Set([0]));
  });

  it("stage 5 repeats a short chart to 4 bars and silences 2 of every 4", () => {
    expect(repeatForSilentStage(2)).toBe(2);
    expect(repeatForSilentStage(4)).toBe(1);
    expect(repeatForSilentStage(3)).toBe(2);
    expect([0, 1, 2, 3, 4, 5, 6, 7].map(isSilentBar)).toEqual([false, false, true, true, false, false, true, true]);
    const timeline = buildDrillTimeline(SHUFFLE, read(SHUFFLE), { bpm: 104, repeat: 2 });
    expect(timeline.bars).toBe(8);
    expect(timeline.chords.length).toBe(10);
  });

  it("uses the right hands the pack wrote (stage 2 keeps the first one)", () => {
    const pack = example("comping");
    const timeline = buildDrillTimeline(pack, read(pack), { bpm: 82 });
    expect(timeline.voicings.map((voicing) => voicing.rh)).toEqual([[60, 64, 65, 69], [59, 64, 65, 69], [59, 62, 64, 67], [61, 65, 67, 71]]);
    expect(timeline.voicings[1]!.split).toBe(59);
    const single = buildDrillTimeline(pack, read(pack), { bpm: 57, singleChord: true });
    expect(single.voicings.map((voicing) => voicing.rh)).toEqual([[60, 64, 65, 69]]);
  });

  it("a sequence's other key: a fourth up, or a fourth down near the top", () => {
    expect(otherKeyShift(SEQUENCE_SAMPLE)).toBe(5);
    expect(otherKeyShift({ ...SEQUENCE_SAMPLE, lines: SEQUENCE_SAMPLE.lines.map((row) => row.replace(/C4/g, "A7")) })).toBe(-5);
    const timeline = buildDrillTimeline(SEQUENCE_SAMPLE, read(SEQUENCE_SAMPLE), { bpm: 88, transpose: 5 });
    expect(timeline.chords.map((entry) => entry.label)).toEqual(["Fmaj7", "Bbmaj7", "C7", "Fmaj7"]);
    expect(timeline.targets[0]!.expect).toEqual({ kind: "pitch", pitch: 65 });
    expect(timeline.targets.length).toBe(29);
  });

  it("every right-hand model voicing passes its own judge, in every shape (no impossible target)", () => {
    const chart = "| Dm9 | G13 | Cmaj9 | A7b13 | Fmaj7 | E7#9 | Am7 | D7/F# | Bbmaj7#11 | G7alt | C6/9 | Cm7b5 | F#m7b5 | B7b9 | Em9 | Ebmaj7 |";
    for (const shape of ["shell", "rootless", "triad", "quartal"] as const) {
      for (const tension of [false, true]) {
        const pack: DrillPackV1 = { ...example("comping"), voicings: undefined, chart, voicing: { shape, tension }, pattern: { rh: ["X..X|..X.|..X.|.X.."] } } as DrillPackV1;
        const timeline = buildDrillTimeline(pack, read(pack), { bpm: 82 });
        for (const target of timeline.targets) {
          if (target.expect.kind !== "chord") continue;
          expect(notesMatchChord(target.expect.sets, target.expect.model), `${shape} ${tension} ${timeline.chords[target.chordIndex]!.label}`).toBe(true);
          expect(Math.min(...target.expect.model)).toBeGreaterThanOrEqual(48);
        }
        for (const voicing of timeline.voicings) expect(voicing.bass).toBeLessThanOrEqual(47);
      }
    }
  });
});

describe("V432-R J: a chord held for its chord's length sounds up to the next chord's head", () => {
  it("the sequence sample's pad chords meet head to head (and the last one ends at the lap's end)", () => {
    const timeline = buildDrillTimeline(SEQUENCE_SAMPLE, read(SEQUENCE_SAMPLE), { bpm: SEQUENCE_SAMPLE.bpm });
    const pads = timeline.sounds.filter((sound) => sound.part === "pad");
    expect(pads).toHaveLength(4);
    pads.forEach((pad, index) => expect(pad.atMs + pad.durationMs).toBeCloseTo(pads[index + 1]?.atMs ?? timeline.lapMs, 6));
  });

  it("the bass a comping drill plays where no left hand is written does too", () => {
    const comping = ANTICIPATION as Extract<DrillPackV1, { kind: "comping" }>;
    const pack: DrillPackV1 = { ...comping, pattern: { rh: comping.pattern.rh } };
    const timeline = buildDrillTimeline(pack, read(pack), { bpm: 96 });
    const basses = timeline.sounds.filter((sound) => sound.part === "lh");
    expect(basses).toHaveLength(4);
    basses.forEach((bass, index) => expect(bass.atMs + bass.durationMs).toBeCloseTo(basses[index + 1]?.atMs ?? timeline.lapMs, 6));
  });

  it("the written rhythms keep their room before the next strike (a comping hit, a line note)", () => {
    const timeline = buildDrillTimeline(ANTICIPATION, read(ANTICIPATION), { bpm: 96 });
    const firstHit = timeline.sounds.find((sound) => sound.part === "rh")!;
    expect(firstHit.durationMs).toBeCloseTo(timeline.slotMs * 0.92, 6);
  });
});
