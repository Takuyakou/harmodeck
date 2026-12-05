import { describe, expect, it } from "vitest";
import { readDrillChart } from "./chart";

/** V420-REL 1-10: a bar with three chords gives 2・1・1 beats, so its changes sit on the 8th-note grid. */
describe("readDrillChart: the front-weighted bar", () => {
  it("reads | Dm7 G7 C | on the 8th-note grid as 0–4, 4–6, 6–8", () => {
    const chart = readDrillChart("| Dm7 G7 C |", "4/4", 2, { minBars: 1, maxBars: 16 });
    expect(chart.ok).toBe(true);
    if (!chart.ok) return;
    expect(chart.chords.map((entry) => entry.label)).toEqual(["Dm7", "G7", "C"]);
    expect(chart.chords.map((entry) => [entry.startSlot, entry.endSlot])).toEqual([[0, 4], [4, 6], [6, 8]]);
  });

  it("keeps two chords in a bar equal", () => {
    const chart = readDrillChart("| Dm7 G7 |", "4/4", 2, { minBars: 1, maxBars: 16 });
    expect(chart.ok).toBe(true);
    if (!chart.ok) return;
    expect(chart.chords.map((entry) => [entry.startSlot, entry.endSlot])).toEqual([[0, 4], [4, 8]]);
  });
});
