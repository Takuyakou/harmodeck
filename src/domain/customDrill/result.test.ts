import { describe, expect, it } from "vitest";
import { judgeDrillLap, type DrillLapResult, type DrillSlotStat } from "./judge";
import { SAMPLE_PACKS } from "./samples";
import { buildDrillTimeline } from "./timeline";
import { readPastedPack } from "./validate";
import {
  biasColumns, failReason, resultCopyText, resultSentence, resultTiles, signedMs, slotLabel, slotPhrase,
} from "./result";
import type { DrillPackV1 } from "./types";

const slot = (slotInBar: number, count: number, meanDeviationMs: number, misses = 0, hand: DrillSlotStat["hand"] = "rh"): DrillSlotStat =>
  ({ hand, slotInBar, count, meanDeviationMs, misses });

function lap(overrides: Partial<DrillLapResult> = {}): DrillLapResult {
  return {
    passed: false, targets: 24, just: 19, inWindow: 19, matched: 23, pitchOk: 23, misses: 2, extras: 1,
    timingRatio: 19 / 24, pitchRatio: 23 / 24, meanDeviationMs: 14, sdMs: 27,
    marks: [], slots: [],
    ...overrides,
  };
}

/** The mock's numbers: 1a and 4e late, 2& missed twice, the second bar the weakest. */
const mockResult = () => lap({
  slots: [
    slot(0, 3, 4), slot(3, 3, 61), slot(4, 3, 2), slot(6, 2, 0, 2), slot(8, 3, -3), slot(13, 3, 52), slot(14, 2, 8),
  ],
  weakestBar: 1,
});

const pack: DrillPackV1 = {
  schemaVersion: 1, kind: "comping", title: "テスト", goal: "", focus: "", key: "C", timeSignature: "4/4",
  bpm: 96, slotsPerBeat: 4, chart: "| Dm7 | G7 |", voicing: { shape: "shell" },
  pattern: { rh: ["X..X|..X.|..X.|.X.."], lh: ["B...|....|B...|...."] },
} as DrillPackV1;

describe("signedMs", () => {
  it("writes the sign, the minus is U+2212", () => {
    expect(signedMs(14)).toBe("+14");
    expect(signedMs(-8)).toBe("−8");
    expect(signedMs(0)).toBe("0");
    expect(signedMs(3.4)).toBe("+3");
  });
});

describe("slotLabel / slotPhrase", () => {
  it("names the beat and the place inside it", () => {
    expect(slotLabel(3, 4)).toBe("1a");
    expect(slotLabel(6, 4)).toBe("2&");
    expect(slotLabel(5, 2)).toBe("3&");
    expect(slotLabel(4, 3)).toBe("2&");
    expect(slotLabel(2, 4)).toBe("1&");
  });
  it("writes the place as words", () => {
    expect(slotPhrase(0, 4)).toBe("1 拍目");
    expect(slotPhrase(2, 4)).toBe("1 拍目裏");
    expect(slotPhrase(3, 4)).toBe("1 拍目の「a」");
    expect(slotPhrase(1, 3)).toBe("1 拍目の「&」");
    expect(slotPhrase(5, 2)).toBe("3 拍目裏");
  });
});

describe("biasColumns", () => {
  it("keeps the used slots, the right hand first and then the left", () => {
    const columns = biasColumns(lap({
      slots: [slot(2, 2, 10), slot(0, 1, -20), slot(2, 3, 30, 1, "lh"), slot(4, 0, 0)],
    }), 4);
    expect(columns.map((column) => [column.label, column.meanMs, column.count, column.misses, column.out])).toEqual([
      ["右 1", -20, 1, 0, false],
      ["右 1&", 10, 2, 0, false],
      ["左 1&", 30, 3, 1, false],
    ]);
  });
  it("says 「1a」 with one hand and 「右 1a」 with both", () => {
    expect(biasColumns(mockResult(), 4)[1]?.label).toBe("1a");
    expect(biasColumns(lap({ slots: [slot(0, 1, 0), slot(0, 1, 0, 0, "lh")] }), 4).map((column) => column.label))
      .toEqual(["右 1", "左 1"]);
  });
});

describe("resultSentence", () => {
  it("writes the mock's sentence", () => {
    expect(resultSentence(mockResult(), 4)).toBe("1 拍目の「a」と 4 拍目の「e」が遅れています。2 拍目裏は外しが 2 回。まず 2 小節目だけを遅いテンポで。");
  });
  it("writes one late place, then two of the same direction", () => {
    expect(resultSentence(lap({ slots: [slot(3, 2, 50)], passed: true }), 4)).toBe("1 拍目の「a」が遅れています。");
    expect(resultSentence(lap({ slots: [slot(3, 2, 50), slot(0, 2, 40)], passed: true }), 4))
      .toBe("1 拍目の「a」と 1 拍目が遅れています。");
  });
  it("puts the late place first when the two go opposite ways", () => {
    expect(resultSentence(lap({ slots: [slot(3, 2, -50), slot(0, 2, 40)], passed: true }), 4))
      .toBe("1 拍目が遅れ、1 拍目の「a」が早くなっています。");
  });
  it("says nothing is off, and names the notes when the pitch is the problem", () => {
    expect(resultSentence(lap({ slots: [slot(0, 3, 5)], passed: true }), 4)).toBe("目立つ偏りはありません。");
    expect(resultSentence(lap({ slots: [slot(0, 3, 5)], pitchRatio: 0.8 }), 4))
      .toBe("打点は合っています。押さえ方をカードの音で確かめてください。");
  });
});

