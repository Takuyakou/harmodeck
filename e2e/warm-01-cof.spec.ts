import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { openDojo, type MidiControl } from "./helpers/p12";
import { cofStep1Guide, cofStep2Chords, cofStep3Cadence, startCofSession } from "../src/domain/harmonyLab/circleOfFifths";
import type { HarmonyKey } from "../src/domain/harmonyLab/types";

/**
 * WARM-01 (2026-12-01, the lead): the 5度圏 warm-up on the same stage as the Harmony Lab's practice screen.
 * - 「もう一度」 lasts only while the wrong keys are down; with the hands off the screen waits again with a tip.
 * - A scale is judged key by key, so legato playing (and the right note straight after a wrong one) goes on.
 * - The step in hand is one row of the app's shared cards; the chords carry their function.
 * - Every input is a hit of the streak; a finished pass shows the clear bar and goes on round the wheel.
 * - Nothing scrolls the page at any size.
 */
const SHOTS = "p89-generated/WARM-01";
mkdirSync(SHOTS, { recursive: true });
const FLOW_KEY = "loop-vault:harmony-lab-flow:v1";

const emit = (page: Page, notes: readonly number[], on = true) =>
  page.evaluate(({ notes, on }) => (window as typeof window & { __p12Midi: MidiControl }).__p12Midi.emit(notes, on), { notes: [...notes], on });
async function tap(page: Page, notes: readonly number[], hold = 140): Promise<void> {
  await emit(page, notes, true);
  await page.waitForTimeout(hold);
  await emit(page, notes, false);
  await page.waitForTimeout(110);
}
const scaleOf = (key: HarmonyKey) => cofStep1Guide(startCofSession(key, "e2e"));
async function playPass(page: Page, key: HarmonyKey, from: 1 | 2 | 3 = 1): Promise<void> {
  if (from <= 1) for (const note of scaleOf(key)) await tap(page, [note], 70);
  if (from <= 2) for (const chord of cofStep2Chords(key)) await tap(page, chord.expectedVoicing);
  for (const chord of cofStep3Cadence(key)) await tap(page, chord.expectedVoicing);
}
async function openWarmUp(page: Page, size: { width: number; height: number }, auto: boolean): Promise<void> {
  await page.setViewportSize(size);
  await page.addInitScript(({ key, auto }) => { if (!window.localStorage.getItem(key)) window.localStorage.setItem(key, JSON.stringify({ auto })); }, { key: FLOW_KEY, auto });
  await openDojo(page, "midi");
  await page.getByTestId("harmony-lab-map-cof").click();
  await expect(page.getByTestId("harmony-lab-cof")).toBeVisible();
}
const feedback = (page: Page) => page.getByTestId("harmony-lab-cof-feedback");
const inputs = (page: Page) => page.getByTestId("harmony-lab-cof-inputs");
const pageOverflow = (page: Page) => page.evaluate(() => {
  const main = document.getElementById("main-content")!;
  return { down: main.scrollHeight - main.clientHeight, sideways: Math.max(main.scrollWidth - main.clientWidth, document.body.scrollWidth - document.body.clientWidth) };
});
const countOf = (page: Page, key: number) => page.evaluate((key) => {
  const raw = localStorage.getItem("loop-vault:harmony-lab-v1:data");
  return raw === null ? 0 : ((JSON.parse(raw) as { circleOfFifthsKeys: Record<string, { count: number }> }).circleOfFifthsKeys[String(key)]?.count ?? 0);
}, key);

