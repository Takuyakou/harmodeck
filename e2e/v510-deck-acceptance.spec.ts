import { expect, test, type Locator, type Page } from "@playwright/test";
import { settlePaint } from "./helpers/settle";

/**
 * v5.1 progression menus, D01–D10: the Deck's existing operations recorded before the list's new look, and run again
 * after it. The `deck-d` fixture stores U1, B1, A2, A1 and sorts them (新しい順) A1, B1, U1, A2, while the screen
 * draws フォルダA (open: A1, A2), フォルダB (closed: B1), 未分類 (U1) — so the stored order, the sort order and the
 * screen order all differ.
 */

const FOLDER_A = "10400000-0000-4000-8000-0000000000da";
const OPEN_KEY = "loop-vault:vault-folders-open:v1";

async function openDeck(page: Page, variant = "deck-d", width = 1440, height = 900) {
  await page.setViewportSize({ width, height });
  // フォルダA starts open the first time only; a reload keeps whatever the person left.
  await page.addInitScript(([key, id]) => { if (localStorage.getItem(key!) === null) localStorage.setItem(key!, JSON.stringify([id])); }, [OPEN_KEY, FOLDER_A]);
  // C copies through the clipboard; record each write instead of touching the real clipboard.
  await page.addInitScript(() => {
    (window as unknown as { __copied: string[] }).__copied = [];
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (text: string) => { (window as unknown as { __copied: string[] }).__copied.push(text); } } });
  });
  await page.goto(`/?p104=${variant}`);
  await page.locator('[data-nav="vault"]').click();
  await expect(page.locator(".lv-folder-row").first()).toBeVisible();
  await settlePaint(page);
}

const folderRow = (page: Page, name: string) => page.locator(".lv-folder-row").filter({ hasText: name });
const vaultRow = (page: Page, name: string) => page.locator(".lv-vault-row").filter({ hasText: name });
const chosenRow = (page: Page) => page.locator('.lv-vault-row[data-selected="true"]');
const chosenFolder = (page: Page) => page.locator('.lv-folder-row[data-selected="true"]');
const chosenAny = (page: Page) => page.locator('.lv-vault-row[data-selected="true"], .lv-folder-row[data-selected="true"]');
const playingRows = (page: Page) => page.locator('.lv-vault-row[data-playing="true"]');
const copied = (page: Page) => page.evaluate(() => (window as unknown as { __copied: string[] }).__copied.length);

async function choose(page: Page, name: string) {
  const row = vaultRow(page, name);
  if (await row.getAttribute("data-selected") !== "true") await row.locator(".lv-vault-progression").click();
  await expect(row).toHaveAttribute("data-selected", "true");
  await page.locator("#main-content").focus();
}

async function expectChosen(page: Page, kind: "row" | "folder", name: string) {
  await expect(chosenAny(page)).toHaveCount(1);
  await expect(kind === "row" ? chosenRow(page) : chosenFolder(page)).toContainText(name);
}

async function press(page: Page, keys: string[]) {
  for (const key of keys) await page.keyboard.press(key);
}

async function dragTo(page: Page, from: Locator, to: Locator, cancel = false) {
  const start = (await from.boundingBox())!;
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(start.x + start.width / 2 + 12, start.y + start.height / 2 + 12, { steps: 4 });
  const end = (await to.boundingBox())!;
  await page.mouse.move(end.x + end.width / 2, end.y + end.height / 2, { steps: 8 });
  if (cancel) await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(page.locator(".lv-midi-drag-ghost")).toHaveCount(0);
}

