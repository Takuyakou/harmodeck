import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { openMaster, root, startTurn, stopTurn, totalAttempts } from "./helpers/master251Loop";

/**
 * M251-01 (2026-12-01, the lead): the 2-5-1 Master's page set like the Harmony Lab's practice screen.
 * - The page has margins; the keyboard is a framed panel that takes the spare height.
 * - まわす: the sound controls and the staff switch are one row at 1280; the guide stands in the banner.
 * - The beats share one line; ためす shows the 48 cells with how many carry each mark.
 * - Nothing scrolls the page from 1280×720 up.
 */
const SHOTS = "p89-generated/M251-01";
mkdirSync(SHOTS, { recursive: true });

const pageOverflow = (page: Page) => page.evaluate(() => {
  const main = document.getElementById("main-content")!;
  return { down: main.scrollHeight - main.clientHeight, sideways: Math.max(main.scrollWidth - main.clientWidth, document.body.scrollWidth - document.body.clientWidth) };
});
const keysHeight = (page: Page, face: string) => page.locator(`[data-testid="master251-${face}-keyboard"] svg`).evaluate((element) => Math.round(element.getBoundingClientRect().height));

for (const size of [{ width: 1280, height: 720 }, { width: 1440, height: 900 }, { width: 1600, height: 965 }, { width: 1920, height: 1080 }]) {
  test(`M251-01: まわす / つかむ / ためす fit the page with margins and a keyboard panel (${size.width}×${size.height})`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize(size);
    await openMaster(page, { prefs: { bpm: 120, routeId: "single" } });
    await expect(root(page)).toBeVisible();

    // The page keeps a margin from the side bar and the window's edge.
    const margins = await page.evaluate(() => {
      const main = document.getElementById("main-content")!.getBoundingClientRect();
      const box = document.querySelector('[data-testid="master251-turn-keyboard"]')!.getBoundingClientRect();
      return { left: box.left - main.left, right: main.right - box.right };
    });
    expect(margins.left, "a margin on the left").toBeGreaterThanOrEqual(14);
    expect(margins.right, "a margin on the right").toBeGreaterThanOrEqual(14);

    // The turn keyboard keeps its frame; the judging notes belong to the test tab.
    const keyboard = page.getByTestId("master251-turn-keyboard");
    expect(await keyboard.evaluate((element) => getComputedStyle(element).borderTopStyle)).toBe("solid");
    await expect(page.getByTestId("master251-help")).toHaveCount(0);

    // まわす: the transport is one row; the guide stands in the banner beside the recording rule.
    const rows = await page.locator(".p29-transport").evaluate((element) => new Set([...element.querySelectorAll<HTMLElement>("button, label, .p29-route")].map((child) => Math.round(child.getBoundingClientRect().top + child.getBoundingClientRect().height / 2))).size);
    expect(rows, "the transport is one row").toBe(1);
    await expect(page.locator(".p29-banner").getByTestId("master251-guide-keys")).toBeVisible();
    await expect(page.locator(".p29-banner .p29-rule")).toHaveText("練習として記録");
    // The eight beats share one line.
    const beatTops = await page.getByTestId("master251-beats").locator(".p29-beat").evaluateAll((list) => [...new Set(list.map((beat) => Math.round(beat.getBoundingClientRect().top)))]);
    expect(beatTops).toHaveLength(1);
    // The keys take the height a tall window leaves.
    const keys = await keysHeight(page, "turn");
    if (size.height >= 821) expect(keys, "a tall window gives the keys more than 200px").toBeGreaterThan(200);
    else expect(keys).toBe(128);
    expect(await pageOverflow(page)).toEqual({ down: 0, sideways: 0 });
    await page.screenshot({ path: `${SHOTS}/turn-${size.width}x${size.height}.png` });

    // The staff on: the screen keeps its larger type and the keys take what the staff leaves.
    await page.getByTestId("master251-staffVisible").click();
    await expect(page.getByTestId("master251-staff")).toBeVisible();
    await page.waitForTimeout(200);
    expect(await pageOverflow(page), "the staff on does not scroll the page").toEqual({ down: 0, sideways: 0 });
    if (size.height >= 821) await expect(root(page)).toHaveAttribute("data-roomy", "true");
    expect(await keysHeight(page, "turn")).toBeGreaterThanOrEqual(128);
    await page.screenshot({ path: `${SHOTS}/turn-staff-${size.width}x${size.height}.png` });
    await page.getByTestId("master251-staffVisible").click();

    // つかむ: the same panel; the staff is on by default.
    await page.getByTestId("master251-tab-grab").click();
    await expect(page.getByTestId("master251-grab-keyboard").getByTestId("master251-help")).toHaveCount(0);
    expect(await pageOverflow(page)).toEqual({ down: 0, sideways: 0 });
    await page.screenshot({ path: `${SHOTS}/grab-${size.width}x${size.height}.png` });

    // ためす: the 48 cells and how many carry each mark; the notes are the page's last line.
    await page.getByTestId("master251-tab-test").click();
    const legend = page.getByTestId("master251-matrix-legend");
    await expect(legend).toContainText("まだ48");
    await expect(legend).toContainText("MASTER0");
    await expect(page.locator(".p29-cell")).toHaveCount(48);
    await expect(page.getByTestId("master251-help")).toHaveCount(1);
    const cell = await page.getByTestId("master251-matrix-A:0").evaluate((element) => Math.round(element.getBoundingClientRect().height));
    expect(cell).toBeGreaterThanOrEqual(size.height >= 821 ? 76 : 38);
    expect(await pageOverflow(page)).toEqual({ down: 0, sideways: 0 });
    await page.screenshot({ path: `${SHOTS}/test-${size.width}x${size.height}.png` });
  });
}

