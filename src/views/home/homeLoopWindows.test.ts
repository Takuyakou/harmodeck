import { describe, expect, it } from "vitest";
import type { ChordTimelineItem } from "../../domain/types";
import { homeLoopWindowIndex, homeLoopWindows } from "./homeLoopWindows";
import { loopRollPosition } from "./LoopRoll";

const item = (bar: number, beat = 1): ChordTimelineItem => ({
  bar,
  beat,
  chord: { label: "Cmaj7", root: 0, quality: "maj7", tensions: [] },
  durationBeats: 4,
  confidence: 1,
  alternatives: [],
  warnings: [],
});

describe("v5 Home album windows", () => {
  it("keeps all original event offsets across twelve bars", () => {
    const chords = Array.from({ length: 12 }, (_, i) => item(i + 1));
    const windows = homeLoopWindows(chords, 12);
    expect(windows).toEqual([
      { firstBar: 1, lastBar: 4, offset: 0, count: 4 },
      { firstBar: 5, lastBar: 8, offset: 4, count: 4 },
      { firstBar: 9, lastBar: 12, offset: 8, count: 4 },
    ]);
    expect(homeLoopWindowIndex(windows, 8, 0)).toBe(2);
    expect(homeLoopWindowIndex(windows, -1, 99)).toBe(2);
    expect(homeLoopWindowIndex(windows, -1, -1)).toBe(0);
    expect(loopRollPosition(22_000, chords, 4, 120, 4, 0, 8)).toEqual({ chord: 11, fraction: 0 });
  });

  it("does not lose the original chord index at split beats or at a sparse later bar", () => {
    const chords = [item(3), item(3, 3), item(11)];
    const windows = homeLoopWindows(chords, 12);
    expect(windows.map(page => [page.offset, page.count])).toEqual([[0, 2], [2, 0], [2, 1]]);
    expect(homeLoopWindowIndex(windows, 2, 0)).toBe(2);
    expect(loopRollPosition(16_000, chords, 1, 120, 4, 0, 2)).toEqual({ chord: 2, fraction: 0 });
  });
});
