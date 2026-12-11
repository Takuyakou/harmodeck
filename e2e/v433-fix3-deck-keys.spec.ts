import { expect, test, type Page } from "@playwright/test";
import { settlePaint } from "./helpers/settle";

/**
 * V433 FIX3: a folder header is a button, so once it holds the focus (a mouse click, or Tab) the window-level list
 * handler used to drop every key — ↑↓ stopped working the moment the cursor stopped on a header. These checks keep
 * the focus on the header on purpose and walk from there.
 */

async function openDeck(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?p104=vault");
  await page.locator('[data-nav="vault"]').click();
  await expect(page.locator(".lv-folder-row").first()).toBeVisible();
  await settlePaint(page);
}

const folderRow = (page: Page, name: string) => page.locator(".lv-folder-row").filter({ hasText: name });
const chosenRow = (page: Page) => page.locator('.lv-vault-row[data-selected="true"]');
const chosenFolder = (page: Page) => page.locator('.lv-folder-row[data-selected="true"]');

test("V433 FIX3: a clicked folder header keeps ↑↓, opens once with Enter and closes with ←", async ({ page }) => {
  test.setTimeout(120_000);
  await openDeck(page);

  // A mouse click on the header both opens it and chooses it (the header keeps the DOM focus).
  await folderRow(page, "制作中の曲 A").click();
  await expect(folderRow(page, "制作中の曲 A")).toHaveAttribute("aria-expanded", "true");
  await expect(chosenFolder(page)).toContainText("制作中の曲 A");
  expect(await page.evaluate(() => document.activeElement?.className ?? "")).toContain("lv-folder-row");

  // ↓ from the focused header reaches the row under it and keeps walking; ↑ comes back to the header.
  // 新しい順 draws A's rows newest first: 夜のスケッチ, サビ前のメロディ, Aメロのループ.
  await page.keyboard.press("ArrowDown");
  await expect(chosenRow(page)).toContainText("夜のスケッチ");
  await page.keyboard.press("ArrowDown");
  await expect(chosenRow(page)).toContainText("サビ前のメロディ");
  await page.keyboard.press("ArrowUp");
  await expect(chosenRow(page)).toContainText("夜のスケッチ");
  await page.keyboard.press("ArrowUp");
  await expect(chosenFolder(page)).toContainText("制作中の曲 A");

  // Enter closes it once: the header's own handler and the list handler do not both fire (that would reopen it).
  await page.keyboard.press("Enter");
  await expect(folderRow(page, "制作中の曲 A")).toHaveAttribute("aria-expanded", "false");
  await page.waitForTimeout(300);
  await expect(folderRow(page, "制作中の曲 A")).toHaveAttribute("aria-expanded", "false");

  // → opens it once, ← closes it once, all with the focus still on the header.
  await page.keyboard.press("ArrowRight");
  await expect(folderRow(page, "制作中の曲 A")).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("ArrowLeft");
  await expect(folderRow(page, "制作中の曲 A")).toHaveAttribute("aria-expanded", "false");

  // Space from the focused header opens it once too.
  await page.keyboard.press(" ");
  await expect(folderRow(page, "制作中の曲 A")).toHaveAttribute("aria-expanded", "true");
  await page.waitForTimeout(300);
  await expect(folderRow(page, "制作中の曲 A")).toHaveAttribute("aria-expanded", "true");
});

test("V433 FIX3: a header that holds the focus after the cursor moved on does not answer Enter for another row", async ({ page }) => {
  test.setTimeout(120_000);
  await openDeck(page);
  await folderRow(page, "制作中の曲 A").click();
  await expect(folderRow(page, "制作中の曲 A")).toHaveAttribute("aria-expanded", "true");

  // Walk down one row from A's header: the focus stays on the header, the chosen row is 夜のスケッチ.
  await page.keyboard.press("ArrowDown");
  await expect(chosenRow(page)).toContainText("夜のスケッチ");
  expect(await page.evaluate(() => document.activeElement?.className ?? "")).toContain("lv-folder-row");

  // Enter opens the *chosen* row's progression, not A's folder (the focused header is not the chosen one).
  await page.keyboard.press("Enter");
  await expect(page.locator("[data-progression-card-stage]")).toBeVisible();
});
