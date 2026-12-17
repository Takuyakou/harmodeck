import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { openDojo, type MidiControl } from "./helpers/p12";
import { getAllUnits, getDrillSpec } from "../src/domain/harmonyLab/curriculum/allUnits";
import type { HarmonyKey } from "../src/domain/harmonyLab/types";

/**
 * FLOW-01 (V420): the Harmony Lab stage keeps moving, now on the forced walk
 * C ガイド → C 見本なし → E♭ 見本なし → 当日合格.
 * A passed chord bursts and counts the streak; a cleared lap shows the clear bar and goes on by itself (自動で次へ);
 * 見本なし turns over each recalled card and never shows the ones ahead; nothing scrolls the page.
 */
const SHOTS = "p89-generated/FLOW-01";
mkdirSync(SHOTS, { recursive: true });
const FLOW_KEY = "loop-vault:harmony-lab-flow:v1";
const unit = getAllUnits()[0]!;
const drill = unit.drills[0]!;
const steps = (key: number) => getDrillSpec(unit.unitId, drill.drillId, key as HarmonyKey)!.steps;
const FIRST_KEY = drill.defaultKeys[0] ?? 0;
const SECOND_KEY = 3;

const emit = (page: Page, notes: readonly number[], on = true) =>
  page.evaluate(({ notes, on }) => (window as typeof window & { __p12Midi: MidiControl }).__p12Midi.emit(notes, on), { notes: [...notes], on });
async function playChord(page: Page, notes: readonly number[]): Promise<void> {
  await emit(page, notes, true);
  await page.waitForTimeout(150);
  await emit(page, notes, false);
  await page.waitForTimeout(120);
}
async function playLap(page: Page, key: number): Promise<void> {
  for (const step of steps(key)) await playChord(page, step.expectedVoicing);
}
async function openFirstDrill(page: Page, auto?: boolean): Promise<void> {
  if (auto !== undefined) {
    await page.addInitScript(({ key, auto }) => { if (!window.localStorage.getItem(key)) window.localStorage.setItem(key, JSON.stringify({ auto })); }, { key: FLOW_KEY, auto });
  }
  await openDojo(page, "midi");
  await page.getByTestId("home-harmony-lab").getByRole("button", { name: "和声ラボ", exact: true }).click();
  await page.getByTestId(`harmony-lab-unit-${unit.unitId}`).click();
  await expect(page.getByTestId("harmony-lab-view")).toBeVisible();
  await expect(page.getByTestId("harmony-lab-phase")).toHaveAttribute("data-phase", "same-day-guide", { timeout: 15_000 });
}
const pageOverflow = (page: Page) => page.evaluate(() => { const main = document.getElementById("main-content")!; return main.scrollHeight - main.clientHeight; });
const phase = (page: Page, value: string) => expect(page.getByTestId("harmony-lab-phase")).toHaveAttribute("data-phase", value, { timeout: 15_000 });

for (const size of [{ width: 1280, height: 720 }, { width: 1440, height: 900 }]) {
  test(`FLOW-01: hits, the streak, the clear bar and the walk C ガイド → C 見本なし → E♭ 見本なし → 当日合格 (${size.width}×${size.height})`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize(size);
    await openFirstDrill(page);
    expect(await pageOverflow(page)).toBe(0);
    if (size.height > 820) {
      const keys = await page.locator('[data-testid="harmony-lab-keyboard"] svg').evaluate((element) => Math.round(element.getBoundingClientRect().height));
      expect(keys, "the roomy stage gives its spare height to the keys").toBeGreaterThan(150);
    }
    await expect(page.getByTestId("harmony-lab-streak")).toHaveCount(0);

    // One chord: the card is passed and bursts once; two in a row shows the streak.
    await playChord(page, steps(FIRST_KEY)[0]!.expectedVoicing);
    await expect(page.getByTestId("harmony-lab-card-0")).toHaveAttribute("data-passed", "true");
    await expect(page.getByTestId("harmony-lab-card-0").locator(".hl-card-burst")).toHaveCount(1);
    await playChord(page, steps(FIRST_KEY)[1]!.expectedVoicing);
    await expect(page.getByTestId("harmony-lab-streak")).toHaveText("2連続");
    await page.screenshot({ path: `${SHOTS}/1-streak-${size.width}x${size.height}.png` });

    // The guide lap is cleared: the bar, the way on (見本なし in C) and its countdown.
    await playChord(page, steps(FIRST_KEY)[2]!.expectedVoicing);
    const clear = page.getByTestId("harmony-lab-clear");
    await expect(clear).toBeVisible();
    await expect(clear.locator(".hl-clear-title")).toHaveText("見本で 1 周弾きました");
    await expect(page.getByTestId("harmony-lab-clear-detail")).toContainText("次は ② 見本なしで弾く");
    await expect(page.getByTestId("harmony-lab-continue")).toContainText("② へ進む");
    await expect(page.getByTestId("harmony-lab-continue")).toHaveAttribute("data-countdown", "running");
    await expect(page.getByTestId("harmony-lab-hands")).toHaveCount(0);
    expect(await pageOverflow(page)).toBe(0);
    await page.screenshot({ path: `${SHOTS}/2-clear-${size.width}x${size.height}.png` });

    // 自動で次へ: C without a model opens by itself; the cards hide their names and the sound is locked.
    await phase(page, "same-day-recall");
    await expect(page.getByTestId("harmony-lab-phase")).toContainText("C");
    await expect(page.getByTestId("harmony-lab-card-0")).toContainText("?");
    await expect(page.getByTestId("harmony-lab-compare-lock-note")).toBeVisible();
    // The recalled chord turns its card over; the ones ahead stay hidden.
    await playChord(page, steps(FIRST_KEY)[0]!.expectedVoicing);
    await expect(page.getByTestId("harmony-lab-card-0")).toHaveAttribute("data-turned", "true");
    await expect(page.getByTestId("harmony-lab-card-0")).toContainText(steps(FIRST_KEY)[0]!.chordSymbol);
    await expect(page.getByTestId("harmony-lab-card-1")).toContainText("?");
    await expect(page.getByTestId("harmony-lab-card-1")).toHaveAttribute("data-hidden", "true");
    for (const step of steps(FIRST_KEY).slice(1)) await playChord(page, step.expectedVoicing);
    await expect(page.getByTestId("harmony-lab-clear")).toContainText("合格");
    expect(await pageOverflow(page)).toBe(0);
    await page.screenshot({ path: `${SHOTS}/3-recall-${size.width}x${size.height}.png` });

    // The second key comes without a guide: E♭, another lap, then 当日合格.
    await phase(page, "same-day-recall");
    await expect(page.getByTestId("harmony-lab-stage-3")).toHaveAttribute("data-state", "current");
    await expect(page.getByTestId("harmony-lab-stage-3")).toContainText("E♭");
    await playLap(page, SECOND_KEY);
    await expect(page.getByTestId("harmony-lab-clear").locator(".hl-clear-title")).toHaveText("今日の分は終わりです");
    await expect(page.getByTestId("harmony-lab-clear-detail")).toContainText("翌日のテストは");
    await expect(page.getByTestId("harmony-lab-stage-3")).toHaveAttribute("data-state", "done");
  });
}

