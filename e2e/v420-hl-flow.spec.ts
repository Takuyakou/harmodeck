import { expect, test } from "@playwright/test";
import {
  DAY_KEYS1, DAY_KEYS2, DRILL1, DRILL2, UNIT1, UNIT2, emit, expectPhase, extraNoteFor, harmonyFile, harmonyFileOf,
  holdMiss, masteredSiblings, missOnce, openHarmonyMap, openUnit, pageOverflow, pass, playChord, playLap, record,
  releaseNotes, seedHarmony, stepsOf,
} from "./helpers/harmonyV420";
import { getAllUnits } from "../src/domain/harmonyLab/curriculum/allUnits";

/**
 * V420: the forced learning flow of the Harmony Lab, end to end (4-2).
 * The record is seeded as v2 in `loop-vault:harmony-lab-v1:data`; every lap is played through `__p12Midi`.
 */
const PAST = "2026-01-02T00:00:00.000Z";
const PAST_DAY = "2026-01-01T00:00:00.000Z";
const SIZES = [[1280, 720], [1440, 900]] as const;
const UNIT3 = getAllUnits()[2]!;

test.describe("V420 the forced flow", () => {
  test("1: a drill with no record opens on the day's first guide key, with the moved and the kept notes", async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1280, height: 720 });
    await seedHarmony(page, harmonyFile({}));
    await openHarmonyMap(page);
    await openUnit(page, UNIT1.unitId);
    await expectPhase(page, "same-day-guide");
    await expect(page.getByTestId("harmony-lab-stage-1")).toHaveAttribute("data-state", "current");
    await expect(page.getByTestId("harmony-lab-phase")).toContainText("C");

    for (const id of ["harmony-lab-strictness-toggle", "harmony-lab-fingering-toggle", "harmony-lab-staff-toggle"]) {
      await expect(page.getByTestId(id), id).toHaveCount(0);
    }

    const steps = stepsOf(UNIT1.unitId, DRILL1.drillId, DAY_KEYS1[0]);
    await playChord(page, steps[0]!.expectedVoicing);
    await expect(page.getByTestId("harmony-lab-card-1")).toHaveAttribute("data-current", "true");

    const before = new Set([...steps[0]!.lhNotes, ...steps[0]!.rhNotes]);
    const after = [...steps[1]!.lhNotes, ...steps[1]!.rhNotes];
    const common = after.filter((note) => before.has(note));
    const moved = after.filter((note) => !before.has(note));
    expect(common.length, "the second chord keeps at least one note").toBeGreaterThan(0);
    const keyboard = page.getByTestId("harmony-lab-keyboard");
    for (const note of common) await expect(keyboard.locator(`[data-midi-note="${note}"]`), `common ${note}`).toHaveAttribute("data-guide-kind", "common");
    for (const note of moved) await expect(keyboard.locator(`[data-midi-note="${note}"]`), `move ${note}`).toHaveAttribute("data-guide-kind", "move");
  });

  test("2: guide lap -> C without a model -> E♭ without a model -> 当日合格, then the map says 後日確認待ち", async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await seedHarmony(page, harmonyFile({}), { auto: true });
    await openHarmonyMap(page);
    await openUnit(page, UNIT1.unitId);
    await expectPhase(page, "same-day-guide");

    await playLap(page, UNIT1.unitId, DRILL1.drillId, DAY_KEYS1[0]);
    await expect(page.getByTestId("harmony-lab-clear")).toContainText("見本で 1 周弾きました");
    await expectPhase(page, "same-day-recall");
    await expect(page.getByTestId("harmony-lab-phase")).toContainText("C");
    await expect(page.getByTestId("harmony-lab-card-0")).toContainText("?");
    const degree = page.getByTestId("harmony-lab-card-degree-0");
    await expect(degree).toBeVisible();
    await expect(degree).not.toHaveText(/\?/);
    await expect(degree).not.toHaveText("");
    await expect(page.getByTestId("harmony-lab-compare-lock-note")).toBeVisible();
    await page.getByTestId("harmony-lab-compare-open").click();
    await expect(page.getByTestId("harmony-lab-example-A")).toBeDisabled();
    await expect(page.getByTestId("harmony-lab-compare-locked")).toBeVisible();
    await page.keyboard.press("Escape");

    await playLap(page, UNIT1.unitId, DRILL1.drillId, DAY_KEYS1[0]);
    await expect(page.getByTestId("harmony-lab-clear")).toContainText("合格");
    await expectPhase(page, "same-day-recall");
    // The third step holds the day's other key: it is the current step once the flow has moved on.
    await expect(page.getByTestId("harmony-lab-stage-3")).toHaveAttribute("data-state", "current");
    await expect(page.getByTestId("harmony-lab-stage-3")).toContainText("E♭");

    await playLap(page, UNIT1.unitId, DRILL1.drillId, DAY_KEYS1[1]);
    const clear = page.getByTestId("harmony-lab-clear");
    await expect(clear.locator(".hl-clear-title")).toHaveText("今日の分は終わりです");
    await expect(page.getByTestId("harmony-lab-clear-detail")).toContainText("翌日のテストは");

    await page.getByRole("button", { name: "和声ラボ" }).first().click();
    await expect(page.getByTestId("harmony-lab-map")).toBeVisible();
    await expect(page.getByTestId(`harmony-lab-unit-${UNIT1.unitId}`)).toHaveAttribute("data-status", "delay-waiting");
    await expect(page.getByTestId(`harmony-lab-unit-${UNIT1.unitId}`)).toContainText("後日確認待ち");
  });

  test("3: an extra sound is one miss with words only; twice on the same card shows its model and the lap is not recorded", async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: 1280, height: 720 });
    await seedHarmony(page, harmonyFile({ [UNIT1.unitId]: { [DRILL1.drillId]: record({ passes: [pass(DAY_KEYS1[0], "same-day", PAST)] }) } }));
    await openHarmonyMap(page);
    await openUnit(page, UNIT1.unitId);
    await expectPhase(page, "same-day-recall");
    await expect(page.getByTestId("harmony-lab-phase")).toContainText("E♭");

    const extra = extraNoteFor(UNIT1.unitId, DRILL1.drillId, DAY_KEYS1[1]);
    await holdMiss(page, [extra]);
    const feedback = page.getByTestId("harmony-lab-feedback");
    await expect(feedback).toHaveAttribute("data-status", "wrong");
    await expect(feedback).toContainText("音がちがいます");
    const words = await feedback.innerText();
    expect(words).not.toMatch(/[A-G][♯♭]?\d/);
    expect(words).not.toContain("ヒント");
    await releaseNotes(page, [extra]);
    await expect(page.getByTestId("harmony-lab-miss-count")).toHaveText(/外し 1 \/ 2/);

    await holdMiss(page, [extra]);
    await expect(page.getByTestId("harmony-lab-card-0")).toHaveAttribute("data-revealed", "true");
    await releaseNotes(page, [extra]);
    await expect(page.getByTestId("harmony-lab-feedback")).toContainText("2 回外したので、この和音だけ見本を出しています");
    await expect(page.getByTestId("harmony-lab-miss-count")).toHaveText(/外し 2 \/ 2/);

    await playLap(page, UNIT1.unitId, DRILL1.drillId, DAY_KEYS1[1]);
    const clear = page.getByTestId("harmony-lab-clear");
    await expect(clear.locator(".hl-clear-title")).toHaveText("今回は記録しません");
    await expect(page.getByTestId("harmony-lab-clear-detail")).toContainText("見本を出しました");
  });

  test("4: the right hand before the left is not a miss; the first key's lap passes", async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: 1280, height: 720 });
    await seedHarmony(page, harmonyFile({}));
    await openHarmonyMap(page);
    await openUnit(page, UNIT1.unitId);
    await expectPhase(page, "same-day-guide");
    // ガイドの飛ばし: the first key goes to 見本なし without a guide (FR-4).
    await page.getByTestId("harmony-lab-stage-2").click();
    await expectPhase(page, "same-day-recall");
    await expect(page.getByTestId("harmony-lab-stage-2")).toHaveAttribute("data-state", "current");

    const steps = stepsOf(UNIT1.unitId, DRILL1.drillId, DAY_KEYS1[0]);
    const first = steps[0]!;
    expect(first.rhNotes.length, "the right hand alone is only part of the chord").toBeLessThan(first.expectedVoicing.length);
    await emit(page, first.rhNotes, true);
    await page.waitForTimeout(500);
    await emit(page, first.lhNotes, true);
    await page.waitForTimeout(250);
    await emit(page, first.expectedVoicing, false);
    await page.waitForTimeout(150);
    await expect(page.getByTestId("harmony-lab-card-0")).toHaveAttribute("data-passed", "true");
    await expect(page.getByTestId("harmony-lab-miss-count")).toHaveText(/外し 0 \/ 2/);

    for (const step of steps.slice(1)) await playChord(page, step.expectedVoicing);
    await expect(page.getByTestId("harmony-lab-clear").locator(".hl-clear-title")).toHaveText("合格");
  });

  test("5a: the today band starts the delay test; its one-question run ends with the results", async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    const seed = harmonyFile({
      [UNIT2.unitId]: {
        ...masteredSiblings(UNIT2, DRILL2.drillId, PAST),
        [DRILL2.drillId]: record({
          passes: [pass(DAY_KEYS2[0], "same-day", PAST_DAY), pass(DAY_KEYS2[1], "same-day", PAST_DAY)],
          sameDayCompletedAt: PAST_DAY, delayFrom: PAST_DAY, delayKey: 6,
        }),
      },
    });
    await seedHarmony(page, seed, { auto: true });
    await openHarmonyMap(page);
    await expect(page.getByTestId("harmony-lab-map-today-band")).toBeVisible();
    await expect(page.getByTestId("harmony-lab-map-today-count")).toHaveText("1 件");
    await page.getByTestId("harmony-lab-map-today-start").click();
    await expectPhase(page, "delay");
    await expect(page.getByTestId("harmony-lab-phase")).toContainText("今日の確認 1/1");
    await expect(page.getByTestId("harmony-lab-phase")).toContainText("F♯");

    await playLap(page, UNIT2.unitId, DRILL2.drillId, 6);
    const clear = page.getByTestId("harmony-lab-clear");
    await expect(clear.locator(".hl-clear-title")).toHaveText("今日の確認 おわり");
    await expect(page.getByTestId("harmony-lab-clear-detail")).toHaveText("合格 1・復習 0");
    await expect(page.getByTestId("harmony-lab-queue-summary").locator("li")).toHaveCount(1);
    await expect(page.getByTestId("harmony-lab-queue-summary")).toContainText("合格");
    await page.getByTestId("harmony-lab-queue-back").click();
    await expect(page.getByTestId(`harmony-lab-unit-${UNIT2.unitId}`)).toHaveAttribute("data-status", "mastered");
  });

  test("5b: a delay test opened from the unit card says 習得しました", async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    const seed = harmonyFile({
      [UNIT2.unitId]: {
        ...masteredSiblings(UNIT2, DRILL2.drillId, PAST),
        [DRILL2.drillId]: record({
          passes: [pass(DAY_KEYS2[0], "same-day", PAST_DAY), pass(DAY_KEYS2[1], "same-day", PAST_DAY)],
          sameDayCompletedAt: PAST_DAY, delayFrom: PAST_DAY, delayKey: 6,
        }),
      },
    });
    await seedHarmony(page, seed, { auto: true });
    await openHarmonyMap(page);
    await openUnit(page, UNIT2.unitId);
    await expectPhase(page, "delay");
    await expect(page.getByTestId("harmony-lab-stage-4")).toHaveAttribute("data-state", "current");
    await playLap(page, UNIT2.unitId, DRILL2.drillId, 6);
    await expect(page.getByTestId("harmony-lab-clear").locator(".hl-clear-title")).toHaveText("習得しました");
    await page.getByRole("button", { name: "和声ラボ" }).first().click();
    await expect(page.getByTestId(`harmony-lab-unit-${UNIT2.unitId}`)).toHaveAttribute("data-status", "mastered");
  });

  test("6: a failed delay test goes through 復習 at once; the map waits for the next day", async ({ page }) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await seedHarmony(page, harmonyFile({
      [UNIT2.unitId]: {
        [DRILL2.drillId]: record({
          passes: [pass(DAY_KEYS2[0], "same-day", PAST_DAY), pass(DAY_KEYS2[1], "same-day", PAST_DAY)],
          sameDayCompletedAt: PAST_DAY, delayFrom: PAST_DAY, delayKey: 6,
        }),
      },
    }), { auto: true });
    await openHarmonyMap(page);
    await page.getByTestId("harmony-lab-map-today-start").click();
    await expectPhase(page, "delay");

    const extra = extraNoteFor(UNIT2.unitId, DRILL2.drillId, 6);
    for (const step of stepsOf(UNIT2.unitId, DRILL2.drillId, 6)) {
      await missOnce(page, [extra]);
      await playChord(page, step.expectedVoicing);
    }
    await expect(page.getByTestId("harmony-lab-clear").locator(".hl-clear-title")).toHaveText("不合格 — 復習します");

    await expectPhase(page, "review-guide");
    await expect(page.getByTestId("harmony-lab-phase")).toContainText("復習・ガイド");
    await playLap(page, UNIT2.unitId, DRILL2.drillId, 6);
    await expectPhase(page, "review-recall");
    await expect(page.getByTestId("harmony-lab-phase")).toContainText("復習・見本なし");
    await playLap(page, UNIT2.unitId, DRILL2.drillId, 6);

    await expect(page.getByTestId("harmony-lab-clear").locator(".hl-clear-title")).toHaveText("今日の確認 おわり");
    await page.getByTestId("harmony-lab-queue-back").click();
    await expect(page.getByTestId(`harmony-lab-unit-${UNIT2.unitId}`)).toHaveAttribute("data-status", "delay-waiting");
  });

  test("7: 腕試し takes two mastered drills and ends with 合格 1・復習 1", async ({ page }) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    const seed = harmonyFile({
      [UNIT1.unitId]: {
        [DRILL1.drillId]: record({
          passes: [pass(DAY_KEYS1[0], "same-day", PAST), pass(DAY_KEYS1[1], "same-day", PAST), pass(0, "delay", PAST)],
          sameDayCompletedAt: PAST, masteredAt: PAST, checkedAt: PAST,
        }),
      },
      [UNIT2.unitId]: {
        [DRILL2.drillId]: record({
          passes: [pass(DAY_KEYS2[0], "same-day", PAST), pass(DAY_KEYS2[1], "same-day", PAST), pass(0, "delay", PAST)],
          sameDayCompletedAt: PAST, masteredAt: PAST, checkedAt: PAST,
        }),
      },
    });
    const queue = [
      { unitId: UNIT1.unitId, drillId: DRILL1.drillId, key: 6 },
      { unitId: UNIT2.unitId, drillId: DRILL2.drillId, key: 6 },
    ];
    await seedHarmony(page, seed, { auto: true });
    await openHarmonyMap(page);
    const check = page.getByTestId("harmony-lab-map-check");
    await expect(check).toBeEnabled();
    await expect(check).toContainText("腕試し");
    await check.click();
    await expectPhase(page, "check");
    await expect(page.getByTestId("harmony-lab-phase")).toContainText("腕試し 1/2");

    await playLap(page, queue[0]!.unitId, queue[0]!.drillId, queue[0]!.key);
    await expectPhase(page, "check");
    await expect(page.getByTestId("harmony-lab-phase")).toContainText("腕試し 2/2");
    await page.getByTestId("harmony-lab-reveal-toggle").click();
    await playLap(page, queue[1]!.unitId, queue[1]!.drillId, queue[1]!.key);
    await expect(page.getByTestId("harmony-lab-clear").locator(".hl-clear-title")).toHaveText("不合格 — 復習します");

    await expectPhase(page, "review-guide");
    await playLap(page, queue[1]!.unitId, queue[1]!.drillId, queue[1]!.key);
    await expectPhase(page, "review-recall");
    await playLap(page, queue[1]!.unitId, queue[1]!.drillId, queue[1]!.key);

    await expect(page.getByTestId("harmony-lab-clear").locator(".hl-clear-title")).toHaveText("腕試し おわり");
    await expect(page.getByTestId("harmony-lab-clear-detail")).toHaveText("合格 1・復習 1");
    await expect(page.getByTestId("harmony-lab-queue-summary").locator("li")).toHaveCount(2);
  });

  test("8: leaving a delay lap after its first card records it as a failed test (review)", async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await seedHarmony(page, harmonyFile({
      [UNIT2.unitId]: {
        [DRILL2.drillId]: record({
          passes: [pass(DAY_KEYS2[0], "same-day", PAST_DAY), pass(DAY_KEYS2[1], "same-day", PAST_DAY)],
          sameDayCompletedAt: PAST_DAY, delayFrom: PAST_DAY, delayKey: 6,
        }),
      },
    }), { auto: false });
    await openHarmonyMap(page);
    await page.getByTestId("harmony-lab-map-today-start").click();
    await expectPhase(page, "delay");
    await playChord(page, stepsOf(UNIT2.unitId, DRILL2.drillId, 6)[0]!.expectedVoicing);
    await page.getByRole("button", { name: "和声ラボ" }).first().click();
    await expect(page.getByTestId("harmony-lab-map")).toBeVisible();

    await expect.poll(async () => (await harmonyFileOf(page))?.units[UNIT2.unitId]?.drills[DRILL2.drillId]?.review?.key, { timeout: 15_000 }).toBe(6);
    const saved = (await harmonyFileOf(page))!.units[UNIT2.unitId]!.drills[DRILL2.drillId]!;
    expect(saved.masteredAt).toBeUndefined();
    expect(saved.delayFrom).toBeUndefined();
    expect(saved.passes?.some((entry) => entry.kind === "delay")).toBe(false);
  });

  for (const [width, height] of SIZES) {
    test(`9: the guide, the no-model and the delay screens do not scroll the page at ${width}x${height}`, async ({ page }) => {
      test.setTimeout(180_000);
      await page.setViewportSize({ width, height });
      await seedHarmony(page, harmonyFile({
        [UNIT1.unitId]: { [DRILL1.drillId]: record({ passes: [pass(DAY_KEYS1[0], "same-day", PAST)] }) },
        [UNIT2.unitId]: {
          [DRILL2.drillId]: record({
            passes: [pass(DAY_KEYS2[0], "same-day", PAST_DAY), pass(DAY_KEYS2[1], "same-day", PAST_DAY)],
            sameDayCompletedAt: PAST_DAY, delayFrom: PAST_DAY, delayKey: 6,
          }),
        },
      }));
      await openHarmonyMap(page);
      await page.getByTestId("harmony-lab-map-today-start").click();
      await expectPhase(page, "delay");
      expect(await pageOverflow(page), "delay").toBe(0);

      await page.getByRole("button", { name: "和声ラボ" }).first().click();
      await openUnit(page, UNIT1.unitId);
      await expectPhase(page, "same-day-recall");
      expect(await pageOverflow(page), "no-model").toBe(0);

      await page.getByRole("button", { name: "和声ラボ" }).first().click();
      await openUnit(page, UNIT3.unitId);
      await expectPhase(page, "same-day-guide");
      expect(await pageOverflow(page), "guide").toBe(0);
    });
  }
});
