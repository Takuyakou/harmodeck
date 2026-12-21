import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { assertNoHorizontalOverflow, openApp, openVault, chooseTextSetting } from "./helpers/app";
import { backToVault } from "./helpers/practice";

// V432-R H (V431s E-2): the tests of this file run side by side; alone with --workers=6, three runs in a row were green.
test.describe.configure({ mode: "parallel" });


/** P23-10: the Vault list rebuilt (V1–V12, C1–C5). */

async function settle(page: Page) {
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await expect(page.locator("[data-sidebar-animating]")).toHaveCount(0);
  await page.evaluate(() => Promise.all((document.getElementById("main-content")?.getAnimations() ?? [])
    .map((animation) => animation.finished.catch(() => undefined))));
}

async function saveText(page: Page, name: string, text: string, key?: string) {
  await page.locator('[data-nav="capture"]').click();
  await page.getByTestId("capture-input-mode").getByRole("button", { name: /テキスト/ }).click();
  const capture = page.getByTestId("text-progression-capture");
  await capture.getByTestId("text-progression-input").fill(text);
  if (key) await chooseTextSetting(capture, "text-progression-key", key);
  await capture.getByTestId("text-progression-name").fill(name);
  await capture.getByTestId("text-progression-save").click();
  // V410-01: a text save lands in the Vault with the new progression chosen.
  await expect(page.locator("#main-content")).toHaveAttribute("aria-label", "Deck"); // V432-2 U16: the screen word is Deck now (was Vault)
  await expect(page.getByTestId("vault-preview")).toBeVisible();
}

async function closeToasts(page: Page) {
  for (let index = 0; index < 12; index += 1) {
    const closes = page.locator(".lv-toast-close");
    if (await closes.count() === 0) return;
    await closes.first().click();
  }
}

/** Saved newest last: 夜 (F) … 2-5-1 C; one keyless. */
async function vaultWithFive(page: Page) {
  await openApp(page);
  // V420-REL 1-6: the graded fit now reads `| C9 | B7 | Em7 | A13 |` as E minor, so the keyless fixture is a
  // chromatic sequence the fit refuses (not-unique); the band still has to leave it out.
  await saveText(page, "キーなしの進行", "| C | F# | Bb | E |");
  await saveText(page, "F の 2-5-1", "| Gm7 | C7 | Fmaj7 |", "F major");
  await saveText(page, "C の 2-5-1", "| Dm7 | G7 | Cmaj7 |", "C major");
  await saveText(page, "C の循環", "| Cmaj7 | Am7 | Dm7 | G7 |", "C major");
  await saveText(page, "C の王道", "| Fmaj7 | G7 | Em7 | Am7 |", "C major");
  await openVault(page);
  await closeToasts(page);
  await settle(page);
}

const rows = (page: Page) => page.locator(".lv-vault-row");
const rowNames = (page: Page) => page.locator(".lv-vault-row .lv-vault-progression-primary").allTextContents();
const preview = (page: Page) => page.getByTestId("vault-preview");

test("Deck filter glides in, reverses on reopen and respects reduced motion", async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await openApp(page);
  await saveText(page, "循環", "| Cmaj7 | Am7 | Dm7 | G7 |", "C major");
  await openVault(page);
  await closeToasts(page);
  const button = page.getByTestId("vault-filter-open");
  const panel = page.locator(".lv-pm-filter-panel");
  for (const [width, height] of [[1440, 900], [768, 640]]) {
    await page.setViewportSize({ width, height });
    await button.click();
    await expect(panel).toHaveAttribute("data-presence", "shown");
    await expect(panel).toHaveCSS("opacity", "1");
    await page.screenshot({ path: info.outputPath(`deck-${width}.png`), animations: "disabled" });
    await expect(panel).toBeInViewport({ ratio: 1 });
    expect(await panel.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await expect(panel).toHaveCSS("transition-property", /transform/);
    const widths = await panel.locator("[data-key-cell]").evaluateAll(keys => keys.map(key => key.clientWidth));
    expect(widths).toHaveLength(24);
    expect(Math.min(...widths)).toBeGreaterThanOrEqual(32);
    expect(Math.max(...widths) - Math.min(...widths)).toBeLessThanOrEqual(1);
    const key = panel.locator('[data-key-cell="major:0"]');
    await key.click();
    const clear = panel.getByRole("button", { name: "キーを外す" });
    await expect(clear).toBeInViewport({ ratio: 1 });
    await clear.click();
    await expect(key).toHaveAttribute("aria-pressed", "false");
    await key.focus();
    await page.keyboard.press("Escape");
    await expect(button).toBeFocused();
    await button.dispatchEvent("click");
    await expect(panel).toHaveAttribute("data-presence", "shown");
    await page.mouse.click(4, 4);
    await expect(panel).toHaveCount(0);
  }
  await page.emulateMedia({ reducedMotion: "reduce" });
  await button.click();
  await expect(panel).toHaveAttribute("data-presence", "shown");
  await button.click();
  await expect(panel).toHaveCount(0);
});

/** v5.1: the key band and the facets moved from above the list into the 「絞り込み」 panel. */
async function openFilters(page: Page) {
  // During exit the panel is still painted but no longer interactive.
  const trigger = page.getByTestId("vault-filter-open");
  if ((await trigger.getAttribute("aria-expanded")) !== "true") await trigger.click();
  await expect(page.locator(".lv-pm-filter-panel")).toHaveAttribute("data-presence", "shown");
  await expect(page.getByTestId("vault-facets")).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
});

test("V1/C3: the key band counts each key, chooses one key at a time, and leaves keyless progressions out", async ({ page }) => {
  test.setTimeout(120_000);
  await vaultWithFive(page);
  await openFilters(page);
  const band = page.getByTestId("vault-key-band");
  await expect(band.locator("[data-key-cell]")).toHaveCount(24);
  const c = band.getByRole("button", { name: "C メジャー 3件" });
  const f = band.getByRole("button", { name: "F メジャー 1件" });
  await expect(c).toBeEnabled();
  await expect(band.getByRole("button", { name: "G メジャー 0件" })).toBeDisabled();
  // C3: 5 progressions, 4 with a key: the band counts 4.
  const counted = await band.locator("[data-key-cell] small").allTextContents();
  expect(counted.map(Number).reduce((sum, count) => sum + count, 0)).toBe(4);
  await c.click();
  await expect(c).toHaveAttribute("aria-pressed", "true");
  expect(new Set(await rowNames(page))).toEqual(new Set(["C の 2-5-1", "C の循環", "C の王道"]));
  await f.click();
  await expect(f).toHaveAttribute("aria-pressed", "true");
  await expect(c).toHaveAttribute("aria-pressed", "false");
  expect(await rowNames(page)).toEqual(["F の 2-5-1"]);
  await band.getByRole("button", { name: "キーを外す" }).click();
  await expect(rows(page)).toHaveCount(5);
  // V411-01 §2-3: the key name and count come from the shared chip — even on a 0-count (disabled) cell — and the
  // chip sits above the band without being clipped.
  const emptyCell = band.locator("[data-key-cell='major:1']");
  await expect(emptyCell).not.toHaveAttribute("title");
  await expect(emptyCell).toBeDisabled();
  // V420-UI-1 item 7: the key band's chip is gone — the button keeps the name and the count in its own name.
  const emptyHost = emptyCell.locator("..");
  await expect(emptyHost).not.toHaveClass(/lv-tip-host/);
  await expect(emptyHost.locator(".lv-tip")).toHaveCount(0);
  expect(await emptyCell.getAttribute("aria-label")).toMatch(/ 0件$/);
  // The chord card has no native title any more (its aria-label still names the audition).
  await expect(rows(page).first().locator(".lv-vault-chip").first()).not.toHaveAttribute("title");
  // v5.1: 取り込み元 is a section of the same panel (was a chip opening its own values).
  await openFilters(page);
  const menu = page.getByTestId("vault-facets").getByRole("region", { name: "取り込み元" });
  await expect(menu.getByRole("button", { name: /テキスト/ })).toContainText("5");
  await expect(menu.getByRole("button", { name: /^MIDI/ })).toBeDisabled();
});

