import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readForGolden, type GoldenEntry } from "./__golden__/textGoldenReading";

/**
 * V433 FIX5: the golden of the text intake. Every input the intake read as VALID before this round must read
 * exactly the same after it — same bars, same chord labels, same beats and ticks, same semantic alterations.
 *
 * The file `__golden__/textImportGolden.v1.json` was written from the tree at `edb24966` (the round's base) with
 * the corpus in `__golden__/textImportCorpus.ts` (the frozen contract's positive fixtures plus the synthetic set).
 * It is not regenerated; a change to it needs the author's decision.
 */
const GOLDEN = JSON.parse(
  readFileSync(new URL("./__golden__/textImportGolden.v1.json", import.meta.url), "utf8"),
) as GoldenEntry[];

describe("V433 FIX5 golden: every input read before reads the same", () => {
  it("holds a corpus large enough to guard the grammar", () => {
    expect(GOLDEN.length).toBeGreaterThanOrEqual(300);
    expect(GOLDEN.some((entry) => entry.input.includes("%"))).toBe(true);
    expect(GOLDEN.some((entry) => entry.input.includes("<"))).toBe(true);
    expect(GOLDEN.some((entry) => entry.input.includes("/"))).toBe(true);
    expect(GOLDEN.some((entry) => entry.input.includes("＃") || entry.input.includes("｜"))).toBe(true);
  });

  it("reads every golden input the same", () => {
    const changed: string[] = [];
    for (const entry of GOLDEN) {
      const reading = readForGolden(entry.input);
      if (JSON.stringify(reading) !== JSON.stringify(entry.reading)) changed.push(entry.input);
    }
    expect(changed, `these inputs changed: ${changed.slice(0, 8).join(" | ")}`).toEqual([]);
  });
});