test("FLOW-01: a wrong chord ends the streak and the guide bar is not ノーミス; a click stops the countdown; Enter goes on", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await openFirstDrill(page);
  await playChord(page, steps(FIRST_KEY)[0]!.expectedVoicing);
  await playChord(page, steps(FIRST_KEY)[1]!.expectedVoicing);
  await expect(page.getByTestId("harmony-lab-streak")).toHaveText("2連続");
  // C♯ major is not the third chord: held until the judge calls it wrong.
  const wrong = [49, 65, 68, 73];
  await emit(page, wrong, true);
  await page.waitForTimeout(320);
  await expect(page.getByTestId("harmony-lab-feedback")).toHaveAttribute("data-status", "wrong");
  await emit(page, wrong, false);
  await expect(page.getByTestId("harmony-lab-streak")).toHaveCount(0);
  await playChord(page, steps(FIRST_KEY)[2]!.expectedVoicing);
  const clear = page.getByTestId("harmony-lab-clear");
  await expect(clear).toBeVisible();
  await expect(clear.locator(".hl-clear-title")).toHaveText("見本で 1 周弾きました");
  await expect(clear).not.toHaveAttribute("data-clean", /.*/);
  await expect(page.getByTestId("harmony-lab-clear-detail")).toContainText("次は ② 見本なしで弾く");
  // A click anywhere stops the countdown: the lap stays.
  await expect(page.getByTestId("harmony-lab-continue")).toHaveAttribute("data-countdown", "running");
  await page.locator(".hl-head-main h1").click();
  await expect(page.getByTestId("harmony-lab-continue")).not.toHaveAttribute("data-countdown", /.*/);
  await page.waitForTimeout(3200);
  await expect(clear).toBeVisible();
  // Enter after the clear goes on to 見本なし in C.
  await page.keyboard.press("Enter");
  await phase(page, "same-day-recall");
  await expect(page.getByTestId("harmony-lab-phase")).toContainText("C");
});

test("FLOW-01: 自動で次へ OFF stays on the cleared lap, is remembered, and a 見本なし lap that saw the answer is played once more unrecorded", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await openFirstDrill(page, false);
  await playLap(page, FIRST_KEY);
  const next = page.getByTestId("harmony-lab-continue");
  await expect(next).toContainText("② へ進む");
  await expect(page.getByTestId("harmony-lab-auto")).toHaveText("自動で次へ OFF");
  await expect(next).not.toHaveAttribute("data-countdown", /.*/);
  await page.waitForTimeout(3200);
  await expect(page.getByTestId("harmony-lab-clear")).toBeVisible();
  // ON: the countdown starts, the choice is stored, and the no-model C opens.
  await page.getByTestId("harmony-lab-auto").click();
  await expect(page.getByTestId("harmony-lab-auto")).toHaveText("自動で次へ ON");
  expect(await page.evaluate((key) => JSON.parse(window.localStorage.getItem(key)!), FLOW_KEY)).toEqual({ auto: true });
  await phase(page, "same-day-recall");
  // 見本なし with the answer shown: the lap is cleared but not recorded, and the way on is once more without it.
  await page.getByTestId("harmony-lab-reveal-toggle").click();
  await playLap(page, FIRST_KEY);
  await expect(page.getByTestId("harmony-lab-clear").locator(".hl-clear-title")).toHaveText("今回は記録しません");
  await expect(page.getByTestId("harmony-lab-clear-detail")).toContainText("答えを見ました");
  await expect(next).toHaveAttribute("data-kind", "retry");
  await expect(page.getByTestId("harmony-lab-auto")).toHaveCount(0);
  await expect(page.getByTestId("harmony-lab-stage-2")).toHaveAttribute("data-state", "current");
  await next.click();
  await expect(page.getByTestId("harmony-lab-clear")).toHaveCount(0);
  await expect(page.getByTestId("harmony-lab-card-0")).toContainText("?");
});
