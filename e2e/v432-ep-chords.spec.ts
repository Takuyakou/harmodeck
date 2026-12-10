import { mkdirSync, writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

/**
 * V432-VL2: the Voicing Loop's cards (the `v431m-video` fixture's voicings), rendered offline through the app's
 * electric piano — each chord alone, and each chord after the one before it (the plain playback's change) — at
 * twelve points of the pan LFO. The table goes to `p89-generated/v432/v432-ep-chords.json`.
 */
const CARDS: ReadonlyArray<readonly number[]> = [
  [48, 59, 64, 74], [47, 57, 62, 73], [40, 50, 67, 71, 78], [40, 50, 67, 69, 78], [43, 54, 69, 71, 74], [42, 52, 69, 73],
  [47, 57, 64, 74], [40, 50, 67, 78], [45, 55, 66, 73], [50, 61, 66, 76], [55, 62, 69, 71], [50, 61, 66, 69],
];
const STARTS = Array.from({ length: 12 }, (_, index) => 0.05 + index * (1 / 3.3 / 12));

test("V432-VL2: each card's chord alone and after the previous one, through the electric piano", async ({ page }) => {
  test.setTimeout(600_000);
  await page.goto("/?p12=midi");
  await expect(page.locator("#main-content")).toBeVisible();
  const table = await page.evaluate(async ({ cards, starts }) => {
    type Measure = (first: readonly number[], second: readonly number[] | undefined, hold: number, starts: readonly number[]) =>
      Promise<Array<{ start: number; peakL: number; peakR: number; atMs: number }>>;
    const measure = (window as typeof window & { __lvMeasureElectricChords?: Measure }).__lvMeasureElectricChords;
    if (!measure) throw new Error("no chord probe");
    const out = [];
    for (let index = 0; index < cards.length; index += 1) {
      const previous = cards[(index + cards.length - 1) % cards.length]!;
      out.push({
        card: index + 1,
        alone: await measure(cards[index]!, undefined, 1.2, starts),
        afterPrevious: await measure(previous, cards[index]!, 1.2, starts),
      });
    }
    return out;
  }, { cards: CARDS, starts: STARTS });
  mkdirSync("p89-generated/v432", { recursive: true });
  writeFileSync("p89-generated/v432/v432-ep-chords.json", JSON.stringify(table));
  expect(table).toHaveLength(12);
});