test("M251-01: without MIDI the notice stands under the head, above Form and the keys (1280×720)", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openMaster(page, { midi: false, prefs: { bpm: 120, routeId: "single" } });
  await expect(page.getByTestId("midi-required-notice")).toBeVisible();
  const order = await page.evaluate(() => {
    const notice = document.querySelector(".p29-disconnected")!.getBoundingClientRect();
    const picker = document.querySelector(".p29-picker")!.getBoundingClientRect();
    const head = document.querySelector(".p29-master-head")!.getBoundingClientRect();
    return { afterHead: notice.top >= head.bottom - 1, beforePicker: notice.bottom <= picker.top + 1 };
  });
  expect(order).toEqual({ afterHead: true, beforePicker: true });
  expect((await pageOverflow(page)).sideways).toBe(0);
});

// QUESTION 7: the side's words change with the guide and the loop (and wrap differently with each system font); the
// side keeps one height, so the key bed never moves.
for (const size of [{ width: 1280, height: 720 }, { width: 1366, height: 768 }, { width: 1440, height: 900 }]) {
  test(`M251-01: the key bed and the side stay put through the guides and the loop (${size.width}×${size.height})`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize(size);
    await openMaster(page, { prefs: { bpm: 120, routeId: "single" } });
    const place = () => page.evaluate(() => ({
      keys: Math.round(document.querySelector(".master251-keyboard svg")!.getBoundingClientRect().top * 2) / 2,
      side: Math.round(document.querySelector(".p29-side")!.getBoundingClientRect().height * 2) / 2,
      status: Math.round(document.querySelector(".p29-side > .p29-status")!.getBoundingClientRect().height * 2) / 2,
    }));
    const first = await place();
    for (const guide of ["chord", "key", "keys"] as const) {
      await page.getByTestId(`master251-guide-${guide}`).click();
      await expect(root(page)).toHaveAttribute("data-guide", guide);
      expect(await place(), `guide ${guide}`).toEqual(first);
    }
    // A long status (as a system font may wrap it) keeps the box: three lines at most, the whole text in its title.
    await page.getByTestId("master251-status").evaluate((element) => { element.textContent = "とても長い状態の文。".repeat(12); });
    expect(await place(), "a long status").toEqual(first);
    await startTurn(page);
    await page.waitForTimeout(500);
    expect(await place(), "the loop").toEqual(first);
    await stopTurn(page);
    expect(await place(), "stopped").toEqual(first);
    expect(await pageOverflow(page)).toEqual({ down: 0, sideways: 0 });
  });
}

test("M251-01: a completed one-round test with no correct chord never claims a record", async ({ page }) => {
  await openMaster(page, { link: "test", prefs: { bpm: 140, routeId: "single" } });
  await page.getByTestId("master251-matrix-A:0").click();
  await expect(page.getByTestId("master251-test-beats")).toBeVisible();
  await expect(page.getByTestId("master251-test-keyboard").getByTestId("master251-help")).toContainText("共通音は押したままで構いません");
  await page.getByTestId("master251-test-start").click();
  const result = page.getByTestId("master251-test-result");
  await expect(result).toContainText("揃いませんでした（記録しません）", { timeout: 12_000 });
  await expect(result.getByText(/回として記録/)).toHaveCount(0);
  expect(await totalAttempts(page)).toBe(0);
  await result.getByRole("button", { name: "マップに戻る" }).click();
  await expect(page.getByTestId("master251-matrix")).toBeVisible();
});
