import { writeFileSync, mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";

/**
 * V432-VL2 2-1: every electric piano note, alone, at every layer — the bundled sample (A) and the note played
 * through the app's instrument (B). The table goes to `p89-generated/v432/v432-ep-notes.json`.
 */
test("V432-VL2 2-1: every electric piano note and layer, one at a time", async ({ page }) => {
  test.setTimeout(600_000);
  await page.goto("/?p12=midi");
  await expect(page.locator("#main-content")).toBeVisible();
  const table = await page.evaluate(async () => {
    const measure = (window as typeof window & { __lvMeasureElectricNotes?: (from?: number, to?: number) => Promise<unknown> }).__lvMeasureElectricNotes;
    if (!measure) throw new Error("no electric piano note probe");
    return measure(21, 108);
  });
  mkdirSync("p89-generated/v432", { recursive: true });
  writeFileSync("p89-generated/v432/v432-ep-notes.json", JSON.stringify(table));
  expect(table).toBeTruthy();
});
