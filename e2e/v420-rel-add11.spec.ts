import { expect, test } from "@playwright/test";
import { openApp, openTextCapture } from "./helpers/app";
import { installDojoPianoProbe, pianoNotes } from "./helpers/dojoPianoProbe";

/**
 * V420-REL 1-8: the text intake reads `add9` / `add11` / `add13` — the added note sounds, the 9th does not
 * appear for an added 11, and the two `( … )` chords of one bar are both read. Saving keeps the written name.
 */
const SHEET = [
  "| Bbmaj9 Am7 | Gm7(add11) Fmaj9 B9(#11) |",
  "| Bbmaj9 Am7 | Gm7(add11) D13sus4 |",
  "| Bbm9 Eb6/9/Bb | Bbm7 B7(b13) |",
  "| Bbm9 Am7 | Gm7(add11) Fmaj9 |",
].join("\n");

const pitchClasses = (notes: readonly number[]) => notes.map((note) => ((note % 12) + 12) % 12).sort((left, right) => left - right);

test("V420-REL 1-8: add11 reads, and the 9th never sounds", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await installDojoPianoProbe(page);
  await page.addInitScript(() => localStorage.setItem("loop-vault:preview-sound:v1", JSON.stringify({ version: 1, sound: "piano" })));
  await openApp(page);
  const capture = await openTextCapture(page);
  await capture.getByTestId("text-progression-input").fill(SHEET);

  // No repair list, and the count reads the whole sheet as eight bars.
  await expect(capture.getByTestId("text-save-error-count")).toHaveCount(0);
  await expect(capture.getByTestId("text-preview-count")).toHaveText(/^8 小節 · \d+ コード$/);
  // The second bar's first card is the added 11 (the card keeps the written name).
  const cards = capture.getByTestId("text-preview-band");
  await expect(cards.nth(2)).toHaveAttribute("data-chord", "Gm7(add11)");
  await expect(cards.nth(2)).toContainText("Gm7(add11)");

  const before = (await pianoNotes(page)).length;
  await cards.nth(2).click();
  await expect.poll(async () => pitchClasses((await pianoNotes(page)).slice(before))).not.toContain(9);

  // Saved and opened again: the name and the sound are the same.
  await capture.getByTestId("text-progression-name").fill("add11 の確認");
  await capture.getByTestId("text-progression-save").click();
  await expect(page.locator("#main-content")).toHaveAttribute("aria-label", "Deck", { timeout: 30_000 }); // V432-2 U16: the screen word is Deck now (was Vault)
  const preview = page.getByTestId("vault-preview");
  await expect(preview).toContainText("Gm7(add11)");
  await preview.getByRole("button", { name: /開いて編集/ }).click();
  const chord = page.locator('[data-testid="correction-card"][aria-label*="Gm7(add11)"]').first();
  await expect(chord).toBeVisible({ timeout: 30_000 });
  const beforeVault = (await pianoNotes(page)).length;
  await chord.click();
  await expect.poll(async () => pitchClasses((await pianoNotes(page)).slice(beforeVault))).not.toContain(9);
});