test("D01: ↑↓ walk the screen order, stop at the ends and skip the closed B's B1", async ({ page }) => {
  await openDeck(page);
  await expect(folderRow(page, "フォルダA")).toHaveAttribute("aria-expanded", "true");
  await expect(folderRow(page, "フォルダB")).toHaveAttribute("aria-expanded", "false");
  await choose(page, "進行A1");
  const down: [("row" | "folder"), string][] = [["row", "進行A2"], ["folder", "フォルダB"], ["row", "進行U1"], ["row", "進行U1"]];
  for (const [kind, name] of down) { await page.keyboard.press("ArrowDown"); await expectChosen(page, kind, name); }
  const up: [("row" | "folder"), string][] = [["folder", "フォルダB"], ["row", "進行A2"], ["row", "進行A1"]];
  for (const [kind, name] of up) { await page.keyboard.press("ArrowUp"); await expectChosen(page, kind, name); }
  await expect(vaultRow(page, "進行B1")).toBeHidden();
});

test("D02: on B's header → → ↓ ← ← Space open, keep, B1, header, close, open — and nothing sounds", async ({ page }) => {
  await openDeck(page);
  await choose(page, "進行A2");
  await page.keyboard.press("ArrowDown");
  await expectChosen(page, "folder", "フォルダB");
  const b = folderRow(page, "フォルダB");
  await page.keyboard.press("ArrowRight");
  await expect(b).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("ArrowRight");
  await expect(b).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("ArrowDown");
  await expectChosen(page, "row", "進行B1");
  await page.keyboard.press("ArrowLeft");
  await expectChosen(page, "folder", "フォルダB");
  await expect(b).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("ArrowLeft");
  await expect(b).toHaveAttribute("aria-expanded", "false");
  await page.keyboard.press(" ");
  await expect(b).toHaveAttribute("aria-expanded", "true");
  await page.waitForTimeout(300);
  await expect(b).toHaveAttribute("aria-expanded", "true");
  await expectChosen(page, "folder", "フォルダB");
  await expect(playingRows(page)).toHaveCount(0);
});

test("D03: closing A from its count with A2 chosen chooses only A's header; one Enter opens it once", async ({ page }) => {
  await openDeck(page);
  await choose(page, "進行A2");
  const a = folderRow(page, "フォルダA");
  // The count sits inside the header's own hit area (the hover and focus run to it).
  const count = a.locator(".lv-folder-count");
  await expect(count).toHaveCount(1);
  await count.click();
  await expect(a).toHaveAttribute("aria-expanded", "false");
  await expectChosen(page, "folder", "フォルダA");
  await expect(chosenRow(page)).toHaveCount(0);
  await page.keyboard.press("Enter");
  await expect(a).toHaveAttribute("aria-expanded", "true");
  await page.waitForTimeout(300);
  await expect(a).toHaveAttribute("aria-expanded", "true");
  await expectChosen(page, "folder", "フォルダA");
});

test("D04: a clicked header keeps the focus but only the current choice answers Enter", async ({ page }) => {
  await openDeck(page);
  const a = folderRow(page, "フォルダA");
  const b = folderRow(page, "フォルダB");
  await a.click();
  await expect(a).toHaveAttribute("aria-expanded", "false");
  await expectChosen(page, "folder", "フォルダA");
  await page.keyboard.press("ArrowDown");
  await expectChosen(page, "folder", "フォルダB");
  expect(await page.evaluate(() => document.activeElement?.textContent ?? "")).toContain("フォルダA");
  await page.keyboard.press("Enter");
  await expect(b).toHaveAttribute("aria-expanded", "true");
  await page.waitForTimeout(300);
  await expect(a).toHaveAttribute("aria-expanded", "false");
  await expect(b).toHaveAttribute("aria-expanded", "true");
});

