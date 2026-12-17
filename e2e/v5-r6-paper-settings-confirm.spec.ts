import { expect, test, type Locator } from "@playwright/test";
import { createSavedProgression, openApp, openVault } from "./helpers/app";

const colors = (field: Locator) => field.evaluate((button) => ({
  track: getComputedStyle(button).backgroundColor,
  edge: getComputedStyle(button).boxShadow,
  knob: getComputedStyle(button, "::after").backgroundColor,
}));

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    localStorage.setItem("loop-vault:app-skin:v1", "paper");
  });
});

for (const [width, height] of [[1440, 900], [768, 640]] as const) {
  test(`R6 Paper display switches retain accessible controls and the reviewed paint at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openApp(page);
    await page.locator('[data-nav="settings"]').click();
    const display = page.locator("#settings-general");
    await expect(page.locator("html")).toHaveAttribute("data-app-skin", "paper");
    const degrees = display.getByRole("switch", { name: "コードカードに度数を表示" });
    const titlebar = display.getByRole("switch", { name: "標準のタイトルバーを使う" });
    await expect(degrees).toBeInViewport({ ratio: 1 });
    await expect(titlebar).toBeInViewport({ ratio: 1 });
    await expect(degrees).toBeChecked();
    await expect(titlebar).not.toBeChecked();
    await expect(display.getByText("即時", { exact: true })).toHaveCount(2);
    await expect(display.getByText("次回起動", { exact: true })).toBeVisible();
    await expect(display.getByRole("radiogroup", { name: "配色" })).toBeVisible();
    expect(await colors(degrees)).toMatchObject({ track: "rgb(53, 89, 66)", knob: "rgb(244, 239, 229)" });
    expect(await colors(titlebar)).toMatchObject({ track: "rgba(0, 0, 0, 0)", edge: /inset/, knob: "rgb(99, 93, 85)" });
    await degrees.focus();
    await page.keyboard.press("Space");
    await expect(degrees).not.toBeChecked();
    expect(await colors(degrees)).toEqual(await colors(titlebar));
    await page.keyboard.press("Space");
    await expect(degrees).toBeChecked();
    // Display and MIDI use one switch palette within each skin.
    const midi = page.getByTestId("settings-live-midi-always-on-top");
    expect((await colors(midi)).track).toBe("rgb(53, 89, 66)");
    await display.getByRole("radio", { name: "若葉", exact: true }).click();
    await expect(page.locator("html")).toHaveAttribute("data-app-skin", "moss");
    expect((await colors(degrees)).track).toBe("rgb(183, 206, 172)");
    expect((await colors(midi)).track).toBe("rgb(183, 206, 172)");
    expect((await colors(titlebar)).track).toBe("rgb(23, 29, 25)");
  });

  test(`R6 Paper editor delete has adjacent safe choices, reversible consequences and focus restore at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openApp(page);
    const name = "確認ダイアログ用の進行";
    await createSavedProgression(page, name);
    await openVault(page);
    const row = page.locator(".lv-vault-row").filter({ hasText: name }).first();
    await row.getByRole("button", { name: "開いて編集" }).click();
    const trigger = page.getByTestId("progression-delete");
    await trigger.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText(name);
    await expect(dialog).toContainText("削除直後は右下の「元に戻す」から戻せます。");
    const back = dialog.getByRole("button", { name: /^戻る/ });
    const remove = dialog.getByRole("button", { name: "進行を削除", exact: true });
    await expect(back).toBeFocused();
    await expect(back).toBeInViewport({ ratio: 1 });
    await expect(remove).toBeInViewport({ ratio: 1 });
    const safe = (await back.boundingBox())!;
    const danger = (await remove.boundingBox())!;
    expect(danger.y).toBe(safe.y);
    expect(danger.x - (safe.x + safe.width)).toBeCloseTo(8, 1);
    await page.keyboard.press("Tab");
    await expect(remove).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(back).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
    await trigger.click();
    await remove.click();
    await expect(row).toHaveCount(0);
    const undo = page.locator('[data-toast-kind="undo"]').getByRole("button", { name: "元に戻す" });
    await undo.click();
    await expect(row).toBeVisible();
  });
}