test("WARM-01: 「もう一度」 lasts only while the wrong key is down; a scale is judged key by key (1280×720)", async ({ page }) => {
  test.setTimeout(60_000);
  await openWarmUp(page, { width: 1280, height: 720 }, false);
  const scale = scaleOf(0);
  await expect(feedback(page)).toHaveAttribute("data-status", "waiting");
  await tap(page, [scale[0]!]);
  await expect(inputs(page)).toHaveText("入力 1 / 19");

  // A wrong key: もう一度 and the card to play is marked, while the key is down.
  await emit(page, [scale[1]! + 1], true);
  await expect(feedback(page)).toHaveAttribute("data-status", "wrong");
  await expect(feedback(page)).toContainText("もう一度");
  await expect(feedback(page)).toContainText("2度は D4 です");
  await expect(page.getByTestId("cof-note-1")).toHaveAttribute("data-miss", /^[ab]$/);
  await page.screenshot({ path: `${SHOTS}/1-wrong-held-1280.png` });
  // The hand comes off: no もう一度, the same words stay as a tip, and nothing was passed.
  await emit(page, [scale[1]! + 1], false);
  await expect(feedback(page)).toHaveAttribute("data-status", "tip");
  await expect(feedback(page)).not.toContainText("もう一度");
  await expect(feedback(page)).toContainText("ヒント");
  await expect(feedback(page)).toContainText("2度は D4 です");
  await expect(page.getByTestId("cof-note-1")).not.toHaveAttribute("data-miss", /.+/);
  await expect(inputs(page)).toHaveText("入力 1 / 19");
  await page.screenshot({ path: `${SHOTS}/2-tip-1280.png` });

  // The right key straight after a wrong one counts, with the wrong key still down.
  await emit(page, [scale[1]! + 1], true);
  await expect(feedback(page)).toHaveAttribute("data-status", "wrong");
  await emit(page, [scale[1]!], true);
  await expect(inputs(page)).toHaveText("入力 2 / 19");
  await expect(feedback(page)).toHaveAttribute("data-status", "pass");
  await emit(page, [scale[1]! + 1], false);

  // Legato: each next key goes down before the last one is up.
  for (let index = 2; index < 8; index += 1) {
    await emit(page, [scale[index]!], true);
    await page.waitForTimeout(50);
    await emit(page, [scale[index - 1]!], false);
    await page.waitForTimeout(50);
  }
  await expect(page.getByTestId("harmony-lab-cof")).toHaveAttribute("data-step", "2");
  await expect(inputs(page)).toHaveText("入力 8 / 19");
  await expect(feedback(page)).toContainText("スケール完了。次はダイアトニック 7和音");
  // The chords wait until the scale's last key is up: the held C4 is not read as a wrong chord.
  await page.waitForTimeout(200);
  await expect(feedback(page)).not.toHaveAttribute("data-status", "wrong");
  await emit(page, [scale[7]!], false);
  await tap(page, cofStep2Chords(0)[0]!.expectedVoicing);
  await expect(inputs(page)).toHaveText("入力 9 / 19");

  // A wrong chord is the same: もう一度 while it is held, a tip after.
  const second = cofStep2Chords(0)[1]!.expectedVoicing;
  await emit(page, [second[0]!, second[1]!, second[2]! + 1, second[3]!], true);
  await expect(feedback(page)).toHaveAttribute("data-status", "wrong");
  await emit(page, [second[0]!, second[1]!, second[2]! + 1, second[3]!], false);
  await expect(feedback(page)).toHaveAttribute("data-status", "tip");
  expect((await pageOverflow(page)).down).toBe(0);
});

test("WARM-01: shared cards with functions, the streak, the clear bar and Enter to the next key (1440×900)", async ({ page }) => {
  test.setTimeout(90_000);
  await openWarmUp(page, { width: 1440, height: 900 }, false);
  const cards = page.getByTestId("cof-cards").locator(".hl-cards.dojo-endless-cards > button.hl-card");
  await expect(cards).toHaveCount(8);
  await expect(page.getByTestId("cof-cards")).toHaveAttribute("data-kind", "scale");
  await expect(page.getByTestId("cof-streak")).toHaveCount(0);
  for (const note of scaleOf(0)) await tap(page, [note], 70);
  await expect(page.getByTestId("cof-streak")).toContainText("8");

  // Step 2: the seven chords carry their function, as everywhere else in the app.
  await expect(cards).toHaveCount(7);
  expect(await cards.evaluateAll((list) => list.map((card) => card.getAttribute("data-fn")))).toEqual(["T", "SD", "T", "SD", "D", "T", "D"]);
  await expect(page.getByTestId("cof-chord-0").locator(".dojo-card-fn")).toHaveText("T");
  await expect(page.getByTestId("cof-chord-0").locator(".dojo-card-sound")).toBeVisible();
  const triads = cofStep2Chords(0);
  for (const [index, chord] of triads.entries()) {
    await tap(page, chord.expectedVoicing);
    if (index === 2) {
      await expect(page.getByTestId("cof-chord-2")).toHaveAttribute("data-state", "done");
      await expect(page.getByTestId("cof-chord-3")).toHaveAttribute("data-current", "true");
      await page.screenshot({ path: `${SHOTS}/3-step2-1440.png` });
    }
  }
  await expect(feedback(page)).toContainText("7和音完了。次は基本進行");
  await expect(cards).toHaveCount(4);
  expect(await cards.evaluateAll((list) => list.map((card) => card.getAttribute("data-fn")))).toEqual(["T", "SD", "D", "T"]);
  for (const chord of cofStep3Cadence(0)) await tap(page, chord.expectedVoicing);

  // The pass is cleared: the bar, the count, the next key on the wheel, and nothing opens by itself (自動 OFF).
  const clear = page.getByTestId("cof-clear");
  await expect(clear).toBeVisible();
  await expect(clear).toContainText("ノーミスで完走");
  await expect(page.getByTestId("cof-clear-detail")).toHaveText("C メジャー ・ 通算 1 回");
  await expect(page.getByTestId("cof-continue")).toContainText("次は G メジャー →");
  await expect(page.getByTestId("cof-wheel-key-7")).toHaveAttribute("data-next", "true");
  await expect(page.getByTestId("cof-wheel-key-0")).toHaveAttribute("data-freshness", "fresh");
  await expect(page.getByTestId("cof-auto")).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByTestId("cof-streak")).toHaveCount(0);
  await expect(feedback(page)).toContainText("19入力を完走");
  expect(await countOf(page, 0)).toBe(1);
  expect(await pageOverflow(page)).toEqual({ down: 0, sideways: 0 });
  await page.screenshot({ path: `${SHOTS}/4-clear-1440.png` });
  await page.waitForTimeout(3200);
  await expect(page.getByTestId("cof-wheel-key-0")).toHaveAttribute("aria-pressed", "true");

  // Enter goes on to G: a new pass from its first note.
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("cof-wheel-key-7")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("cof-sig-badge")).toHaveText("♯1（F♯）");
  await expect(inputs(page)).toHaveText("入力 0 / 19");
  await expect(clear).toHaveCount(0);
  // もう一度 after a pass with a miss: 完走 (not ノーミス), and the same key again.
  const scaleG = scaleOf(7);
  await tap(page, [scaleG[0]!], 70);
  await tap(page, [scaleG[1]! + 1], 70);
  for (const note of scaleG.slice(1)) await tap(page, [note], 70);
  await playPass(page, 7, 2);
  await expect(clear).toContainText("完走");
  await expect(clear).not.toContainText("ノーミス");
  await page.getByTestId("cof-again").click();
  await expect(page.getByTestId("cof-wheel-key-7")).toHaveAttribute("aria-pressed", "true");
  await expect(inputs(page)).toHaveText("入力 0 / 19");
});