test("V2/V3/R6: 74px rows select then open, use role colours only with a key, and keep row actions", async ({ page }) => {
  test.setTimeout(120_000);
  await vaultWithFive(page);
  const heights = await rows(page).evaluateAll((elements) => elements.map((element) => Math.round(element.getBoundingClientRect().height)));
  // v5.1: one fixed row height, 74px so the jacket fits (was 58px).
  expect(new Set(heights)).toEqual(new Set([74]));
  for (const row of await rows(page).all()) {
    await expect(row.locator(".lv-vault-actions button")).toHaveCount(3);
    await expect(row.locator(".lv-vault-actions").getByRole("button", { name: "開いて編集" })).toBeVisible();
    await expect(row.locator(".lv-vault-actions button[aria-pressed]")).toHaveCount(1);
    await expect(row.getByTestId("vault-row-menu")).toBeVisible();
    await expect(row.getByRole("button", { name: /コピー/ })).toHaveCount(0);
  }
  const keyed = rows(page).filter({ hasText: "C の 2-5-1" });
  expect(await keyed.locator(".lv-vault-chip").evaluateAll((chips) => chips.map((chip) => chip.getAttribute("data-fn")))).toEqual(["SD", "D", "T"]);
  const keyless = rows(page).filter({ hasText: "キーなしの進行" });
  await expect(keyless.locator(".lv-vault-chip[data-fn]")).toHaveCount(0);

  await keyed.locator(".lv-vault-progression").click();
  await expect(keyed).toHaveAttribute("data-selected", "true");
  await expect(preview(page).getByRole("heading", { name: "C の 2-5-1" })).toBeVisible();
  await keyed.locator(".lv-vault-progression").click();
  await expect(page.getByTestId("progression-title")).toBeVisible();
  await openVault(page);
  await rows(page).filter({ hasText: "C の循環" }).locator(".lv-vault-progression").click();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("progression-title")).toBeVisible();
});

