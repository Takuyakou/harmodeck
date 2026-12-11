import { describe, expect, it } from "vitest";
import { MONITOR_SOFT_CLIP_KNEE, monitorSoftClipCurve, VOICING_SOFT_CLIP_KNEE } from "./monitorSoftClip";

/** What the WaveShaper does with its curve: the input (already scaled by 1/4) picks a point, linearly interpolated. */
function shape(curve: Float32Array, x: number): number {
  const position = ((x / 4 + 1) / 2) * (curve.length - 1);
  const clamped = Math.min(curve.length - 1, Math.max(0, position));
  const low = Math.floor(clamped);
  const high = Math.min(curve.length - 1, low + 1);
  return curve[low]! + (curve[high]! - curve[low]!) * (clamped - low);
}

describe("V432-VL3 soft clip curve over −4..+4", () => {
  const voicing = monitorSoftClipCurve(VOICING_SOFT_CLIP_KNEE, 1 - VOICING_SOFT_CLIP_KNEE);
  const monitor = monitorSoftClipCurve(MONITOR_SOFT_CLIP_KNEE);

  it("passes everything up to 0.9 through on the Voicing Loop (difference ≤ 0.001)", () => {
    for (let x = -0.9; x <= 0.9; x += 0.0007) expect(Math.abs(shape(voicing, x) - x)).toBeLessThanOrEqual(0.001);
  });

  it("V433 B2: passes everything up to 0.9 through on the MIDI keyboard too (difference ≤ 0.001)", () => {
    expect(MONITOR_SOFT_CLIP_KNEE).toBe(0.9);
    for (let x = -0.9; x <= 0.9; x += 0.0007) expect(Math.abs(shape(monitor, x) - x)).toBeLessThanOrEqual(0.001);
  });

  it("rounds past 1.0 toward 1.0 without a flat top (Voicing Loop) and stays below 1 (monitor)", () => {
    const at = [1.0, 1.05, 1.1, 1.2].map((x) => shape(voicing, x));
    for (let index = 1; index < at.length; index += 1) expect(at[index]!).toBeGreaterThan(at[index - 1]!);
    expect(at[at.length - 1]!).toBeLessThan(1);
    // The old curve clamped here at 0.83; a strong eight-note monitor chord reaches 1.88.
    expect(shape(monitor, 1.88)).toBeGreaterThan(shape(monitor, 1.0));
    expect(shape(monitor, 4)).toBeLessThan(1);
  });

  it("is monotonic, odd and has no corner at the knee", () => {
    for (const curve of [voicing, monitor]) {
      for (let index = 1; index < curve.length; index += 1) expect(curve[index]!).toBeGreaterThanOrEqual(curve[index - 1]!);
      const middle = (curve.length - 1) / 2;
      expect(curve[middle + 100]).toBeCloseTo(-curve[middle - 100]!, 6);
    }
    const step = 0.001;
    const slopeBelow = (shape(voicing, 0.9) - shape(voicing, 0.9 - step)) / step;
    const slopeAbove = (shape(voicing, 0.9 + step) - shape(voicing, 0.9)) / step;
    expect(Math.abs(slopeBelow - slopeAbove)).toBeLessThan(0.05);
  });
});
