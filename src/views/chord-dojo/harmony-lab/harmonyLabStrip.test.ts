import { describe, expect, it } from "vitest";
import { STRIP_CARD_MIN_PX, STRIP_SIDE_PX, stripCardMin, stripScrollTarget } from "./harmonyLabStrip";

describe("CARD-01 the row of cards", () => {
  const lefts = [0, 125, 250, 375, 500, 625, 750, 875, 1000]; // nine 119px cards with 6px gaps
  it("keeps the chord before the one to play at the left edge", () => {
    expect(stripScrollTarget(lefts, 0, 590, 1119)).toBe(0);
    expect(stripScrollTarget(lefts, 1, 590, 1119)).toBe(0);
    expect(stripScrollTarget(lefts, 2, 590, 1119)).toBe(125);
    expect(stripScrollTarget(lefts, 4, 590, 1119)).toBe(375);
  });
  it("never scrolls past the end, and not at all when the row fits", () => {
    expect(stripScrollTarget(lefts, 8, 590, 1119)).toBe(529);
    expect(stripScrollTarget(lefts, 6, 1200, 1119)).toBe(0);
  });
  it("makes a card wide enough for its degree row with room for the speaker and the ✓", () => {
    expect(stripCardMin(20)).toBe(STRIP_CARD_MIN_PX);
    expect(stripCardMin(70.2)).toBe(71 + 2 * STRIP_SIDE_PX);
    // WARM-01: the warm-up's short scale-note cards set their own floor and side room.
    expect(stripCardMin(46, 72, 14)).toBe(74);
    expect(stripCardMin(20, 72, 14)).toBe(72);
  });
});
