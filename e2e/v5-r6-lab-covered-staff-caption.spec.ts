import { expect, test, type Locator } from "@playwright/test";
import { openQueue, snapshot, stage } from "./helpers/labTestSave";
import {
  DAY_KEYS1, DRILL1, HARMONY_DATA_KEY, UNIT1, expectPhase, harmonyFile, openHarmonyMap, openUnit, pass, record, seedHarmony,
} from "./helpers/harmonyV420";
import { openDojo } from "./helpers/p12";

async function hasUnclippedText(locator: Locator) {
  await expect(locator).toBeVisible();
  await expect.poll(() => locator.evaluate(element => {
    const range = document.createRange();
    range.selectNodeContents(element);
    const rects = Array.from(range.getClientRects());
    return rects.length > 0 && rects.every(rect => {
      if (rect.left < 0 || rect.top < 0 || rect.right > innerWidth || rect.bottom > innerHeight) return false;
      for (let node: Element | null = element; node; node = node.parentElement) {
        const style = getComputedStyle(node);
        const border = node.getBoundingClientRect();
        if (style.overflowX !== "visible" && (rect.left < border.left - .5 || rect.right > border.right + .5)) return false;
        if (style.overflowY !== "visible" && (rect.top < border.top - .5 || rect.bottom > border.bottom + .5)) return false;
      }
      return true;
    });
  })).toBe(true);
}

for (const viewport of [{ width: 1440, height: 900 }, { width: 768, height: 640 }]) {
  for (const phase of ["check", "delay"] as const) {
    test(`Paper: covered Lab ${phase} has a readable non-answer staff at ${viewport.width}×${viewport.height}`, async ({ page }, info) => {
      const { before } = await openQueue(page, phase, 1, "none");
      await page.setViewportSize(viewport);
      await page.evaluate(async () => { await document.fonts.ready; });
      const view = stage(page);
      const staff = view.getByTestId("harmony-lab-staff");
      const score = staff.getByTestId("dojo-score");
      const caption = staff.locator(".hl-staff-caption");
      await expect(caption).toHaveText("見本なし");
      await hasUnclippedText(caption);
      await hasUnclippedText(staff.getByText("度数から組み立てます。", { exact: true }));
      await expect(staff.locator(".hl-staff-legend, [data-score-midi], [data-target-id]")).toHaveCount(0);
      await expect(score).toHaveAttribute("data-score-visible", "false");
      await expect(view.getByTestId("harmony-lab-play-model")).toBeDisabled();
      const cards = view.locator(".hl-card[data-hidden]");
      await expect(cards).not.toHaveCount(0);
      for (const card of await cards.all()) {
        await expect(card).toBeDisabled();
        await expect(card.locator(".dojo-endless-chord")).toHaveText("?");
        await expect(card.locator(".dojo-original-notes, .keys-mini-roll")).toHaveCount(0);
      }
      await expect(view.getByTestId("harmony-lab-keyboard").locator("[data-finger-label], [data-studio-guide], [data-answer-marker]")).toHaveCount(0);
      const covered = await snapshot(page);
      expect(covered.raw).toBe(before.raw);
      expect(covered.writes).toEqual([]);
      await page.screenshot({ path: info.outputPath("paper-covered-lab-staff.png") });

      // The user's explicit reveal still uses the existing assisted-attempt policy and score.
      await view.getByTestId("harmony-lab-reveal-toggle").click();
      await expect(view.getByTestId("harmony-lab-assisted")).toContainText("この確認は不合格");
      await expect(caption).toHaveText(/ の構成音$/);
      await expect(staff.locator(".hl-staff-legend")).toContainText("左手右手");
      await expect(score).toHaveAttribute("data-score-visible", "true");
      await expect(staff.locator("[data-score-midi]").first()).toBeVisible();
      await expect(view.getByTestId("harmony-lab-play-model")).toBeEnabled();
      await page.screenshot({ path: info.outputPath("paper-revealed-lab-staff.png") });
    });
  }
}

