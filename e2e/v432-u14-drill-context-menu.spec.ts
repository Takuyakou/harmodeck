import { expect, test, type Locator, type Page } from "@playwright/test";

/** V432-1 U14: a right-click on a Custom Drill list card opens the Vault's right-click window with the 「…」 menu's two items. */

const STORAGE_PREFIX = "loop-vault:custom-drill-v1:";
const CARD = "cd-card-sample-shuffle";

async function openList(page: Page): Promise<Locator> {
  await page.addInitScript((prefix) => {
    for (const key of Object.keys(localStorage)) if (key.startsWith(prefix)) localStorage.removeItem(key);
  }, STORAGE_PREFIX);
  await page.goto("/?p12&cdprobe");
  await page.locator('[data-nav="custom-drill"]').click();
  await expect(page.getByTestId("custom-drill")).toBeVisible();
  const card = page.getByTestId(CARD);
  await expect(card).toBeVisible();
  return card;
}

const count = async (page: Page) => Number((await page.getByTestId("cd-count").textContent())?.trim());
const menu = (page: Page) => page.getByTestId("cd-context-menu");

test.beforeEach(async ({ context, page }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.setViewportSize({ width: 1440, height: 900 });
});

test("U14 right-click → 消す → the confirm window → 消す removes the card and the count drops by one", async ({ page }) => {
  const card = await openList(page);
  const before = await count(page);
  const box = (await card.boundingBox())!;
  await card.click({ button: "right", position: { x: 40, y: 30 } });
  await expect(menu(page)).toBeVisible();
  // The Vault's window: the same class, opened at the pointer, the 「…」 menu's two items in its order and words.
  await expect(menu(page)).toHaveClass(/lv-vault-ctx/);
  await menu(page).evaluate((el) => Promise.all(el.getAnimations().map((animation) => animation.finished)));
  const at = (await menu(page).boundingBox())!;
  expect(Math.abs(at.x - (box.x + 40))).toBeLessThanOrEqual(1);
  expect(Math.abs(at.y - (box.y + 30))).toBeLessThanOrEqual(1);
  const items = menu(page).getByRole("menuitem");
  await expect(items).toHaveText(["JSON をコピーAI に直させる時に", "消す"]);
  await expect(items.nth(1)).toHaveAttribute("data-danger", "true");
  await expect(items.nth(1)).toHaveCSS("color", "rgb(255, 153, 164)");
  await page.screenshot({ path: "p89-generated/v432-run/u14-drill-context-menu.png" });
  await items.nth(1).click();
  const dialog = page.locator("[role='dialog']");
  await expect(dialog).toContainText("ドリルを消す");
  await expect(card).toBeVisible();
  await dialog.getByRole("button", { name: "消す", exact: true }).click();
  await expect(card).toHaveCount(0);
  expect(await count(page)).toBe(before - 1);
  // A deleted sample comes back with 見本を戻す, as from the 「…」 menu.
  await expect(page.getByTestId("cd-restore-samples")).toContainText("消した見本 1");
});

test("U14 取り消す in the confirm window keeps the card", async ({ page }) => {
  const card = await openList(page);
  const before = await count(page);
  await card.click({ button: "right" });
  await menu(page).getByRole("menuitem", { name: "消す" }).click();
  const dialog = page.locator("[role='dialog']");
  await expect(dialog).toContainText("ドリルを消す");
  await dialog.getByRole("button", { name: /取り消す/ }).click();
  await expect(dialog).toHaveCount(0);
  await expect(card).toBeVisible();
  expect(await count(page)).toBe(before);
});

test("U14 JSON をコピー copies the same text as the 「…」 menu", async ({ page }) => {
  const card = await openList(page);
  await page.getByTestId("cd-more-sample-shuffle").click();
  await page.locator(".cd-menu").getByRole("menuitem", { name: /JSON をコピー/ }).click();
  const fromMore = await page.evaluate(() => navigator.clipboard.readText());
  expect(fromMore).toContain("\"kind\"");
  await page.evaluate(() => navigator.clipboard.writeText(""));
  await card.click({ button: "right" });
  await menu(page).getByRole("menuitem", { name: /JSON をコピー/ }).click();
  await expect(menu(page)).toHaveCount(0);
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(fromMore);
});

test("U14 Escape, a press outside and a scroll close it; Shift+F10 and the menu key open it on the chosen card", async ({ page }) => {
  const card = await openList(page);
  await card.click({ button: "right" });
  await expect(menu(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu(page)).toHaveCount(0);

  await card.click({ button: "right" });
  await expect(menu(page)).toBeVisible();
  await page.mouse.click(5, 5);
  await expect(menu(page)).toHaveCount(0);

  await card.click({ button: "right" });
  await expect(menu(page)).toBeVisible();
  // The list may not be tall enough to scroll: send the scroll the page's scroller would send.
  await page.evaluate(() => (document.getElementById("main-content") ?? document.body).dispatchEvent(new Event("scroll")));
  await expect(menu(page)).toHaveCount(0);

  await card.focus();
  await page.keyboard.press("Shift+F10");
  await expect(menu(page)).toBeVisible();
  await expect(menu(page).getByRole("menuitem").first()).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu(page)).toHaveCount(0);
  await expect(card).toBeFocused();

  await page.keyboard.press("ContextMenu");
  await expect(menu(page)).toBeVisible();
  await page.keyboard.press("Escape");
  // The 「…」 button stays.
  await expect(page.getByTestId("cd-more-sample-shuffle")).toBeVisible();
});
