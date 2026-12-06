import { expect, test, type Locator } from "@playwright/test";
import { loadMidiForPreAnalysis, openApp } from "./helpers/app";
import { createMidiFixture } from "./helpers/midiFixture";

/**
 * V430-FIX1b §1: 取り込むの確認の vertical zoom is one control. The frame belongs to the whole pair, the
 * buttons have no frame of their own (only the 1 px line between them), and a hover changes just the
 * background and the words — the box never changes size, so the border cannot look broken or buried.
 */

const borderWidths = (locator: Locator) => locator.evaluate((element) => {
  const style = getComputedStyle(element);
  return [style.borderTopWidth, style.borderRightWidth, style.borderBottomWidth, style.borderLeftWidth];
});

const background = (locator: Locator) => locator.evaluate((element) => getComputedStyle(element).backgroundColor);

test("V430-FIX1b §1: hovering − and + keeps the pair's box and changes only its colours", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp(page);
  await loadMidiForPreAnalysis(page, createMidiFixture({ voiceCount: 4 }), "v430-vzoom.mid");

  const group = page.locator(".lv-pa-vzoom");
  const out = page.getByTestId("pre-analysis-vzoom-out");
  const plus = page.getByTestId("pre-analysis-vzoom-in");
  await expect(group).toBeVisible();

  // Both ends must be usable for the hover: at the first state one of them is disabled.
  for (let step = 0; step < 12 && (await out.isDisabled() || await plus.isDisabled()); step += 1) {
    await plus.click();
    await page.waitForTimeout(60);
  }
  await expect(out).toBeEnabled();
  await expect(plus).toBeEnabled();

  // The pair carries the frame; the buttons have none (only the line between them).
  expect(await borderWidths(out)).toEqual(["0px", "0px", "0px", "0px"]);
  expect(await borderWidths(plus)).toEqual(["0px", "0px", "0px", "1px"]);

  const box = async () => {
    const measured = (await group.boundingBox())!;
    return { x: measured.x, y: measured.y, width: measured.width, height: measured.height };
  };
  const before = await box();
  expect(before.height).toBe(24);

  await out.hover();
  await expect.poll(() => background(out)).toBe("rgb(22, 35, 56)");
  const afterOut = await box();
  expect(afterOut.x).toBeCloseTo(before.x, 0);
  expect(afterOut.y).toBeCloseTo(before.y, 0);
  expect(afterOut.width).toBeCloseTo(before.width, 0);
  expect(afterOut.height).toBeCloseTo(before.height, 0);

  await plus.hover();
  await expect.poll(() => background(plus)).toBe("rgb(22, 35, 56)");
  const afterPlus = await box();
  expect(afterPlus.x).toBeCloseTo(before.x, 0);
  expect(afterPlus.y).toBeCloseTo(before.y, 0);
  expect(afterPlus.width).toBeCloseTo(before.width, 0);
  expect(afterPlus.height).toBeCloseTo(before.height, 0);

  // Hovering one end never lights the other.
  expect(await background(out)).toBe("rgba(0, 0, 0, 0)");
  expect(await borderWidths(out)).toEqual(["0px", "0px", "0px", "0px"]);
  expect(await borderWidths(plus)).toEqual(["0px", "0px", "0px", "1px"]);
});
