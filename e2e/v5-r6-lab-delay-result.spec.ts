import { expect, test, type Page } from "@playwright/test";
import {
  DAY_KEYS1, DRILL1, HARMONY_DATA_KEY, UNIT1, expectPhase, harmonyFile, harmonyFileOf, openHarmonyMap, openUnit,
  pass, playLap, record, seedHarmony,
} from "./helpers/harmonyV420";

const first = DRILL1.drillId;
const next = UNIT1.drills[1]!.drillId;
const rawRecord = (page: Page) => page.evaluate(key => localStorage.getItem(key), HARMONY_DATA_KEY);

async function openDueLab(page: Page, blocked = false) {
  const at = new Date(Date.now() - 5 * 86_400_000).toISOString();
  await page.addInitScript(() => localStorage.setItem("loop-vault:app-skin:v1", "paper"));
  await seedHarmony(page, harmonyFile({ [UNIT1.unitId]: {
    [first]: record({ passes: DAY_KEYS1.map(key => pass(key, "same-day", at)), sameDayCompletedAt: at, delayFrom: at, delayKey: 0 }),
    ...(blocked ? { [next]: record({ sameDayCompletedAt: at, passes: [pass(0, "delay", at)], masteredAt: at, checkedAt: at }) } : {}),
  } }));
  await openHarmonyMap(page);
  await openUnit(page, UNIT1.unitId);
  await expectPhase(page, "delay");
  const model = page.getByTestId("harmony-lab-play-model");
  await expect(model).toBeDisabled();
  await expect(page.getByTestId("harmony-lab-result-chords")).toHaveCount(0);
  await playLap(page, UNIT1.unitId, first, 0);
  const result = page.getByTestId("harmony-lab-view");
  await expect(result).toHaveAttribute("data-result-screen", "true");
  await expect(result.getByRole("heading", { name: "後日テスト", level: 1 })).toBeVisible();
  await expect(result.getByTestId("harmony-lab-clear-detail")).toContainText("習得しました");
  await expect.poll(async () => (await harmonyFileOf(page))?.units[UNIT1.unitId]?.drills[first]?.passes?.filter(p => p.kind === "delay").length).toBe(1);
  return result;
}

for (const [width, height] of [[1440, 900], [768, 640]] as const) {
  test(`Paper Lab: a real C–F–C delay result auditions without grading at ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const result = await openDueLab(page);
    const row = result.getByTestId("harmony-lab-result-chords");
    const chords = row.getByRole("button");
    await expect(chords).toHaveText(["C", "F", "C"]);
    await expect(result.getByTestId("harmony-lab-keyboard")).toHaveCount(0);
    const model = result.getByTestId("harmony-lab-result-model");
    const back = result.getByTestId("harmony-lab-continue");
    const nextButton = result.getByTestId("harmony-lab-result-next");
    await expect(model).toHaveAccessibleName("お手本を聴く");
    await expect(nextButton).toHaveText("次の小課題へ");
    for (const control of [...await chords.all(), model, back, nextButton]) await expect(control).toBeInViewport({ ratio: 1 });
    const stored = await rawRecord(page);
    await chords.nth(1).click();
    await expect(chords.nth(1)).toHaveAttribute("data-playing", "true");
    await model.click();
    await expect(model).toHaveAttribute("aria-pressed", "true");
    await expect(chords.first()).toHaveAttribute("data-playing", "true");
    await expect(await rawRecord(page)).toBe(stored);
    if (width === 768) {
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("harmony-lab-map")).toBeVisible();
      await expect(model).toHaveCount(0);
      await expect(await rawRecord(page)).toBe(stored);
    } else {
      // A focused button's Enter stays native; bare Enter moves to the real next assignment.
      await model.press("Enter");
      await expect(model).toHaveAttribute("aria-pressed", "false");
      await expect(row.locator("[data-playing=true]")).toHaveCount(0);
      await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); });
      await page.keyboard.press("Enter");
      await expectPhase(page, "same-day-guide");
      await expect(page.getByTestId("harmony-lab-view").getByRole("heading", { level: 1 })).toContainText("I – V – I");
      const saved = await harmonyFileOf(page);
      expect(saved?.units[UNIT1.unitId]?.drills[first]?.passes?.filter(p => p.kind === "delay")).toHaveLength(1);
      expect(saved?.units[UNIT1.unitId]?.drills[next]).toBeUndefined();
    }
  });
}

test("Lab: an already mastered successor is not offered as the next assignment; focused Return+Enter goes to map", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 640 });
  const result = await openDueLab(page, true);
  await expect(result.getByTestId("harmony-lab-result-next")).toHaveCount(0);
  const before = await rawRecord(page);
  await result.getByTestId("harmony-lab-continue").press("Enter");
  await expect(page.getByTestId("harmony-lab-map")).toBeVisible();
  expect(await rawRecord(page)).toBe(before);
});
