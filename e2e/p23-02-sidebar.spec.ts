import { expect, test } from "@playwright/test";
import { openApp, openTextCapture } from "./helpers/app";

test("R6 navigation follows the adopted horizontal order, with one active underline", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp(page);
  const nav = page.getByRole("navigation", { name: "メインメニュー" });
  const buttons = nav.getByRole("button");
  const order = ["ホーム", "取り込む", "Deck", "Voicing Loop", "Chord Dojo", "Bass Practice", "Custom Drill", "Song Practice", "検索", "Live MIDI", "設定"];
  await expect(buttons).toHaveCount(order.length);
  for (const [index, name] of order.entries()) {
    await expect(buttons.nth(index)).toHaveAccessibleName(name);
  }
  const dojo = nav.getByRole("button", { name: "Chord Dojo" });
  await dojo.click();
  await expect(dojo).toHaveAttribute("aria-current", "page");
  await expect(nav.locator('[aria-current="page"]')).toHaveCount(1);
  await expect.poll(() => dojo.evaluate((element) => {
    const marker = document.querySelector(".lv-nav-marker")!;
    const under = marker.getBoundingClientRect();
    const active = element.getBoundingClientRect();
    return Math.abs(under.x - active.x) <= 1 && Math.abs(under.width - active.width) <= 1
      && Math.abs(under.bottom - active.bottom) <= 1 && under.height === 2;
  })).toBe(true);
});

test("the Deck counter still follows actual stored progressions", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 640 });
  await openApp(page);
  await expect(page.getByTestId("nav-vault-count")).toHaveCount(0);
  const capture = await openTextCapture(page);
  await capture.getByTestId("text-progression-input").fill("| Cmaj7 Dm7 | G7 Cmaj7 |");
  await capture.getByTestId("text-progression-save").click();
  await expect(page.getByTestId("nav-vault-count")).toHaveText("1");
  await expect(page.getByRole("navigation", { name: "メインメニュー" }).getByRole("button", { name: "Deck", exact: true })).toHaveCount(1);
});
