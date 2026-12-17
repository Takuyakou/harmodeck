import { expect, test } from "@playwright/test";
import { createSavedProgression } from "./helpers/app";

for (const [width, height] of [[1440, 900], [768, 640]] as const) {
  test(`Voicing Favorites uses the live saved star at ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript(() => localStorage.setItem("loop-vault:app-skin:v1", "paper"));
    await page.goto("/?p104=none&p528Direct=1&p12=no-midi");
    const title = "合成: お気に入りをすぐ表示";
    await createSavedProgression(page, title);
    const picker = page.getByTestId("voicing-loop-workspace");
    const openPicker = () => page.locator('[data-nav="voicing-loop"]').click();
    const leavePicker = () => page.locator('[data-nav="home"]').click();
    const preview = picker.getByTestId("voicing-loop-preview");
    const row = picker.getByTestId("voicing-loop-progression-row").filter({ hasText: title });
    const star = row.getByTestId("voicing-loop-favorite");
    const favorites = picker.getByTestId("voicing-loop-filter-favorites");
    const section = picker.getByTestId("voicing-loop-section-favorites");
    const all = picker.getByTestId("voicing-loop-filter-all");

    await openPicker();
    await expect(all).toHaveAttribute("aria-checked", "true");
    await expect(star).toHaveAttribute("aria-pressed", "false");
    await star.press("Space");
    await expect(star).toHaveAttribute("aria-pressed", "true");
    // The All shelf intentionally does not migrate the row under the pointer.
    await expect(picker.getByTestId("voicing-loop-section-others").getByTestId("voicing-loop-progression-row")).toHaveCount(1);
    await expect(favorites.locator(".lv-vl-filter-count")).toHaveText("1");
    // Crucial reproduction: no query, remount, navigation, or waiting between star and filter.
    await favorites.press("Enter");
    await expect(favorites).toHaveAttribute("aria-checked", "true");
    await expect(section.getByTestId("voicing-loop-progression-row")).toHaveCount(1);
    await expect(row).toHaveAttribute("aria-current", "true");
    await expect(preview.getByRole("heading", { name: title, exact: true })).toBeVisible();
    await expect(preview.getByTestId("voicing-loop-preview-usable")).toHaveText("元の MIDI ・ 保存した音 4/4 ・ 自動生成");
    await preview.getByTestId("voicing-loop-preview-practice").click();
    await expect(picker.getByTestId("voicing-loop-current-panel")).toBeVisible();

    // Re-enter the genuine picker, so retained star state cannot be the old optimistic UI.
    await leavePicker();
    await expect(picker).toHaveCount(0);
    await openPicker();
    await favorites.click();
    await expect(section.getByTestId("voicing-loop-progression-row")).toHaveCount(1);
    await expect(star).toHaveAttribute("aria-pressed", "true");
    await preview.getByTestId("voicing-loop-preview-favorite").press("Space");
    await expect(favorites).toBeFocused();
    await expect(favorites).toHaveAttribute("aria-checked", "true");
    await expect(favorites.locator(".lv-vl-filter-count")).toHaveText("0");
    await expect(section).toHaveCount(0);
    await expect(picker.getByRole("heading", { name: "お気に入りの進行はまだありません", exact: true })).toBeVisible();
    await expect(picker.getByRole("heading", { name: "まだ進行がありません", exact: true })).toHaveCount(0);
    await expect(row).toHaveCount(0);
    await expect(preview.getByRole("heading", { name: title, exact: true })).toHaveCount(0);

    await leavePicker();
    await expect(picker).toHaveCount(0);
    await openPicker();
    await expect(star).toHaveAttribute("aria-pressed", "false");
    await favorites.click();
    await expect(favorites.locator(".lv-vl-filter-count")).toHaveText("0");
    await expect(row).toHaveCount(0);
  });
}
