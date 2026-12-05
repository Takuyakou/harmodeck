import { expect, test } from "@playwright/test";
import { DAY_KEYS2, DRILL2, UNIT2, harmonyFile, openHarmonyMap, openUnit, playLap, seedHarmony } from "./helpers/harmonyV420";

/**
 * V420-REL 1-3: the four named steps of the Harmony Lab, end to end at 1440×900 — an untouched Unit 2 form walks
 * 見本で弾く → 見本なしで弾く → 別のキーで弾く, its band names the next step, the form gets its round mark and the
 * day's count, and the next day's test waits with its date.
 */
test("V420-REL 1-3: an untouched Unit 2 form walks the four steps and closes the day", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await seedHarmony(page, harmonyFile({}), { auto: false });
  await openHarmonyMap(page);
  await openUnit(page, UNIT2.unitId);

  const stage = (n: number) => page.getByTestId(`harmony-lab-stage-${n}`);
  const clear = page.getByTestId("harmony-lab-clear");
  const next = page.getByTestId("harmony-lab-continue");

  // 1: the day's first guide lap is open; the other key and the next day are not.
  await expect(stage(1)).toHaveAttribute("data-state", "current");
  await expect(stage(2)).toHaveAttribute("data-state", "todo");
  await expect(stage(3)).toHaveAttribute("data-state", "locked");
  await expect(stage(4)).toHaveAttribute("data-state", "locked");

  await playLap(page, UNIT2.unitId, DRILL2.drillId, DAY_KEYS2[0]);
  await expect(clear.locator(".hl-clear-title")).toHaveText("見本で 1 周弾きました");
  await expect(clear.getByTestId("harmony-lab-clear-detail")).toContainText("次は ② 見本なしで弾く");
  await expect(next).toContainText("② へ進む");
  await next.click();
  await expect(stage(1)).toHaveAttribute("data-state", "done");
  await expect(stage(2)).toHaveAttribute("data-state", "current");

  // 2: the first key without a model.
  await playLap(page, UNIT2.unitId, DRILL2.drillId, DAY_KEYS2[0]);
  await expect(clear.locator(".hl-clear-title")).toHaveText("合格");
  await expect(next).toContainText("③ へ進む");
  await next.click();
  await expect(stage(2)).toHaveAttribute("data-state", "done");
  await expect(stage(3)).toHaveAttribute("data-state", "current");

  // 3: another key, and the day is done.
  await playLap(page, UNIT2.unitId, DRILL2.drillId, DAY_KEYS2[1]);
  await expect(clear.locator(".hl-clear-title")).toHaveText("今日の分は終わりです");
  await expect(next).toContainText("次の形（メジャー 形 2）へ");
  // The form's round mark and the unit's count for today.
  await expect(page.getByTestId("harmony-lab-form-1").locator(".lv-stage-n")).toHaveText("✓");
  await expect(page.getByTestId("harmony-lab-drill-count")).toHaveText("6 つのうち 1 つ、今日の分を終了");
  // The next day's test waits, locked, with the day and time it opens.
  await expect(stage(4)).toHaveAttribute("data-state", "locked");
  await expect(stage(4).locator(".lv-stage-sub")).toHaveText(/^\d+\/\d+ \d+:\d\d から$/);
  // The band's sentence is never cut: two lines fit inside it.
  const fits = await clear.getByTestId("harmony-lab-clear-detail")
    .evaluate((element) => element.scrollWidth <= element.clientWidth);
  expect(fits, "the band's detail fits its box").toBe(true);
});