test("WARM-01: 自動で次へ opens the next key by itself; a part practice never does (1280×720)", async ({ page }) => {
  test.setTimeout(90_000);
  await openWarmUp(page, { width: 1280, height: 720 }, true);
  // A part practice from Step 3: not recorded, no countdown, and the bar offers the full pass.
  await page.getByTestId("cof-partial-3").click();
  await expect(page.getByTestId("harmony-lab-cof").locator(".hl-assisted")).toContainText("今回のみ練習・記録対象外");
  await playPass(page, 0, 3);
  await expect(page.getByTestId("cof-clear-detail")).toContainText("部分練習なので記録しません");
  await expect(page.getByTestId("cof-continue")).toContainText("最初から通しで弾く");
  await expect(page.getByTestId("cof-auto")).toHaveCount(0);
  await expect(page.getByTestId("cof-wheel-key-7")).not.toHaveAttribute("data-next", "true");
  await page.waitForTimeout(3200);
  await expect(page.getByTestId("cof-wheel-key-0")).toHaveAttribute("aria-pressed", "true");
  expect(await countOf(page, 0)).toBe(0);
  await page.getByTestId("cof-continue").click();
  await expect(inputs(page)).toHaveText("入力 0 / 19");
  await expect(page.getByTestId("harmony-lab-cof").locator(".hl-assisted")).toHaveCount(0);

  // The full pass: the countdown runs on the button and G opens by itself.
  await playPass(page, 0);
  await expect(page.getByTestId("cof-continue")).toHaveAttribute("data-countdown", "running");
  await expect(page.getByTestId("cof-auto")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("cof-wheel-key-7")).toHaveAttribute("aria-pressed", "true", { timeout: 7000 });
  await expect(inputs(page)).toHaveText("入力 0 / 19");
  expect(await countOf(page, 0)).toBe(1);

  // A click stops the countdown; the choice of OFF is remembered.
  await playPass(page, 7);
  await expect(page.getByTestId("cof-continue")).toHaveAttribute("data-countdown", "running");
  await page.getByTestId("cof-auto").click();
  await expect(page.getByTestId("cof-auto")).toHaveAttribute("aria-pressed", "false");
  await page.waitForTimeout(3200);
  await expect(page.getByTestId("cof-wheel-key-7")).toHaveAttribute("aria-pressed", "true");
  expect(await page.evaluate((key) => localStorage.getItem(key), FLOW_KEY)).toBe('{"auto":false}');
});