test("D05: Shift+F10 opens the chosen header's menu, Esc returns; a row's own button, search and rename keep their keys", async ({ page }) => {
  await openDeck(page);
  const a = folderRow(page, "フォルダA");
  await choose(page, "進行A1");
  await page.keyboard.press("ArrowLeft");
  await expectChosen(page, "folder", "フォルダA");
  await page.keyboard.press("Shift+F10");
  const menu = page.getByTestId("vault-context-menu");
  await expect(menu).toBeVisible();
  const anchor = page.locator('.lv-folder-header[data-drop-folder="10400000-0000-4000-8000-0000000000da"] [data-testid="vault-folder-menu"]');
  const menuBox = (await menu.boundingBox())!;
  const anchorBox = (await anchor.boundingBox())!;
  expect(Math.abs(menuBox.y - anchorBox.y)).toBeLessThan(80);
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(anchor).toBeFocused();
  await expect(a).toHaveAttribute("aria-expanded", "true");

  // The favourite button inside a row takes Space for itself: no playback, no folder change, no editor.
  const fav = vaultRow(page, "進行A2").locator(".lv-vault-fav");
  const before = await fav.getAttribute("aria-pressed");
  await fav.focus();
  await page.keyboard.press(" ");
  await expect(fav).not.toHaveAttribute("aria-pressed", before ?? "false");
  await page.waitForTimeout(250);
  await expect(playingRows(page)).toHaveCount(0);
  await expect(page.locator("[data-progression-card-stage]")).toHaveCount(0);
  await expect(a).toHaveAttribute("aria-expanded", "true");

  // Typing in the search box is text, never C / S / Space for the list.
  const copiesBefore = await copied(page);
  const search = page.locator("#vault-search");
  await search.click();
  await page.keyboard.type("c s ");
  await expect(search).toHaveValue("c s ");
  await page.keyboard.press("Escape");
  await expect(search).toHaveValue("");
  await expect(search).not.toBeFocused();
  expect(await copied(page)).toBe(copiesBefore);
  await expect(playingRows(page)).toHaveCount(0);

  // Renaming a folder: Space and letters go to the field; the folder neither opens nor closes.
  await page.locator('.lv-folder-header[data-drop-folder="10400000-0000-4000-8000-0000000000da"] [data-testid="vault-folder-menu"]').click();
  await page.getByTestId("vault-context-menu").getByRole("menuitem", { name: "名前を変更" }).click();
  const rename = page.locator(".lv-folder-rename");
  await expect(rename).toBeFocused();
  await page.keyboard.type(" cs");
  await page.keyboard.press("Escape");
  await expect(rename).toHaveCount(0);
  await expect(a).toHaveAttribute("aria-expanded", "true");
  await expect(a).toContainText("フォルダA");
  expect(await copied(page)).toBe(copiesBefore);
  await expect(playingRows(page)).toHaveCount(0);
});

test("D06: a search shows B1 for a while only; the saved open/closed state survives leaving and reloading", async ({ page }) => {
  await openDeck(page);
  const b = folderRow(page, "フォルダB");
  await expect(b).toHaveAttribute("aria-expanded", "false");
  await page.locator("#vault-search").fill("B1");
  await expect(vaultRow(page, "進行B1")).toBeVisible();
  await expect(vaultRow(page, "進行A1")).toHaveCount(0);
  await page.locator("#vault-search").fill("");
  await expect(vaultRow(page, "進行B1")).toBeHidden();
  await expect(b).toHaveAttribute("aria-expanded", "false");
  await expect(folderRow(page, "フォルダA")).toHaveAttribute("aria-expanded", "true");
  await page.locator('[data-nav="home"]').click();
  await page.locator('[data-nav="vault"]').click();
  await expect(folderRow(page, "フォルダB")).toHaveAttribute("aria-expanded", "false");
  await expect(folderRow(page, "フォルダA")).toHaveAttribute("aria-expanded", "true");
  await expect(vaultRow(page, "進行B1")).toBeHidden();
  await page.reload();
  await page.locator('[data-nav="vault"]').click();
  await expect(folderRow(page, "フォルダB")).toHaveAttribute("aria-expanded", "false");
  await expect(folderRow(page, "フォルダA")).toHaveAttribute("aria-expanded", "true");
  await expect(vaultRow(page, "進行A1")).toBeVisible();
});

