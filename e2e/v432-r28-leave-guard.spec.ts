import { expect, test, type Page } from "@playwright/test";

/**
 * V432-R review #28: with unsaved edits on a progression page, every way out from the left nav and the search
 * palette (Bass Practice, Custom Drill, a progression, Voicing Loop on a progression) asks first.
 */
const cards = (page: Page) => page.getByTestId("correction-card");
const leave = (page: Page) => page.getByRole("dialog", { name: "変更を保存しますか？" });

async function openChanged(page: Page) {
  await page.goto("/?p104=normal");
  await page.locator('[data-nav="vault"]').click();
  const row = page.locator(".lv-vault-row").filter({ hasText: "P10.4 合成曲" }).first();
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: /開いて編集/ }).click();
  await expect(page.getByTestId("correction-piano-roll")).toBeVisible();
  await cards(page).first().click();
  await page.locator("[data-testid=correction-name-candidates] button:not([data-start])").nth(1).click();
  await expect(cards(page).first()).toContainText("変更");
}

async function expectAskedAndStayed(page: Page) {
  await expect(leave(page)).toBeVisible();
  await leave(page).getByRole("button", { name: /^戻る/ }).click();
  await expect(leave(page)).toHaveCount(0);
  await expect(page.locator("[data-progression-detail-view]")).toBeVisible();
  await expect(cards(page).first()).toContainText("変更");
}

async function palette(page: Page, query: string, key = "Enter") {
  await page.keyboard.press("Control+k");
  const dialog = page.getByRole("dialog", { name: "探す" });
  await expect(dialog).toBeVisible();
  await page.getByTestId("command-palette-input").fill(query);
  await page.keyboard.press(key);
}

test("left nav Bass Practice and Custom Drill ask before leaving a changed progression", async ({ page }) => {
  await openChanged(page);
  await page.locator('[data-nav="bass-practice"]').click();
  await expectAskedAndStayed(page);
  await page.locator('[data-nav="custom-drill"]').click();
  await expectAskedAndStayed(page);
  // 保存しない still goes where it was asked to.
  await page.locator('[data-nav="custom-drill"]').click();
  await leave(page).getByRole("button", { name: "保存しない", exact: true }).click();
  await expect(page.locator("[data-progression-detail-view]")).toHaveCount(0);
  await expect(page.locator('[data-nav="custom-drill"]')).toHaveAttribute("aria-current", "page");
});

test("search palette Bass Practice, Custom Drill, a progression and its Voicing Loop ask before leaving a changed progression", async ({ page }) => {
  await openChanged(page);
  await palette(page, "Bass Practice");
  await expectAskedAndStayed(page);
  await palette(page, "Custom Drill");
  await expectAskedAndStayed(page);
  await palette(page, "合成曲");
  await expectAskedAndStayed(page);
  await palette(page, "合成曲", "Control+Enter");
  await expectAskedAndStayed(page);
});
