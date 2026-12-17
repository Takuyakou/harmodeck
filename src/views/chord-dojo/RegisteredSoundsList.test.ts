import { describe, expect, it } from "vitest";
import { registeredPage } from "./RegisteredSoundsList";

const rows = Array.from({ length: 13 }, (_, i) => Object.freeze({
  id: `sound-${i}`, label: i === 6 ? "D♭maj7" : `Cmaj7/Take-${i}`, notes: Object.freeze(i === 6 ? [49, 61, 65] : [60, 64, 67]), status: "まだ",
}));

describe("registered sounds view", () => {
  it("keeps source order and clamps the page when rows are removed", () => {
    const state = { query: "", page: 2 };
    expect(registeredPage(rows, state).rows.map((r) => r.id)).toEqual(["sound-12"]);
    expect(registeredPage(rows.slice(0, 6), state)).toEqual({ page: 0, pages: 1, count: 6, rows: rows.slice(0, 6) });
    expect(registeredPage(rows, { query: "", page: 1 }).rows.map((r) => r.id)).toEqual(rows.slice(6, 12).map((r) => r.id));
    expect(rows[0]?.id).toBe("sound-0");
  });

  it("matches names, written accidentals and both aliases for an exact-octave note", () => {
    for (const query of ["ＤｂＭＡＪ７", "D♭maj7", " C#4 ", "D♭4 F4"]) {
      const view = registeredPage(rows, { query, page: 8 });
      expect(view.rows.map((r) => r.id)).toEqual(["sound-6"]);
      expect(view.page).toBe(0);
    }
    expect(registeredPage(rows, { query: "C#7", page: 8 })).toEqual({ page: 0, pages: 1, count: 0, rows: [] });
  });
});