test("D07: Alt+↓ moves only in 自分で並べた順 without a filter; C and S, not their modified keys", async ({ page }) => {
  await openDeck(page);
  const names = page.locator('.lv-vault-folder-child[data-drop-folder="10400000-0000-4000-8000-0000000000da"] .lv-vault-progression-primary');
  await expect(names).toHaveText(["進行A1", "進行A2"]);
  // 新しい順: Alt+↓ is the plain neighbour choice.
  await choose(page, "進行A1");
  await page.keyboard.press("Alt+ArrowDown");
  await expectChosen(page, "row", "進行A2");
  await expect(names).toHaveText(["進行A1", "進行A2"]);
  // 自分で並べた順: Alt+↓ moves A1 under A2 and A1 stays chosen.
  await page.locator("#vault-sort").selectOption("manual");
  const manual = await names.allTextContents();
  await choose(page, manual[0]!);
  await page.keyboard.press("Alt+ArrowDown");
  await expect(names).toHaveText([manual[1]!, manual[0]!]);
  await expectChosen(page, "row", manual[0]!);
  // Filtered (a search): nothing moves.
  await page.locator("#vault-search").fill("進行");
  await choose(page, manual[0]!);
  await page.keyboard.press("Alt+ArrowUp");
  await page.waitForTimeout(200);
  await expect(names).toHaveText([manual[1]!, manual[0]!]);
  await page.locator("#vault-search").fill("");
  await choose(page, "進行U1");

  // C copies once; Ctrl+C / Alt+C do not. S toggles the favourite; Alt+S does not.
  const fav = vaultRow(page, "進行U1").locator(".lv-vault-fav");
  const pinned = await fav.getAttribute("aria-pressed");
  const before = await copied(page);
  await page.keyboard.press("Control+c");
  await page.keyboard.press("Alt+c");
  await page.waitForTimeout(200);
  expect(await copied(page)).toBe(before);
  await page.keyboard.press("c");
  await expect.poll(() => copied(page)).toBe(before + 1);
  await page.keyboard.press("Alt+s");
  await page.waitForTimeout(200);
  await expect(fav).toHaveAttribute("aria-pressed", pinned ?? "false");
  await page.keyboard.press("s");
  await expect(fav).not.toHaveAttribute("aria-pressed", pinned ?? "false");
});

test("D08: only B's header takes A1 into B; 未分類 takes it back; a cancelled drag changes nothing", async ({ page }) => {
  await openDeck(page);
  const b = folderRow(page, "フォルダB");
  await b.click();
  await expect(b).toHaveAttribute("aria-expanded", "true");
  const countOf = (name: string) => folderRow(page, name).locator(".lv-folder-count");
  await expect(countOf("フォルダA")).toHaveText("2");
  await expect(countOf("フォルダB")).toHaveText("1");
  const grip = () => vaultRow(page, "進行A1").locator(".lv-vault-drag");
  // B's child row (its open body) is not a target.
  await dragTo(page, grip(), vaultRow(page, "進行B1"));
  await expect(countOf("フォルダA")).toHaveText("2");
  await expect(countOf("フォルダB")).toHaveText("1");
  // Esc during the drag over B's header: nothing changes.
  await dragTo(page, grip(), b, true);
  await expect(countOf("フォルダA")).toHaveText("2");
  await expect(countOf("フォルダB")).toHaveText("1");
  // B's header does.
  await dragTo(page, grip(), b.locator(".lv-folder-count"));
  await expect(countOf("フォルダA")).toHaveText("1");
  await expect(countOf("フォルダB")).toHaveText("2");
  await expect(vaultRow(page, "進行A1")).toHaveAttribute("data-folder", "10400000-0000-4000-8000-0000000000db");
  // Back to 未分類 through its heading.
  await dragTo(page, grip(), page.locator(".lv-unclassified-head"));
  await expect(countOf("フォルダB")).toHaveText("1");
  await expect(page.locator(".lv-unclassified-count")).toHaveText("2");
  await expect(vaultRow(page, "進行A1")).not.toHaveAttribute("data-folder", /.+/);
});

