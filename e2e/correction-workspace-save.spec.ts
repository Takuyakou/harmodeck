import { expect, test, type Page } from "@playwright/test";
import { buildScenarioMidi, p10Scenario } from "../src/testing/p10SyntheticSongs";
import { dialogButtons, dropMidi, openApp, openCapture, openRecommendedRanges } from "./helpers/app";
import { practiceFromVault } from "./helpers/practice";

/**
 * P10.0-06: saving from the correction workspace (spec v2.4 §10.1).
 * V410-01-fix-1: the form's own name is used by one click; no save popover and no save-by-section menu remain.
 */

async function importScenario(page: Page, id: string) {
  await openApp(page);
  await openCapture(page);
  await dropMidi(page, buildScenarioMidi(p10Scenario(id)), `${id}.mid`);
  await expect(page.locator('[data-capture-stage="pre-analysis"]')).toBeVisible();
  await page.getByTestId("pre-analysis-analyze").click();
  await expect(page.getByTestId("correction-workspace")).toBeVisible();
}

const workspace = (page: Page) => page.getByTestId("correction-workspace");
const saveForm = (page: Page) => workspace(page).getByTestId("correction-save-form");

async function saveDirect(page: Page, title: string) {
  await saveForm(page).getByTestId("correction-save-name").fill(title);
  await saveForm(page).getByTestId("correction-save-direct").click();
  await expect(page.locator("#main-content")).toHaveAttribute("aria-label", "Deck"); // V432-2 U16: the screen word is Deck now (was Vault)
  await expect(page.getByTestId("vault-preview")).toBeVisible();
}

async function openFirstSaved(page: Page) {
  await page.locator(".lv-vault-row").first().getByRole("button", { name: /開いて編集/ }).click();
  await expect(page.locator("[data-progression-detail-view]")).toBeVisible();
}

test("P10.0-06 one click saves the chosen range with the form's name and opens it in the Vault", async ({ page }) => {
  await importScenario(page, "plain-8");
  await workspace(page).getByTestId("correction-card").first().click();
  await workspace(page).getByTestId("correction-mode-edit").click();
  await workspace(page).getByTestId("correction-add-note").click();
  await workspace(page).getByRole("group", { name: "足す音を選ぶ" }).getByRole("button").nth(1).click();

  await workspace(page).getByTestId("correction-segment").first().click();
  await expect(saveForm(page).getByTestId("correction-save-range")).toContainText("1〜8小節（8コード）・ループもこの範囲");
  await expect(saveForm(page).getByTestId("save-progression-note")).toHaveText("保存すると、外した音は戻せなくなります");
  // One button, one name field, no second popover.
  await expect(saveForm(page).getByTestId("correction-save-direct")).toContainText("Deck に保存"); // V432-2 U16: the screen word is Deck now (was Vault)
  await expect(page.locator('form[role="dialog"]:has(input[name="progression-title"])')).toHaveCount(0);
  const names = await saveForm(page).locator(".lv-cw-save-names").textContent();
  await saveDirect(page, "P10 作業場から保存");
  await expect(page.locator(".lv-vault-row")).toHaveCount(1);
  await expect(page.locator(".lv-vault-row").getByText("P10 作業場から保存")).toBeVisible();
  await openFirstSaved(page);
  // The saved chords are the workspace's names, in order.
  for (const name of (names ?? "").split(/\s+/).filter(Boolean).slice(0, 4)) await expect(page.locator("[data-progression-detail-view]")).toContainText(name);
});

