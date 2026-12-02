import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { openDojo, type MidiControl } from "./helpers/p12";
import { getAllUnits, getDrillSpec } from "../src/domain/harmonyLab/curriculum/allUnits";
import type { HarmonyKey } from "../src/domain/harmonyLab/types";

/**
 * FLOW-01 (2026-12-01, the lead): the Harmony Lab stage keeps moving.
 * A passed chord bursts and counts the streak; a cleared lap shows the clear bar and goes on by itself to the next
 * key (自動で次へ), then to 見本なし; 記憶 turns over each recalled card; nothing scrolls the page.
 */
const SHOTS = "p89-generated/FLOW-01";
mkdirSync(SHOTS, { recursive: true });
const FLOW_KEY = "loop-vault:harmony-lab-flow:v1";
const unit = getAllUnits()[0]!;
const drill = unit.drills[0]!;
const steps = (key: number) => getDrillSpec(unit.unitId, drill.drillId, key as HarmonyKey)!.steps;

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
}
const pageOverflow = (page: Page) => page.evaluate(() => { const main = document.getElementById("main-content")!; return main.scrollHeight - main.clientHeight; });
const pressed = (page: Page, key: number) => expect(page.getByTestId(`harmony-lab-key-${key}`)).toHaveAttribute("aria-pressed", "true", { timeout: 7000 });

for (const size of [{ width: 1280, height: 720 }, { width: 1440, height: 900 }]) {
  test(`FLOW-01: hits, the streak, the clear bar and the walk C → G → F → 見本なし (${size.width}×${size.height})`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize(size);
    await openFirstDrill(page);
    expect(await pageOverflow(page)).toBe(0);
    if (size.height > 820) {
      const keys = await page.locator('[data-testid="harmony-lab-keyboard"] svg').evaluate((element) => Math.round(element.getBoundingClientRect().height));
      expect(keys, "the roomy stage gives its spare height to the keys").toBeGreaterThan(150);
    }
    await expect(page.getByTestId("harmony-lab-streak")).toHaveCount(0);

    // One chord: the card is passed, bursts once, and the lap line is a third of the way.
    await playChord(page, steps(0)[0]!.expectedVoicing);
    await expect(page.getByTestId("harmony-lab-card-0")).toHaveAttribute("data-passed", "true");
    await expect(page.getByTestId("harmony-lab-card-0").locator(".hl-card-burst")).toHaveCount(1);
    expect(await page.locator(".hl-strip").evaluate((element) => Number(element.style.getPropertyValue("--hl-lap")).toFixed(2))).toBe("0.33");
    // Two in a row: the streak shows.
    await playChord(page, steps(0)[1]!.expectedVoicing);
    await expect(page.getByTestId("harmony-lab-streak")).toHaveText("2連続");
    await page.screenshot({ path: `${SHOTS}/1-streak-${size.width}x${size.height}.png` });

    // The lap is cleared: the clear bar, the way on and its countdown.
    await playChord(page, steps(0)[2]!.expectedVoicing);
    const clear = page.getByTestId("harmony-lab-clear");
    await expect(clear).toBeVisible();
    await expect(clear).toContainText("ノーミスでクリア");
    await expect(page.getByTestId("harmony-lab-clear-detail")).toContainText("ガイド 1/3");
    await expect(page.getByTestId("harmony-lab-continue")).toContainText("次は G");
    await expect(page.getByTestId("harmony-lab-continue")).toHaveAttribute("data-countdown", "running");
    await expect(page.getByTestId("harmony-lab-pips").locator('[data-on][data-kind="guided"]')).toHaveCount(1);
    await expect(page.getByTestId("harmony-lab-hands")).toHaveCount(0);
    expect(await pageOverflow(page)).toBe(0);
    await page.screenshot({ path: `${SHOTS}/2-clear-${size.width}x${size.height}.png` });

    // 自動で次へ: G opens by itself, the streak goes on, then F, then 見本なし in C.
    await pressed(page, 7);
    await expect(page.getByTestId("harmony-lab-key-0")).toHaveAttribute("data-guided", "true");
    await playLap(page, 7);
    await pressed(page, 5);
    await playChord(page, steps(5)[0]!.expectedVoicing);
    await expect(page.getByTestId("harmony-lab-streak")).toHaveText("7連続");
    await playChord(page, steps(5)[1]!.expectedVoicing);
    await playChord(page, steps(5)[2]!.expectedVoicing);
    await expect(page.getByTestId("harmony-lab-continue")).toContainText("見本なしで C");
    await expect(page.getByTestId("harmony-lab-continue")).toHaveAttribute("data-kind", "mode");
    await expect(page.getByTestId("harmony-lab-mode-recall")).toHaveAttribute("aria-pressed", "true", { timeout: 7000 });
    await pressed(page, 0);
    await expect(page.getByTestId("harmony-lab-mastery")).toContainText("ガイド 3/3");

    // 記憶: the recalled chord turns its card over; the ones ahead stay hidden.
    await expect(page.getByTestId("harmony-lab-card-0")).toContainText("?");
    await playChord(page, steps(0)[0]!.expectedVoicing);
    await expect(page.getByTestId("harmony-lab-card-0")).toHaveAttribute("data-turned", "true");
    await expect(page.getByTestId("harmony-lab-card-0")).toContainText(steps(0)[0]!.chordSymbol);
    await expect(page.getByTestId("harmony-lab-card-1")).toContainText("?");
    await expect(page.getByTestId("harmony-lab-card-1")).toHaveAttribute("data-hidden", "true");
    await expect(page.getByTestId("harmony-lab-streak")).toHaveText("10連続");
    await expect(page.getByTestId("harmony-lab-streak")).toHaveAttribute("data-milestone", "true");
    expect(await pageOverflow(page)).toBe(0);
    await page.screenshot({ path: `${SHOTS}/3-recall-${size.width}x${size.height}.png` });
  });
}

