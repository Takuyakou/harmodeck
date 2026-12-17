import { expect, test } from "@playwright/test";
import { openApp } from "./helpers/app";

for (const viewport of [{ width: 768, height: 640 }, { width: 1440, height: 900 }]) {
  test(`Paper palette clear resets the query by mouse and keyboard, without closing at ${viewport.width}x${viewport.height}`, async ({ page }, info) => {
    await page.setViewportSize(viewport);
    await page.addInitScript(() => localStorage.setItem("loop-vault:app-skin:v1", "paper"));
    await openApp(page);
    await expect(page.locator("html")).toHaveAttribute("data-app-skin", "paper");
    const origin = page.locator('[data-nav="home"]');
    await origin.focus();
    await page.keyboard.press("Control+k");
    const panel = page.getByRole("dialog", { name: "探す", exact: true });
    const input = panel.getByRole("combobox");
    const clear = panel.getByRole("button", { name: "検索語を消す", exact: true });
    const frequent = panel.getByRole("group", { name: "よく使う操作", exact: true });
    const first = frequent.getByRole("option").first();
    const remainsOpenAndReset = async () => {
      await expect(panel).toBeVisible();
      await expect(input).toHaveValue("");
      await expect(input).toBeFocused();
      await expect(clear).toHaveCount(0);
      await expect(frequent).toBeVisible();
      await expect(first).toHaveAttribute("aria-selected", "true");
      await expect(input).toHaveAttribute("aria-activedescendant", (await first.getAttribute("id"))!);
      await expect(origin).toHaveAttribute("aria-current", "page");
    };
    await remainsOpenAndReset();
    await input.fill("設定");
    await expect(clear).toBeInViewport({ ratio: 1 });
    await expect(panel.getByRole("option", { name: "設定", exact: true })).toBeVisible();
    await page.screenshot({ path: info.outputPath("paper-palette-search-clear.png") });
    await clear.click();
    await remainsOpenAndReset();

    await input.fill("MIDI");
    await input.press("ArrowDown");
    await page.keyboard.press("Tab");
    await expect(clear).toBeFocused();
    await expect(clear).toHaveCSS("outline-width", "2px");
    await page.keyboard.press("Enter");
    await remainsOpenAndReset();

    await input.fill("設定");
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    await expect(origin).toBeFocused();
  });
}
