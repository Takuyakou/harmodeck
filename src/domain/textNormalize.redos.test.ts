import { describe, expect, it } from "vitest";
import { normalizeTextScore } from "./textNormalize";
import { splitTextProgressionBlocks, parseTextBatchBlocks } from "./textBatch";
import { parseUnifiedText } from "./textUnified";

/**
 * V434-R1 C-02: an alias must not split a run of qualities more than one way. The old `omit` alias repeated a
 * quality alternation in which `m` and `m7` both match the same text, so `C` + `m7` × 40 + `x` backtracked
 * exponentially. Every entry point (the normalizer, one parse, the batch read) must answer well under 50 ms.
 */
const run = (input: string) => "C" + "m7".repeat(40) + input;
const inputs = [run("x"), run("=x"), run("_x")];

function timed<T>(work: () => T): { value: T; ms: number } {
  const start = performance.now();
  const value = work();
  return { value, ms: performance.now() - start };
}

describe("V434-R1 C-02 the omit alias cannot split one run more than one way", () => {
  it("the normalizer answers under 50 ms", () => {
    for (const input of inputs) {
      const { ms } = timed(() => normalizeTextScore(input));
      expect(ms, input.slice(-3)).toBeLessThan(50);
    }
  });

  it("one parse answers under 50 ms", () => {
    for (const input of inputs) {
      const { value, ms } = timed(() => parseUnifiedText(input));
      expect(value.state).not.toBe("VALID");
      expect(ms, input.slice(-3)).toBeLessThan(50);
    }
  });

  it("the batch read answers under 50 ms", () => {
    for (const input of inputs) {
      const blocks = splitTextProgressionBlocks(input).blocks;
      const { value, ms } = timed(() => parseTextBatchBlocks(blocks, { beat: "4/4" }));
      expect(value).toHaveLength(1);
      expect(ms, input.slice(-3)).toBeLessThan(50);
    }
  });
});
