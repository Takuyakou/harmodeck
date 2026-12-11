import { expect, test, type Page } from "@playwright/test";
import { buildScenarioMidi, p10Scenario } from "../src/testing/p10SyntheticSongs";
import { dropMidi, openApp, openCapture } from "./helpers/app";

/**
 * V433 U19: MIDI の取り込みを速くする — 「解析して保存」 on the part screen (button / Ctrl+Enter) and
 * Ctrl+Enter on the result screen. The save itself is the result screen's whole-song save.
 *
 * The save notice's 「開く」 needs `CaptureView`'s `onOpenSavedProgression` wired by the app
 * (`showSavedProgressionInVault`); without it the notice has no button and that spec fails.
 * A mouse save keeps today's behaviour and opens the Deck (the U19 note saying it stays on the
 * result screen does not match this tree), so the contents comparison saves once each way.
 */

const stage = (page: Page, name: string) => page.locator(`[data-capture-stage="${name}"]`);
const workspace = (page: Page) => page.getByTestId("correction-workspace");
const saveForm = (page: Page) => workspace(page).getByTestId("correction-save-form");
const deckRows = (page: Page) => page.locator(".lv-vault-row");
const QUICK_SAVED_TITLE = "plain-8 · 1–8小節";

async function openParts(page: Page, fileName = "plain-8.mid") {
  await openApp(page);
  await openCapture(page);
  await dropMidi(page, buildScenarioMidi(p10Scenario("plain-8")), fileName);
  await expect(stage(page, "pre-analysis")).toBeVisible();
}

async function openDeck(page: Page) {
  await page.locator('[data-nav="vault"]').click();
  await expect(page.locator("#main-content")).toHaveAttribute("aria-label", "Deck");
}

async function openWorkspaceFromParts(page: Page) {
  await page.getByTestId("pre-analysis-analyze").click();
  await expect(workspace(page)).toBeVisible();
}

async function chordLabelsOf(page: Page, title: string): Promise<readonly (string | null)[]> {
  await openDeck(page);
  await deckRows(page).filter({ hasText: title }).first().getByRole("button", { name: /開いて編集/ }).click();
  await expect(page.locator("[data-progression-card-stage]")).toBeVisible();
  const labels = await page.locator("[data-chord-card]").evaluateAll((cards) =>
    cards.map((card) => card.getAttribute("aria-label")));
  // Back to the Deck list for the next row.
  await page.locator('[data-nav="vault"]').click();
  await expect(page.locator("#main-content")).toHaveAttribute("aria-label", "Deck");
  return labels;
}

test("U19 Ctrl+Enter on the part screen saves the whole song and returns to the first screen", async ({ page }) => {
  await openParts(page);
  await page.keyboard.press("Control+Enter");
  await expect(stage(page, "empty")).toBeVisible();
  await expect(page.locator(".lv-toast").filter({ hasText: `『${QUICK_SAVED_TITLE}』を Deck に保存しました` })).toBeVisible();
  await expect(stage(page, "pre-analysis")).toHaveCount(0);
  await openDeck(page);
  await expect(deckRows(page)).toHaveCount(1);
  await expect(deckRows(page)).toContainText(QUICK_SAVED_TITLE);
});

test("U19 the 解析して保存 button saves the same thing", async ({ page }) => {
  await openParts(page);
  const button = page.getByTestId("pre-analysis-analyze-and-save");
  await expect(button).toContainText("解析して保存");
  await expect(button).toContainText("Ctrl+Enter");
  await button.click();
  await expect(stage(page, "empty")).toBeVisible();
  await openDeck(page);
  await expect(deckRows(page)).toHaveCount(1);
  await expect(deckRows(page)).toContainText(QUICK_SAVED_TITLE);
});

test("U19 the quick save and the result screen's 曲全体を保存 save the same chords", async ({ page }) => {
  await openParts(page);
  await page.keyboard.press("Control+Enter");
  await expect(stage(page, "empty")).toBeVisible();

  // The same MIDI again, saved from the result screen by the mouse with its own name.
  await openCapture(page);
  await dropMidi(page, buildScenarioMidi(p10Scenario("plain-8")), "plain-8.mid");
  // A drop on a screen that has just saved may ask what to do with the file it still remembers; replace it.
  const replace = page.getByRole("button", { name: "入れ替える" });
  // The read of the dropped file finishes a moment later, so wait for either the dialog or the parts screen.
  await Promise.race([replace.waitFor({ state: "visible", timeout: 3000 }).catch(() => undefined), page.waitForTimeout(2500)]);
  if (await replace.count()) await replace.click();
  await expect(stage(page, "pre-analysis")).toBeVisible();
  await openWorkspaceFromParts(page);
  await saveForm(page).getByTestId("correction-save-name").fill("U19 手で保存");
  await saveForm(page).getByTestId("correction-save-direct").click();
  await expect(page.locator("#main-content")).toHaveAttribute("aria-label", "Deck");

  const quickSaved = await chordLabelsOf(page, QUICK_SAVED_TITLE);
  const handSaved = await chordLabelsOf(page, "U19 手で保存");
  expect(quickSaved.length).toBeGreaterThan(0);
  expect(handSaved).toEqual(quickSaved);
});

