import { expect, test, type Page } from "@playwright/test";
import { buildScenarioMidi, p10Scenario } from "../src/testing/p10SyntheticSongs";
import { dropMidi, openApp, openCapture } from "./helpers/app";

/**
 * V431-A §1: playing to the end must never flash the timeline's horizontal scrollbar. Every frame from ▶ until
 * the stop records the scroll box's scrollWidth/clientWidth and the element whose right edge is furthest right.
 */
interface Frame {
  readonly t: number;
  readonly scrollWidth: number;
  readonly clientWidth: number;
  readonly right: number;
  readonly cls: string;
  readonly playing: boolean;
}

async function recordFrames(page: Page): Promise<void> {
  await page.evaluate(() => {
    const box = document.querySelector<HTMLElement>('[data-testid="correction-timeline-scroll"]')!;
    const frames: Frame[] = [];
    const started = performance.now();
    (window as unknown as { __lvScrollFrames: Frame[] }).__lvScrollFrames = frames;
    const step = () => {
      const origin = box.getBoundingClientRect().left - box.scrollLeft;
      let right = 0;
      let cls = "";
      box.querySelectorAll<HTMLElement>("*").forEach((element) => {
        const edge = element.getBoundingClientRect().right - origin;
        if (edge > right) { right = edge; cls = element.className.toString(); }
      });
      frames.push({
        t: performance.now() - started,
        scrollWidth: box.scrollWidth,
        clientWidth: box.clientWidth,
        right,
        cls,
        playing: document.querySelector('[data-testid="correction-playhead"]:not([data-completed-beat])') !== null,
      });
      if (frames.length < 5_000) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}

const frames = (page: Page) => page.evaluate(() => (window as unknown as { __lvScrollFrames: Frame[] }).__lvScrollFrames);

async function playToEnd(page: Page, capture = false): Promise<Frame[]> {
  const play = page.getByTestId("correction-play-song");
  await recordFrames(page);
  await play.click();
  await expect(page.getByTestId("correction-playhead")).toBeVisible();
  if (capture) await expect(page.getByTestId("correction-playhead")).toHaveCount(0, { timeout: 40_000 });
  else await expect(page.getByTestId("correction-playhead")).toHaveAttribute("data-completed-beat", /^\d+(?:\.\d+)?$/, { timeout: 40_000 });
  // A few frames after the stop, where the flash was seen.
  await page.waitForTimeout(500);
  return frames(page);
}

function overflowing(recorded: readonly Frame[]): Frame[] {
  return recorded.filter((frame) => frame.scrollWidth > frame.clientWidth);
}

async function openVaultRow(page: Page, title: string): Promise<void> {
  await page.goto("/?p104=lengths");
  await page.locator('[data-nav="vault"]').click();
  const row = page.locator(".lv-vault-row").filter({ hasText: title }).first();
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: /開いて編集/ }).click();
  await expect(page.getByTestId("correction-piano-roll")).toBeVisible();
}

for (const bars of [4, 8, 16]) {
  test(`V431-A §1: the Vault editor plays ${bars} bars to the end with no horizontal scrollbar on any frame`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await openVaultRow(page, `長さ ${bars} 小節`);
    await page.getByTestId("correction-zoom-all").click();
    const box = page.getByTestId("correction-timeline-scroll");
    await expect.poll(() => box.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
    const recorded = await playToEnd(page);
    const lastPlaying = [...recorded].reverse().find((frame) => frame.playing);
    console.log(`V431A ${bars} BARS ${recorded.length} frames, last playing frame ${JSON.stringify(lastPlaying)}, overflow ${JSON.stringify(overflowing(recorded).slice(0, 5))}`);
    expect(recorded.length).toBeGreaterThan(30);
    expect(overflowing(recorded)).toEqual([]);
  });
}

test("V431-A §1: the capture's editor (the same workspace) plays to the end with no horizontal scrollbar", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp(page);
  await openCapture(page);
  await dropMidi(page, buildScenarioMidi(p10Scenario("plain-8")), "plain-8.mid");
  await page.getByTestId("pre-analysis-analyze").click();
  await expect(page.locator('[data-capture-stage="result"]')).toBeVisible();
  await page.getByTestId("correction-zoom-all").click();
  const box = page.getByTestId("correction-timeline-scroll");
  await expect.poll(() => box.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  const recorded = await playToEnd(page, true);
  console.log(`V431A CAPTURE ${recorded.length} frames, overflow ${JSON.stringify(overflowing(recorded).slice(0, 5))}`);
  expect(recorded.length).toBeGreaterThan(30);
  expect(overflowing(recorded)).toEqual([]);
});

test("V431-A §1: a progression too long for the view still scrolls, and the line reaches the end", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openVaultRow(page, "長さ 16 小節");
  const box = page.getByTestId("correction-timeline-scroll");
  await page.getByTestId("correction-zoom-4").click();
  await expect.poll(() => box.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);
  await page.evaluate(() => { (window as unknown as { __lvPlayheadFrames?: unknown[] }).__lvPlayheadFrames = []; });
  await playToEnd(page);
  // The last animation frame may precede the audio timer. Measure the actual parked cursor.
  const line = page.getByTestId("correction-playhead");
  await expect(line).toHaveAttribute("data-completed-beat", "64");
  const gap = await line.evaluate((el) => el.parentElement!.getBoundingClientRect().right - el.getBoundingClientRect().right);
  expect(Math.abs(gap)).toBeLessThanOrEqual(1);
  expect(await box.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);
});
