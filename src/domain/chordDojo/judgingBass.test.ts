import { describe, expect, it } from "vitest";
import { makeChordSymbol } from "../chords";
import { judgeChord } from "./judging";

/**
 * V434-R1 M-21: a shape answer for `C/E` must look at the written bass E, not the root C.
 */
describe("V434-R1 M-21 the shape bass", () => {
  it("accepts E in the bass for C/E", () => {
    const chord = { ...makeChordSymbol(0, "maj"), bass: 4, label: "C/E" };
    const target = { notes: [64, 67, 72], chord, judge: "shape" as const };
    expect(judgeChord(target, [64, 67, 72])).toEqual({ ok: true, message: "合いました" });
    expect(judgeChord(target, [60, 64, 67]).ok).toBe(false);
  });
});
