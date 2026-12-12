import { expect, test } from "@playwright/test";
import { openApp } from "./helpers/app";

/**
 * V434-RUN D (author, 2026-12-11): the header BPM window had two rows with −/+ out of line; 60 goes away and the
 * window keeps two rows — the five presets, then the four steps — as wide as each other.
 */
test("D1 the window: no 60, five presets above four steps, both rows the same width, 290px", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp(page);
  await page.getByTestId("global-bpm-value").click();
  const popover = page.getByTestId("global-bpm-popover");
  await expect(popover).toBeVisible();

  const rows = popover.locator(".lv-global-bpm-presets");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0).getByRole("button")).toHaveCount(5);
  await expect(rows.nth(1).getByRole("button")).toHaveCount(4);
  const labels = async (row: number) => (await rows.nth(row).getByRole("button").allTextContents()).map((text) => text.trim());
  expect(await labels(0)).toEqual(["40", "80", "100", "120", "140"]);
  expect(await labels(1)).toEqual(["−10", "−5", "+5", "+10"]);
  await expect(popover.getByRole("button", { name: "60", exact: true })).toHaveCount(0);

  const geometry = await rows.evaluateAll((items) => items.map((row) => {
    const box = row.getBoundingClientRect();
    const buttons = [...row.querySelectorAll("button")].map((button) => button.getBoundingClientRect());
    return {
      left: box.left,
      right: box.right,
      widths: buttons.map((button) => Math.round(button.width * 10) / 10),
      tops: buttons.map((button) => Math.round(button.top)),
    };
  }));
  expect(geometry).toHaveLength(2);
  expect(Math.abs(geometry[0]!.left - geometry[1]!.left)).toBeLessThan(0.5);
  expect(Math.abs(geometry[0]!.right - geometry[1]!.right)).toBeLessThan(0.5);
  // Every button in a row is the same width; the five and the four fill their row.
  expect(new Set(geometry[0]!.widths).size).toBe(1);
  expect(new Set(geometry[1]!.widths).size).toBe(1);
  // The second row sits below the first, its buttons on their own line.
  expect(new Set(geometry[1]!.tops).size).toBe(1);
  expect(geometry[1]!.tops[0]!).toBeGreaterThan(geometry[0]!.tops[0]! + 20);
  expect(Math.round((await popover.boundingBox())!.width)).toBe(290);
  await page.screenshot({ path: testInfo.outputPath("d-bpm-popover.png") });
});