for (const viewport of [{ width: 1440, height: 900 }, { width: 768, height: 640 }]) {
  test(`Paper: ordinary Unit 1 Recall covers only the staff until explicitly revealed at ${viewport.width}x${viewport.height}`, async ({ page }, info) => {
    await page.setViewportSize(viewport);
    await page.addInitScript(() => localStorage.setItem("loop-vault:app-skin:v1", "paper"));
    await openDojo(page, "no-midi");
    await page.getByTestId("home-harmony-lab").getByRole("button", { name: "和声ラボ", exact: true }).click();
    await page.getByTestId("harmony-lab-unit-triad-foundation").click();
    const view = stage(page);
    const staff = view.getByTestId("harmony-lab-staff");
    const caption = staff.locator(".hl-staff-caption");
    const pitch = staff.locator("[data-score-midi]");
    const score = staff.getByTestId("dojo-score");
    const saved = () => page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? "{}"), HARMONY_DATA_KEY);

    await expect(view).toHaveAttribute("data-mode", "guided");
    await expect(score).toHaveAttribute("data-score-visible", "true");
    await expect(caption).toHaveText(/ の構成音$/);
    const before = await saved();

    await view.getByTestId("harmony-lab-stage-2").click();
    await expect(view).toHaveAttribute("data-mode", "recall");
    await expect(score).toHaveAttribute("data-score-visible", "false");
    await expect(caption).toHaveText("見本なし");
    await hasUnclippedText(caption);
    await hasUnclippedText(staff.getByText("度数から組み立てます。", { exact: true }));
    await expect(staff.locator(".hl-staff-legend, [data-score-midi], [data-target-id]")).toHaveCount(0);
    await expect(view.getByTestId("harmony-lab-play-model")).toBeDisabled();
    await expect(view.locator(".hl-card[data-hidden] .dojo-endless-chord")).toHaveText(["?", "?", "?"]);
    await expect(view.getByTestId("harmony-lab-keyboard").locator("[data-finger-label], [data-studio-guide], [data-answer-marker]")).toHaveCount(0);
    await expect.poll(async () => (await saved()).lastResume?.mode).toBe("recall");
    expect((await saved()).units ?? {}).toEqual(before.units ?? {}); // resume metadata is allowed, practice history is not
    await page.screenshot({ path: info.outputPath("paper-unit-one-recall-covered.png") });

    const reveal = view.getByTestId("harmony-lab-reveal-toggle");
    await reveal.click();
    await expect(view.getByTestId("harmony-lab-assisted")).toHaveText("今回のみ練習・記録対象外");
    await expect(caption).toHaveText(/ の構成音$/);
    await expect(pitch.first()).toBeVisible();
    await expect(staff.locator(".hl-staff-legend")).toContainText("左手右手");
    await reveal.click();
    await expect(caption).toHaveText("見本なし");
    await expect(pitch).toHaveCount(0);
    expect((await saved()).units ?? {}).toEqual(before.units ?? {});
  });
}

for (const viewport of [{ width: 1440, height: 900 }, { width: 768, height: 640 }]) {
  test(`Paper: Unit 1 second-key recall uses the same protected staff at ${viewport.width}x${viewport.height}`, async ({ page }, info) => {
    const completed = pass(DAY_KEYS1[0], "same-day", "2026-12-16T02:55:00.000Z");
    const seed = harmonyFile({
      [UNIT1.unitId]: { [DRILL1.drillId]: record({ passes: [completed] }) },
    }, { fileVersion: 3, tenTriadKeys: {}, loop24Keys: {} });
    await page.setViewportSize(viewport);
    await page.clock.setFixedTime(new Date("2026-12-16T03:00:00.000Z"));
    await page.addInitScript(() => localStorage.setItem("loop-vault:app-skin:v1", "paper"));
    await seedHarmony(page, seed);
    await openHarmonyMap(page);
    await openUnit(page, UNIT1.unitId);
    await expectPhase(page, "same-day-recall");
    const view = stage(page);
    const phase = view.getByTestId("harmony-lab-phase");
    const otherKey = phase.getByRole("radio", { name: "別のキーで弾く E♭", exact: true });
    await expect(otherKey).toBeChecked();
    await expect(otherKey).toHaveAttribute("data-testid", "harmony-lab-stage-3");
    await expect(phase.locator(".hl-phase-key")).toHaveText("E♭");
    const saved = () => page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? "{}"), HARMONY_DATA_KEY);
    await expect.poll(async () => (await saved()).lastResume?.key).toBe(DAY_KEYS1[1]);
    const staff = view.getByTestId("harmony-lab-staff");
    await expect(staff.locator(".hl-staff-caption")).toHaveText("見本なし");
    await hasUnclippedText(staff.locator(".hl-staff-caption"));
    await hasUnclippedText(staff.getByText("度数から組み立てます。", { exact: true }));
    await expect(staff.locator(".hl-staff-legend, [data-score-midi], [data-target-id]")).toHaveCount(0);
    await expect(view.locator(".hl-card[data-hidden] .dojo-endless-chord")).toHaveText(["?", "?", "?"]);
    await expect(view.getByTestId("harmony-lab-keyboard").locator("[data-finger-label], [data-studio-guide], [data-answer-marker]")).toHaveCount(0);
    await expect(view.getByTestId("harmony-lab-play-model")).toBeDisabled();
    expect((await saved()).units).toEqual(seed.units);
    await page.screenshot({ path: info.outputPath("paper-unit-one-second-key-covered.png") });
  });
}
