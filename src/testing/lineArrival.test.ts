import { describe, expect, it } from "vitest";
import { arrivalAt } from "./lineArrival";

/**
 * V431z5 §1: the measured arrival must come out of frames that are as uneven as the real ones — one every
 * 16.7 ms, each a few milliseconds off — and not out of one frame's x.
 */
function framesFor(arrivalMs: number, speedPxPerMs: number, jitterMs: readonly number[]): { t: number; x: number }[] {
  const points: { t: number; x: number }[] = [];
  let index = 0;
  for (let t = arrivalMs; t < arrivalMs + 400; t += 16.7) {
    const jitter = jitterMs[index % jitterMs.length]!;
    index += 1;
    const at = t + jitter;
    points.push({ t: at, x: speedPxPerMs * (at - arrivalMs) });
  }
  return points;
}

describe("the line's arrival at a head", () => {
  it("reads the arrival from jittered 16.7 ms frames within 2 ms", () => {
    const points = framesFor(100, 0.08, [0, 3, -3, 1, -2, 2, -1]);
    const arrival = arrivalAt(points, 0);
    expect(arrival).not.toBeUndefined();
    expect(Math.abs(arrival! - 100)).toBeLessThanOrEqual(2);
  });

  it("reads the arrival at a head that is not zero", () => {
    const points = framesFor(42, 0.08, [0, 3, -3, 1, -2, 2, -1]).map((point) => ({ t: point.t, x: point.x + 78 }));
    const arrival = arrivalAt(points, 78);
    expect(Math.abs(arrival! - 42)).toBeLessThanOrEqual(2);
  });

  it("does not answer for a line that waits, or for one point", () => {
    expect(arrivalAt([{ t: 10, x: 4 }], 4)).toBeUndefined();
    expect(arrivalAt([{ t: 10, x: 4 }, { t: 20, x: 4 }], 4)).toBeUndefined();
  });
});