describe("resultTiles", () => {
  it("has six tiles with the mock's words", () => {
    const tiles = resultTiles(mockResult(), "comping");
    expect(tiles.map((tile) => tile.title)).toEqual(["打点", "音", "余計な音", "平均のずれ", "ばらつき", "ぴったり"]);
    expect(tiles[0]).toMatchObject({ value: "79%", note: "合った 19 / 24", bad: true });
    expect(tiles[1]).toMatchObject({ value: "95%", note: "コードが合った割合" });
    expect(tiles[3]).toMatchObject({ value: "+14ms", note: "少し遅め", bad: false });
  });
  it("shows both the measured hand gap and exact within-window count", () => {
    const tiles = resultTiles(lap({ handGapMs: 21, just: 18 }), "comping");
    expect(tiles).toHaveLength(7);
    expect(tiles[6]).toEqual({ title: "ぴったり", value: "18 回", note: "±35 ms 以内", bad: false });
    expect(tiles[5]).toMatchObject({ title: "左右の差", value: "右 +21ms", note: "右手が左手より遅い", bad: false });
    expect(resultTiles(lap({ handGapMs: -40 }), "sequence")[5]).toMatchObject({ note: "右手が左手より早い", bad: true });
    expect(resultTiles(lap({ handGapMs: 4 }), "sequence")[5]).toMatchObject({ note: "ほぼ同時" });
  });
  it("keeps a measured zero gap and zero just hits distinguishable from no measurement", () => {
    const measured = resultTiles(lap({ handGapMs: 0, just: 0, matched: 2 }), "comping");
    expect(measured).toHaveLength(7);
    expect(measured[5]).toMatchObject({ title: "左右の差", value: "右 0ms" });
    expect(measured[6]).toMatchObject({ title: "ぴったり", value: "0 回", note: "±35 ms 以内" });
    const noHits = resultTiles(lap({ just: 0, matched: 0, inWindow: 0 }), "comping");
    expect(noHits).toHaveLength(6);
    expect(noHits[5]).toMatchObject({ title: "ぴったり", value: "0", note: "±35ms 以内で打った数" });
    expect(noHits.some(tile => tile.title === "左右の差")).toBe(false);
  });
  it("keeps the measured result from an actual two-hand timeline with a late hit and one miss", () => {
    const sample = SAMPLE_PACKS[0]!.pack;
    const loaded = readPastedPack(JSON.stringify(sample), sample.kind);
    if (!loaded.ok || loaded.kind === "progression") throw new Error("Couldn't load fixture drill");
    const timeline = buildDrillTimeline(sample, loaded.chart, { bpm: 67 });
    expect(timeline.targets).toHaveLength(20);
    const notes = timeline.targets.flatMap((target, i) => {
      if (i === 1) return [];
      const pitches = target.expect.kind === "chord" ? target.expect.model : [target.expect.kind === "pc" ? target.expect.model : target.expect.pitch];
      return pitches.map(pitch => ({ pitch, atMs: target.atMs + (i === 18 ? 45 : 5), velocity: 85 }));
    });
    const actual = judgeDrillLap(timeline, notes, false);
    expect(actual).toMatchObject({ passed: true, timingRatio: .95, pitchRatio: 1, just: 18, misses: 1 });
    expect(actual.handGapMs).toBeDefined();
    expect(actual.marks.filter(mark => mark.kind === "late")).toHaveLength(1);
    expect(resultTiles(actual, "comping")[6]).toMatchObject({ title: "ぴったり", value: "18 回", note: "±35 ms 以内" });
  });
});

describe("failReason", () => {
  it("names the first thing that was short", () => {
    expect(failReason({ timingRatio: 0.79, pitchRatio: 0.5, extras: 5 })).toBe("打点が 79%（85% 以上で合格）");
    expect(failReason({ timingRatio: 0.9, pitchRatio: 0.5, extras: 5 })).toBe("音が 50%（90% 以上で合格）");
    expect(failReason({ timingRatio: 0.9, pitchRatio: 0.95, extras: 5 })).toBe("余計な打鍵が 5 回（2 回まで）");
  });
});

describe("resultCopyText", () => {
  it("writes the header, the bar and the ask", () => {
    const text = resultCopyText({ pack, chartBars: 2, stage: 3, bpm: 67, free: false, result: mockResult() });
    expect(text.startsWith("# 練習の結果（HarmoDeck の Custom Drill）")).toBe(true);
    expect(text).toContain("- ドリル: テスト（バッキング · C · 4/4 · 16分 · 2 小節）");
    expect(text).toContain("- 段: 3 / 5 · 67 BPM");
    expect(text).toContain("- 結果: 不合格（打点が 79%（85% 以上で合格））");
    expect(text).toContain("- 一番崩れた小節: 2 小節目");
    expect(text).toContain("- マスごとの偏り: 1 +4ms・1a +61ms・2 +2ms・2& 0ms（外し 2）・3 −3ms・4e +52ms・4& +8ms");
    expect(text).toContain("この結果を見て、崩れている所だけを集中して練習できる次のドリルを、さっきと同じ形式の JSON で 1 つ作ってください。");
  });
  it("adds the free practice and the swapped progression, and drops the bar line", () => {
    const text = resultCopyText({
      pack, chartBars: 2, stage: 5, bpm: 96, free: true, swappedTitle: "夜の進行",
      result: lap({ passed: true, handGapMs: 5, slots: [] }),
    });
    expect(text).toContain("- 段: 5 / 5 · 96 BPM · 自由練習 · 進行を「夜の進行」に差し替え");
    expect(text).toContain("- 左右の差: 右手が左手より +5ms");
    expect(text).toContain("- マスごとの偏り: なし");
    expect(text).not.toContain("一番崩れた小節");
    expect(text).toContain("- 結果: 合格");
  });
});
