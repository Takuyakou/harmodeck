import { expect, test, type Page } from "@playwright/test";
import { openTextCapture } from "./helpers/app";

/**
 * V432-R review #29: the screen behind does nothing with a key while a dialog is open over it, or while the IME is
 * composing. Here: the text intake's Delete / Backspace on the card under the pointer.
 */
async function intakeWithCards(page: Page) {
  const capture = await openTextCapture(page);
  await capture.getByTestId("text-progression-input").fill("| C | F | G | Am |");
  const cards = capture.locator("[data-card-start]");
  await expect(cards).toHaveCount(4);
  return { capture, cards };
}

test("Delete on the hovered card does nothing while a dialog is open; it deletes once the dialog is closed", async ({ page }) => {
  const { capture, cards } = await intakeWithCards(page);
  await capture.getByTestId("text-help").click();
  await expect(page.getByTestId("text-help-face")).toBeVisible();
  // The first card stays uncovered by the help face.
  await cards.nth(0).hover();
  await page.keyboard.press("Delete");
  await expect(cards).toHaveCount(4);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("text-help-face")).toHaveCount(0);
  await cards.nth(1).hover();
  await page.keyboard.press("Delete");
  await expect(cards).toHaveCount(3);
});

test("Backspace while the IME is composing in the input does not delete the hovered card", async ({ page }) => {
  const { capture, cards } = await intakeWithCards(page);
  const input = capture.getByTestId("text-progression-input");
  await input.focus();
  await cards.nth(1).hover();
  await input.evaluate((node) => {
    node.dispatchEvent(new KeyboardEvent("keydown", { key: "Backspace", isComposing: true, bubbles: true, cancelable: true }));
  });
  await expect(cards).toHaveCount(4);
  await expect(input).toHaveValue("| C | F | G | Am |");
});
