import { expect, test, type Page } from "@playwright/test";
import { openDojo } from "./helpers/p12";
import { createSavedProgression } from "./helpers/app";
import { startPracticeFromRow } from "./helpers/voicingLoopPicker";
import { emptyHarmonyLabFile } from "../src/domain/harmonyLab/types";

async function resume(page: Page, id: string, target: string, via: string) {
  const band = page.getByTestId(id);
  await expect(band).toHaveCSS("cursor", "pointer");
  await band.locator(via).click();
  await expect(page.locator(target)).toBeVisible({ timeout: 15_000 });
}

for (const via of ["Enter", "click"]) {
  test("Chord Dojo standard practice via " + via, async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("loop-vault:dojo-recent:v1", JSON.stringify({
      version: 1, entries: [{ kind: "standard", id: "ii-v-i-major", key: 0, random: false, at: new Date().toISOString() }],
    })));
    await openDojo(page, "no-midi", "theme");
    await expect(page.getByTestId("home-standard-last")).toContainText("ii–V–I");
    await expect(page.getByTestId("home-resume")).toHaveCount(0);
    await page.locator('[data-nav="home"]').click();
    const card = page.getByTestId("home-continue");
    await expect(card).toHaveAttribute("data-continue-kind", "chord-dojo");
    if (via === "Enter") await page.keyboard.press("Enter");
    else await card.locator("[data-home-resume]").click();
    await expect(page.locator("[data-dojo-screen=practice]")).toBeVisible();
  });

  test("Chord Dojo without recent practice via " + via, async ({ page }) => {
    await openDojo(page, "no-midi");
    await expect(page.getByTestId("home-resume")).toHaveCount(0);
    const guide = page.getByTestId("home-guide-levels");
    if (via === "Enter") await guide.press("Enter");
    else await guide.click();
    await expect(page.getByTestId("guided-course")).toBeVisible();
  });

}

for (const via of [".lv-resume-band-title", ".lv-resume-band-action button"]) {
  test("Harmony Lab via " + via, async ({ page }) => {
    await page.addInitScript(file => localStorage.setItem("loop-vault:harmony-lab-v1:data", JSON.stringify({
      ...file, lastResume: { unitId: "dominant-seventh", drillId: "major-form1", key: 7, mode: "recall", at: new Date().toISOString() },
    })), emptyHarmonyLabFile());
    await openDojo(page, "no-midi");
    await page.getByTestId("home-harmony-lab").getByRole("button", { name: "和声ラボ", exact: true }).click();
    await resume(page, "harmony-lab-map-resume", "[data-testid=harmony-lab-view]", via);
  });

  test("Voicing Loop via " + via, async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto("/?p528Direct=1");
    await createSavedProgression(page, "Resume test");
    const nav = page.locator('[data-nav="voicing-loop"]');
    await nav.click();
    await startPracticeFromRow(page, page.getByTestId("voicing-loop-progression-row").first());
    await expect(page.getByTestId("voicing-loop-current-panel")).toBeVisible();
    await nav.click();
    await resume(page, "voicing-loop-resume", "[data-testid=voicing-loop-current-panel]", via);
  });

  test("Bass Practice via " + via, async ({ page }) => {
    test.setTimeout(60_000);
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    await page.locator('[data-nav="bass-practice"]').click();
    await expect(page.getByTestId("bass-practice-home")).toBeVisible();
    await page.locator("[data-testid='bass-home-card'][data-mode='degree']").click();
    const view = page.getByTestId("degree-echo-view");
    await view.getByTestId("degree-listen").click();
    await expect(view).toHaveAttribute("data-practice-state", "recall", { timeout: 10_000 });
    await view.getByTestId("degree-play-without-take").click();
    await expect(view).toHaveAttribute("data-stage-step", "1");
    await view.getByTestId("degree-show-answer").click();
    await expect(view).toHaveAttribute("data-practice-state", "review", { timeout: 10_000 });
    await view.locator("[data-review-rating='good']").click();
    await view.getByTestId("degree-next").click();
    await page.locator(".bass-modebar").getByRole("button", { name: /Bass Practice/ }).click();
    await expect(page.getByTestId("bass-home-resume")).toBeVisible();
    await resume(page, "bass-home-resume", "[data-testid=degree-echo-view]", via);
  });
}
