import { expect, test, type Page } from "@playwright/test";
import { openApp } from "./helpers/app";

/**
 * V430-FIX1c §3: switching 楽器 on the Bass practice home moves nothing. The fretboard keeps the five-string
 * height for either instrument, so the picture, the 楽器 rows, この 7 日 and the cards keep their boxes; and the
 * chosen pill is the Bass purple. Every frame of the 600ms after each press is compared with the state before it.
 */

const HOME = "[data-testid='bass-practice-home']";

const BOXES = `.lv-bh-side, .lv-bh-fretboard-box, .lv-bh-option .lv-segmented, .lv-bh-card`;

interface Box { readonly x: number; readonly y: number; readonly width: number; readonly height: number }

const snapshot = (page: Page) => page.evaluate((selector) => {
  const boxes = [...document.querySelectorAll<HTMLElement>(selector)].map((element) => {
    const rect = element.getBoundingClientRect();
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
  });
  return boxes;
}, BOXES);

/** Every frame of 600ms, so a one-frame jump cannot hide between two samples. */
const startSampling = (page: Page) => page.evaluate((selector) => {
  const boxes = () => [...document.querySelectorAll<HTMLElement>(selector)].map((element) => {
    const rect = element.getBoundingClientRect();
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
  });
  const frames: Box[][] = [];
  (window as unknown as { __v430Frames: Box[][] }).__v430Frames = frames;
  const end = performance.now() + 600;
  const tick = () => {
    frames.push(boxes());
    if (performance.now() < end) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}, BOXES);

const readFrames = (page: Page) => page.evaluate(async () => {
  await new Promise((resolve) => globalThis.setTimeout(resolve, 640));
  return (window as unknown as { __v430Frames: Box[][] }).__v430Frames;
});

async function expectNoMove(page: Page, label: string, action: () => Promise<void>) {
  const before = await snapshot(page);
  await startSampling(page);
  await action();
  const frames = await readFrames(page);
  expect(frames.length, `${label}: sampled frames`).toBeGreaterThan(10);
  for (const frame of frames) {
    expect(frame.length, `${label}: every box is still there`).toBe(before.length);
    frame.forEach((box, index) => {
      const start = before[index]!;
      expect(Math.abs(box.x - start.x), `${label}: box ${index} x ${start.x} → ${box.x}`).toBeLessThanOrEqual(0.5);
      expect(Math.abs(box.y - start.y), `${label}: box ${index} y ${start.y} → ${box.y}`).toBeLessThanOrEqual(0.5);
      expect(Math.abs(box.width - start.width), `${label}: box ${index} width`).toBeLessThanOrEqual(0.5);
      expect(Math.abs(box.height - start.height), `${label}: box ${index} height`).toBeLessThanOrEqual(0.5);
    });
  }
}

async function openHome(page: Page) {
  await openApp(page);
  await page.locator('[data-nav="bass-practice"]').click();
  await expect(page.locator(HOME)).toBeVisible();
}

for (const size of [{ width: 1440, height: 900 }, { width: 1280, height: 800 }]) {
  test(`V430-FIX1c §3: the 楽器 switches move nothing at ${size.width}×${size.height}`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize(size);
    await openHome(page);

    const radio = (name: string) => page.getByRole("radio", { name, exact: true });

    await expectNoMove(page, "弦 4→5", () => radio("5 弦").click());
    await expectNoMove(page, "弦 5→4", () => radio("4 弦").click());
    await expectNoMove(page, "利き手 右→左", () => radio("左利き").click());
    await expectNoMove(page, "利き手 左→右", () => radio("右利き").click());
    await expectNoMove(page, "フレット 0〜7→0〜12", () => radio("0〜12").click());
    await expectNoMove(page, "フレット 0〜12→5〜17", () => radio("5〜17").click());
    await expectNoMove(page, "フレット 5〜17→0〜7", () => radio("0〜7").click());

    // The three switches end at the same left and right edges.
    const edges = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>(".lv-bh-option .lv-segmented")]
      .map((element) => {
        const rect = element.getBoundingClientRect();
        return { left: rect.left, right: rect.right };
      }));
    expect(edges).toHaveLength(3);
    for (const edge of edges.slice(1)) {
      expect(Math.abs(edge.left - edges[0]!.left)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(edge.right - edges[0]!.right)).toBeLessThanOrEqual(0.5);
    }

    // The chosen pill takes the Bass purple (#2a2550), not the app's teal.
    const pill = page.locator(".lv-bh-option [data-segment-pill]").first();
    await expect(pill).toBeVisible();
    await expect.poll(() => pill.evaluate((element) => getComputedStyle(element).backgroundColor))
      .toBe("rgb(42, 37, 80)");
  });
}
