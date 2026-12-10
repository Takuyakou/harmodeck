import { expect, test, type Page } from "@playwright/test";
import { settlePaint } from "./helpers/settle";

/**
 * V432-2 U17: with a folder open, ↑↓ in the Deck walk the progression rows on screen, top to bottom.
 * Folder headings, the 未分類 heading and rows inside a closed folder are never chosen; the ends stop.
 */

async function openDeck(page: Page, variant: string) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/?p104=${variant}`);
  await page.locator('[data-nav="vault"]').click();
  await expect(page.locator(".lv-folder-row").first()).toBeVisible();
  await settlePaint(page);
}
const folderRow = (page: Page, name: string) => page.locator(".lv-folder-row").filter({ hasText: name });
const vaultRow = (page: Page, name: string) => page.locator(".lv-vault-row").filter({ hasText: name });
const chosenName = (page: Page) => page.locator('.lv-vault-row[data-selected="true"] .lv-vault-progression-primary');
async function choose(page: Page, name: string) {
  const row = vaultRow(page, name);
  if (await row.getAttribute("data-selected") !== "true") await row.locator(".lv-vault-progression").click();
  await expect(row).toHaveAttribute("data-selected", "true");
  await page.locator("#main-content").focus();
}

test("U17: ↑↓ follow the screen (open A, closed B, 未分類) and stop at both ends; closing A moves the choice to 未分類's top", async ({ page }) => {
  test.setTimeout(120_000);
  await openDeck(page, "vault");
  // 古い順 mixes the folders in `visible` (未分類, B, A), unlike the screen (A, B, 未分類).
  await page.locator("#vault-sort").selectOption("oldest");
  await folderRow(page, "制作中の曲 A").click();
  await expect(folderRow(page, "制作中の曲 A")).toHaveAttribute("aria-expanded", "true");
  await expect(folderRow(page, "練習用 B")).toHaveAttribute("aria-expanded", "false");
  const screen = ["Aメロのループ", "サビ前のメロディ", "夜のスケッチ", "朝のスケッチ", "コード迷子"];
  await expect(page.locator(".lv-vault-row .lv-vault-progression-primary")).toHaveText(screen);

  const seen: string[] = [];
  await choose(page, screen[0]!);
  for (const name of screen.slice(1)) {
    await page.keyboard.press("ArrowDown");
    await expect(chosenName(page)).toHaveText(name);
    seen.push(name);
  }
  await page.keyboard.press("ArrowDown");
  await expect(chosenName(page)).toHaveText(screen.at(-1)!);
  for (const name of [...screen].reverse().slice(1)) {
    await page.keyboard.press("ArrowUp");
    await expect(chosenName(page)).toHaveText(name);
    seen.push(name);
  }
  await page.keyboard.press("ArrowUp");
  await expect(chosenName(page)).toHaveText(screen[0]!);
  expect(seen).not.toContain("転調の練習");
  expect(seen).not.toContain("ラスト 2 小節");

  // The chosen row inside A leaves the screen when A closes: the next shown row below (未分類's top) takes it.
  await page.keyboard.press("ArrowDown");
  await expect(chosenName(page)).toHaveText("サビ前のメロディ");
  await folderRow(page, "制作中の曲 A").click();
  await expect(folderRow(page, "制作中の曲 A")).toHaveAttribute("aria-expanded", "false");
  // The drawer keeps A's rows drawn while it closes; read the choice once they are gone.
  await expect(vaultRow(page, "サビ前のメロディ")).toHaveCount(0);
  await expect(chosenName(page)).toHaveText("朝のスケッチ");
  await expect(page.getByTestId("vault-preview").locator(".lv-vault-preview-title")).toHaveText("朝のスケッチ");
});

test("U17: the virtual list (over 50 items) walks the open folders' rows in screen order and keeps the chosen row in view", async ({ page }) => {
  test.setTimeout(180_000);
  await openDeck(page, "many");
  // まとめ 1 and まとめ 3 open, まとめ 2 and まとめ 4 closed: 新しい順 mixes all four in `visible`.
  // まとめ 3 first: once a folder opens the list is virtual, and まとめ 1 at the top is still drawn.
  await folderRow(page, "まとめ 3").click();
  await expect(folderRow(page, "まとめ 3")).toHaveAttribute("aria-expanded", "true");
  await folderRow(page, "まとめ 1").click();
  await expect(folderRow(page, "まとめ 1")).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator('[data-virtualized="true"]')).toHaveCount(1);
  const first = page.locator('[data-virtualized="true"] .lv-vault-row').first();
  await choose(page, (await first.locator(".lv-vault-progression-primary").textContent())!.trim());

  /** The row drawn just below (+1) or above (-1) the chosen one, read from the screen. */
  const neighbour = (step: 1 | -1) => page.evaluate((direction) => {
    const rows = [...document.querySelectorAll<HTMLElement>('[data-virtualized="true"] .lv-vault-row')]
      .sort((left, right) => left.getBoundingClientRect().top - right.getBoundingClientRect().top);
    const at = rows.findIndex((row) => row.dataset.selected === "true");
    return rows[at + direction]?.querySelector(".lv-vault-progression-primary")?.textContent?.trim();
  }, step);

  // 55 steps down cross from まとめ 1 (50 rows) over the closed まとめ 2 into まとめ 3; then 10 back up.
  for (const [step, count] of [[1, 55], [-1, 10]] as const) {
    for (let index = 0; index < count; index += 1) {
      const expected = await neighbour(step);
      expect(expected, `a shown row ${step > 0 ? "below" : "above"} at step ${index}`).toBeTruthy();
      await page.keyboard.press(step > 0 ? "ArrowDown" : "ArrowUp");
      await expect(chosenName(page)).toHaveText(expected!);
      await expect(page.locator('.lv-vault-row[data-selected="true"]')).toBeInViewport();
    }
  }
});
