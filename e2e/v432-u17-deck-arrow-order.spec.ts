import { expect, test, type Page } from "@playwright/test";
import { settlePaint } from "./helpers/settle";

/**
 * V432-2 U17 / V433 U26: ↑↓ in the Deck walk the rows on screen, top to bottom — the folder headers too.
 * Enter / Space open a folder, → opens it, ← closes it and moves from a progression to its folder, and
 * Shift+F10 opens a folder's right-click window. The 未分類 heading and rows in a closed folder are skipped;
 * C, S, Space and Alt+↑↓ do nothing on a header.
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
const chosenRow = (page: Page) => page.locator('.lv-vault-row[data-selected="true"]');
const chosenFolder = (page: Page) => page.locator('.lv-folder-row[data-selected="true"]');
const chosenName = (page: Page) => chosenRow(page).locator(".lv-vault-progression-primary");
const chosenLabel = (page: Page) => page.locator('.lv-vault-row[data-selected="true"] .lv-vault-progression-primary, .lv-folder-row[data-selected="true"] .lv-folder-label');
async function choose(page: Page, name: string) {
  const row = vaultRow(page, name);
  if (await row.getAttribute("data-selected") !== "true") await row.locator(".lv-vault-progression").click();
  await expect(row).toHaveAttribute("data-selected", "true");
  await page.locator("#main-content").focus();
}

test("U26: ↑↓ stop on the folder headers, Enter / → / ← open and close them, and closing A with a row inside chosen chooses A's header", async ({ page }) => {
  test.setTimeout(120_000);
  await openDeck(page, "vault");
  // 古い順 mixes the folders in `visible` (未分類, B, A), unlike the screen (A, B, 未分類).
  await page.locator("#vault-sort").selectOption("oldest");
  await folderRow(page, "制作中の曲 A").click();
  await expect(folderRow(page, "制作中の曲 A")).toHaveAttribute("aria-expanded", "true");
  await expect(folderRow(page, "練習用 B")).toHaveAttribute("aria-expanded", "false");
  const screen = ["Aメロのループ", "サビ前のメロディ", "夜のスケッチ", "朝のスケッチ", "コード迷子"];
  await expect(page.locator(".lv-vault-row .lv-vault-progression-primary")).toHaveText(screen);

  await choose(page, screen[0]!);
  // The rows of A, then the closed 練習用 B's header (the 未分類 heading is skipped), then 未分類's rows.
  const down = [
    ["サビ前のメロディ", "row"], ["夜のスケッチ", "row"], ["練習用 B", "folder"],
    ["朝のスケッチ", "row"], ["コード迷子", "row"],
  ] as const;
  for (const [name, kind] of down) {
    await page.keyboard.press("ArrowDown");
    await expect(kind === "folder" ? chosenFolder(page) : chosenRow(page)).toContainText(name);
    if (kind === "folder") expect(await chosenRow(page).count()).toBe(0);
  }
  await page.keyboard.press("ArrowDown");
  await expect(chosenName(page)).toHaveText("コード迷子");
  await page.keyboard.press("ArrowUp");
  await expect(chosenName(page)).toHaveText("朝のスケッチ");
  await page.keyboard.press("ArrowUp");
  await expect(chosenFolder(page)).toContainText("練習用 B");
  await page.keyboard.press("ArrowUp");
  await expect(chosenName(page)).toHaveText("夜のスケッチ");
  for (const name of ["サビ前のメロディ", "Aメロのループ"] as const) {
    await page.keyboard.press("ArrowUp");
    await expect(chosenName(page)).toHaveText(name);
  }

  // → opens the closed B from its header; Enter closes it again.
  for (let step = 0; step < 3; step += 1) await page.keyboard.press("ArrowDown");
  await expect(chosenFolder(page)).toContainText("練習用 B");
  await page.keyboard.press("ArrowRight");
  await expect(folderRow(page, "練習用 B")).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("ArrowDown");
  // B's rows under 古い順: the one this folder shows first.
  await expect(chosenName(page)).toHaveText("ラスト 2 小節");
  await page.keyboard.press("ArrowLeft");
  await expect(chosenFolder(page)).toContainText("練習用 B");
  await page.keyboard.press("Enter");
  await expect(folderRow(page, "練習用 B")).toHaveAttribute("aria-expanded", "false");

  // Closing A while one of its rows is chosen leaves A's header chosen (U17 took the row below).
  await choose(page, "夜のスケッチ");
  await folderRow(page, "制作中の曲 A").click();
  await expect(folderRow(page, "制作中の曲 A")).toHaveAttribute("aria-expanded", "false");
  await expect(vaultRow(page, "夜のスケッチ")).toHaveCount(0);
  await expect(chosenFolder(page)).toContainText("制作中の曲 A");
  await expect(chosenRow(page)).toHaveCount(0);
  // Space opens it again, and the header stays chosen.
  await page.keyboard.press(" ");
  await expect(folderRow(page, "制作中の曲 A")).toHaveAttribute("aria-expanded", "true");
  await expect(chosenFolder(page)).toContainText("制作中の曲 A");
});

test("U17: the virtual list (over 50 items) walks the open folders' rows and headers in screen order and keeps the chosen one in view", async ({ page }) => {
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

  /** The row or folder header drawn just below (+1) or above (-1) the chosen one, read from the screen. */
  const neighbour = (step: 1 | -1) => page.evaluate((direction) => {
    const nodes = [...document.querySelectorAll<HTMLElement>('[data-virtualized="true"] .lv-vault-row, [data-virtualized="true"] .lv-folder-row')]
      .sort((left, right) => left.getBoundingClientRect().top - right.getBoundingClientRect().top);
    const at = nodes.findIndex((node) => node.dataset.selected === "true");
    const next = nodes[at + direction];
    return next?.querySelector(".lv-vault-progression-primary, .lv-folder-label")?.textContent?.trim();
  }, step);

  // 55 steps down cross from まとめ 1 (50 rows) over the closed まとめ 2 into まとめ 3; then 10 back up.
  for (const [step, count] of [[1, 55], [-1, 10]] as const) {
    for (let index = 0; index < count; index += 1) {
      const expected = await neighbour(step);
      expect(expected, `a shown row ${step > 0 ? "below" : "above"} at step ${index}`).toBeTruthy();
      await page.keyboard.press(step > 0 ? "ArrowDown" : "ArrowUp");
      await expect(chosenLabel(page)).toHaveText(expected!);
      await expect(page.locator('.lv-vault-row[data-selected="true"], .lv-folder-row[data-selected="true"]')).toBeInViewport();
    }
  }
});
