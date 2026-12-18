import { expect, test } from "@playwright/test";

/**
 * v5.1 (Progression-Menus.md, Voicing Loop 範囲を決める): the bar ruler on the detail's roll picks a range by
 * drag (either way), by one press, and by keyboard; 全体 clears it; the main button and Enter start the practice
 * on that range, and the saved progression itself is left whole.
 */
test("VL picker range: drag, reverse, one bar, keyboard, back to whole, and the practice opens on the range", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?p104=none&p528Direct=1&p12=no-midi");
  await page.locator('[data-nav="voicing-loop"]').click();
  const picker = page.getByTestId("voicing-loop-workspace");
  await picker.getByTestId("voicing-loop-use-samples").click();
  const rows = picker.getByTestId("voicing-loop-progression-row");
  await expect(rows).toHaveCount(3);
  // The first row is already chosen (a press on it would start it); choose the second.
  await rows.nth(1).click();
  await expect(rows.nth(1)).toHaveAttribute("data-selected", "true");
  const ruler = picker.getByTestId("voicing-loop-range-roll");
  const bars = ruler.locator("[data-bar]");
  await expect(bars.first()).toBeVisible();
  const count = await bars.count();
  expect(count).toBeGreaterThanOrEqual(4);
  const text = picker.getByTestId("voicing-loop-range-text");
  const main = picker.getByTestId("voicing-loop-preview-practice");
  await expect(text).toHaveText("全体");
  await expect(main).toHaveText("この進行で練習する");

  // Drag from bar 3 back to bar 2 (reverse) → 2〜3; bars outside are dimmed.
  const box = async (index: number) => (await bars.nth(index).boundingBox())!;
  const from = await box(2);
  const to = await box(1);
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 4 });
  await page.mouse.up();
  await expect(text).toHaveText("2〜3 小節");
  await expect(main).toHaveText("2〜3 小節を練習する");
  await expect(bars.nth(0)).not.toHaveAttribute("data-inside", "true");
  await expect(bars.nth(1)).toHaveAttribute("data-inside", "true");

  // One press is one bar; Shift+→ grows it from there.
  await bars.nth(0).click();
  await expect(text).toHaveText("1〜1 小節");
  await bars.nth(0).press("Shift+ArrowRight");
  await expect(text).toHaveText("1〜2 小節");

  // 全体 clears the range.
  await picker.getByTestId("voicing-loop-range-all").click();
  await expect(text).toHaveText("全体");
  await expect(main).toHaveText("この進行で練習する");

  // The main button starts the practice on the chosen bars.
  await bars.nth(1).click();
  await bars.nth(1).press("Shift+ArrowRight");
  await expect(text).toHaveText("2〜3 小節");
  await main.click();
  await expect(page.getByTestId("voicing-loop-current-panel")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("voicing-loop-range-chip")).toContainText("2〜3");
  // The whole progression is still there (the range only limits this practice).
  expect(await page.getByTestId("voicing-loop-event").count()).toBeGreaterThanOrEqual(count);
});
