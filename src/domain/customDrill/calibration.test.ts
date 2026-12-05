import { describe, expect, it } from "vitest";
import { calibrationClicks, computeCalibration } from "./calibration";

describe("computeCalibration", () => {
  const { taps: clicks, countIn } = calibrationClicks(1_000);
  it("has a count-in of 4 and 16 clicks to tap, a beat (666.7ms) apart", () => {
    expect(countIn.length).toBe(4);
    expect(clicks.length).toBe(16);
    expect(clicks[0]! - countIn[3]!).toBeCloseTo(60_000 / 90);
  });
  it("drops the first 4 taps and takes the median of the rest", () => {
    const taps = clicks.map((click, index) => click + (index < 4 ? 200 : 20 + (index % 2) * 4));
    expect(computeCalibration(clicks, taps)).toEqual({ ok: true, offsetMs: 22, sdMs: 2, kept: 12 });
  });
  it("asks again when the taps spread (SD over 40ms) or too few land", () => {
    const spread = clicks.map((click, index) => click + (index % 2 ? 60 : -60));
    expect(computeCalibration(clicks, spread)).toMatchObject({ ok: false, reason: "too-spread", sdMs: 60 });
    expect(computeCalibration(clicks, clicks.slice(0, 12))).toMatchObject({ ok: false, reason: "too-few", kept: 8 });
  });
});
