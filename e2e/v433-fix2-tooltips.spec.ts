import { expect, test, type Locator, type Page } from "@playwright/test";
import { openApp } from "./helpers/app";

/**
 * V433 FIX2: the header's volume tips are cut at the window's right edge. The MIDI keyboard's knob is the last
 * control before the window's edge at 1024 and 1280, so a chip centred on the knob runs past it. This spec hovers
 * every header chip at three window sizes and reads the box: it must sit inside the window, and its words must not
 * be cut (scrollWidth/scrollHeight inside the box).
 */

const SIZES = [
  { width: 1024, height: 720 },
  { width: 1280, height: 720 },
  { width: 1920, height: 1080 },
] as const;

const KNOBS = [
  { name: "アプリの音の音量", label: "アプリの音", slug: "app" },
  { name: "MIDI 鍵盤の音の音量", label: "MIDI 鍵盤の音", slug: "midi" },
] as const;

const MUTES = ["app-volume-mute", "global-midi-mute"] as const;

async function expectInsideWindow(
  page: Page, chip: Locator, size: { width: number; height: number }, what: string,
) {
  await expect(chip, `${what}: the chip shows`).toBeVisible();
  // V433 FIX2: the rect is read in the page. `boundingBox()` scrolls the element into view, which moves the pointer
  // off the knob and fades the chip out before it can be read.
  await page.waitForTimeout(250);
  const box = await chip.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
  });
  expect(box.x, `${what}: the left edge is inside`).toBeGreaterThanOrEqual(0);
  expect(box.y, `${what}: the top edge is inside`).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width, `${what}: the right edge is inside ${size.width}`).toBeLessThanOrEqual(size.width - 1);
  expect(box.y + box.height, `${what}: the bottom edge is inside ${size.height}`).toBeLessThanOrEqual(size.height - 1);
  const whole = await chip.evaluate((element) =>
    element.scrollWidth <= element.clientWidth + 1 && element.scrollHeight <= element.clientHeight + 1);
  expect(whole, `${what}: the words are not cut`).toBe(true);
  const opacity = await chip.evaluate((element) => Number(getComputedStyle(element).opacity));
  expect(opacity, `${what}: the chip is fully shown`).toBeGreaterThan(0.9);
  const text = await chip.getAttribute("data-tip");
  expect(text ?? "", `${what}: the chip has its words`).not.toBe("");
  void page;
  return { text, box };
}

for (const size of SIZES) {
  test(`V433 FIX2: every header volume chip stays inside a ${size.width}x${size.height} window`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height });
    await openApp(page);
    // The header settles (the level meter and the save mark come and go).
    await page.waitForTimeout(400);

    for (const knob of KNOBS) {
      const slider = page.getByRole("slider", { name: knob.name });
      await slider.hover();
      // The header's first paint moves things (the meter mounts); hover the knob where it is now, then read.
      await page.waitForTimeout(300);
      const center = await slider.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
      });
      await page.mouse.move(center.x, center.y);
      await page.waitForTimeout(150);
      const tip = slider.locator(".lv-tip");
      const { text, box } = await expectInsideWindow(page, tip, size, knob.name);
      expect(text, `${knob.name}: the whole name and value`).toMatch(new RegExp(`^${knob.label} \\d+%$`));
      await page.screenshot({
        path: `p89-generated/v433-fix2/tip-${knob.slug}-${size.width}x${size.height}.png`,
        clip: { x: Math.max(0, box.x - 220), y: 0, width: Math.min(size.width, 400), height: 140 },
      });
      if (knob.slug === "midi") {
        await page.screenshot({
          path: `p89-generated/v433-fix2/window-${size.width}x${size.height}.png`,
          clip: { x: size.width - 420, y: 0, width: 420, height: 140 },
        });
      }
      await page.mouse.move(2, 2);
    }

    for (const testId of MUTES) {
      const button = page.getByTestId(testId);
      await button.hover();
      await expectInsideWindow(page, button.locator(".lv-tip"), size, testId);
      await page.mouse.move(2, 2);
    }
  });
}