test("R6: edit, favorite and overflow remain visible; dates are omitted in Deck preview", async ({ page }) => {
  test.setTimeout(120_000);
  await vaultWithFive(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  const row = rows(page).first();
  const buttons = row.locator(".lv-vault-actions button");
  await expect(buttons).toHaveCount(3);
  await expect(row.getByTestId("vault-row-menu")).toBeVisible();
  const labels = await buttons.evaluateAll((elements) => elements.map((element) => element.getAttribute("aria-label")));
  expect(labels[0]).toBe("開いて編集");
  expect(await buttons.nth(1).getAttribute("aria-pressed")).not.toBeNull();
  await expect(row.locator(".lv-vault-date")).toHaveCount(0);
  await expect(row.locator(".lv-vault-progression")).not.toHaveAttribute("title");
  await expect(page.getByTestId("vault-preview-dates")).toHaveCount(0);
  // V411-02 §2-2: neither the name nor the row's name carries a native title any more.
  expect(await preview(page).locator(".lv-vault-preview-title").getAttribute("title")).toBeNull();
  await row.locator(".lv-vault-edit").click();
  await expect(page.getByTestId("progression-title")).toBeVisible();
});

test("V5: no date headings, whichever the order (P23-59-fix-3 §1c)", async ({ page }) => {
  test.setTimeout(120_000);
  await vaultWithFive(page);
  await expect(page.getByTestId("vault-date-heading")).toHaveCount(0);
  await page.getByLabel(/並び順/).selectOption("name");
  await expect(page.getByTestId("vault-date-heading")).toHaveCount(0);
  await page.getByLabel(/並び順/).selectOption("newest");
  await expect(page.getByTestId("vault-date-heading")).toHaveCount(0);
});

test("V6: with 選ぶと鳴らす on, a new selection plays; switching on does not", async ({ page }) => {
  test.setTimeout(120_000);
  await vaultWithFive(page);
  const second = rows(page).nth(1);
  await second.locator(".lv-vault-progression").click();
  await expect(second).toHaveAttribute("data-playing", "false");
  const auto = page.getByRole("button", { name: "選ぶと鳴らす" });
  await expect(auto).toHaveAttribute("aria-pressed", "false");
  await auto.click();
  await expect(auto).toHaveAttribute("aria-pressed", "true");
  // Switching on is silent: the row already chosen does not start.
  await page.waitForTimeout(400);
  await expect(second).toHaveAttribute("data-playing", "false");
  await page.locator("#main-content").focus();
  await page.keyboard.press("ArrowDown");
  await expect(rows(page).nth(2)).toHaveAttribute("data-playing", "true");
  // Switching off keeps a new selection silent too.
  await auto.click();
  await expect(auto).toHaveAttribute("aria-pressed", "false");
  await page.locator("#main-content").focus();
  await page.keyboard.press("ArrowDown");
  await expect(rows(page).nth(3)).toHaveAttribute("data-playing", "false");
});

test("V7/V8: the contents' buttons in order after choosing a row (R19)", async ({ page }) => {
  test.setTimeout(120_000);
  await vaultWithFive(page);
  await rows(page).filter({ hasText: "C の 2-5-1" }).locator(".lv-vault-progression").click();
  const labels = await preview(page).locator(".lv-vault-preview-actions button").allTextContents();
  // v5.1: the practice entrances lead as rows with a short verb (their names match the visible text, e.g. 「Voicing Loop 繰り返し弾く」 etc.),
  // then the DAW drag, 開いて編集 and コードをコピー as before.
  expect(labels.map((label) => label.trim())).toEqual(["Voicing Loop繰り返し弾く", "Chord Dojo覚える", "MIDI を DAW へドラッグ", "開いて編集", "コードをコピー"]);
  await preview(page).getByRole("button", { name: /Voicing Loop 繰り返し弾く/ }).click();
  await expect(page.getByTestId("voicing-loop-current-panel")).toBeVisible();
});

test("V10/V11: text saves say テキスト; ↓ moves, C copies, / searches", async ({ page, context }) => {
  test.setTimeout(120_000);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await vaultWithFive(page);
  // v5.1: the row shows key, BPM and bars; the source word moved to the chosen progression's meta line.
  // (A press on the row already chosen opens it, so only the others are pressed.)
  for (const row of await rows(page).all()) {
    if ((await row.getAttribute("data-selected")) !== "true") await row.locator(".lv-vault-progression-primary").click();
    await expect(preview(page).locator(".lv-vault-preview-meta")).toContainText("テキスト");
  }
  await rows(page).first().locator(".lv-vault-progression-primary").click();
  await page.locator("#main-content").focus();
  await page.keyboard.press("ArrowDown");
  await expect(rows(page).nth(1)).toHaveAttribute("data-selected", "true");
  await page.keyboard.press("c");
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe("| Cmaj7 | Am7 | Dm7 | G7 |");
  await page.keyboard.press("/");
  await expect(page.locator("#vault-search")).toBeFocused();
});

test("V12: the Home's 「ほか n 件を Vault で見る」 opens the Vault on that key", async ({ page }) => {
  test.setTimeout(150_000);
  await openApp(page);
  for (const [name, text] of [["C1", "| C | G | Am | F |"], ["C2", "| Dm7 | G7 | Cmaj7 |"], ["C3", "| Cmaj7 | Am7 |"], ["C4", "| F | G | C |"]]) {
    await saveText(page, name!, text!, "C major");
  }
  await saveText(page, "F1", "| Gm7 | C7 | Fmaj7 |", "F major");
  await page.locator('[data-nav="home"]').click();
  await closeToasts(page);
  await page.getByRole("button", { name: "キーで聴く", exact: true }).click();
  await page.getByRole("button", { name: /ほか 1 件を Deck で見る/ }).click(); // V432-2 U16: the screen word is Deck now (was Vault)
  await expect(rows(page)).toHaveCount(4);
  await openFilters(page);
  await expect(page.getByTestId("vault-key-band").getByRole("button", { name: "C メジャー 4件" })).toHaveAttribute("aria-pressed", "true");
});

test("C2: an empty Vault guides to capture; one progression shows its contents", async ({ page }) => {
  await openApp(page);
  await openVault(page);
  await expect(page.getByText(/最初の進行を取り込む/)).toBeVisible();
  await expect(page.getByTestId("vault-key-band")).toHaveCount(0);
  await saveText(page, "ひとつ", "| C | F | G |", "C major");
  await openVault(page);
  await expect(rows(page)).toHaveCount(1);
  await expect(preview(page).getByRole("heading", { name: "ひとつ" })).toBeVisible();
});

test("C4/C5: four widths without sideways overflow; the contents beside the list even below 900px; axe with the contents open", async ({ page }) => {
  test.setTimeout(150_000);
  await vaultWithFive(page);
  for (const [width, height] of [[1440, 900], [1280, 720], [1024, 768], [768, 640]] as const) {
    await page.setViewportSize({ width, height });
    await settle(page);
    await assertNoHorizontalOverflow(page);
    const list = (await page.locator(".lv-vault-list").boundingBox())!;
    const contents = (await preview(page).boundingBox())!;
    expect(contents.x, `${width}`).toBeGreaterThan(list.x + list.width - 1);
    const result = await new AxeBuilder({ page: page as never }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    const blocking = result.violations.filter((violation) => violation.impact === "serious" || violation.impact === "critical");
    expect(blocking.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(" ")).slice(0, 3).join(", ")}`), `${width}x${height}`).toEqual([]);
  }
});

// ---- P24-03 samples: moved here from p24-03-samples (P26 B3). ----

/**
 * P24-03: the empty-Vault guide's 「サンプル進行を 3 件入れて試す」. It adds three ordinary progressions
 * (they are Chord Dojo's own standards at a fixed key), tags them, and leaves the user where they are.
 */
const TITLES = ["サンプル：王道進行", "サンプル：丸サ進行", "サンプル：循環進行"] as const;

test("P24-03: one press adds the three samples and Voicing Loop can open one", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp(page, "?p528Direct=1");

  const guide = page.getByTestId("first-capture-guide");
  await expect(guide).toBeVisible();
  const button = page.getByTestId("first-capture-samples");
  await expect(button).toHaveAccessibleName(/サンプル.*3/);
  await button.click();
  // The Vault is no longer empty, so the guide is gone and the screen stays put.
  await expect(guide).toHaveCount(0);
  await expect(page.getByTestId("nav-vault-count")).toHaveText("3");

  await page.locator('[data-nav="vault"]').click();
  for (const title of TITLES) {
    await expect(page.getByText(title, { exact: true }).first()).toBeVisible();
  }
  await expect(page.getByText("サンプル", { exact: true }).first()).toBeVisible();
  const sample = rows(page).filter({ hasText: "サンプル：循環進行" });
  await choose(sample);
  await preview(page).getByRole("button", { name: /Voicing Loop 繰り返し弾く/ }).click();
  await expect(page.getByTestId("voicing-loop-current-panel")).toBeVisible();
});

test("P24-03: pressing the button twice still leaves three", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp(page);
  // Two presses in the same task, before React can re-render the guide away.
  await page.evaluate(() => {
    const button = document.querySelector<HTMLButtonElement>("[data-testid='first-capture-samples']");
    button?.click();
    button?.click();
  });
  await expect(page.getByTestId("nav-vault-count")).toHaveText("3");
  await page.locator('[data-nav="vault"]').click();
  for (const title of TITLES) {
    await expect(page.getByText(title, { exact: true }).first()).toBeVisible();
  }
});

// ---- P26 C5 R18: folders, D&D, menus and the 200-row measurements ----

async function openVaultFixture(page: Page, variant = "vault") {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/?p104=${variant}`);
  await page.locator('[data-nav="vault"]').click();
  if (variant !== "many") await expect(page.getByTestId("vault-preview")).toBeVisible();
  await settle(page);
}
const folderRow = (page: Page, name: string) => page.locator(".lv-folder-row").filter({ hasText: name });
const vaultRow = (page: Page, name: string) => page.locator(".lv-vault-row").filter({ hasText: name });

/** P26 C12a: a row moves by pointer (6px starts it, release over the target drops it). */
async function pointerDrag(page: Page, source: Locator, target: Locator, targetY?: number) {
  const handle = source.locator(".lv-vault-drag");
  await handle.hover();
  await page.mouse.down();
  const box = (await target.boundingBox())!;
  const y = targetY ?? box.y + box.height / 2;
  await page.mouse.move(box.x + box.width / 2, y, { steps: 8 });
  await page.mouse.move(box.x + box.width / 2 + 2, y, { steps: 2 });
  await page.mouse.up();
}

test("R18: folders open, take a dragged row, create/rename/delete and return their rows to 未分類", async ({ page }) => {
  test.setTimeout(120_000);
  await openVaultFixture(page);
  await expect(page.locator(".lv-folder-row")).toHaveCount(2);
  // V401-01-fix-1: entering the Vault no longer opens a folder — both start as they were saved, closed.
  await expect(folderRow(page, "制作中の曲 A")).toHaveAttribute("aria-expanded", "false");
  await expect(folderRow(page, "練習用 B")).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator(".lv-vault-row")).toHaveCount(2); // the two 未分類 rows only
  await expect(page.locator(".lv-vault-folder-child .lv-vault-row")).toHaveCount(0);
  // The chosen 夜のスケッチ is inside A: its contents show on the right without opening the folder.
  await expect(page.getByTestId("vault-preview").locator(".lv-vault-preview-folder")).toHaveText("制作中の曲 A");

  // The player opens A; its three rows come into the list.
  await folderRow(page, "制作中の曲 A").click();
  await expect(page.locator(".lv-vault-row")).toHaveCount(5); // A's three + the two unclassified rows
  await expect(page.locator(".lv-vault-folder-child .lv-vault-row")).toHaveCount(3);
  await expect(page.locator(".lv-folder-row").filter({ hasText: "制作中の曲 A" })).toContainText("3");
  await expect(page.getByTestId("vault-preview").locator(".lv-vault-preview-folder")).toHaveText("制作中の曲 A");

  // Drag an unclassified row onto folder B's row.
  await pointerDrag(page, vaultRow(page, "朝のスケッチ"), folderRow(page, "練習用 B"));
  await expect(folderRow(page, "練習用 B")).toContainText("3");
  await expect(page.locator(".lv-vault-row")).toHaveCount(4); // A's three + the one left unclassified
  await folderRow(page, "練習用 B").click();
  await expect(page.locator(".lv-vault-folder-child .lv-vault-row")).toHaveCount(6); // A 3 + B 3

  // Drag it back to the 未分類 zone.
  await pointerDrag(page, vaultRow(page, "朝のスケッチ"), page.locator(".lv-unclassified-head"));
  await expect(page.locator(".lv-unclassified-head")).toContainText("2");
  await expect(folderRow(page, "練習用 B")).toContainText("2");

  // Create an empty folder (it opens), rename it, then delete it; its rows are not involved.
  // v5.1: the toolbar's 「フォルダを作る」 (was 「＋ フォルダ」).
  await page.getByRole("button", { name: "フォルダを作る" }).click();
  const create = page.getByTestId("vault-folder-create");
  await create.getByLabel("新しいフォルダの名前").fill("空のフォルダ");
  await create.getByLabel("新しいフォルダの名前").press("Enter");
  await expect(folderRow(page, "空のフォルダ")).toBeVisible();
  await expect(page.locator(".lv-folder-empty")).toContainText("まだ進行がありません");
  await folderRow(page, "空のフォルダ").click({ button: "right" });
  await page.getByRole("menuitem", { name: "名前を変更" }).click();
  const rename=page.getByLabel("フォルダ名");
  await rename.fill("キャンセルする名前");
  await rename.dispatchEvent("keydown", {key:"Escape",isComposing:true});
  await expect(rename).toHaveValue("キャンセルする名前");
  await rename.press("Escape");
  await expect(rename).toHaveCount(0);
  await expect(folderRow(page, "空のフォルダ")).toBeVisible();
  await folderRow(page, "空のフォルダ").click({ button: "right" });
  await page.getByRole("menuitem", { name: "名前を変更" }).click();
  await page.getByLabel("フォルダ名").fill("改名フォルダ");
  await page.getByLabel("フォルダ名").press("Enter");
  await expect(folderRow(page, "改名フォルダ")).toBeVisible();
  await folderRow(page, "改名フォルダ").click({ button: "right" });
  await page.getByRole("menuitem", { name: /フォルダを削除/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "フォルダを削除" }).click();
  await expect(folderRow(page, "改名フォルダ")).toHaveCount(0);

  // The row menu moves a progression by name and takes it out again.
  await vaultRow(page, "朝のスケッチ").click({ button: "right" });
  await page.getByRole("menuitem", { name: "「制作中の曲 A」へ移動" }).click();
  await expect(folderRow(page, "制作中の曲 A")).toContainText("4");
  await vaultRow(page, "朝のスケッチ").click({ button: "right" });
  await page.getByRole("menuitem", { name: "フォルダから外す（未分類へ）" }).click();
  await expect(page.locator(".lv-unclassified-head")).toContainText("2");
  await assertNoHorizontalOverflow(page);
});

test("V401-01-fix-1: a progression is deleted only after the confirmation window, from the row menu or the preview", async ({ page }) => {
  test.setTimeout(150_000);
  await openVaultFixture(page);
  await folderRow(page, "制作中の曲 A").click();
  const dialog = page.getByRole("dialog");
  const rowOf = (name: string) => vaultRow(page, name);

  // The row menu asks first; 「戻る」 leaves the progression where it is.
  await rowOf("夜のスケッチ").click({ button: "right" });
  await page.getByRole("menuitem", { name: "進行を削除" }).click();
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("「夜のスケッチ」を削除しますか？");
  await expect(dialog).toContainText("この進行を Deck から削除します。"); // V432-2 U16: the screen word is Deck now (was Vault)
  await dialog.getByRole("button", { name: "戻る" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(rowOf("夜のスケッチ")).toHaveCount(1);

  // Confirming deletes it and puts the undo in the bottom-right notice; the pass leaves the list once it commits.
  await rowOf("夜のスケッチ").click({ button: "right" });
  await page.getByRole("menuitem", { name: "進行を削除" }).click();
  await dialog.getByRole("button", { name: "進行を削除" }).click();
  await expect(dialog).toHaveCount(0);
  const undo = page.locator(".lv-toast").getByRole("button", { name: "元に戻す" });
  await expect(undo).toBeVisible();
  await expect(rowOf("夜のスケッチ")).toHaveCount(0, { timeout: 15_000 });
  await expect(undo).toHaveCount(0, { timeout: 10_000 });

  // The preview head's trash goes through the same window.
  await choose(rowOf("サビ前のメロディ"));
  await expect(preview(page).locator(".lv-vault-preview-title")).toHaveText("サビ前のメロディ");
  await page.getByTestId("vault-preview-delete").click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "戻る" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(rowOf("サビ前のメロディ")).toHaveCount(1);

  await page.getByTestId("vault-preview-delete").click();
  await dialog.getByRole("button", { name: "進行を削除" }).click();
  await expect(rowOf("サビ前のメロディ")).toHaveCount(0, { timeout: 15_000 });
});

test("R18: a filter opens only matching folders, hides the others, and 条件をリセット restores the open state", async ({ page }) => {
  test.setTimeout(120_000);
  await openVaultFixture(page);
  await openFilters(page);
  await page.locator('[data-key-cell="major:0"]').click();
  await expect(folderRow(page, "制作中の曲 A")).toHaveAttribute("aria-expanded", "true");
  await expect(folderRow(page, "練習用 B")).toHaveCount(0); // E♭ rows do not match C major
  await expect(page.locator(".lv-vault-row")).toHaveCount(3);
  await expect(page.getByRole("button", { name: "条件をリセット" })).toBeVisible();

  // Favorite narrows the three to the one pinned row; a tag keeps it. v5.1: お気に入り is a tab, タグ a section of
  // the 「絞り込み」 panel.
  await page.keyboard.press("Escape");
  await page.getByTestId("vault-tabs").getByRole("button", { name: /お気に入り/ }).click();
  await expect(page.locator(".lv-vault-row")).toHaveCount(1);
  await openFilters(page);
  await page.getByTestId("vault-facets").getByRole("region", { name: "タグ" }).getByRole("button", { name: /^夜/ }).click();
  await page.keyboard.press("Escape");
  await expect(page.locator(".lv-vault-row")).toHaveCount(1);
  await expect(page.locator(".lv-vault-row").first()).toContainText("夜のスケッチ");

  await page.getByRole("button", { name: "条件をリセット" }).click();
  await expect(page.locator(".lv-folder-row")).toHaveCount(2);
  // Closed fold drawers can keep inert children mounted for their exit animation.
  await expect(page.locator('.lv-vault-row:not([inert] *):not([aria-hidden="true"] *)')).toHaveCount(2);
  // V401-01-fix-1: the filter's open folders go back to the saved state (both closed, as on entry).
  await expect(folderRow(page, "制作中の曲 A")).toHaveAttribute("aria-expanded", "false");
  await expect(folderRow(page, "練習用 B")).toHaveAttribute("aria-expanded", "false");
});

test("C7b/C9e: a row chosen in a folder is kept on coming back, and the folder stays as the player left it", async ({ page }) => {
  test.setTimeout(120_000);
  await openVaultFixture(page);
  const folderA = folderRow(page, "制作中の曲 A");
  const folderB = folderRow(page, "練習用 B");
  const title = preview(page).locator(".lv-vault-preview-title");
  const openFolders = () => page.evaluate(() => localStorage.getItem("loop-vault:vault-folders-open:v1") ?? "");
  // Nothing opens on entry: the chosen 夜のスケッチ (inside A) shows on the right only.
  await expect(title).toHaveText("夜のスケッチ");
  await expect(folderA).toHaveAttribute("aria-expanded", "false");
  await expect(folderB).toHaveAttribute("aria-expanded", "false");

  // The player opens A and chooses 夜のスケッチ, then opens B and chooses 転調の練習.
  await folderA.click();
  await choose(vaultRow(page, "夜のスケッチ"));
  await expect(title).toHaveText("夜のスケッチ");
  await folderB.click();
  await choose(vaultRow(page, "転調の練習"));
  await expect(title).toHaveText("転調の練習");

  // V433-REL: U26 changed this on purpose (V432-2 U17 took the next shown row, コード迷子): closing the folder of the chosen
  // row now leaves that folder's header chosen, and the right pane keeps showing the progression that was chosen inside it.
  const folderBChosen = page.locator('.lv-folder-row[data-selected="true"]').filter({ hasText: "練習用 B" });
  await folderB.click();
  await expect(folderB).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("button", { name: /^転調の練習/ })).toHaveCount(0);
  await expect(folderBChosen).toHaveCount(1);
  await expect(title).toHaveText("転調の練習");

  // To the progression page and back with 「‹ Vault」: the closed folder stays closed and is not remembered as open.
  await preview(page).getByRole("button", { name: /開いて編集/ }).click();
  await expect(page.locator("[data-progression-detail-view]")).toBeVisible();
  await backToVault(page);
  await expect(folderB).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("button", { name: /^転調の練習/ })).toHaveCount(0);
  await expect(title).toHaveText("転調の練習"); // V433-REL: U26, was コード迷子
  expect(await openFolders()).not.toContain("10400000-0000-4000-8000-0000000000b2");

  // Left from the list: the left nav's Home and back to Vault keep the choice and the closed folder.
  await page.locator('[data-nav="home"]').click();
  await expect(page.locator("#main-content")).toHaveAttribute("aria-label", "ホーム");
  await page.locator('[data-nav="vault"]').click();
  await expect(page.locator("[data-progression-detail-view]")).toHaveCount(0);
  await expect(folderB).toHaveAttribute("aria-expanded", "false");
  await expect(title).toHaveText("転調の練習"); // V433-REL: U26, was コード迷子

  // A folder the player opened stays open the same way, with the chosen row in view.
  await folderB.click();
  await expect(folderB).toHaveAttribute("aria-expanded", "true");
  await page.locator('[data-nav="home"]').click();
  await page.locator('[data-nav="vault"]').click();
  await expect(folderB).toHaveAttribute("aria-expanded", "true");
  await expect(vaultRow(page, "転調の練習")).toHaveAttribute("data-selected", "true"); // V433-REL: U26, was コード迷子
  await expect(vaultRow(page, "転調の練習")).toBeInViewport();
  await expect(title).toHaveText("転調の練習"); // V433-REL: U26, was コード迷子
  expect(await openFolders()).toContain("10400000-0000-4000-8000-0000000000b2");
});

// ---- P26 C8: 自分で並べた順 ----

/** Holds a ⠿ drag over the upper ("before") or lower ("after") part of the target row; the caller releases it. */
async function holdDragOver(page: Page, source: Locator, target: Locator, edge: "before" | "after") {
  await source.locator(".lv-vault-drag").hover();
  await page.mouse.down();
  const box = (await target.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + (edge === "before" ? 12 : box.height - 12), { steps: 6 });
  await page.mouse.move(box.x + box.width / 2 + 2, box.y + (edge === "before" ? 12 : box.height - 12), { steps: 2 });
}
const groupNames = (scope: Locator) => scope.locator(".lv-vault-progression-primary").allTextContents();
const folderChildren = (page: Page) => page.locator(".lv-vault-folder-child");
const unclassifiedRows = (page: Page) => page.locator(".lv-vault-list-item > .lv-vault-row");
const dropLine = (page: Page) => page.locator(".lv-vault-row[data-drop-edge]");
/** Chooses a row without opening it (a click on the chosen row opens it). */
async function choose(row: Locator) {
  if (await row.getAttribute("data-selected") !== "true") await row.locator(".lv-vault-progression").click();
  await expect(row).toHaveAttribute("data-selected", "true");
}

test("C8: in 自分で並べた順 a ⠿ drag places a row between rows of its folder or 未分類, with a 2px accent line", async ({ page }) => {
  test.setTimeout(120_000);
  await openVaultFixture(page);
  // V401-01-fix-1: folders stay closed on entry, so the test opens A as a player would.
  await folderRow(page, "制作中の曲 A").click();
  const sort = page.getByLabel(/並び順/);
  await expect(sort).toHaveValue("newest");
  await expect(sort.locator("option")).toHaveText(["新しい順", "古い順", "名前順", "長さ順", "最近練習した順", "自分で並べた順"]);
  await sort.selectOption("manual");
  // Never ordered: the 新しい順 order.
  expect(await groupNames(folderChildren(page))).toEqual(["夜のスケッチ", "サビ前のメロディ", "Aメロのループ"]);
  expect(await groupNames(unclassifiedRows(page))).toEqual(["コード迷子", "朝のスケッチ"]);

  await holdDragOver(page, vaultRow(page, "朝のスケッチ"), vaultRow(page, "コード迷子"), "before");
  await expect(vaultRow(page, "朝のスケッチ")).toHaveAttribute("data-dragging", "true");
  await expect(dropLine(page)).toHaveCount(1);
  await expect(vaultRow(page, "コード迷子")).toHaveAttribute("data-drop-edge", "before");
  const line = await vaultRow(page, "コード迷子").evaluate((row) => {
    const style = getComputedStyle(row, "::after");
    return { height: style.height, color: style.backgroundColor };
  });
  expect(line).toEqual({ height: "2px", color: "rgb(183, 206, 172)" });
  await page.mouse.up();
  await expect(dropLine(page)).toHaveCount(0);
  await expect.poll(() => groupNames(unclassifiedRows(page))).toEqual(["朝のスケッチ", "コード迷子"]);

  // Inside folder A, below its last row.
  await holdDragOver(page, vaultRow(page, "夜のスケッチ"), vaultRow(page, "Aメロのループ"), "after");
  await expect(vaultRow(page, "Aメロのループ")).toHaveAttribute("data-drop-edge", "after");
  await page.mouse.up();
  await expect.poll(() => groupNames(folderChildren(page))).toEqual(["サビ前のメロディ", "Aメロのループ", "夜のスケッチ"]);
  // The chosen progression stays chosen.
  await expect(preview(page).locator(".lv-vault-preview-title")).toHaveText("夜のスケッチ");

  // A row of another group shows no line; a folder row still takes the progression (at the folder's end).
  await holdDragOver(page, vaultRow(page, "朝のスケッチ"), vaultRow(page, "サビ前のメロディ"), "before");
  await expect(dropLine(page)).toHaveCount(0);
  const home = (await vaultRow(page, "朝のスケッチ").boundingBox())!;
  await page.mouse.move(home.x + home.width / 2, home.y + home.height / 2, { steps: 6 });
  await page.mouse.up();
  expect(await groupNames(unclassifiedRows(page))).toEqual(["朝のスケッチ", "コード迷子"]);
  await pointerDrag(page, vaultRow(page, "朝のスケッチ"), folderRow(page, "制作中の曲 A"));
  await expect.poll(() => groupNames(folderChildren(page))).toEqual(["サビ前のメロディ", "Aメロのループ", "夜のスケッチ", "朝のスケッチ"]);
});

test("C8: Alt+↑↓ moves the chosen row in 自分で並べた順; a filter or another sort leaves the order alone", async ({ page }) => {
  test.setTimeout(120_000);
  await openVaultFixture(page);
  await folderRow(page, "制作中の曲 A").click();
  const sort = page.getByLabel(/並び順/);
  await sort.selectOption("manual");
  await choose(vaultRow(page, "Aメロのループ"));
  await page.locator("#main-content").focus();
  await page.keyboard.press("Alt+ArrowUp");
  await expect.poll(() => groupNames(folderChildren(page))).toEqual(["夜のスケッチ", "Aメロのループ", "サビ前のメロディ"]);
  await expect(vaultRow(page, "Aメロのループ")).toHaveAttribute("data-selected", "true");
  await page.keyboard.press("Alt+ArrowUp");
  await expect.poll(() => groupNames(folderChildren(page))).toEqual(["Aメロのループ", "夜のスケッチ", "サビ前のメロディ"]);
  // At the top of its folder it stays.
  await page.keyboard.press("Alt+ArrowUp");
  await page.keyboard.press("Alt+ArrowDown");
  await expect.poll(() => groupNames(folderChildren(page))).toEqual(["夜のスケッチ", "Aメロのループ", "サビ前のメロディ"]);
  await expect(preview(page).locator(".lv-vault-preview-title")).toHaveText("Aメロのループ");

  // While a search narrows the list: no line, no Alt move; dropping on a folder row still moves it.
  await page.locator("#vault-search").fill("の");
  await expect(page.getByRole("button", { name: "条件をリセット" })).toBeVisible();
  await holdDragOver(page, vaultRow(page, "サビ前のメロディ"), vaultRow(page, "夜のスケッチ"), "before");
  await expect(dropLine(page)).toHaveCount(0);
  await page.mouse.up();
  await page.locator("#main-content").focus();
  await page.keyboard.press("Alt+ArrowUp");
  await page.keyboard.press("Alt+ArrowDown");
  await expect.poll(() => groupNames(folderChildren(page).filter({ has: page.locator('[data-folder="10400000-0000-4000-8000-0000000000a1"]') }))).toEqual(["夜のスケッチ", "Aメロのループ", "サビ前のメロディ"]);
  await pointerDrag(page, vaultRow(page, "朝のスケッチ"), folderRow(page, "練習用 B"));
  await expect(folderRow(page, "練習用 B")).toContainText("2");
  await page.getByRole("button", { name: "条件をリセット" }).click();

  // In 新しい順: no line; Alt+↑ only chooses the row above, as before.
  await sort.selectOption("newest");
  await holdDragOver(page, vaultRow(page, "サビ前のメロディ"), vaultRow(page, "夜のスケッチ"), "before");
  await expect(dropLine(page)).toHaveCount(0);
  await page.mouse.up();
  await choose(vaultRow(page, "サビ前のメロディ"));
  await page.locator("#main-content").focus();
  await page.keyboard.press("Alt+ArrowUp");
  await expect(vaultRow(page, "夜のスケッチ")).toHaveAttribute("data-selected", "true");
  expect(await groupNames(folderChildren(page).filter({ has: page.locator('[data-folder="10400000-0000-4000-8000-0000000000a1"]') }))).toEqual(["夜のスケッチ", "サビ前のメロディ", "Aメロのループ"]);
});

test("C12a: rows move by pointer — folder, 未分類, before/after, Esc and a 5px press — with HTML5 drag stopped", async ({ page }) => {
  test.setTimeout(150_000);
  await openVaultFixture(page);
  await folderRow(page, "制作中の曲 A").click();
  // HTML5 drag is gone from the rows, and stopping dragstart changes nothing.
  expect(await vaultRow(page, "夜のスケッチ").evaluate((row) => row.getAttribute("draggable"))).toBeNull();
  await page.evaluate(() => { document.addEventListener("dragstart", (event) => event.preventDefault(), true); });

  // Folder: the ghost follows the pointer with the progression's name and no MIDI badge.
  const source = vaultRow(page, "朝のスケッチ");
  await source.locator(".lv-vault-drag").hover();
  await page.mouse.down();
  const targetB = (await folderRow(page, "練習用 B").boundingBox())!;
  await page.mouse.move(targetB.x + targetB.width / 2, targetB.y + targetB.height / 2, { steps: 8 });
  await expect(folderRow(page, "練習用 B")).toHaveAttribute("data-drop", "over");
  await expect(source).toHaveAttribute("data-dragging", "true");
  const ghost = page.locator(".lv-midi-drag-ghost");
  await expect(ghost).toBeVisible();
  await expect(ghost).toHaveText("朝のスケッチ");
  await expect(ghost.locator(".lv-midi-drag-ghost-badge")).toHaveCount(0);
  await page.mouse.up();
  await expect(folderRow(page, "練習用 B")).toContainText("3");
  await expect(page.locator(".lv-midi-drag-ghost")).toHaveCount(0);

  // Back to 未分類.
  await folderRow(page, "練習用 B").click();
  await pointerDrag(page, vaultRow(page, "朝のスケッチ"), page.locator(".lv-unclassified-head"));
  await expect(page.locator(".lv-unclassified-head")).toContainText("2");
  await expect(folderRow(page, "練習用 B")).toContainText("2");

  // Same folder: before and after, in 自分で並べた順 (folder B is open too, so look at folder A only).
  await page.getByLabel(/並び順/).selectOption("manual");
  const folderA = page.locator('.lv-vault-folder-child[data-drop-folder="10400000-0000-4000-8000-0000000000a1"]');
  const folderANames = () => folderA.locator(".lv-vault-progression-primary").allTextContents();
  await holdDragOver(page, vaultRow(page, "Aメロのループ"), vaultRow(page, "サビ前のメロディ"), "before");
  await expect(vaultRow(page, "サビ前のメロディ")).toHaveAttribute("data-drop-edge", "before");
  await page.mouse.up();
  await expect.poll(folderANames).toEqual(["夜のスケッチ", "Aメロのループ", "サビ前のメロディ"]);
  await holdDragOver(page, vaultRow(page, "夜のスケッチ"), vaultRow(page, "Aメロのループ"), "after");
  await expect(vaultRow(page, "Aメロのループ")).toHaveAttribute("data-drop-edge", "after");
  await page.mouse.up();
  await expect.poll(folderANames).toEqual(["Aメロのループ", "夜のスケッチ", "サビ前のメロディ"]);

  // Esc leaves the folder as it was and shows no ghost.
  await page.getByLabel(/並び順/).selectOption("newest");
  const escSource = vaultRow(page, "朝のスケッチ");
  await escSource.locator(".lv-vault-drag").hover();
  await page.mouse.down();
  const targetB2 = (await folderRow(page, "練習用 B").boundingBox())!;
  await page.mouse.move(targetB2.x + targetB2.width / 2, targetB2.y + targetB2.height / 2, { steps: 6 });
  await expect(escSource).toHaveAttribute("data-dragging", "true");
  await page.keyboard.press("Escape");
  await expect(escSource).not.toHaveAttribute("data-dragging", "true");
  await expect(folderRow(page, "練習用 B")).not.toHaveAttribute("data-drop", "over");
  await expect(page.locator(".lv-midi-drag-ghost")).toHaveCount(0);
  await page.mouse.up();
  await expect(folderRow(page, "練習用 B")).toContainText("2");

  // Under 6px is a press: the chosen row opens as before.
  await choose(vaultRow(page, "夜のスケッチ"));
  const pressHandle = (await vaultRow(page, "夜のスケッチ").locator(".lv-vault-drag").boundingBox())!;
  await page.mouse.move(pressHandle.x + pressHandle.width / 2, pressHandle.y + pressHandle.height / 2);
  await page.mouse.down();
  await page.mouse.move(pressHandle.x + pressHandle.width / 2, pressHandle.y + pressHandle.height / 2 + 4, { steps: 2 });
  await page.mouse.up();
  await expect(page.getByTestId("progression-title")).toBeVisible();
});

test("C12b: a long progression name stays on one line and the right pane keeps its height at 1440×900", async ({ page }) => {
  test.setTimeout(120_000);
  await openApp(page);
  await saveText(page, "田中秀和曲83曲を学習したAIが生成したコード進行", "| C | F | G |", "C major");
  await saveText(page, "テキスト進行", "| C | F | G |", "C major");
  await openVault(page);
  await closeToasts(page);
  const longName = "田中秀和曲83曲を学習したAIが生成したコード進行";
  await vaultRow(page, longName).locator(".lv-vault-progression").click();
  const longTitle = preview(page).locator(".lv-vault-preview-title");
  await expect(longTitle).toHaveText(longName);
  // V411-02 §2-2: the preview's name has no native title; the same words are the heading itself.
  expect(await longTitle.getAttribute("title")).toBeNull();
  const long = await longTitle.evaluate((element) => {
    const style = getComputedStyle(element);
    return { line: parseFloat(style.lineHeight), whiteSpace: style.whiteSpace, overflow: style.overflow, textOverflow: style.textOverflow, height: element.getBoundingClientRect().height };
  });
  expect(long.whiteSpace).toBe("nowrap");
  expect(long.textOverflow).toBe("ellipsis");
  expect(long.overflow).toBe("hidden");
  expect(long.height).toBeCloseTo(long.line, 1);
  const longPane = (await preview(page).boundingBox())!;

  await vaultRow(page, "テキスト進行").locator(".lv-vault-progression").click();
  await expect(preview(page).locator(".lv-vault-preview-title")).toHaveText("テキスト進行");
  const shortPane = (await preview(page).boundingBox())!;
  expect(Math.abs(longPane.height - shortPane.height)).toBeLessThanOrEqual(1);
});

test("C12l: 12 cards show three whole 47px rows with no blur", async ({ page }) => {
  test.setTimeout(120_000);
  await openApp(page);
  await saveText(page, "C12l 12", "| C | F | G | Am | Dm | Em | F | G | C | Am | Dm | G |", "C major");
  await openVault(page);
  await closeToasts(page);
  const pane = preview(page);
  await expect(pane.locator(".lv-progression-chord")).toHaveCount(12);
  const measured = await pane.evaluate((element) => {
    const list = element.querySelector<HTMLElement>(".lv-progression-chords")!;
    const cards = [...element.querySelectorAll<HTMLElement>(".lv-progression-chord")];
    const box = list.getBoundingClientRect();
    const style = getComputedStyle(list);
    const tops = cards.map((card) => Math.round(card.getBoundingClientRect().top));
    return {
      mask: style.maskImage,
      webkitMask: style.webkitMaskImage,
      client: list.clientHeight,
      scroll: list.scrollHeight,
      heights: [...new Set(cards.map((card) => Math.round(card.getBoundingClientRect().height)))],
      inside: cards.every((card) => card.getBoundingClientRect().bottom <= box.bottom + 0.5),
      rows: [tops[0], tops[4], tops[8]],
      rowSpread: [...new Set([tops[0], tops[4], tops[8]])].length,
    };
  });
  expect(measured.mask).toBe("none");
  expect(measured.webkitMask).toBe("none");
  expect(measured.heights).toEqual([47]);
  expect(measured.scroll).toBeLessThanOrEqual(measured.client + 1);
  expect(measured.inside).toBe(true);
  expect(measured.rowSpread).toBe(3);
});

test("C12l: 15 cards scroll inside the field, and the last action is on screen at 1280×720", async ({ page }) => {
  await openVaultFixture(page);
  const list = preview(page).locator(".lv-progression-chords");
  await expect(list.locator(".lv-progression-chord")).toHaveCount(15);
  const field = await list.evaluate((element) => ({
    scroll: element.scrollHeight,
    client: element.clientHeight,
    overflow: getComputedStyle(element).overflowY,
  }));
  expect(field.client).toBe(153);
  expect(field.scroll).toBeGreaterThan(field.client);
  expect(field.overflow).toBe("auto");
  await list.evaluate((element) => { element.scrollTop = element.scrollHeight; });
  await expect.poll(() => list.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);

  await page.setViewportSize({ width: 1280, height: 720 });
  await settle(page);
  const lastAction = preview(page).getByRole("button", { name: /Chord Dojo 覚える/ });
  await expect(lastAction).toBeInViewport();
  expect(await lastAction.evaluate((element) => element.getBoundingClientRect().bottom)).toBeLessThanOrEqual(720);
});

/** P26 C12m: opens a measured Vault variant and waits for the screen to settle. */
async function openMeasuredVault(page: Page, variant: string, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await page.goto(`/?p104=${variant}`);
  await page.locator('[data-nav="vault"]').click();
  // V401-01-fix-1: every row of these variants is inside a folder, and folders no longer open on entry.
  const folder = page.locator(".lv-folder-row").first();
  if (await folder.getAttribute("aria-expanded") !== "true") await folder.click();
  await settle(page);
  await expect(folder).toHaveAttribute("aria-expanded", "true");
  await page.locator(".lv-folder-drawer").evaluateAll(async (drawers) => {
    await Promise.all(drawers.flatMap((drawer) => drawer.getAnimations().map((animation) => animation.finished.catch(() => undefined))));
  });
}

test("C12m: the Vault is one screen at 1440×900, 1280×720 and 1024×720 (14 and 60 rows)", async ({ page }) => {
  test.setTimeout(240_000);
  const measured: Array<Record<string, unknown>> = [];
  for (const [width, height] of [[1440, 900], [1280, 720], [1024, 720]] as const) {
    for (const variant of ["vault14", "vault60"] as const) {
      await openMeasuredVault(page, variant, width, height);
      const main = await page.evaluate(() => {
        const element = document.getElementById("main-content")!;
        return { scroll: element.scrollHeight, client: element.clientHeight, overflow: getComputedStyle(element).overflowY };
      });
      expect(main.scroll, `${variant} ${width}: page`).toBe(main.client);
      expect(main.overflow, `${variant} ${width}: page`).toBe("hidden");

      const before = await page.evaluate(() => {
        const zone = document.querySelector<HTMLElement>("[data-testid='vault-list-zone']")!;
        const inner = zone.querySelector<HTMLElement>(".lv-vault-list[data-virtualized]");
        const search = document.querySelector<HTMLElement>("#vault-search")!;
        return {
          virtual: Boolean(inner),
          zoneOverflow: getComputedStyle(zone).overflowY,
          searchTop: Math.round(search.getBoundingClientRect().top),
          scroller: inner ? [inner.scrollHeight, inner.clientHeight] : [zone.scrollHeight, zone.clientHeight],
        };
      });
      expect(before.searchTop).toBeGreaterThanOrEqual(0);
      if (variant === "vault60") {
        expect(before.virtual, `${width}: virtual list`).toBe(true);
        expect(before.zoneOverflow, `${width}: the inner list scrolls`).toBe("hidden");
      } else {
        expect(before.virtual).toBe(false);
        expect(before.zoneOverflow).toBe("auto");
      }
      expect(before.scroller[0]!, `${variant} ${width}: scrollable`).toBeGreaterThan(before.scroller[1]!);

      const after = await page.evaluate(() => {
        const zone = document.querySelector<HTMLElement>("[data-testid='vault-list-zone']")!;
        const scroller = zone.querySelector<HTMLElement>(".lv-vault-list[data-virtualized]") ?? zone;
        scroller.scrollTop = scroller.scrollHeight;
        return scroller.scrollTop;
      });
      expect(after, `${variant} ${width}: list scrolls`).toBeGreaterThan(0);
      if (!before.virtual) await expect(page.locator(".lv-vault-row").last()).toBeInViewport();
      await page.waitForTimeout(100);
      const searchTop = await page.evaluate(() => Math.round(document.querySelector<HTMLElement>("#vault-search")!.getBoundingClientRect().top));
      expect(searchTop, `${variant} ${width}: the search stays put`).toBe(before.searchTop);

      // The pane's own scroll reaches its last action.
      const pane = preview(page);
      await pane.evaluate((element) => { element.scrollTop = element.scrollHeight; });
      const lastAction = pane.getByRole("button", { name: /Chord Dojo 覚える/ });
      await expect(lastAction, `${variant} ${width}: last action`).toBeInViewport();
      measured.push({ size: `${width}x${height}`, variant, scroller: before.scroller, virtual: before.virtual });
    }
  }
  console.log("C12M_MEASURED", JSON.stringify(measured));

  // ↓ to the 14th row keeps it inside the frame.
  for (const variant of ["vault14", "vault60"] as const) {
    await openMeasuredVault(page, variant, 1440, 900);
    await page.locator("#main-content").focus();
    for (let index = 0; index < 13; index += 1) await page.keyboard.press("ArrowDown");
    const row = page.locator(".lv-vault-row").nth(13);
    await expect(row).toHaveAttribute("data-selected", "true");
    expect(await row.evaluate((element) => {
      const zone = document.querySelector("[data-testid='vault-list-zone']")!.getBoundingClientRect();
      const box = element.getBoundingClientRect();
      return box.top >= zone.top - 1 && box.bottom <= zone.bottom + 1;
    }), `${variant}: 14th row in the frame`).toBe(true);
  }
});

test("C12n: at 960×720 the list scrolls inside the page", async ({ page }) => {
  await openMeasuredVault(page, "vault14", 960, 720);
  const scroll = await page.evaluate(() => {
    const element = document.querySelector<HTMLElement>('[data-testid="vault-list-zone"]')!;
    return { scroll: element.scrollHeight, client: element.clientHeight, overflow: getComputedStyle(element).overflowY };
  });
  expect(scroll.scroll).toBeGreaterThan(scroll.client);
  expect(["auto", "scroll"]).toContain(scroll.overflow);
  await assertNoHorizontalOverflow(page);
});

test("C12n: the folder confirmation fades in and out over several frames", async ({ page }) => {
  // Counting painted frames failed under the full run's load (frames are dropped), so the test reads what makes the
  // fade instead: the backdrop's states in order (enter → shown → exit → gone) and the 150 / 120 ms opacity moves.
  test.setTimeout(120_000);
  await openVaultFixture(page);
  await page.evaluate(() => {
    const states: string[] = [];
    (window as unknown as { __c12nStates: string[] }).__c12nStates = states;
    const push = (state: string) => {
      if (states[states.length - 1] !== state) states.push(state);
    };
    new MutationObserver((records) => {
      for (const record of records) {
        if (record.type === "attributes" && record.target instanceof HTMLElement && record.target.matches("[data-modal-backdrop]") && record.oldValue) {
          push(record.oldValue);
        }
      }
      const backdrop = document.querySelector<HTMLElement>("[data-modal-backdrop]");
      push(backdrop ? backdrop.dataset.presence ?? "none" : "gone");
    }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-presence"], attributeOldValue: true });
  });
  await folderRow(page, "練習用 B").click({ button: "right" });
  await page.getByRole("menuitem", { name: /フォルダを削除/ }).click();
  const backdrop = page.locator("[data-modal-backdrop]");
  await expect(backdrop).toHaveAttribute("data-presence", "shown");
  await expect.poll(() => backdrop.evaluate((element) => getComputedStyle(element).opacity)).toBe("1");
  const shown = await backdrop.evaluate((element) => {
    const style = getComputedStyle(element);
    return { property: style.transitionProperty, duration: style.transitionDuration };
  });
  expect(shown).toEqual({ property: "opacity", duration: "0.15s" });

  await page.getByRole("dialog").getByRole("button", { name: "フォルダを削除" }).click();
  await expect(backdrop).toHaveCount(0);
  // Other parts of the page change before the dialog comes, so the record starts at its first state.
  const recorded = await page.evaluate(() => (window as unknown as { __c12nStates: string[] }).__c12nStates);
  const states = recorded.slice(recorded.findIndex((state) => state !== "gone"));
  // Opens from its hidden state, closes through its exit state: never straight in or straight out. Under full-run
  // load Chromium can coalesce the first attribute write, so the optional enter is checked when present.
  if (states.includes("enter")) expect(states[0]).toBe("enter");
  expect(states.filter((state) => state !== "enter")).toEqual(["shown", "exit", "gone"]);
});

test("C12e: the right pane's roll is 44px, 12px below the cards and has no frame of its own", async ({ page }) => {
  await openVaultFixture(page);
  const pane = preview(page);
  const cards = (await pane.locator(".lv-progression-chords").boundingBox())!;
  const rollBox = (await pane.locator(".lv-vault-preview-roll").boundingBox())!;
  const roll = (await pane.locator(".lv-vault-preview-roll .lv-home-roll").boundingBox())!;
  expect(Math.round(roll.height)).toBe(44);
  expect(Math.round(rollBox.y - (cards.y + cards.height))).toBe(12);
  expect(Math.round(rollBox.y)).toBe(Math.round(roll.y));
  const frame = await pane.locator(".lv-vault-preview-roll").evaluate((element) => {
    const style = getComputedStyle(element);
    return { border: style.borderTopWidth, padding: style.paddingTop, background: style.backgroundColor };
  });
  expect(frame).toEqual({ border: "0px", padding: "0px", background: "rgba(0, 0, 0, 0)" });
  const notes = await pane.locator(".lv-home-roll-note").evaluateAll((elements) => {
    const box = document.querySelector(".lv-vault-preview-roll .lv-home-roll")!.getBoundingClientRect();
    return { bottom: Math.max(...elements.map((element) => element.getBoundingClientRect().bottom)), rollBottom: box.bottom };
  });
  expect(notes.bottom).toBeLessThanOrEqual(notes.rollBottom + 0.5);
  expect(await pane.locator(".lv-home-roll-cell").first().evaluate((element) => getComputedStyle(element).borderRightWidth)).toBe("0px");
});

test("R15/R18: 200 rows stay bounded and the filter/folder switches are measured", async ({ page }) => {
  test.setTimeout(180_000);
  await openVaultFixture(page, "many");
  await expect(page.locator(".lv-folder-row")).toHaveCount(4);
  // V401-01-fix-1: all 200 are inside folders, and not one folder opens on entry any more.
  await expect(page.locator('.lv-folder-row[aria-expanded="true"]')).toHaveCount(0);
  // The chosen row (the newest) sits in one of the four folders; the preview names it, so open that one.
  const chosenFolder = (await page.getByTestId("vault-preview").locator(".lv-vault-preview-folder").textContent())!.trim();
  await page.locator(".lv-folder-row").filter({ hasText: chosenFolder }).first().click();
  await expect(page.locator('.lv-folder-row[aria-expanded="true"]')).toHaveCount(1);
  // V433-REL: U26/FIX3 changed this on purpose: a click on a folder header chooses the header (no row carries the mark),
  // so the chosen header is what stays in view.
  await expect(page.locator('.lv-folder-row[data-selected="true"]')).toBeInViewport();
  await expect(page.locator('[data-virtualized="true"]')).toHaveCount(1);
  const folderTimes = await page.evaluate(async () => {
    const folder = document.querySelector<HTMLElement>(".lv-folder-row")!;
    const times: number[] = [];
    for (let index = 0; index < 10; index += 1) {
      const start = performance.now();
      folder.click();
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      times.push(performance.now() - start);
    }
    return times;
  });
  await expect(page.locator('[data-virtualized="true"]')).toHaveCount(1);
  const itemHeights = await page.locator(".lv-vault-list-item").evaluateAll((items) => [...new Set(items.map((item) => Math.round(item.getBoundingClientRect().height)))].sort((a, b) => a - b));
  // v5.1: folder headers are 40px and rows 74px (were 48px and 58px); still two fixed heights.
  expect(itemHeights.every((height) => height === 40 || height === 74)).toBe(true);
  const filterTimes = await page.evaluate(async () => {
    // v5.1: お気に入り is a tab beside すべて (was a facet chip).
    const favorite = [...document.querySelectorAll<HTMLElement>("[data-testid='vault-tabs'] button")].find((node) => node.textContent?.includes("お気に入り"))!;
    const times: number[] = [];
    for (let index = 0; index < 10; index += 1) {
      const start = performance.now();
      favorite.click();
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      times.push(performance.now() - start);
    }
    return times;
  });
  console.log("R15/R18_FOLDER_MS:", JSON.stringify(folderTimes));
  console.log("R15/R18_FILTER_MS:", JSON.stringify(filterTimes));
  // C11a: one slow frame under parallel load is not a regression; the median must stay under 150ms, and no
  // switch may take 500ms or more.
  const median = (values: number[]) => {
    const sorted = [...values].sort((left, right) => left - right);
    return (sorted[4]! + sorted[5]!) / 2;
  };
  expect(median(folderTimes), "folder median").toBeLessThan(150);
  expect(median(filterTimes), "favorite median").toBeLessThan(150);
  for (const value of [...folderTimes, ...filterTimes]) expect(value).toBeLessThan(500);
  await assertNoHorizontalOverflow(page);
});

test("V410-01-fix-2: a row chip at the top or bottom of the scrolled list stays whole inside the list zone", async ({ page }) => {
  await openVaultFixture(page);
  await page.setViewportSize({ width: 1440, height: 640 });
  await settle(page);
  const zone = page.locator(".lv-vault-list-zone");
  await zone.evaluate((element) => { element.scrollTop = 260; });
  await settle(page);
  const visible = await zone.evaluate((element) => {
    const zoneBox = element.getBoundingClientRect();
    const rows = [...element.querySelectorAll<HTMLElement>(".lv-vault-row")];
    const inside = rows.map((row, index) => {
      const box = row.getBoundingClientRect();
      return { index, top: box.top, bottom: box.bottom, visible: box.bottom > zoneBox.top + 1 && box.top < zoneBox.bottom - 1 };
    }).filter((row) => row.visible);
    return { first: inside[0]!.index, last: inside[inside.length - 1]!.index, count: inside.length };
  });
  expect(visible.count).toBeGreaterThan(1);
  const checkTip = async (rowIndex: number, buttonSelector: string, label: string) => {
    const button = zone.locator(".lv-vault-row").nth(rowIndex).locator(buttonSelector);
    await button.scrollIntoViewIfNeeded();
    await button.hover();
    const tip = button.locator(".lv-tip");
    await expect(tip).toHaveCSS("opacity", "1");
    const read = () => zone.evaluate((element, { rowIndex: index, selector }) => {
      const zoneBox = element.getBoundingClientRect();
      const row = element.querySelectorAll<HTMLElement>(".lv-vault-row")[index]!;
      const tipBox = row.querySelector<HTMLElement>(selector)!.querySelector<HTMLElement>(".lv-tip")!.getBoundingClientRect();
      return {
        zone: { left: zoneBox.left, top: zoneBox.top, right: zoneBox.right, bottom: zoneBox.bottom },
        tip: { left: tipBox.left, top: tipBox.top, right: tipBox.right, bottom: tipBox.bottom },
      };
    }, { rowIndex, selector: buttonSelector });
    const assertInside = (boxes: Awaited<ReturnType<typeof read>>, mode: string) => {
      expect(boxes.tip.left, `${label} ${mode}: left`).toBeGreaterThanOrEqual(boxes.zone.left - 1);
      expect(boxes.tip.right, `${label} ${mode}: right`).toBeLessThanOrEqual(boxes.zone.right + 1);
      expect(boxes.tip.top, `${label} ${mode}: top`).toBeGreaterThanOrEqual(boxes.zone.top - 1);
      expect(boxes.tip.bottom, `${label} ${mode}: bottom`).toBeLessThanOrEqual(boxes.zone.bottom + 1);
    };
    assertInside(await read(), "hover");
    // The same chip, reached by Tab: :focus-visible opens it, and the top/bottom flip still keeps it inside.
    await page.mouse.move(2, 2);
    await page.mouse.click(2, 2);
    let reached = false;
    for (let step = 0; step < 150; step += 1) {
      await page.keyboard.press("Tab");
      if (await button.evaluate((element) => element === document.activeElement)) { reached = true; break; }
    }
    expect(reached, `${label}: reached by Tab`).toBe(true);
    await expect(tip).toHaveCSS("opacity", "1");
    assertInside(await read(), "focus");
  };
  // V420-UI-1 items 6/8: the play and 開いて編集 chips are gone; the row's ♥ chip still has one, and it is the
  // one that must stay whole at the top and the bottom of the list.
  await checkTip(visible.first, ".lv-vault-fav", "first visible row favorite");
  await checkTip(visible.last, ".lv-vault-fav", "last visible row favorite");
});
