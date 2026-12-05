import { expect, test, type Page } from "@playwright/test";
import { analyzeCurrentMidi, chooseFirstCandidate, loadMidiForPreAnalysis, openApp } from "./helpers/app";
import { createMidiFixture } from "./helpers/midiFixture";

/** V420-UI-3: the screens for the lead to look at (not baselines), 1440×900. */
const SHOTS = "D:/dev/lv-handoff/done/V420-UI-3-shots";

const shot = (page: Page, name: string) => page.screenshot({ path: `${SHOTS}/${name}.png` });

test("V420-UI-3 shots: the parts step, the result, the save panel and the Vault's roll", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp(page);
  await loadMidiForPreAnalysis(page, createMidiFixture({ bars: 12, voiceCount: 3 }), "ui3-shots.mid");

  // ②: the band at the bottom (with キャンセル) and 曲全体 with − ＋ beside it.
  await shot(page, "01-parts-band");
  const head = page.locator(".lv-pa-overview-head");
  await head.screenshot({ path: `${SHOTS}/02-overview-head.png` });
  await shot(page, "03-parts-screen");

  await analyzeCurrentMidi(page);
  // 解析の後: 曲 / 共通 (the fixed song BPM and the two tempos).
  await page.locator(".lv-cw-bar").screenshot({ path: `${SHOTS}/04-result-tempo.png` });
  await shot(page, "05-result-screen");

  // おすすめの範囲を開いた所.
  await chooseFirstCandidate(page);
  await shot(page, "06-recommended-open");

  // 保存の窓: the three states of the mock (A closed, B open, C switch on and closed).
  const form = page.getByTestId("correction-save-form");
  await form.scrollIntoViewIfNeeded();
  await shot(page, "07-save-closed");
  const advanced = form.getByTestId("correction-save-advanced-toggle");
  if (await advanced.getAttribute("aria-expanded") !== "true") await advanced.click();
  await page.waitForTimeout(300);
  await shot(page, "08-save-open");
  const switched = form.getByTestId("source-bassline-switch");
  if (await switched.isVisible()) await switched.click();
  await advanced.click();
  await page.waitForTimeout(300);
  await shot(page, "09-save-switch-closed");

  // Save it, so the Vault has a row whose roll shows the joined notes.
  await form.getByTestId("correction-save-name").fill("V420-UI-3 見本");
  await form.getByTestId("correction-save-direct").click();
  await expect(page.getByTestId("vault-preview")).toBeVisible();
  await shot(page, "10-vault-screen");
  const roll = page.getByTestId("home-loop-roll").first();
  if (await roll.isVisible()) await roll.screenshot({ path: `${SHOTS}/11-vault-roll.png` });
});