test("D09: an empty folder, an empty search, the last row, rapid toggles and a held key keep one visible choice", async ({ page }) => {
  await openDeck(page, "deck-d-empty");
  const c = folderRow(page, "フォルダC");
  await c.click();
  await expect(c).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator(".lv-folder-empty")).toBeVisible();
  await expectChosen(page, "folder", "フォルダC");
  await page.keyboard.press("ArrowDown");
  await expectChosen(page, "row", "進行U1");
  await page.keyboard.press("ArrowUp");
  await expectChosen(page, "folder", "フォルダC");
  // Rapid toggles end where the count of presses says, with aria-expanded in step.
  const b = folderRow(page, "フォルダB");
  for (let i = 0; i < 5; i += 1) await b.click({ delay: 0 });
  await expect(b).toHaveAttribute("aria-expanded", "true");
  await page.waitForTimeout(400);
  await expect(b).toHaveAttribute("aria-expanded", "true");
  await expect(vaultRow(page, "進行B1")).toBeVisible();
  // A held ↓ stops on the last row and never shows two choices.
  for (let i = 0; i < 12; i += 1) await page.keyboard.press("ArrowDown", { delay: 0 });
  await expectChosen(page, "row", "進行U1");
  await expect(chosenAny(page)).toBeInViewport();
  // No match: an empty list; clearing gives one choice back.
  await page.locator("#vault-search").fill("該当しない語");
  await expect(page.locator(".lv-vault-row")).toHaveCount(0);
  await page.locator("#vault-search").fill("");
  await expect(page.locator(".lv-vault-row").first()).toBeVisible();
  await expect(chosenAny(page)).toHaveCount(1);
  await expect(playingRows(page)).toHaveCount(0);
});

test("D09: the virtual list (over 50 items) keeps one choice in view through quick presses, with no sound", async ({ page }) => {
  test.setTimeout(120_000);
  await openDeck(page, "many");
  await folderRow(page, "まとめ 1").click();
  await expect(page.locator('[data-virtualized="true"]')).toHaveCount(1);
  await page.keyboard.press("ArrowDown");
  for (let i = 0; i < 60; i += 1) await page.keyboard.press("ArrowDown", { delay: 0 });
  await expect(chosenAny(page)).toHaveCount(1);
  await expect(chosenAny(page)).toBeInViewport();
  for (let i = 0; i < 25; i += 1) await page.keyboard.press("ArrowUp", { delay: 0 });
  await expect(chosenAny(page)).toHaveCount(1);
  await expect(chosenAny(page)).toBeInViewport();
  await expect(playingRows(page)).toHaveCount(0);
});

test("D10: 選ぶと鳴らす sounds only on a new progression choice and leaves nothing playing behind", async ({ page }) => {
  await openDeck(page);
  await choose(page, "進行A1");
  const auto = page.locator(".lv-vault-auto");
  await auto.click();
  await expect(auto).toHaveAttribute("aria-pressed", "true");
  await page.waitForTimeout(300);
  await expect(playingRows(page)).toHaveCount(0);
  await page.locator("#main-content").focus();
  await page.keyboard.press("ArrowDown");
  await expectChosen(page, "row", "進行A2");
  await expect(vaultRow(page, "進行A2")).toHaveAttribute("data-playing", "true");
  await expect(playingRows(page)).toHaveCount(1);
  // Stop it, then move onto a header and toggle it: the previous progression is not sounded again.
  await vaultRow(page, "進行A2").locator(".lv-vault-play-button").click();
  await expect(playingRows(page)).toHaveCount(0);
  await page.locator("#main-content").focus();
  await page.keyboard.press("ArrowDown");
  await expectChosen(page, "folder", "フォルダB");
  await press(page, ["ArrowRight", "ArrowLeft"]);
  await page.waitForTimeout(300);
  await expect(playingRows(page)).toHaveCount(0);
  // A new progression sounds, then leaving the Deck leaves nothing playing.
  await page.keyboard.press("ArrowDown");
  await expectChosen(page, "row", "進行U1");
  await expect(vaultRow(page, "進行U1")).toHaveAttribute("data-playing", "true");
  await page.locator('[data-nav="home"]').click();
  await page.locator('[data-nav="vault"]').click();
  await expect(page.locator(".lv-vault-row").first()).toBeVisible();
  await page.waitForTimeout(300);
  await expect(playingRows(page)).toHaveCount(0);
});
