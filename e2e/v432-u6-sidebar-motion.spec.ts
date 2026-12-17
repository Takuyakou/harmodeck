import { expect, test, type Page } from "@playwright/test";
import { openApp } from "./helpers/app";

async function observeMotion(page: Page) {
  await page.evaluate(() => {
    const log: string[] = [];
    (window as Window & { shellMotion?: string[] }).shellMotion = log;
    document.querySelector(".lv-nav-marker")?.addEventListener("transitionrun", (event) => {
      log.push(`nav:${(event as TransitionEvent).propertyName}`);
    });
    document.getElementById("main-content")?.addEventListener("animationstart", (event) => {
      if (event.target === document.getElementById("main-content")) log.push(`main:${event.animationName}`);
    });
  });
}
const events = (page: Page) => page.evaluate(() => (window as Window & { shellMotion?: string[] }).shellMotion ?? []);

for (const [width, height] of [[1440, 900], [768, 640]]) {
  test(`horizontal navigation underline stays attached and routes fade on change at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openApp(page, "?motion=1");
    await observeMotion(page);
    await page.setViewportSize({ width: width + 8, height });
    await page.setViewportSize({ width, height });
    expect(await events(page)).toEqual([]);
    for (const key of ["capture", "vault", "settings", "home"]) {
      const target = page.locator(`[data-nav="${key}"]`);
      await target.click();
      await expect(target).toHaveAttribute("aria-current", "page");
      await expect.poll(() => target.evaluate((element) => {
        const box = element.getBoundingClientRect();
        const under = document.querySelector(".lv-nav-marker")!.getBoundingClientRect();
        return Math.abs(under.x - box.x) < 1 && Math.abs(under.width - box.width) < 1;
      })).toBe(true);
    }
    expect(await events(page)).toContain("nav:transform");
    expect(await events(page)).toContain("main:lv-screen-enter");
  });
}

test("reduced motion disables navigation slide and route fade", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 768, height: 640 });
  await openApp(page, "?motion=1");
  await observeMotion(page);
  await page.locator('[data-nav="capture"]').click();
  await expect(page.locator('[data-nav="capture"]')).toHaveAttribute("aria-current", "page");
  await expect(page.locator(".lv-nav-marker")).toHaveCSS("transition-property", "none");
  await expect(page.locator("#main-content")).toHaveCSS("animation-name", "none");
  expect(await events(page)).toEqual([]);
});
