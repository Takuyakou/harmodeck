import { expect, test, type Page } from "@playwright/test";
import { buildScenarioMidi, p10Scenario } from "../src/testing/p10SyntheticSongs";
import { analyzeCurrentMidi, dropMidi, openApp, openCapture } from "./helpers/app";

const dirtyDialog = (p: Page) => p.getByRole("dialog", { name: "保存していない変更があります" });
const work = (p: Page) => p.getByTestId("correction-workspace");
const form = (p: Page) => p.getByTestId("correction-save-form");
const nav = (p: Page, value: string) => p.locator(`[data-nav="${value}"]`);

async function dirtyCapture(page: Page) {
  await openApp(page, "?p104=none&p12=no-midi");
  await openCapture(page);
  await dropMidi(page, buildScenarioMidi(p10Scenario("plain-8")), "保存確認用の合成MIDI.mid");
  await analyzeCurrentMidi(page);
}

async function changeCard(page: Page, index: number) {
  const card = work(page).getByTestId("correction-card").nth(index);
  await card.click();
  await work(page).getByTestId("correction-mode-edit").click();
  const manual = work(page).getByTestId("correction-note-list").locator('[data-kind="manual"]');
  const count = await manual.count();
  for (const pc of [1, 3, 6, 8, 10, 0, 2, 4, 5, 7, 9, 11]) {
    await work(page).getByTestId("correction-add-note").click();
    await work(page).getByRole("group", { name: "足す音を選ぶ" }).getByRole("button").nth(pc).click();
    if (await manual.count() > count) break;
  }
  await expect(manual).toHaveCount(count + 1);
  return card;
}

async function reviewBeforeLeaving(page: Page, to = "home") {
  await nav(page, to).click();
  await expect(dirtyDialog(page)).toBeVisible();
  await dirtyDialog(page).getByRole("button", { name: "保存して移る" }).click();
  await expect(dirtyDialog(page)).toBeHidden();
  await expect(form(page).getByTestId("correction-save-name")).toBeFocused();
}

test("R6 complete Capture save goes to the original destination with exactly one named record", async ({ page }) => {
  await dirtyCapture(page);
  await changeCard(page, 0);
  const title = "合成: 曲全体を保存してホームへ";
  await form(page).getByTestId("correction-save-name").fill(title);
  await reviewBeforeLeaving(page);
  await expect(form(page).getByTestId("correction-save-range")).toContainText("曲全体");
  await expect(form(page).getByTestId("correction-save-name")).toHaveValue(title);
  const save = form(page).getByRole("button", { name: "曲全体を保存して移る", exact: true });
  await save.click();
  await expect(nav(page, "home")).toHaveAttribute("aria-current", "page");
  await expect(work(page)).toHaveCount(0);
  await nav(page, "vault").click();
  await expect(page.locator(".lv-vault-row").filter({ hasText: title })).toHaveCount(1);
});

test("R6 selected-range durable save stays in Capture and keeps outside edits protected", async ({ page }) => {
  await dirtyCapture(page);
  const outside = await changeCard(page, 6);
  const outsideNotes = await work(page).getByTestId("correction-note-list").locator('[data-kind="manual"]').allTextContents();
  const inside = await changeCard(page, 0);
  await inside.click();
  await page.keyboard.press("Shift+ArrowRight");
  await expect(form(page).getByTestId("correction-save-range")).toContainText("1〜2小節");
  const title = "合成: 選択範囲だけを保存";
  await form(page).getByTestId("correction-save-name").fill(title);
  await reviewBeforeLeaving(page);
  await form(page).getByRole("button", { name: "この範囲だけ保存", exact: true }).click();
  await expect(form(page).getByTestId("correction-save-range")).toContainText("保存済み");
  await expect(nav(page, "capture")).toHaveAttribute("aria-current", "page");
  await outside.click();
  await expect(work(page).getByTestId("correction-note-list").locator('[data-kind="manual"]')).toHaveText(outsideNotes);
  await nav(page, "home").click();
  await expect(dirtyDialog(page)).toBeVisible();
  await dirtyDialog(page).getByRole("button", { name: "保存しない", exact: true }).click();
  await expect(nav(page, "home")).toHaveAttribute("aria-current", "page");
  await nav(page, "vault").click();
  await expect(page.locator(".lv-vault-row").filter({ hasText: title })).toHaveCount(1);
});

test("R6 Esc in either leave step keeps the named draft and does not save", async ({ page }) => {
  await dirtyCapture(page);
  await changeCard(page, 0);
  const title = "合成: 保存前にキャンセル";
  const name = form(page).getByTestId("correction-save-name");
  await name.fill(title);
  const home = nav(page, "home");
  await home.click();
  await expect(dirtyDialog(page).getByRole("button", { name: /^戻る/ })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dirtyDialog(page)).toBeHidden();
  await expect(home).toBeFocused();
  await expect(name).toHaveValue(title);
  await reviewBeforeLeaving(page);
  await page.keyboard.press("Escape");
  await expect(form(page).getByTestId("capture-leave-save-prompt")).toBeHidden();
  await expect(home).toBeFocused();
  await expect(name).toHaveValue(title);
  await home.click();
  await dirtyDialog(page).getByRole("button", { name: "保存しない", exact: true }).click();
  await nav(page, "vault").click();
  await expect(page.locator(".lv-vault-row").filter({ hasText: title })).toHaveCount(0);
});
