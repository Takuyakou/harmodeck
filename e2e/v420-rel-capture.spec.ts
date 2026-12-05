import { expect, test, type Locator } from "@playwright/test";
import { analyzeCurrentMidi, createSavedProgression, loadMidiForPreAnalysis, openApp } from "./helpers/app";
import { createMidiFixture } from "./helpers/midiFixture";

/**
 * V420-REL 1-4: ② (the parts and their lines) belongs to the screen's own state, not to the capture view. Leaving
 * for the Vault and coming back must keep パートの再設定 and, behind it, the same part as ベース with its line.
 */
test("V420-REL 1-4: the parts and their lines survive leaving the capture screen", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await openApp(page);
  await loadMidiForPreAnalysis(page, createMidiFixture({ bars: 8, voiceCount: 3 }), "v420-rel-capture.mid");

  // A コード part carries a split line (only a harmony part may be split: do this before any role changes).
  const parts = page.getByTestId("pre-analysis-part-list").locator(".lv-pa-part");
  await expect(parts).toHaveCount(3);
  let splitId: string | null = null;
  const count = await parts.count();
  for (let index = 0; index < count; index += 1) {
    const part = parts.nth(index);
    await part.click();
    await expect(page.getByTestId("pre-analysis-part-detail")).toBeVisible();
    const start = page.getByTestId("pre-analysis-split-start");
    if (await start.count() === 0) continue;
    splitId = await part.getAttribute("data-voice-id");
    await start.click();
    await expect(page.getByTestId("pre-analysis-split")).toBeVisible();
    break;
  }
  expect(splitId, "a コード part takes a line").not.toBeNull();
  const line = await page.getByTestId("pre-analysis-split-pitch").textContent();
  expect(line, "the line names its pitch").toMatch(/^[A-G]/);

  // Another part is the bass.
  let bassPart: Locator | undefined;
  for (let index = 0; index < count; index += 1) {
    const candidate = parts.nth(index);
    if (await candidate.getAttribute("data-voice-id") === splitId) continue;
    bassPart = candidate;
    break;
  }
  expect(bassPart, "another part to be the bass").toBeDefined();
  const bassId = await bassPart!.getAttribute("data-voice-id");
  await bassPart!.click();
  await bassPart!.locator(".lv-pa-role[data-r='bass']").click();
  await expect(bassPart!.locator(".lv-pa-role[data-r='bass']")).toHaveAttribute("aria-pressed", "true");

  await analyzeCurrentMidi(page);
  // Away to the Vault, then back to 取り込む: the result is still the app's, so its workspace is back.
  await page.locator('[data-nav="vault"]').click();
  await expect(page.locator('[data-capture-stage="result"]')).toHaveCount(0);
  await page.locator('[data-nav="capture"]').click();
  await expect(page.locator('[data-capture-stage="result"]')).toBeVisible({ timeout: 30_000 });

  // パートの再設定 is still offered (before V420-REL it was gone once the view had been left).
  const settings = page.getByTestId("correction-part-settings");
  await expect(settings).toBeVisible();
  await settings.click();
  await expect(page.locator('[data-capture-stage="pre-analysis"]')).toBeVisible();

  // ② comes back with the same part as ベース and the same line behind the same part.
  const again = page.locator(`.lv-pa-part[data-voice-id="${bassId}"]`);
  await expect(again.locator(".lv-pa-role[data-r='bass']")).toHaveAttribute("aria-pressed", "true");
  await page.locator(`.lv-pa-part[data-voice-id="${splitId}"]`).click();
  await expect(page.getByTestId("pre-analysis-split")).toBeVisible();
  await expect(page.getByTestId("pre-analysis-split-pitch")).toHaveText(line!);
});

interface Box { readonly x: number; readonly y: number; readonly width: number; readonly height: number; readonly weight: string }

/**
 * V420-REL 1-4b: pressing the title opens a field of the same size in the same place — a short title and a 40
 * character title — and typing on makes the field grow inside its row (it does not jump out of it).
 */
test("V420-REL 1-4b: the title keeps its size and place while it is edited", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp(page);
  await createSavedProgression(page, "短い題名");
  await page.locator('[data-nav="vault"]').click();
  await page.getByRole("button", { name: /短い題名/ }).first().click();
  await expect(page.getByTestId("progression-title")).toBeVisible({ timeout: 30_000 });

  const boxOf = (selector: string) => page.locator(selector).first().evaluate((element): Box => {
    const rect = element.getBoundingClientRect();
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height, weight: getComputedStyle(element).fontWeight };
  });
  const open = () => page.locator(".lv-progression-title").first().click();
  const input = () => page.locator(".lv-progression-title-input").first();
  const compare = (before: Box, after: Box, at: string) => {
    for (const key of ["x", "y", "width", "height"] as const) {
      expect(Math.abs(after[key] - before[key]), `${at}: ${key} ${before[key]} → ${after[key]}`).toBeLessThanOrEqual(1);
    }
    expect(after.weight, `${at}: the words keep their weight`).toBe(before.weight);
  };

  const short = await boxOf(".lv-progression-title");
  await open();
  await expect(input()).toBeVisible();
  compare(short, await boxOf(".lv-progression-title-input"), "短い題名");

  // 40 characters: the field grows, and the row keeps it inside.
  await input().fill("あ".repeat(40));
  const grown = await boxOf(".lv-progression-title-input");
  expect(grown.width, "the field grows with its words").toBeGreaterThan(short.width);
  const row = await boxOf(".lv-progression-row");
  expect(grown.x + grown.width, "the field stays inside its row").toBeLessThanOrEqual(row.x + row.width + 1);
  await input().press("Enter");
  await expect(page.locator(".lv-progression-title-input")).toHaveCount(0);

  // The 40-character title, opened again: the same box, still inside the row.
  const long = await boxOf(".lv-progression-title");
  await open();
  await expect(input()).toBeVisible();
  const opened = await boxOf(".lv-progression-title-input");
  compare(long, opened, "40 文字の題名");
  expect(opened.x + opened.width, "the 40 character field stays inside its row").toBeLessThanOrEqual(row.x + row.width + 1);
});
