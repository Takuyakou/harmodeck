/**
 * V431z5 §1: where a drawn line crosses a cell, measured from the frames themselves.
 *
 * A frame carries the time it was drawn for (`requestAnimationFrame`'s argument) and the x the line was drawn
 * at. One frame's x is not enough: the frames come every 16.7 ms and land wherever they land, so reading the
 * crossing off a single frame adds that jitter to the answer. A straight line through every frame drawn during
 * the chord washes the jitter out, and the time it passes the head's x is the time the line reached the head.
 */
export interface LinePoint {
  /** The frame's own time (`requestAnimationFrame`'s argument), in the same unit as the answer. */
  readonly t: number;
  /** The x the line was drawn at, in the cell coordinate the caller compares with. */
  readonly x: number;
}

/**
 * The time the least-squares straight line through `points` passes `x`. `undefined` when there are fewer than two
 * points or the line does not move forward (a waiting line, a jump).
 */
export function arrivalAt(points: readonly LinePoint[], x: number): number | undefined {
  if (points.length < 2) return undefined;
  const count = points.length;
  let sumT = 0;
  let sumX = 0;
  let sumTT = 0;
  let sumTX = 0;
  for (const point of points) {
    sumT += point.t;
    sumX += point.x;
    sumTT += point.t * point.t;
    sumTX += point.t * point.x;
  }
  const spread = count * sumTT - sumT * sumT;
  if (!(spread > 0)) return undefined;
  const slope = (count * sumTX - sumT * sumX) / spread;
  if (!(slope > 0)) return undefined;
  const intercept = (sumX - slope * sumT) / count;
  return (x - intercept) / slope;
}
