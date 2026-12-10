import { expect, test, type Page } from "@playwright/test";
import { openTextCapture } from "./helpers/app";

// V432-2 U16 (author's decision): the screen once called Vault is called Deck. Only the words people see change;
// data-nav="vault", the data-testid names and the stored keys stay as they are.

const palette = (page: Page) => page.getByRole("dialog", { name: "探す" });
const searchInput = (page: Page) => page.getByTestId("command-palette-input");
const shot = (name: string) => `p89-generated/v432-run/u16-${name}.png`;

// "Loop Vault" is the old app name, not the screen; it is not part of U16.
async function visibleVaultWords(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const re = /(?<!Loop )(?<![A-Za-z0-9_])Vault(?![A-Za-z0-9_])/;
    const hits: string[] = [];
    for (const line of document.body.innerText.split("\n")) if (re.test(line)) hits.push(`text: ${line.trim()}`);
    for (const el of document.querySelectorAll("[aria-label], [title], [placeholder], [alt]")) {
      for (const attr of ["aria-label", "title", "placeholder", "alt"]) {
        const value = el.getAttribute(attr);
        if (value && re.test(value)) hits.push(`${attr}: ${value}`);
      }
    }
    return hits;
  });
}

async function saveProgression(page: Page, name: string, chords: string) {
  const capture = await openTextCapture(page);
  await capture.getByTestId("text-progression-input").fill(`| ${chords} |`);
  await capture.getByTestId("text-progression-name").fill(name);
  await expect(capture.getByTestId("text-progression-save")).toContainText("Deck に保存");
  await capture.getByTestId("text-progression-save").click();
  await expect(page.locator("#main-content")).toHaveAttribute("aria-label", "Deck");
}

test("U16 the sidebar, the header and every screen say Deck, never Vault", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await saveProgression(page, "夜のループ", "Dm7 | G7 | Cmaj7 | A7");
  await page.screenshot({ path: shot("deck-after-save") });

  const deckNav = page.locator('.lv-sidebar [data-nav="vault"]');
  await expect(deckNav).toHaveAccessibleName(/^Deck/);
  await expect(page.locator(".lv-sidebar").getByRole("button", { name: "Vault" })).toHaveCount(0);

  for (const nav of ["home", "capture", "vault", "voicing-loop", "chord-dojo", "bass-practice", "custom-drill", "settings"]) {
    await page.locator(`.lv-sidebar [data-nav="${nav}"]`).click();
    if (nav === "vault") await expect(page.locator(".lv-app-header-title")).toHaveText("Deck");
    await page.evaluate(() => Promise.all((document.getElementById("main-content")?.getAnimations() ?? [])
      .map((animation) => animation.finished.catch(() => undefined))));
    expect(await visibleVaultWords(page), nav).toEqual([]);
    await page.screenshot({ path: shot(`screen-${nav}`) });
  }
});

test("U16 the Deck's delete window says Deck", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await saveProgression(page, "夜のループ", "Dm7 | G7 | Cmaj7 | A7");
  await page.locator(".lv-vault-row").filter({ hasText: "夜のループ" }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "進行を削除" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("この進行を Deck から削除します。");
  expect(await visibleVaultWords(page)).toEqual([]);
  await page.screenshot({ path: shot("deck-delete-dialog") });
});

test("U16 the search palette finds the Deck by Deck and by vault", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await saveProgression(page, "夜のループ", "Dm7 | G7 | Cmaj7 | A7");
  await page.locator('.lv-sidebar [data-nav="home"]').click();
  for (const word of ["Deck", "deck", "vault", "Vault"]) {
    await page.keyboard.press("Control+k");
    await expect(palette(page)).toBeVisible();
    await searchInput(page).fill(word);
    await expect(palette(page).getByRole("option", { name: "Deck", exact: true }), word).toHaveCount(1);
    await expect(palette(page).getByRole("option", { name: "Deck で探す", exact: true }), word).toHaveCount(1);
    if (word === "Deck") await page.screenshot({ path: shot("palette-deck") });
    await page.keyboard.press("Escape");
    await expect(palette(page)).toHaveCount(0);
  }
  await page.keyboard.press("Control+k");
  await searchInput(page).fill("vault");
  await palette(page).getByRole("option", { name: "Deck", exact: true }).click();
  await expect(page.locator(".lv-app-header-title")).toHaveText("Deck");
  await expect(page.locator('[data-nav="vault"]')).toHaveAttribute("aria-current", "page");
});