for (const size of [
  { width: 960, height: 720 }, { width: 1024, height: 720 }, { width: 1280, height: 720 },
  { width: 960, height: 821 }, { width: 1024, height: 821 }, { width: 1280, height: 821 },
  { width: 1440, height: 900 }, { width: 1600, height: 965 }, { width: 1920, height: 1080 },
]) {
  test(`WARM-01: every step and the clear bar fit without a page scroll (${size.width}×${size.height})`, async ({ page }) => {
    test.setTimeout(90_000);
    // These nine layout cases use the synthetic MIDI source. Keep every note, release and
    // viewport startup, but let the browser run their timers without waiting between notes.
    await page.clock.install();
    await openWarmUp(page, size, false);
    const play = async (notes: readonly number[], hold = 140) => {
      await emit(page, notes);
      await page.clock.runFor(hold);
      await emit(page, notes, false);
      await page.clock.runFor(110);
    };
    const check = async (name: string) => {
      await page.clock.runFor(250);
      // CSS transitions use real time even with a simulated clock.
      await page.getByTestId("cof-cards").evaluate(async el => {
        await document.fonts.ready;
        await Promise.allSettled(el.getAnimations({ subtree: true })
          .filter(a => a.effect?.getComputedTiming().iterations !== Infinity)
          .map(a => a.finished));
      });
      expect(await pageOverflow(page), `${name}: the page does not scroll`).toEqual({ down: 0, sideways: 0 });
      const state = await page.getByTestId("cof-cards").evaluate((frame) => {
        const viewport = frame.querySelector<HTMLElement>(".hl-strip-viewport")!;
        const box = viewport.getBoundingClientRect();
        const cards = [...viewport.querySelectorAll<HTMLElement>(".hl-cards > .hl-card")];
        const current = cards.find((card) => card.hasAttribute("data-current"));
        const inView = (card: HTMLElement) => { const r = card.getBoundingClientRect(); return r.left >= box.left - 0.5 && r.right <= box.right + 0.5; };
        const clash = cards.filter((card) => {
          const row = card.querySelector(".dojo-card-degree-row")!;
          const range = document.createRange(); range.selectNodeContents(row);
          const text = [...range.getClientRects()];
          const left = Math.min(...text.map((r) => r.left)), right = Math.max(...text.map((r) => r.right)), top = Math.min(...text.map((r) => r.top));
          const sound = card.querySelector(".dojo-card-sound")?.getBoundingClientRect();
          const mark = card.querySelector(".lv-card-mark")?.getBoundingClientRect();
          return (sound !== undefined && right > sound.left - 1 && top < sound.bottom - 1) || (mark !== undefined && mark.width > 0 && left < mark.right + 1 && top < mark.bottom - 1);
        }).length;
        return { rows: new Set(cards.map((card) => Math.round(card.getBoundingClientRect().top))).size, all: cards.every(inView), current: current ? inView(current) : true, clash };
      });
      expect(state.rows, `${name}: one row`).toBe(1);
      expect(state.current, `${name}: the card to play is in view`).toBe(true);
      expect(state.clash, `${name}: the degree is clear of the speaker and the ✓`).toBe(0);
      // From 1280 wide, all the cards of a step are in view at once (narrower windows slide the row).
      if (size.width >= 1280) expect(state.all, `${name}: all the cards are in view`).toBe(true);
      const keyboard = await page.getByTestId("harmony-lab-cof-keyboard").evaluate((element) => element.getBoundingClientRect().bottom);
      expect(keyboard, `${name}: the keyboard ends on screen`).toBeLessThanOrEqual(size.height + 0.5);
    };
    await check("step 1");
    const scale = scaleOf(0);
    for (const note of scale.slice(0, 5)) await play([note], 70);
    await expect(inputs(page)).toHaveText("入力 5 / 19");
    await check("step 1, five notes in");
    for (const note of scale.slice(5)) await play([note], 70);
    await expect(inputs(page)).toHaveText("入力 8 / 19");
    await check("step 2");
    for (const chord of cofStep2Chords(0)) await play(chord.expectedVoicing);
    await expect(inputs(page)).toHaveText("入力 15 / 19");
    await check("step 3");
    for (const chord of cofStep3Cadence(0)) await play(chord.expectedVoicing);
    await expect(page.getByTestId("cof-clear")).toBeVisible();
    await check("clear");
    if (size.height >= 821) {
      const keys = await page.locator('[data-testid="harmony-lab-cof-keyboard"] svg').evaluate((element) => Math.round(element.getBoundingClientRect().height));
      expect(keys, "the roomy stage gives its spare height to the keys").toBeGreaterThan(150);
    }
    if (size.width >= 1024) await expect(page.locator(".hl-cof-wheel-panel")).toBeVisible();
    else await expect(page.getByTestId("cof-strip")).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/fit-${size.width}x${size.height}.png` });
  });
}