test("P10.0-06 recommended ranges, Shift+arrows and the whole song save", async ({ page }) => {
  await importScenario(page, "plain-8");
  await openRecommendedRanges(page);
  const recommended = workspace(page).getByTestId("correction-recommended").getByRole("button");
  await expect(recommended.first()).toBeVisible();
  const label = (await recommended.first().locator("b").textContent())!;
  await recommended.first().click();
  await expect(saveForm(page).getByTestId("correction-save-range")).toContainText(label);
  await saveDirect(page, "おすすめの範囲から");

  // Back in the workspace: Shift+→ on the chosen card starts a range at that bar and grows it a bar at a time.
  await openCapture(page);
  await dropMidi(page, buildScenarioMidi(p10Scenario("plain-8")), "plain-8.mid");
  await page.getByTestId("pre-analysis-analyze").click();
  await expect(workspace(page)).toBeVisible();
  const cards = workspace(page).getByTestId("correction-card");
  await cards.nth(0).click();
  await page.keyboard.press("Shift+ArrowRight");
  await page.keyboard.press("Shift+ArrowRight");
  await expect(saveForm(page).getByTestId("correction-save-range")).toContainText("1〜3小節（3コード）・ループもこの範囲");
  await expect(cards.nth(4)).toHaveAttribute("data-out-of-range", "true");
  await saveDirect(page, "選んだ範囲");
  await expect(page.locator(".lv-vault-row")).toHaveCount(2);
});

test("P10.0-06 saving with a one-note card shows why and where; leaving with edits asks first", async ({ page }) => {
  await importScenario(page, "plain-8");
  const cards = workspace(page).getByTestId("correction-card");
  await cards.nth(2).click();
  await workspace(page).getByTestId("correction-mode-edit").click();
  const list = workspace(page).getByTestId("correction-note-list");
  const used = list.getByRole("button", { name: "外す" });
  while (await used.count() > 1) await used.first().click();

  await workspace(page).getByTestId("correction-segment").first().click();
  await saveForm(page).getByTestId("correction-save-direct").click();
  const problems = saveForm(page).getByTestId("correction-save-problems");
  await expect(problems).toContainText("2音以上にしてください：3小節の");
  await expect(page.locator('form[role="dialog"]')).toHaveCount(0);
  await expect(saveForm(page).getByTestId("correction-save-direct")).toBeDisabled();
  await cards.nth(0).click();
  await problems.getByRole("button", { name: "このカードへ" }).click();
  await expect(cards.nth(2)).toHaveAttribute("aria-pressed", "true");

  // Unsaved changes (P10.0-07 text): another MIDI asks first, and 戻る keeps the workspace.
  const edits = Number((await workspace(page).getByTestId("correction-edit-count").locator("b").textContent()) ?? "0");
  await workspace(page).getByTestId("correction-another-midi").click();
  const confirm = page.getByRole("dialog", { name: "保存していない変更があります" });
  await expect(confirm).toBeVisible();
  await expect(confirm).toContainText(`この曲で直した内容のうち、${edits} 件をまだ Deck に保存していません。このまま開くと、その変更は消えます。`); // V432-2 U16: the screen word is Deck now (was Vault)
  await expect(confirm.getByRole("button", { name: "保存しない" })).toBeVisible();
  await expect(confirm.getByRole("button", { name: "戻る" })).toBeFocused();
  await confirm.getByRole("button", { name: "戻る" }).click();
  await expect(workspace(page)).toBeVisible();
  // Leaving the page asks too, with 「移る」.
  await page.locator('[data-nav="vault"]').click();
  const leave = page.getByRole("dialog", { name: "保存していない変更があります" });
  await expect(leave).toContainText("このまま移ると、その変更は消えます。");
  await expect(leave).not.toContainText(/破棄|直しがあります/);
  const looks = await dialogButtons(leave);
  expect(looks.map((look) => look.text)).toEqual(["保存しない", "戻るEsc", "保存して移る"]);
  for (const look of looks) expect(look.visible, look.text).toBe(true);
  await expect(leave.getByRole("button", { name: "保存しない" })).toHaveClass(/\blv-dlg-danger\b/);
  await expect(leave.getByRole("button", { name: "保存して移る" })).toHaveClass(/\blv-dlg-primary\b/);
  await expect(leave.getByRole("button", { name: "戻る" })).toBeFocused();
  await leave.getByRole("button", { name: "保存しない" }).click();
  await expect(page.locator("#main-content")).toHaveAttribute("aria-label", "Deck"); // V432-2 U16: the screen word is Deck now (was Vault)
});

