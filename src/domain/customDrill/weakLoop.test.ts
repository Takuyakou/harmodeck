import { describe, expect, it } from "vitest";
import { readDrillChart } from "./chart";
import { SAMPLE_PACKS, SEQUENCE_SAMPLE } from "./samples";
import { buildDrillTimeline } from "./timeline";
import type { DrillPackV1 } from "./types";
import { weakLoopOf } from "./weakLoop";

const anticipation = SAMPLE_PACKS.find((sample) => sample.id === "sample-anticipation")!.pack;
const chartOf = (pack: DrillPackV1) => {
  const chart = readDrillChart(pack.chart, pack.timeSignature, pack.slotsPerBeat, { minBars: 1, maxBars: 16 });
  if (chart.ok === false) throw new Error(JSON.stringify(chart.errors));
  return chart;
};

const comping = (chart: string, slotsPerBeat: 2 | 3 | 4 = 2): DrillPackV1 => ({
  schemaVersion: 1, kind: "comping", title: "テスト", goal: "", focus: "", key: "C", timeSignature: "4/4",
  bpm: 100, slotsPerBeat, chart, voicing: { shape: "shell" }, pattern: { rh: ["X...|X..."], lh: ["B...|B..."] },
} as DrillPackV1);

describe("weakLoopOf", () => {
  it("takes the sample's second bar, its pattern row and 70% of the tempo", () => {
    const loop = weakLoopOf(anticipation, chartOf(anticipation), 1);
    expect(loop.chart.chords.map((entry) => [entry.label, entry.startSlot, entry.endSlot])).toEqual([["Am7", 0, 8]]);
    const pack = loop.pack as Extract<DrillPackV1, { kind: "comping" }>;
    expect(pack.pattern.rh).toEqual(["~.X.|X..P"]);
    expect(pack.pattern.lh).toEqual(["B...|B..."]);
    expect(loop.bpm).toBe(67);
    expect(loop.bar).toBe(1);
    expect(loop.chart.bars).toBe(1);
  });

  it("keeps both chords of a bar that changes inside it", () => {
    const pack = comping("| Dm7 G7 | Cmaj7 |");
    const loop = weakLoopOf(pack, chartOf(pack), 0);
    expect(loop.chart.chords.map((entry) => [entry.label, entry.startSlot, entry.endSlot])).toEqual([["Dm7", 0, 4], ["G7", 4, 8]]);
  });

  it("gives a bar that only holds a continuing chord that chord", () => {
    const pack = comping("| Cmaj7 | = | G7 | C |");
    const loop = weakLoopOf(pack, chartOf(pack), 1);
    expect(loop.chart.chords.map((entry) => [entry.label, entry.startSlot, entry.endSlot])).toEqual([["Cmaj7", 0, 8]]);
  });

  it("takes one line of a sequence pack", () => {
    const loop = weakLoopOf(SEQUENCE_SAMPLE, chartOf(SEQUENCE_SAMPLE), 3);
    expect(loop.pack.kind).toBe("sequence");
    expect((loop.pack as Extract<DrillPackV1, { kind: "sequence" }>).lines).toEqual(["G4 E4 F4 D4 C4 ~ ~ ."]);
    expect(loop.chart.chords.map((entry) => entry.label)).toEqual(["Cmaj7"]);
  });

  it("keeps the first chord for stage 2", () => {
    const loop = weakLoopOf(anticipation, chartOf(anticipation), 2, { singleChord: true });
    expect(loop.chart.chords.map((entry) => [entry.label, entry.startSlot, entry.endSlot])).toEqual([["Cmaj7", 0, 8]]);
  });

  it("clamps the bar and builds a timeline of one bar", () => {
    const pack = comping("| Dm7 G7 | Cmaj7 |");
    expect(weakLoopOf(pack, chartOf(pack), 9).bar).toBe(1);
    for (const loop of [weakLoopOf(anticipation, chartOf(anticipation), 2), weakLoopOf(SEQUENCE_SAMPLE, chartOf(SEQUENCE_SAMPLE), 1)]) {
      const timeline = buildDrillTimeline(loop.pack, loop.chart, { bpm: loop.bpm });
      expect(timeline.bars).toBe(1);
    }
  });
});
