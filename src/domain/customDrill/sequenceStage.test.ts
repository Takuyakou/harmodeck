import { describe, expect, it } from "vitest";
import { shiftedDrillKey, selfPacedSummary } from "./sequenceStage";
import { SEQUENCE_SAMPLE } from "./samples";

describe("shiftedDrillKey", () => {
  it("moves the root and keeps the major/minor spelling", () => {
    expect(shiftedDrillKey("C", 5)).toBe("F");
    expect(shiftedDrillKey("C", -5)).toBe("G");
    expect(shiftedDrillKey("Am", 5)).toBe("Dm");
    expect(shiftedDrillKey("Eb", 5)).toBe("Ab");
    expect(shiftedDrillKey("F#m", 5)).toBe("Bm");
  });

  it("gives the key back when it cannot be read", () => {
    expect(shiftedDrillKey("H", 5)).toBe("H");
  });

  it("is the sample's key to the fourth", () => {
    expect(shiftedDrillKey(SEQUENCE_SAMPLE.key, 5)).toBe("F");
  });
});

describe("selfPacedSummary", () => {
  const targets = SEQUENCE_SAMPLE.lines.flatMap((line) => line.split(/\s+/)).filter((token) => token !== "~" && token !== ".").length;

  it("writes the lap: timing is perfect, the wrong notes are the extras", () => {
    const clean = selfPacedSummary({ position: targets, wrong: 0, done: true }, targets, "2026-12-03T10:00:00.000Z");
    expect(clean).toMatchObject({ stage: 2, passed: true, timingRatio: 1, pitchRatio: 1, misses: 0, extras: 0 });
    const twoWrong = selfPacedSummary({ position: targets, wrong: 2, done: true }, targets, "2026-12-03T10:00:00.000Z");
    expect(twoWrong.passed).toBe(true);
    const threeWrong = selfPacedSummary({ position: targets, wrong: 3, done: true }, targets, "2026-12-03T10:00:00.000Z");
    expect(threeWrong.passed).toBe(false);
    expect(threeWrong.pitchRatio).toBeCloseTo(targets / (targets + 3), 10);
    expect(threeWrong.extras).toBe(3);
  });
});