test("FLOW-01: a wrong chord ends the streak and the lap is a plain クリア; a click stops the countdown; Enter goes on", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await openFirstDrill(page);
  await playChord(page, steps(0)[0]!.expectedVoicing);
  await playChord(page, steps(0)[1]!.expectedVoicing);
  await expect(page.getByTestId("harmony-lab-streak")).toHaveText("2連続");
  // C♯ major is not the third chord: held until the judge calls it wrong.
  const wrong = [49, 65, 68, 73];
  await emit(page, wrong, true);
  await expect(page.getByTestId("harmony-lab-feedback")).toHaveAttribute("data-status", "wrong");
  await emit(page, wrong, false);
  await expect(page.getByTestId("harmony-lab-streak")).toHaveCount(0);
  await playChord(page, steps(0)[2]!.expectedVoicing);
  const clear = page.getByTestId("harmony-lab-clear");
  await expect(clear).toBeVisible();
  await expect(clear).not.toContainText("ノーミス");
  await expect(clear.locator(".hl-clear-title")).toHaveText("クリア");
  // A click anywhere stops the countdown: the lap stays.
  await expect(page.getByTestId("harmony-lab-continue")).toHaveAttribute("data-countdown", "running");
  await page.locator(".hl-head-main h1").click();
  await expect(page.getByTestId("harmony-lab-continue")).not.toHaveAttribute("data-countdown", /.*/);
  await page.waitForTimeout(3200);
  await pressed(page, 0);
  await expect(clear).toBeVisible();
  // もう一度 starts the same key again; Enter after the next clear goes on at once.
  await page.getByTestId("harmony-lab-again").click();
  await expect(clear).toHaveCount(0);
  await expect(page.getByTestId("harmony-lab-card-0")).toHaveAttribute("data-current", "true");
  await page.locator(".hl-head-main h1").click();
  await playLap(page, 0);
  await expect(clear).toBeVisible();
  await page.keyboard.press("Enter");
  await pressed(page, 7);
});

test("FLOW-01: 自動で次へ OFF stays on the cleared lap, is remembered, and a 記憶 lap that saw the answer is not recorded", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await openFirstDrill(page, false);
  await playLap(page, 0);
  const next = page.getByTestId("harmony-lab-continue");
  await expect(next).toContainText("次は G");
  await expect(page.getByTestId("harmony-lab-auto")).toHaveText("自動で次へ OFF");
  await expect(next).not.toHaveAttribute("data-countdown", /.*/);
  await page.waitForTimeout(3200);
  await pressed(page, 0);
  // ON: the countdown starts, the choice is stored, and G opens.
  await page.getByTestId("harmony-lab-auto").click();
  await expect(page.getByTestId("harmony-lab-auto")).toHaveText("自動で次へ ON");
  expect(await page.evaluate((key) => JSON.parse(window.localStorage.getItem(key)!), FLOW_KEY)).toEqual({ auto: true });
  await pressed(page, 7);
  // 記憶 with the answer shown: the lap is cleared but not recorded, and the way on is once more with it hidden.
  await page.getByTestId("harmony-lab-mode-recall").click();
  await page.getByTestId("harmony-lab-reveal-toggle").click();
  await playLap(page, 7);
  await expect(page.getByTestId("harmony-lab-clear-detail")).toContainText("答えを見たので記録しません");
  await expect(next).toHaveAttribute("data-kind", "retry");
  await expect(page.getByTestId("harmony-lab-auto")).toHaveCount(0);
  await expect(page.getByTestId("harmony-lab-mastery")).toContainText("記憶 0/3");
  await next.click();
  await expect(page.getByTestId("harmony-lab-clear")).toHaveCount(0);
  await expect(page.getByTestId("harmony-lab-card-0")).toContainText("?");
});
