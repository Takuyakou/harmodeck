import { expect, test } from "@playwright/test";
import { openDojo } from "./helpers/p12";

for (const viewport of [{ width: 768, height: 640 }, { width: 1440, height: 900 }]) {
  test(`Circle partial-practice header leaves MIDI settings usable in Paper at ${viewport.width}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.addInitScript(() => localStorage.setItem("loop-vault:app-skin:v1", "paper"));
    // Stay on the disconnected path from the captures, including the separate MIDI notice.
    await openDojo(page, "no-midi");
    await page.getByTestId("home-harmony-lab").getByRole("button", { name: "和声ラボ", exact: true }).click();
    await page.getByTestId("harmony-lab-map-cof").click({ timeout: 7000 });

    const circle = page.getByTestId("harmony-lab-cof");
    const header = circle.locator(".hl-cof-head");
    const status = header.locator(".hl-cof-head-right");
    const midi = header.getByRole("button", { name: "MIDI 設定", exact: true });
    const main = page.locator("#main-content");
    const keyboard = circle.getByTestId("harmony-lab-cof-keyboard").locator("svg").first();
    const rail = circle.getByTestId("cof-step-dots");
    await expect(circle.locator(".lv-midi-notice")).toBeVisible();
    await expect(circle.getByRole("button", { name: "MIDI 設定", exact: true })).toHaveCount(1);
    await expect(circle).toHaveAttribute("data-step", "1");
    await expect(header.locator(".hl-assisted")).toHaveCount(0);
    await page.evaluate(async () => { await document.fonts.ready; });

    const unchanged = async () => ({
      keyboard: await keyboard.boundingBox(),
      rail: await rail.boundingBox(),
    });
    let firstPartial: Awaited<ReturnType<typeof unchanged>> | undefined;
    for (const state of [{ step: 2, done: 8, cards: 7 }, { step: 3, done: 15, cards: 4 }]) {
      await circle.getByTestId(`cof-partial-${state.step}`).click();
      await expect(circle).toHaveAttribute("data-step", String(state.step));
      await expect(rail.locator("li[data-current]")).toHaveCount(1);
      await expect(circle.getByTestId("cof-cards").locator("button.hl-card")).toHaveCount(state.cards);
      await expect(header.getByTestId("harmony-lab-cof-inputs")).toHaveText(`入力 ${state.done} / 19`);
      await expect(header.getByTestId("harmony-lab-cof-freshness")).toHaveText("・ 未着手");
      await expect(header.locator(".hl-assisted")).toHaveText("今回のみ練習・記録対象外");

      if (state.step === 3) {
        const strictness = circle.getByTestId("cof-strictness-toggle");
        await strictness.click();
        await expect(strictness).toHaveText("声部どおり");
        await expect(strictness).toHaveAttribute("aria-pressed", "true");
      } else {
        await expect(circle.getByTestId("cof-strictness-toggle")).toHaveCount(0);
      }

      // Check real bounds before clicking, so Playwright's scroll-to-click cannot hide the overflow.
      for (const target of [midi, status, rail, keyboard]) await expect(target).toBeInViewport({ ratio: 1 });
      await expect.poll(() => main.evaluate(el => ({
        top: el.scrollTop, down: el.scrollHeight - el.clientHeight, across: el.scrollWidth - el.clientWidth,
      }))).toEqual({ top: 0, down: 0, across: 0 });

      const hit = await midi.evaluate(button => {
        const bounds = button.getBoundingClientRect();
        const headerRight = button.closest("header")!.getBoundingClientRect().right;
        const label = document.createRange();
        label.selectNodeContents(button);
        const text = Array.from(label.getClientRects());
        const y = bounds.top + bounds.height / 2;
        return {
          insideHeader: bounds.right <= headerRight + 0.5,
          oneFullLine: text.length === 1 && text.every(rect => rect.left >= bounds.left && rect.right <= bounds.right),
          allHit: [bounds.left + 3, bounds.left + bounds.width / 2, bounds.right - 3]
            .every(x => button.contains(document.elementFromPoint(x, y))),
        };
      });
      expect(hit).toEqual({ insideHeader: true, oneFullLine: true, allHit: true });
      if (viewport.width > 940) {
        // Wide styling is untouched; the full-width keyboard and usual header spacing remain.
        await expect(status).toHaveCSS("column-gap", "6px");
        await expect(midi).toHaveCSS("padding-inline-end", "12px");
      }

      const geometry = await unchanged();
      expect(geometry.keyboard).not.toBeNull();
      expect(geometry.rail).not.toBeNull();
      if (firstPartial) {
        expect(geometry.keyboard).toEqual(firstPartial.keyboard);
        // Rail content changes width with the current state, but its frame stays on the same row.
        expect(geometry.rail?.y).toBe(firstPartial.rail?.y);
        expect(geometry.rail?.height).toBe(firstPartial.rail?.height);
      }
      firstPartial = geometry;

      await midi.click();
      await expect(page.getByRole("dialog", { name: "MIDI 接続", exact: true })).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("midi-panel")).toHaveCount(0);
      await expect(midi).toBeFocused();
    }
  });
}
