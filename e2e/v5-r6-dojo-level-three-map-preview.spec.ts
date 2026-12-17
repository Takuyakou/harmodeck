import { expect, test } from "@playwright/test";
import { assertNoHorizontalOverflow } from "./helpers/app";
import { openDojo, type MidiControl } from "./helpers/p12";

for (const viewport of [{ width: 1440, height: 900 }, { width: 768, height: 640 }]) {
  test(`Paper: locked Lv3 map examples stay unscored at ${viewport.width}×${viewport.height}`, async ({ page }, info) => {
    await page.setViewportSize(viewport);
    await page.addInitScript(() => localStorage.setItem("loop-vault:app-skin:v1", "paper"));
    await openDojo(page, "midi");
    await page.locator('[data-focus-key="home:guide:open"]').click();
    const map = page.getByTestId("course-map");
    await expect(map).toBeVisible();
    const lv3 = page.getByTestId("course-station-3");
    await expect(lv3).toHaveAttribute("data-state", "locked");
    const opener = map.getByRole("button", { name: "Lv3 の弾き方を見る", exact: true });
    const records = () => page.evaluate(() => [
      localStorage.getItem("loop-vault:guided-course-v1:data"),
      localStorage.getItem("loop-vault:guided-course-advanced-v1:data"),
    ]);
    const before = await records();

    await expect(opener).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: info.outputPath("paper-level-three-map-entrance.png") });
    await opener.focus();
    await page.keyboard.press("Enter");
    const preview = page.getByTestId("course-lv3-preview");
    await expect(preview).toBeVisible();
    await expect(page.getByRole("heading", { name: "見本を見て弾く" })).toBeFocused();
    await expect(page.getByTestId("course-level")).toHaveText("Lv3");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("course-progress")).toHaveText("見本 1 / 4");
    await expect(page.getByTestId("course-prompt-name")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /確認を始める|確認へ進む/ })).toHaveCount(0);

    await preview.getByRole("button", { name: "F♯maj7を聴く", exact: true }).click();
    await expect(page.getByTestId("course-progress")).toHaveText("見本 2 / 4");
    await expect(preview.getByRole("button", { name: "F♯maj7を聴く", exact: true })).toHaveAttribute("aria-pressed", "true");
    await assertNoHorizontalOverflow(page);
    await page.evaluate(() => {
      const midi = (window as typeof window & { __p12Midi: MidiControl }).__p12Midi;
      midi.emit([66, 70, 73, 77]);
      midi.emit([66, 70, 73, 77], false);
    });
    expect(await records()).toEqual(before);
    await preview.getByRole("button", { name: "次の見本", exact: true }).click();
    await preview.getByRole("button", { name: "次の見本", exact: true }).click();
    await expect(page.getByTestId("course-progress")).toHaveText("見本 4 / 4");
    await expect(preview.getByRole("button", { name: "最初の見本に戻る", exact: true })).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("button", { name: /確認を始める|確認へ進む/ })).toHaveCount(0);
    await page.screenshot({ path: info.outputPath("paper-level-three-last-unscored-example.png") });

    await page.getByRole("button", { name: "ガイド練習へ戻る", exact: true }).click();
    await expect(map).toBeVisible();
    await expect(opener).toBeFocused();
    await expect(lv3).toHaveAttribute("data-state", "locked");
    await expect(map.getByTestId("course-map-go")).toHaveCount(0);
    expect(await records()).toEqual(before);
  });
}
