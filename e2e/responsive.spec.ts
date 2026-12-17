import { expect, test } from "@playwright/test";
import {
  analyzeCurrentMidi,
  assertNoHorizontalOverflow,
  loadMidiForPreAnalysis,
  openApp,
  openVault,
  waitForSidebarSettled,
} from "./helpers/app";
import { createMidiFixture } from "./helpers/midiFixture";

test("1024x720でShell、Capture、結果、Vaultが横にはみ出さない", async ({ page }) => {
  await openApp(page);
  await assertNoHorizontalOverflow(page);
  await expect(page.locator("[data-global-actions]")).toBeVisible();

  await loadMidiForPreAnalysis(page, createMidiFixture({ voiceCount: 11 }), "responsive-11-voice.mid");
  await assertNoHorizontalOverflow(page);
  await analyzeCurrentMidi(page);
  await assertNoHorizontalOverflow(page);

  await openVault(page);
  await assertNoHorizontalOverflow(page);
});

for (const viewport of [
  { width: 1280, height: 720 },
  { width: 1920, height: 1080 },
]) {
  test(`${viewport.width}x${viewport.height} breakpoint stays overflow-safe`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await openApp(page);
    await assertNoHorizontalOverflow(page);
    await page.locator('[data-nav="capture"]').click();
    await assertNoHorizontalOverflow(page);
    await expect(page.locator("[data-global-actions]")).toBeVisible();
  });
}

test("P8.9-09b header volume knob is always visible and follows an up/down drag", async ({ page }) => {
  for (const [width, height] of [[1920, 1080], [1440, 900], [960, 1032], [768, 640]] as const) {
    await page.setViewportSize({ width, height });
    await openApp(page);
    // V433 FIX1 §4: the header now has the app's group and the MIDI keyboard's group, same frame and height.
    const knob = page.getByRole("slider", { name: "アプリの音の音量" });
    await expect(knob).toBeVisible();
    await expect(page.getByRole("slider", { name: "MIDI 鍵盤の音の音量" })).toBeVisible();
    for (const group of await page.locator(".lv-volume-group").all()) {
      const box = (await group.boundingBox())!;
      expect(box.height, `${width}px`).toBeLessThanOrEqual(31);
      expect(box.x + box.width, `${width}px`).toBeLessThanOrEqual(width);
    }
  }
  const knob = page.getByRole("slider", { name: "アプリの音の音量" });
  await knob.focus();
  await page.keyboard.press("Home");
  await expect(knob).toHaveAttribute("aria-valuenow", "0");
  const box = (await knob.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.locator('[data-bus="app"] [data-volume-tooltip]')).toHaveAttribute("data-tip", "アプリの音 0%");
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 - 75, { steps: 5 });
  await expect(knob).toHaveAttribute("aria-valuenow", "50");
  await expect(knob).toHaveAttribute("data-dragging", "true");
  await page.mouse.up();
  await expect(knob).not.toHaveAttribute("data-dragging", /.*/);
  await knob.dblclick();
  await expect(knob).toHaveAttribute("aria-valuenow", "100");
});

test("the global navigation fits one line and keeps every destination visible at real desktop sizes", async ({ page }) => {
  for (const [width, height] of [[1920, 1080], [1440, 900], [960, 1032], [768, 640]] as const) {
    await page.setViewportSize({ width, height });
    await openApp(page);
    await waitForSidebarSettled(page);
    const nav = page.getByRole("navigation", { name: "メインメニュー" });
    const fitted = await nav.evaluate((node) => {
      const box = node.getBoundingClientRect();
      const buttons = [...node.querySelectorAll("button")].map((button) => button.getBoundingClientRect());
      return {
        wraps: new Set(buttons.map((button) => button.top)).size !== 1,
        clipped: buttons.some((button) => button.left < box.left - 1 || button.right > box.right + 1),
        overflow: node.scrollWidth > node.clientWidth + 1,
      };
    });
    expect(fitted, `${width} × ${height}`).toEqual({ wraps: false, clipped: false, overflow: false });
  }
});
