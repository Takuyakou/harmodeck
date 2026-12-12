import { describe, expect, it } from "vitest";
import { normalizeSeed } from "./progressionBag";

/**
 * V434-R1 M-22: xorshift32 is stuck at 0, so a zero seed must become a non-zero state or a shuffle never moves.
 */
describe("V434-R1 M-22 the shuffle seed", () => {
  it("turns a zero or broken seed into a non-zero state", () => {
    expect(normalizeSeed(0)).not.toBe(0);
    expect(normalizeSeed(Number.NaN)).not.toBe(0);
    expect(normalizeSeed(12345)).toBe(12_345);
  });
});
