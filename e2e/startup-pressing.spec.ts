import { test, expect } from "@playwright/test";
import { APP_SKIN_KEY } from "../src/components/shell/appSkin";

for (const [skin, background] of [
  ["moss", "rgb(28, 35, 32)"], ["paper", "rgb(244, 239, 229)"],
  ["mono", "rgb(29, 28, 31)"], ["rose", "rgb(37, 31, 37)"],
] as const) {
  test(`startup pressing uses ${skin} before React and leaves on ready`, async ({ page }) => {
    const reduced = skin === "mono";
    await page.setViewportSize({ width: 768, height: 640 });
    await page.emulateMedia({ reducedMotion: reduced ? "reduce" : "no-preference" });
    await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [APP_SKIN_KEY, skin]);
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    await page.route(/\/assets\/index-[^/]+\.js$/, async route => {
      await gate;
      await route.continue();
    });
    const intro = page.locator("#hd-boot");
    try {
      await page.goto("/", { waitUntil: "commit" });
      await expect(intro).toHaveCSS("background-color", background);
      // Sample the initial frame, even when Playwright attaches after a fast CSS reveal.
      const firstFrame = await intro.evaluate(el => {
        for (const animation of el.getAnimations()) {
          animation.pause();
          animation.currentTime = 0;
        }
        const style = getComputedStyle(el);
        return [style.visibility, style.opacity, getComputedStyle(document.documentElement).backgroundColor];
      });
      expect(firstFrame).toEqual(["visible", "1", background]);
      await expect(intro.locator(".hd-jacket")).toBeVisible();
      await expect(intro).toBeVisible();
      await expect(page.locator("#root")).toBeEmpty();
      await expect(intro.locator(".hd-vinyl i")).toHaveCSS("animation-name", reduced ? "none" : "hd-play");
    } finally {
      release();
    }
    await expect(page.locator("#main-content")).toBeVisible();
    await expect(intro).toHaveCount(0);
  });
}

test("Live MIDI window skips the opening pressing", async ({ page }) => {
  await page.goto("/?window=live-midi", { waitUntil: "domcontentloaded" });
  await expect(page.locator("html")).not.toHaveAttribute("data-hd-intro");
  await expect(page.locator("#hd-boot")).toBeHidden();
});
