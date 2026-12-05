import { expect, test, type Page } from "@playwright/test";
import { openApp, openTextCapture } from "./helpers/app";
import { harmonyFile, openHarmonyMap, openUnit, seedHarmony, UNIT2 } from "./helpers/harmonyV420";

/**
 * V420-FIX1: the five corrections the author found while checking P-1.
 * 1. the title field starts at the character that was pressed (or selects all from the keyboard)
 * 5. the Custom Drill stage's top row (no MIDI 設定, a one-line back button)
 */
const TITLE = "ABCDEFGH";

async function openTitlePage(page: Page, title = TITLE): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp(page);
  const capture = await openTextCapture(page);
  await capture.getByTestId("text-progression-input").fill("| Cmaj7 | Am7 | Dm7 | G7 |");
  await capture.getByTestId("text-progression-name").fill(title);
  await capture.getByTestId("text-progression-save").click();
  await page.locator('[data-nav="vault"]').click();
  await page.getByRole("button", { name: new RegExp(title) }).first().click();
  await expect(page.getByTestId("progression-title")).toBeVisible({ timeout: 30_000 });
  // The first rename turns the generated 「曲名（小節）」 into an own name (a name keeps one of the app's suffixes).
  await page.locator(".lv-progression-title").click();
  const field = page.locator(".lv-progression-title-input");
  await expect(field).toBeVisible();
  await field.fill(`${title}（進行）`);
  await field.press("Enter");
  await expect(page.getByTestId("progression-title")).toHaveText(`${title}（進行）`);
}

test("V420-FIX1 1a: pressing the right half of a character puts the caret after it", async ({ page }) => {
  test.setTimeout(180_000);
  await openTitlePage(page);
  const point = await page.getByTestId("progression-title").evaluate((element) => {
    const node = element.firstChild;
    if (!(node instanceof Text)) throw new Error("the title is one text node");
    const range = document.createRange();
    range.setStart(node, 2);
    range.setEnd(node, 3);
    const bounds = range.getBoundingClientRect();
    return { x: bounds.right - 1, y: bounds.top + bounds.height / 2 };
  });
  await page.mouse.click(point.x, point.y);
  await expect(page.locator(".lv-progression-title-input")).toBeVisible();
  await page.keyboard.type("Z");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("progression-title")).toHaveText("ABCZDEFGH（進行）");
});

test("V420-FIX1 1b: pressing at the end of the words puts the caret there", async ({ page }) => {
  test.setTimeout(180_000);
  await openTitlePage(page);
  const point = await page.getByTestId("progression-title").evaluate((element) => {
    const node = element.firstChild;
    if (!(node instanceof Text)) throw new Error("the title is one text node");
    const range = document.createRange();
    range.setStart(node, 7);
    range.setEnd(node, 8);
    const bounds = range.getBoundingClientRect();
    return { x: bounds.right - 1, y: bounds.top + bounds.height / 2 };
  });
  await page.mouse.click(point.x, point.y);
  await expect(page.locator(".lv-progression-title-input")).toBeVisible();
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("progression-title")).toHaveText("ABCDEFG（進行）");
});

test("V420-FIX1 1c: the keyboard still selects the whole title", async ({ page }) => {
  test.setTimeout(180_000);
  await openTitlePage(page);
  await page.locator(".lv-progression-title").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".lv-progression-title-input")).toBeVisible();
  await page.keyboard.type("abc");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("progression-title")).toHaveText("abc（進行）");
});

test("V420-FIX1 5: the Custom Drill stage keeps its back button on one line and has no MIDI 設定", async ({ page }) => {
  test.setTimeout(120_000);
  await openApp(page);
  await page.locator('[data-nav="custom-drill"]').click();
  await page.getByTestId("cd-card-sample-anticipation").click();
  await expect(page.getByTestId("cd-stage")).toBeVisible({ timeout: 15_000 });
  for (const [width, height] of [[1440, 900], [1280, 800], [1024, 768]] as const) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(300);
    const back = await page.locator(".cd-back").first().boundingBox();
    expect(back?.height ?? 999, `${width}×${height}: the back button is one line`).toBeLessThanOrEqual(36);
    await expect(page.getByText("MIDI 設定", { exact: true }), `${width}×${height}: no MIDI 設定`).toHaveCount(0);
  }
});

test("V420-FIX2: a stage that cannot be chosen shows the normal pointer", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp(page);
  await page.locator('[data-nav="custom-drill"]').click();
  await page.getByTestId("cd-card-sample-anticipation").click();
  await expect(page.getByTestId("cd-stage")).toBeVisible({ timeout: 15_000 });
  const drillLocked = page.getByTestId("cd-stage-3");
  await expect(drillLocked).toHaveAttribute("data-state", "locked");
  await expect(drillLocked).toBeDisabled();
  expect(await drillLocked.evaluate((element) => getComputedStyle(element).cursor), "Custom Drill").toBe("default");

  await seedHarmony(page, harmonyFile({}), { auto: false });
  await openHarmonyMap(page);
  await openUnit(page, UNIT2.unitId);
  const harmonyLocked = page.getByTestId("harmony-lab-stage-3");
  await expect(harmonyLocked).toHaveAttribute("data-state", "locked");
  // A locked form is a <span> (no onSelect), so the browser's own 「auto」 is the normal arrow; what must not
  // appear is the busy cursor.
  expect(["default", "auto"], "和声ラボ").toContain(await harmonyLocked.evaluate((element) => getComputedStyle(element).cursor));
});

test("V420-FIX2: the app's text fields ask the WebView not to remember values", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const capture = await openTextCapture(page);
  await expect(capture.getByTestId("text-progression-bpm")).toHaveAttribute("autocomplete", "off");
  await openTitlePage(page);
  await page.locator(".lv-progression-title").click();
  await expect(page.locator(".lv-progression-title-input")).toHaveAttribute("autocomplete", "off");
});
