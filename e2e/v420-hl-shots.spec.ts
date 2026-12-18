import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { getAllUnits } from "../src/domain/harmonyLab/curriculum/allUnits";
import { openDojo } from "./helpers/p12";
import {
  DAY_KEYS1, DAY_KEYS2, DRILL1, DRILL2, UNIT1, UNIT2, expectPhase, extraNoteFor, harmonyFile, holdMiss, masteredSiblings,
  missOnce, openHarmonyMap, openUnit, pass, playChord, playLap, record, releaseNotes, seedHarmony, stepsOf,
} from "./helpers/harmonyV420";

/**
 * V420 (4-3): the photos the lead looks at, under p89-generated/V420-HL/ (generated, never committed).
 * 1280x720 and 1440x900 unless the instruction names another size; map-states also asks for 1680 and 1920.
 */
const SHOTS = "p89-generated/V420-HL";
mkdirSync(SHOTS, { recursive: true });
const PAST = "2026-01-02T00:00:00.000Z";
const PAST_DAY = "2026-01-01T00:00:00.000Z";
const SIZES = [[1280, 720], [1440, 900]] as const;
const UNITS = getAllUnits();
const UNIT3 = UNITS[2]!;
const UNIT4 = UNITS[3]!;
const UNIT5 = UNITS[4]!;

async function shot(page: Page, name: string, size: readonly [number, number]): Promise<void> {
  // Take the same report shot after finite transitions, without a fixed sleep.
  await page.screenshot({ animations: "disabled", path: `${SHOTS}/${name}-${size[0]}x${size[1]}.png` });
}

const readyRecord = (keys: readonly [number, number], delayKey: number) => record({
  passes: [pass(keys[0], "same-day", PAST_DAY), pass(keys[1], "same-day", PAST_DAY)],
  sameDayCompletedAt: PAST_DAY, delayFrom: PAST_DAY, delayKey,
});
const masteredRecord = (keys: readonly [number, number], at: string) => record({
  passes: [pass(keys[0], "same-day", at), pass(keys[1], "same-day", at), pass(0, "delay", at)],
  sameDayCompletedAt: at, masteredAt: at, checkedAt: at,
});
const activeRecord = (keys: readonly [number, number]) => record({ passes: [pass(keys[0], "same-day", PAST)] });

async function openFirstDrill(page: Page, size: readonly [number, number]): Promise<void> {
  await page.setViewportSize({ width: size[0], height: size[1] });
  await openHarmonyMap(page);
  await openUnit(page, UNIT1.unitId);
}