test("U19 a second Ctrl+Enter while it saves saves one progression", async ({ page }) => {
  await openParts(page);
  await page.locator("body").evaluate((body) => {
    for (let index = 0; index < 2; index += 1) {
      body.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, bubbles: true, cancelable: true }));
    }
  });
  await expect(stage(page, "empty")).toBeVisible();
  await openDeck(page);
  await expect(deckRows(page)).toHaveCount(1);
});

test("U19 Ctrl+Enter on the result screen saves the whole song and goes to the next MIDI", async ({ page }) => {
  await openParts(page);
  await openWorkspaceFromParts(page);
  await expect(saveForm(page).getByTestId("correction-save-shortcut")).toContainText("Ctrl+Enter 保存して次の MIDI へ");
  await page.keyboard.press("Control+Enter");
  await expect(stage(page, "empty")).toBeVisible();
  await expect(page.locator(".lv-toast").filter({ hasText: `『${QUICK_SAVED_TITLE}』を Deck に保存しました` })).toBeVisible();
  await openDeck(page);
  await expect(deckRows(page)).toHaveCount(1);
});

test("U19 Ctrl+Enter with a range saves that range and keeps the result screen", async ({ page }) => {
  await openParts(page);
  await openWorkspaceFromParts(page);
  await workspace(page).getByTestId("correction-segment").first().click();
  await expect(workspace(page).getByTestId("correction-range-band")).toBeVisible();
  await expect(saveForm(page).getByTestId("correction-save-shortcut")).toContainText("Ctrl+Enter 保存");
  await expect(saveForm(page).getByTestId("correction-save-shortcut")).not.toContainText("次の MIDI へ");
  await page.keyboard.press("Control+Enter");
  await expect(workspace(page)).toBeVisible();
  await expect(saveForm(page).getByTestId("correction-save-range")).toContainText("保存済み");
  await openDeck(page);
  await expect(deckRows(page)).toHaveCount(1);
});

test("U19 Enter alone does not save, and a dialog over the screen takes Ctrl+Enter", async ({ page }) => {
  await openParts(page);
  // Enter alone is the screen's own 「解析する」.
  await page.keyboard.press("Enter");
  await expect(workspace(page)).toBeVisible();
  await expect(page.locator(".lv-toast").filter({ hasText: "Deck に保存しました" })).toHaveCount(0);
  await openDeck(page);
  await expect(deckRows(page)).toHaveCount(0);

  // A drop onto the loaded song opens a confirmation window; the screen's key waits until it closes.
  // (The analysis stays with the screen while it is away, so this starts from a fresh page.)
  await page.goto("/");
  await openCapture(page);
  await dropMidi(page, buildScenarioMidi(p10Scenario("plain-8")), "plain-8.mid");
  // A drop on a screen that has just saved may ask what to do with the file it still remembers; replace it.
  const replace = page.getByRole("button", { name: "入れ替える" });
  // The read of the dropped file finishes a moment later, so wait for either the dialog or the parts screen.
  await Promise.race([replace.waitFor({ state: "visible", timeout: 3000 }).catch(() => undefined), page.waitForTimeout(2500)]);
  if (await replace.count()) await replace.click();
  await expect(stage(page, "pre-analysis")).toBeVisible();
  await dropMidi(page, buildScenarioMidi(p10Scenario("plain-8")), "plain-8.mid");
  const dialog = page.getByRole("dialog", { name: "MIDI を読み込みます" });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Control+Enter");
  await expect(dialog).toBeVisible();
  await expect(workspace(page)).toHaveCount(0);
  await dialog.getByRole("button", { name: "やめる" }).click();
  await expect(stage(page, "pre-analysis")).toBeVisible();
});

test("U19 the save notice's 開く opens the saved progression in the Deck", async ({ page }) => {
  await openParts(page);
  await page.keyboard.press("Control+Enter");
  await expect(stage(page, "empty")).toBeVisible();
  const toast = page.locator(".lv-toast").filter({ hasText: `『${QUICK_SAVED_TITLE}』を Deck に保存しました` });
  await toast.getByRole("button", { name: "開く" }).click();
  await expect(page.locator("#main-content")).toHaveAttribute("aria-label", "Deck");
  await expect(deckRows(page).filter({ hasText: QUICK_SAVED_TITLE })).toHaveCount(1);
});