test("R6 Capture leave can return to the real save form without saving or losing edits", async ({ page }) => {
  await importScenario(page, "plain-8");
  const work = workspace(page);
  const card = work.getByTestId("correction-card").first();
  await card.click();
  await work.getByTestId("correction-mode-edit").click();
  await work.getByTestId("correction-add-note").click();
  await work.getByRole("group", { name: "足す音を選ぶ" }).getByRole("button").nth(1).click();
  await work.getByTestId("correction-segment").first().click();
  const form = saveForm(page);
  const title = form.getByTestId("correction-save-name");
  const range = await form.getByTestId("correction-save-range").innerText();
  const edited = await work.getByTestId("correction-edit-count").innerText();
  const name = "未保存で保存欄へ戻る検証";
  await title.fill(name);
  const deckLink = page.locator('[data-nav="vault"]');
  const dialog = page.getByRole("dialog", { name: "保存していない変更があります" });
  await deckLink.click();
  await expect(dialog.getByRole("button", { name: "戻る" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(deckLink).toBeFocused();
  await expect(title).toHaveValue(name);

  await deckLink.click();
  await dialog.getByRole("button", { name: "保存して移る" }).click();
  await expect(dialog).toBeHidden();
  await expect(title).toBeFocused();
  await expect(title).toHaveValue(name);
  await expect(form.getByTestId("correction-save-range")).toHaveText(range);
  await expect(work.getByTestId("correction-edit-count")).toHaveText(edited);
  await expect(form.getByTestId("correction-save-direct")).toBeEnabled();

  await deckLink.click();
  await dialog.getByRole("button", { name: "保存しない" }).click();
  await expect(page.locator("#main-content")).toHaveAttribute("aria-label", "Deck");
  await expect(page.locator(".lv-vault-row").filter({ hasText: name })).toHaveCount(0);
});

test("V410-01-fix-1: the save popover, 保存先を選ぶ and 区切りごとに保存 are gone", async ({ page }) => {
  await importScenario(page, "long-64"); // 9 segments, 4 different
  await expect(saveForm(page).getByTestId("correction-save-direct")).toBeVisible();
  await expect(saveForm(page).getByRole("button", { name: "保存先を選ぶ" })).toHaveCount(0);
  await expect(saveForm(page).getByTestId("correction-save-by-section")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /区切りごとに保存/ })).toHaveCount(0);
  await expect(page.getByRole("menuitem", { name: /今ある曲へ追加/ })).toHaveCount(0);
});

test("P10.2 addendum 2: the whole song saves by one click and opens on its progression page", async ({ page }) => {
  await importScenario(page, "long-64"); // 65 bars, 97 chords
  const cards = await workspace(page).locator(".lv-cw-ov-card").count();
  await expect(saveForm(page).getByTestId("correction-save-range")).toContainText("曲全体");
  await saveDirect(page, "長い進行");
  await openFirstSaved(page);
  const chordCards = page.locator("[data-progression-card-stage] [data-chord-card]");
  expect(await chordCards.count()).toBeGreaterThan(0);
  await page.getByRole("radio", { name: "全体", exact: true }).click();
  await expect(chordCards).toHaveCount(cards);
});

test("P10.3 §7: in Voicing Loop with 「保存した音」, the one chord without saved notes is filled and marked", async ({ page }) => {
  test.setTimeout(90_000);
  await importScenario(page, "long-64");
  await saveDirect(page, "長い進行");
  await openFirstSaved(page);
  await practiceFromVault(page, "Voicing Loop");
  const loop = page.getByTestId("voicing-loop-workspace");
  await expect(page.getByTestId("voicing-loop-saved-availability")).toHaveText("96/97");
  await loop.getByTestId("voicing-loop-source-group").locator("summary").click();
  await loop.getByRole("radio", { name: "保存した音" }).click();
  const events = loop.getByTestId("voicing-loop-event");
  await expect(events).toHaveCount(97);
  await expect(events.nth(96)).toHaveAccessibleDescription(/代わりの形で鳴らしています/);
  await expect(events.nth(96)).toHaveAttribute("data-auto-fallback", "true");
  const filled = await events.evaluateAll((items) => items.filter((item) => item.getAttribute("aria-description")?.includes("代わりの形で鳴らしています")).length);
  expect(filled).toBe(1);
});
