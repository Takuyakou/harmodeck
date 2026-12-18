import { expect, test, type Page } from "@playwright/test";
import { loadMidiForPreAnalysis, openTextCapture } from "./helpers/app";
import { createMidiFixture } from "./helpers/midiFixture";

/**
 * V431p: the shared modules changed between v4.3.0 and this tree, checked from the screens that use them.
 * The import-graph audit found the Home loop, the text score and the keyboard's velocity without a test
 * that measures what the change actually does (the sound), so these three do.
 */

declare global {
  interface Window {
    __p12Midi?: { connect(): Promise<void>; emit(notes: number[], on?: boolean, spread?: number, velocity?: number): void };
  }
}

const TEXT = "| Fmaj7 | Em7 A7 | Dm7 G7 | Cmaj7 |\n| Fmaj7 | Em7 A7 | Dm7 G7 | Cmaj7 |";

async function audio(page: Page, ms: number): Promise<number> {
  return page.evaluate((duration) => {
    const tap = window.__lvAudioTap;
    if (!tap) throw new Error("no audio tap");
    tap.start(128);
    return tap.rms(duration);
  }, ms);
}

test("V431p: the home today loop sounds every chord and loops until Escape", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?p104=normal");
  await expect(page.getByTestId("home-today-loop")).toBeVisible({ timeout: 30_000 });
  const play = page.locator('[data-testid="home-today-loop"] button[aria-label="今日のループを再生"]');
  await play.click();
  const levels: number[] = [];
  for (let index = 0; index < 16; index += 1) {
    levels.push(await audio(page, 400));
    await page.waitForTimeout(150);
  }
  console.log(`V431P HOME ${JSON.stringify({ levels })}`);
  expect(levels.filter((level) => level > 0.004).length, "every chord is heard").toBeGreaterThanOrEqual(8);
  const record = page.locator(".lv-home-loop-record");
  await expect(record).toHaveAttribute("aria-pressed", "true");
  await record.press("Escape");
  await expect(play).toBeVisible();
  await page.waitForTimeout(800);
  expect(await audio(page, 400)).toBeLessThan(0.004);
});

test("V431p: the pre-analysis roll's line moves and its notes sound", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await loadMidiForPreAnalysis(page, createMidiFixture({ bars: 8, voiceCount: 3 }), "v431p.mid");
  const roll = page.getByTestId("pre-analysis-piano-roll");
  await expect(roll).toBeVisible();
  await page.getByTestId("pre-analysis-playback-toggle").click();
  const overlay = page.getByTestId("pre-analysis-roll-overlay");
  await expect(overlay).toHaveAttribute("data-sounding-count", /^[1-9]/, { timeout: 5_000 });
  await page.waitForTimeout(600);
  const level = await audio(page, 400);
  const sounding = Number(await overlay.getAttribute("data-sounding-count"));
  console.log(`V431P PREANALYSIS ${JSON.stringify({ sounding, level })}`);
  expect(sounding, "the roll is sounding notes").toBeGreaterThan(0);
  expect(level, "the notes are heard").toBeGreaterThan(0.004);
  await page.getByTestId("pre-analysis-playback-toggle").click();
});

// The Home's 最近入れた進行 rows are gone; the same ▶ (TimelinePlayButton) is a row of the shelf's キーで聴く dialog.
test("V431p: a キーで聴く row's ▶ sounds its chords", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?p104=normal");
  const keys = page.locator("[aria-label='レコード棚']").getByRole("button", { name: "キーで聴く", exact: true });
  await expect(keys).toBeVisible({ timeout: 30_000 });
  await keys.click();
  // The dialog's row is the ▶ button itself.
  const row = page.getByRole("dialog", { name: "キーで聴く" }).locator('.lv-home-key-row[aria-label$="を試聴"]').first();
  await expect(row).toBeVisible();
  await row.click();
  const levels: number[] = [];
  for (let index = 0; index < 12; index += 1) {
    levels.push(await audio(page, 300));
    await page.waitForTimeout(200);
  }
  console.log(`V431P KEYROW ${JSON.stringify({ levels })}`);
  expect(levels.filter((level) => level > 0.004).length, "the row's chords are heard").toBeGreaterThanOrEqual(4);
});

test("V431p: the text score sounds the cards and its line moves", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const capture = await openTextCapture(page);
  await capture.getByTestId("text-progression-input").fill(TEXT);
  const play = capture.getByTestId("text-transport-primary");
  await expect(play).toBeEnabled();
  await play.click();
  const before = await page.evaluate(() => document.querySelector<HTMLElement>('[data-testid="text-smooth-playhead"]')?.style.left ?? "");
  await page.waitForTimeout(700);
  const levels: number[] = [];
  for (let index = 0; index < 8; index += 1) {
    levels.push(await audio(page, 250));
    await page.waitForTimeout(100);
  }
  const after = await page.evaluate(() => document.querySelector<HTMLElement>('[data-testid="text-smooth-playhead"]')?.style.left ?? "");
  console.log(`V431P TEXT ${JSON.stringify({ before, after, levels })}`);
  expect(levels.filter((level) => level > 0.004).length, "the cards are heard").toBeGreaterThanOrEqual(4);
  expect(after, "the line moves").not.toBe(before);
});

test("V431p: a quiet key and a strong key differ by the velocity curve", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?p12=midi");
  await page.evaluate(async () => { await window.__p12Midi?.connect(); });
  await page.waitForTimeout(1_400);
  await page.evaluate(() => window.__p12Midi?.emit([60], true, 0, 1));
  const quiet = await audio(page, 350);
  await page.evaluate(() => window.__p12Midi?.emit([60], false));
  await page.waitForTimeout(700);
  await page.evaluate(() => window.__p12Midi?.emit([64], true, 0, 127));
  const loud = await audio(page, 350);
  await page.evaluate(() => window.__p12Midi?.emit([64], false));
  console.log(`V431P VELOCITY ${JSON.stringify({ quiet, loud, ratio: loud / Math.max(1e-9, quiet) })}`);
  expect(loud, "the strong key is heard").toBeGreaterThan(0.004);
  expect(loud / Math.max(1e-9, quiet), "the quiet key is much smaller").toBeGreaterThan(4);
});