test.describe("V420 shots", () => {
  for (const size of SIZES) {
    test(`stage-guide ${size[0]}x${size[1]}`, async ({ page }) => {
      test.setTimeout(120_000);
      await seedHarmony(page, harmonyFile({}));
      await openFirstDrill(page, size);
      await expectPhase(page, "same-day-guide");
      await playChord(page, stepsOf(UNIT1.unitId, DRILL1.drillId, DAY_KEYS1[0])[0]!.expectedVoicing);
      await expect(page.getByTestId("harmony-lab-card-1")).toHaveAttribute("data-current", "true");
      await shot(page, "stage-guide", size);
    });

    test(`stage-recall-key2 and stage-miss ${size[0]}x${size[1]}`, async ({ page }) => {
      test.setTimeout(180_000);
      await seedHarmony(page, harmonyFile({ [UNIT1.unitId]: { [DRILL1.drillId]: activeRecord(DAY_KEYS1) } }));
      await openFirstDrill(page, size);
      await expectPhase(page, "same-day-recall");
      await expect(page.getByTestId("harmony-lab-phase")).toContainText("E♭");
      await shot(page, "stage-recall-key2", size);

      await holdMiss(page, [extraNoteFor(UNIT1.unitId, DRILL1.drillId, DAY_KEYS1[1])]);
      await expect(page.getByTestId("harmony-lab-feedback")).toHaveAttribute("data-status", "wrong");
      await shot(page, "stage-miss", size);
      await releaseNotes(page, [extraNoteFor(UNIT1.unitId, DRILL1.drillId, DAY_KEYS1[1])]);
    });

    test(`stage-revealed ${size[0]}x${size[1]}`, async ({ page }) => {
      test.setTimeout(180_000);
      await seedHarmony(page, harmonyFile({ [UNIT1.unitId]: { [DRILL1.drillId]: activeRecord(DAY_KEYS1) } }));
      await openFirstDrill(page, size);
      await expectPhase(page, "same-day-recall");
      const extra = extraNoteFor(UNIT1.unitId, DRILL1.drillId, DAY_KEYS1[1]);
      await missOnce(page, [extra]);
      await missOnce(page, [extra]);
      await expect(page.getByTestId("harmony-lab-card-0")).toHaveAttribute("data-revealed", "true");
      await shot(page, "stage-revealed", size);
    });

    test(`stage-clear-same-day ${size[0]}x${size[1]}`, async ({ page }) => {
      test.setTimeout(180_000);
      await seedHarmony(page, harmonyFile({ [UNIT1.unitId]: { [DRILL1.drillId]: activeRecord(DAY_KEYS1) } }));
      await openFirstDrill(page, size);
      await expectPhase(page, "same-day-recall");
      await playLap(page, UNIT1.unitId, DRILL1.drillId, DAY_KEYS1[1]);
      await expect(page.getByTestId("harmony-lab-clear").locator(".hl-clear-title")).toHaveText("今日の分は終わりです");
      await shot(page, "stage-clear-same-day", size);
    });

    test(`stage-delay ${size[0]}x${size[1]}`, async ({ page }) => {
      test.setTimeout(180_000);
      await seedHarmony(page, harmonyFile({ [UNIT2.unitId]: { [DRILL2.drillId]: readyRecord(DAY_KEYS2, 6) } }));
      await page.setViewportSize({ width: size[0], height: size[1] });
      await openHarmonyMap(page);
      await page.getByTestId("harmony-lab-map-today-start").click();
      await expectPhase(page, "delay");
      await shot(page, "stage-delay", size);
    });

    test(`stage-delay-fail ${size[0]}x${size[1]}`, async ({ page }) => {
      test.setTimeout(240_000);
      await seedHarmony(page, harmonyFile({ [UNIT2.unitId]: { [DRILL2.drillId]: readyRecord(DAY_KEYS2, 6) } }));
      await page.setViewportSize({ width: size[0], height: size[1] });
      await openHarmonyMap(page);
      await page.getByTestId("harmony-lab-map-today-start").click();
      await expectPhase(page, "delay");
      const extra = extraNoteFor(UNIT2.unitId, DRILL2.drillId, 6);
      for (const step of stepsOf(UNIT2.unitId, DRILL2.drillId, 6)) {
        await missOnce(page, [extra]);
        await playChord(page, step.expectedVoicing);
      }
      await expect(page.getByTestId("harmony-lab-clear").locator(".hl-clear-title")).toHaveText("不合格 — 復習します");
      await shot(page, "stage-delay-fail", size);
    });

    test(`stage-queue-end ${size[0]}x${size[1]}`, async ({ page }) => {
      test.setTimeout(240_000);
      await seedHarmony(page, harmonyFile({
        [UNIT2.unitId]: {
          [DRILL2.drillId]: readyRecord(DAY_KEYS2, 6),
          [UNIT2.drills[1]!.drillId]: readyRecord(DAY_KEYS2, 1),
        },
      }), { auto: true });
      await page.setViewportSize({ width: size[0], height: size[1] });
      await openHarmonyMap(page);
      await expect(page.getByTestId("harmony-lab-map-today-count")).toHaveText("2 件");
      await page.getByTestId("harmony-lab-map-today-start").click();
      await expectPhase(page, "delay");
      await playLap(page, UNIT2.unitId, DRILL2.drillId, 6);
      await expectPhase(page, "delay");
      await expect(page.getByTestId("harmony-lab-phase")).toContainText("今日の確認 2/2");
      // The second question is failed (answer shown), reviewed at once, and the run then ends with the list.
      await page.getByTestId("harmony-lab-reveal-toggle").click();
      await playLap(page, UNIT2.unitId, UNIT2.drills[1]!.drillId, 1);
      await expectPhase(page, "review-guide");
      await playLap(page, UNIT2.unitId, UNIT2.drills[1]!.drillId, 1);
      await expectPhase(page, "review-recall");
      await playLap(page, UNIT2.unitId, UNIT2.drills[1]!.drillId, 1);
      await expect(page.getByTestId("harmony-lab-clear").locator(".hl-clear-title")).toHaveText("今日の確認 おわり");
      await expect(page.getByTestId("harmony-lab-clear-detail")).toHaveText("合格 1・復習 1");
      await shot(page, "stage-queue-end", size);
    });

    test(`stage-free ${size[0]}x${size[1]}`, async ({ page }) => {
      test.setTimeout(180_000);
      await seedHarmony(page, harmonyFile({
        [UNIT2.unitId]: {
          ...masteredSiblings(UNIT2, DRILL2.drillId, PAST),
          [DRILL2.drillId]: masteredRecord(DAY_KEYS2, PAST),
        },
      }, {
        lastResume: { unitId: UNIT2.unitId, drillId: DRILL2.drillId, key: 6, mode: "guided", at: PAST },
      }), { auto: false });
      await page.setViewportSize({ width: size[0], height: size[1] });
      await openHarmonyMap(page);
      await page.getByTestId("harmony-lab-map-resume-go").click();
      await expect(page.getByTestId("harmony-lab-key-note")).toContainText("自由練習（記録しません）");
      await shot(page, "stage-free", size);
    });
  }

  for (const size of [[1280, 720], [1440, 900], [1680, 1050], [1920, 1080]] as const) {
    test(`map-states ${size[0]}x${size[1]}`, async ({ page }) => {
      test.setTimeout(180_000);
      await seedHarmony(page, harmonyFile({
        [UNIT1.unitId]: { [DRILL1.drillId]: record({ review: { key: 6, since: PAST_DAY } }) },
        [UNIT2.unitId]: { [DRILL2.drillId]: readyRecord(DAY_KEYS2, 6) },
        [UNIT3.unitId]: { [UNIT3.drills[0]!.drillId]: activeRecord(DAY_KEYS1) },
        [UNIT4.unitId]: { [UNIT4.drills[0]!.drillId]: record({ delayFrom: new Date().toISOString(), delayKey: 6 }) },
        [UNIT5.unitId]: masteredSiblings(UNIT5, "__none__", PAST_DAY),
      }));
      await page.setViewportSize({ width: size[0], height: size[1] });
      await openHarmonyMap(page);
      await expect(page.getByTestId("harmony-lab-map-today-band")).toBeVisible();
      await expect(page.getByTestId("harmony-lab-map-check")).toBeEnabled();
      await page.getByRole("radiogroup", { name: "トラックを表示" }).getByRole("radio", { name: "全体", exact: true }).click();
      await expect(page.getByTestId(`harmony-lab-unit-${UNIT1.unitId}`)).toHaveAttribute("data-status", "review");
      await expect(page.getByTestId(`harmony-lab-unit-${UNIT2.unitId}`)).toHaveAttribute("data-status", "delay-ready");
      await expect(page.getByTestId(`harmony-lab-unit-${UNIT3.unitId}`)).toHaveAttribute("data-status", "active");
      await expect(page.getByTestId(`harmony-lab-unit-${UNIT4.unitId}`)).toHaveAttribute("data-status", "delay-waiting");
      await expect(page.getByTestId(`harmony-lab-unit-${UNIT5.unitId}`)).toHaveAttribute("data-status", "mastered");
      await shot(page, "map-states", size);
    });
  }

  test("home opens today’s review on the map 1440x900", async ({ page }) => {
    test.setTimeout(180_000);
    await seedHarmony(page, harmonyFile({
      [UNIT2.unitId]: {
        [DRILL2.drillId]: readyRecord(DAY_KEYS2, 6),
        [UNIT2.drills[1]!.drillId]: readyRecord(DAY_KEYS2, 1),
      },
    }, {
      lastResume: { unitId: UNIT2.unitId, drillId: DRILL2.drillId, key: 3, mode: "guided", at: PAST },
    }));
    await page.setViewportSize({ width: 1440, height: 900 });
    await openDojo(page, "midi");
    await expect(page.getByTestId("home-harmony-lab")).toBeVisible();
    await page.getByTestId("home-harmony-lab-map").click();
    await expect(page.getByTestId("harmony-lab-map-today-start")).toBeEnabled();
    await expect(page.getByTestId("harmony-lab-map-today-count")).toHaveText("2 件");
    await shot(page, "home-today", [1440, 900]);
  });
});
