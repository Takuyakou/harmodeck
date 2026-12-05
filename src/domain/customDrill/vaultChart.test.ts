import { describe, expect, it } from "vitest";
import { labelFromSymbol, parseChordLabel } from "../chords";
import type { ChordTimelineItem, SavedProgressionBlock } from "../types";
import { drillKeyFromVault, drillProgressionFromBlock } from "./vaultChart";

const chord = (label: string, bar: number, beat: number, durationBeats: number): ChordTimelineItem => ({
  bar, beat, durationBeats,
  chord: parseChordLabel(label)!,
  confidence: 1,
  alternatives: [],
  warnings: [],
});

const block = (timeSignature: string | undefined, chords: ChordTimelineItem[]): SavedProgressionBlock => ({
  id: "block-1",
  summaryText: "テスト",
  chords,
  tags: [],
  capturedAt: "2026-12-03T00:00:00.000Z",
  ...(timeSignature === undefined ? {} : { timeSignature }),
} as unknown as SavedProgressionBlock);

const from = (timeSignature: string | undefined, chords: ChordTimelineItem[]) =>
  drillProgressionFromBlock({ id: "block-1", title: "テストの進行", key: "C major", bpm: 96, block: block(timeSignature, chords) });

describe("drillKeyFromVault", () => {
  it("writes the Vault's key the drill way", () => {
    expect(drillKeyFromVault("C major")).toBe("C");
    expect(drillKeyFromVault("A minor")).toBe("Am");
    expect(drillKeyFromVault("Bb minor")).toBe("Bbm");
    expect(drillKeyFromVault("F#")).toBe("F#");
    expect(drillKeyFromVault("Am")).toBe("Am");
    expect(drillKeyFromVault(" H ")).toBeUndefined();
    expect(drillKeyFromVault(undefined)).toBeUndefined();
  });
});

describe("drillProgressionFromBlock", () => {
  it("writes two bars of 4/4", () => {
    const result = from("4/4", [chord("Dm7", 1, 1, 4), chord("G7", 2, 1, 2), chord("C7", 2, 3, 2)]);
    expect(result?.chart).toBe(`| Dm7 | G7 C7 |`);
    expect(result?.bars).toBe(2);
    expect(result?.key).toBe("C");
    expect(result?.bpm).toBe(96);
    expect(result?.timeSignature).toBe("4/4");
  });

  it("writes a chord that keeps sounding as 「=」", () => {
    expect(from("4/4", [chord("C", 1, 1, 3), chord("F", 1, 4, 1)])?.chart).toBe(`| C = = F |`);
    expect(from("4/4", [chord("Cmaj7", 1, 1, 8)])?.chart).toBe(`| Cmaj7 | = |`);
    expect(from("4/4", [chord("C", 1, 1, 2), chord("F", 2, 1, 4)])?.chart).toBe(`| C _ | F |`);
    expect(from("4/4", [chord("C", 1, 1, 1.5), chord("F", 1, 2.5, 2.5)])?.chart).toBe(`| C = = F = = = = |`);
  });

  it("starts the chart at the first bar the block uses", () => {
    expect(from("4/4", [chord("Dm7", 9, 1, 4), chord("G7", 10, 1, 2), chord("C7", 10, 3, 2)])?.chart).toBe(`| Dm7 | G7 C7 |`);
  });

  it("writes 3/4 and refuses another meter", () => {
    expect(from("3/4", [chord("C", 1, 1, 3), chord("F", 2, 1, 3)])?.chart).toBe(`| C | F |`);
    expect(from("6/8", [chord("C", 1, 1, 4)])).toBeUndefined();
  });

  it("keeps the first 16 bars", () => {
    const chords = Array.from({ length: 20 }, (_, index) => chord("C", index + 1, 1, 4));
    expect(from("4/4", chords)?.bars).toBe(16);
  });

  it("refuses a block with no chords", () => {
    expect(from("4/4", [])).toBeUndefined();
  });

  it("writes labels the drill can read back", () => {
    const result = from("4/4", [chord("Dm7", 1, 1, 4), chord("G7", 2, 1, 2), chord("C7", 2, 3, 2)]);
    expect(result?.chart).toContain(labelFromSymbol(parseChordLabel("Dm7")!));
  });
});
