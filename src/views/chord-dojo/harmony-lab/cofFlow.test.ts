import { describe, expect, it } from "vitest";
import { nextCofKey } from "./cofFlow";

const NOW = Date.parse("2026-12-01T09:00:00.000Z");
const daysAgo = (days: number) => ({ count: 1, lastPracticedAt: new Date(NOW - days * 86_400_000).toISOString() });

describe("WARM-01 the key a finished pass goes on to", () => {
  it("goes clockwise round the wheel: C → G → D", () => {
    expect(nextCofKey(0, {}, NOW)).toEqual({ key: 7, due: true });
    expect(nextCofKey(7, { 0: daysAgo(0), 7: daysAgo(0) }, NOW)).toEqual({ key: 2, due: true });
  });
  it("passes the keys practised within 7 days and stops at one that is 8 days old or never played", () => {
    expect(nextCofKey(0, { 0: daysAgo(0), 7: daysAgo(2), 2: daysAgo(7), 9: daysAgo(8) }, NOW)).toEqual({ key: 9, due: true });
    expect(nextCofKey(5, { 5: daysAgo(0) }, NOW)).toEqual({ key: 0, due: true });
  });
  it("only offers the next key when all twelve are fresh", () => {
    const all = Object.fromEntries([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((key) => [String(key), daysAgo(1)]));
    expect(nextCofKey(0, all, NOW)).toEqual({ key: 7, due: false });
  });
});
