import { expect, test } from "@playwright/test";
import { openApp } from "./helpers/app";

const stableChrome = (width: number, top: number) => ({
  controls: 11,
  sameLine: true,
  reachable: true,
  overflow: 0,
  rootOverflow: 0,
  mainTop: top,
  width,
});

for (const [width, height, chromeTop] of [[1440, 900, 104], [768, 640, 92]] as const) {
  test(`R6 top navigation keyboard and controls at ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.addInitScript(() => {
      localStorage.setItem("loop-vault:app-skin:v1", "paper");
      // Old installations may have a saved rail preference; it must not create a second navigation.
      localStorage.setItem("loop-vault:sidebar-collapsed:v1", JSON.stringify({ version: 1, value: true }));
    });
    await openApp(page, "?p12=midi");
    const nav = page.getByRole("navigation", { name: "メインメニュー" });
    await expect(nav).toHaveCount(1);
    await expect(page.locator("[data-sidebar]")).toHaveCount(0);
    const fit = await nav.evaluate((node) => {
      const buttons = [...node.querySelectorAll("button")];
      const boxes = buttons.map(button => button.getBoundingClientRect());
      return {
        controls: buttons.length,
        sameLine: new Set(boxes.map(rect => rect.top)).size === 1,
        reachable: boxes.every((rect, index) => {
          const element = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
          return element === buttons[index] || buttons[index]!.contains(element);
        }),
        overflow: node.scrollWidth - node.clientWidth,
        rootOverflow: document.documentElement.scrollWidth - innerWidth,
        mainTop: document.getElementById("main-content")!.getBoundingClientRect().top,
        width: innerWidth,
      };
    });
    expect(fit).toEqual(stableChrome(width, chromeTop));
    const home = nav.getByRole("button", { name: "ホーム", exact: true });
    const capture = nav.getByRole("button", { name: "取り込む", exact: true });
    const settings = nav.getByRole("button", { name: "設定", exact: true });
    await home.focus();
    await page.keyboard.press("ArrowRight");
    await expect(capture).toBeFocused();
    await expect(home).toHaveAttribute("aria-current", "page");
    await page.keyboard.press("Enter");
    await expect(capture).toHaveAttribute("aria-current", "page");
    await expect(page.getByTestId("capture-mode-tabs-frame")).toBeVisible();
    await capture.focus();
    await page.keyboard.press("End");
    await expect(settings).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(settings).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("navigation", { name: "設定の欄" })).toBeVisible();
    await settings.focus();
    await page.keyboard.press("Control+k");
    await expect(page.getByTestId("command-palette-input")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(settings).toBeFocused();
    await nav.getByRole("button", { name: "Live MIDI" }).click();
    await expect(page.getByTestId("live-midi-web-preview")).toBeVisible();
    await expect(settings).toHaveAttribute("aria-current", "page");
  });
}

test("standard title bar keeps the same single navigation, with search and no native drag affordances in toolbar buttons", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 640 });
  await page.addInitScript(() => {
    localStorage.setItem("loop-vault:standard-title-bar:v1", JSON.stringify({ version: 1, value: true }));
  });
  await openApp(page);
  const nav = page.getByRole("navigation", { name: "メインメニュー" });
  await expect(page.locator("[data-titlebar]")).toHaveCount(0);
  await expect(nav).toHaveCount(1);
  await expect(nav.locator("[data-tauri-drag-region]")).toHaveCount(0);
  const search = nav.getByRole("button", { name: "検索" });
  await expect(search).toHaveCount(1);
  await search.click();
  await expect(page.getByTestId("command-palette-input")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(search).toBeFocused();
});

for (const skin of ["moss", "mono", "rose", "paper"] as const) {
  test(`the compact ${skin} wordmark and all navigation and window controls fit a filled Deck at 768`, async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 640 });
    await page.addInitScript((name) => localStorage.setItem("loop-vault:app-skin:v1", name), skin);
    await openApp(page, "?p104=vault");
    await expect(page.locator("html")).toHaveAttribute("data-app-skin", skin);
    const shell = page.locator(".lv-titlebar");
    const marker = shell.locator(".lv-nav-marker");
    await expect(marker).toHaveCSS("transition-property", "transform, color");
    await page.evaluate(() => document.fonts.ready);
    for (const control of ["global-bpm", "global-metronome", "app-volume-mute", "global-midi-mute"]) {
      await expect(page.locator("[data-global-actions]").getByTestId(control)).toBeInViewport({ ratio: 1 });
    }
    await expect(shell.locator(".lv-titlebar-brand > span")).toHaveText("HarmoDeck");
    await expect(shell.locator(".lv-titlebar-brand > span")).toHaveCSS("font-size", "13px");
    await expect(shell.locator(".lv-titlebar-brand > span")).toBeVisible();
    await expect(page.getByTestId("nav-vault-count")).toBeVisible();
    // Stress the width without writing thousands of records into the fixture's vault.
    await page.getByTestId("nav-vault-count").evaluate((element) => { element.textContent = "9999"; });
    for (const route of ["home", "capture", "vault", "voicing-loop", "chord-dojo", "bass-practice", "custom-drill", "song-practice", "settings"]) {
      const item = shell.locator(`[data-nav="${route}"]`);
      await item.click();
      await expect(item).toHaveAttribute("aria-current", "page");
      const measured = await shell.evaluate(async (element) => {
        const nav = element.querySelector(".lv-top-nav")!;
        const navBox = nav.getBoundingClientRect();
        const items = [...element.querySelectorAll<HTMLButtonElement>(".lv-top-nav button,.lv-titlebar-controls button")];
        const targets = items.map((button) => {
          const box = button.getBoundingClientRect();
          const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
          const fits = nav.contains(button) ? box.left >= navBox.left - 0.5 && box.right <= navBox.right + 0.5 : box.width >= 30;
          const text = button.querySelector<HTMLElement>(".lv-nav-label");
          const mark = button.querySelector<SVGElement>(".lv-nav-mark");
          const namedIcon = mark && mark.getBoundingClientRect().width >= 18
            && button.getAttribute("aria-label") === text?.textContent
            && button.querySelector(".lv-tip")?.getAttribute("data-tip") === text?.textContent;
          return fits && box.width >= 30 && button.contains(hit)
            && (!text || button.getAttribute("data-nav") === "settings" || text.offsetWidth > 0 || namedIcon);
        });
        // Check during the compact marker transition as well as at the click.
        let navOverflow = nav.scrollWidth - nav.clientWidth;
        let markerBeyond = false;
        const underline = nav.querySelector(".lv-nav-marker")!;
        for (let frame = 0; frame < 16; frame += 1) {
          await new Promise<void>((resolve) => { requestAnimationFrame(() => resolve()); });
          navOverflow = Math.max(navOverflow, nav.scrollWidth - nav.clientWidth);
          const box = underline.getBoundingClientRect();
          markerBeyond ||= box.left < navBox.left - 0.75 || box.right > navBox.right + 0.75;
        }
        return {
          reach: targets.filter(Boolean).length,
          navOverflow,
          markerBeyond,
          rootOverflow: document.documentElement.scrollWidth - innerWidth,
          mainTop: document.getElementById("main-content")!.getBoundingClientRect().top,
        };
      });
      expect(measured, `${skin} ${route}`).toEqual({ reach: 14, navOverflow: 0, markerBeyond: false, rootOverflow: 0, mainTop: 92 });
    }
  });
}
