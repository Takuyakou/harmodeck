import { expect, test, type Page } from "@playwright/test";
import { openDojo, type MidiControl } from "./helpers/p12";
import {
  LOOP24_KEYS, LOOP24_MAJOR_OFFSETS, LOOP24_MINOR_OFFSETS, LOOP24_POSITIONS, loop24ShortKeyName,
  type Loop24Hand,
} from "../src/domain/harmonyLab/loop24";

const SHOTS = "D:/dev/lv-handoff/check/v4.4.0";
const emit = (page: Page, notes: number[], on = true) =>
  page.evaluate(({ notes, on }) => (window as typeof window & { __p12Midi: MidiControl }).__p12Midi.emit(notes, on), { notes, on });

async function openMap(page: Page) {
  await openDojo(page);
  await page.getByTestId("home-harmony-lab").getByRole("button", { name: "和声ラボ", exact: true }).click();
  await expect(page.getByTestId("harmony-lab-map")).toBeVisible();
}

async function openLoop(page: Page) {
  await openMap(page);
  await page.getByTestId("harmony-lab-map-loop24").click({ position: { x: 20, y: 20 } });
  await expect(page.getByTestId("loop24-view")).toBeVisible();
  await expect(page.getByTestId("loop24-view")).toHaveAttribute("data-mode", "loop");
}

async function playKey(page: Page, keyIndex: number, hand: Loop24Hand = "both") {
  const position = LOOP24_POSITIONS[keyIndex]!;
  const key = LOOP24_KEYS[keyIndex]!;
  const offsets = key.tonality === "major" ? LOOP24_MAJOR_OFFSETS : LOOP24_MINOR_OFFSETS;
  for (const offset of offsets.flat()) {
    const notes = hand === "both" ? [position.lowMidi + offset, position.highMidi + offset] : [hand === "left" ? position.leftMidi + offset : position.rightMidi + offset];
    await emit(page, notes);
    await page.waitForTimeout(12);
    await emit(page, notes, false);
    await page.waitForTimeout(4);
  }
}

async function stageRects(page: Page) {
  // Measure the settled row, after the intentional 8px entrance transform.
  await page.locator(".lp-cards").evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)).then(() => undefined));
  return page.evaluate(() => [".lp-head", ".lp-row", ".lp-track", ".lp-cards", ".lp-now", ".lp-keyboard"].map((selector) => {
    const rect = document.querySelector(selector)!.getBoundingClientRect();
    return [selector, Math.round(rect.y * 10) / 10, Math.round(rect.height * 10) / 10];
  }));
}

test("V440 U2: menu has three daily cards in a row at 1280 and a rail at 1920", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openMap(page);
  for (const id of ["harmony-lab-map-cof-card", "harmony-lab-map-ten-triads-card", "harmony-lab-map-loop24-card"]) {
    await expect(page.getByTestId(id)).toBeVisible();
  }
  expect(await page.locator("button button").count()).toBe(0);
  const cards = await page.locator(".hl-warmup-card").evaluateAll((items) => items.map((item) => {
    const rect = item.getBoundingClientRect();
    return [rect.x, rect.y, rect.width];
  }));
  expect(new Set(cards.map((card) => Math.round(card[1]!))).size).toBe(1);
  expect(new Set(cards.map((card) => Math.round(card[2]!))).size).toBe(1);
  await page.screenshot({ path: `${SHOTS}/u2-menu-1280.png` });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: `${SHOTS}/u2-menu-1440.png` });
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.screenshot({ path: `${SHOTS}/u2-menu-1920.png` });
  const rail = await page.locator(".hl-warmup-card").evaluateAll((items) => items.map((item) => item.getBoundingClientRect().x));
  expect(new Set(rail.map((x) => Math.round(x))).size).toBe(3);
  await expect(page.locator(".hl-map-warmup-details")).toHaveCount(3);
  await expect(page.locator(".hl-map-warmup-details[open]")).toHaveCount(0);
  await expect(page.getByTestId("harmony-lab-map-loop24-progress")).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollHeight > innerHeight + 1)).toBe(false);
  await page.getByTestId("harmony-lab-map-loop24").click({ position: { x: 20, y: 20 } });
  await expect(page.getByTestId("loop24-view")).toHaveAttribute("data-mode", "loop");
});

test("V440 U2: learn mode returns to the same key's first beat and does not record", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openLoop(page);
  await page.getByRole("radio", { name: "覚える", exact: true }).click();
  await page.screenshot({ path: `${SHOTS}/u2-practice-1280.png` });
  for (const [width, height] of [[1440, 900], [1920, 1080]] as const) {
    await page.setViewportSize({ width, height });
    await page.screenshot({ path: `${SHOTS}/u2-practice-${width}.png` });
  }
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.getByRole("radio", { name: "右手", exact: true }).click();
  await playKey(page, 0, "right");
  await expect(page.getByTestId("loop24-view")).toHaveAttribute("data-key-index", "0");
  await expect(page.getByTestId("lp-now")).toContainText("くり返し 2 回目");
  await expect(page.getByTestId("lp-today-count")).toHaveText("0");
  await page.screenshot({ path: `${SHOTS}/u2-practice-learn-1280.png` });
});

test("V440 U2: loop mode passes C -> Am -> F without stopping, with 3 checks and 3 clears in the menu", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openLoop(page);
  await playKey(page, 0);
  await expect(page.getByTestId("loop24-view")).toHaveAttribute("data-key-index", "1");
  await page.screenshot({ path: `${SHOTS}/u2-next-key-1280.png` });
  await playKey(page, 1);
  await expect(page.getByTestId("loop24-view")).toHaveAttribute("data-key-index", "2");
  await playKey(page, 2);
  await expect(page.getByTestId("loop24-view")).toHaveAttribute("data-key-index", "3");
  await expect(page.getByTestId("lp-today-count")).toHaveText("3", { timeout: 5_000 });
  await expect(page.getByTestId("loop24-view")).toContainText("3 調連続");
  await page.screenshot({ path: `${SHOTS}/u2-practice-loop-1280.png` });
  for (const [width, height] of [[1440, 900], [1920, 1080]] as const) {
    await page.setViewportSize({ width, height });
    await page.screenshot({ path: `${SHOTS}/u2-practice-loop-${width}.png` });
  }
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.getByTestId("dojo-back").click();
  await expect(page.getByTestId("harmony-lab-map")).toBeVisible();
  await expect(page.getByTestId("harmony-lab-map-loop24-card")).toContainText("クリア 3 回");
  const warmups = page.locator(".hl-map-r6-warmup-total");
  await expect(warmups).toContainText("準備練習 3 / 48");
  await expect(warmups).toHaveAttribute("aria-label", /24調 3 \/ 24/);
  await expect(page.getByTestId("map-lp-pair-0")).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByTestId("map-lp-pair-1")).toHaveAttribute("aria-pressed", "true");
  await page.screenshot({ path: `${SHOTS}/u2-menu-after-loop-1280.png` });
});

test("V440 U2: D minor announces the next swap and B flat starts with the hands exchanged", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openLoop(page);
  await page.getByTestId("lp-key-3").click();
  await expect(page.getByTestId("loop24-view")).toHaveAttribute("data-key-index", "3");
  await expect(page.locator(".lp-swap")).toContainText("左手を右手の1オクターブ上へ");
  await page.screenshot({ path: `${SHOTS}/u2-practice-swap-warning-1280.png` });
  await playKey(page, 3);
  await expect(page.getByTestId("loop24-view")).toHaveAttribute("data-key-index", "4");
  await expect(page.getByTestId("lp-now")).toContainText("右手が下・左手が上");
  await expect(page.getByTestId("lp-key-4")).toHaveAttribute("data-swap", "true");
  await page.screenshot({ path: `${SHOTS}/u2-practice-swapped-1280.png` });
  for (const [width, height] of [[1440, 900], [1920, 1080]] as const) {
    await page.setViewportSize({ width, height });
    await page.screenshot({ path: `${SHOTS}/u2-practice-swapped-${width}.png` });
  }
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.getByTestId("lp-guide").click();
  await page.screenshot({ path: `${SHOTS}/u2-guide-off-after-swap-1280.png` });
  for (const [width, height] of [[1440, 900], [1920, 1080]] as const) {
    await page.setViewportSize({ width, height });
    await page.screenshot({ path: `${SHOTS}/u2-guide-off-after-swap-${width}.png` });
  }
});

test("V440 U2: all 24 keys form an ordered checklist, Esc closes it, replay does not open it again", async ({ page }) => {
  await page.addInitScript(() => {
    const at = new Date().toISOString();
    const loop24Keys = Object.fromEntries(Array.from({ length: 23 }, (_, index) => {
      const major = index % 2 === 0;
      const pcs = [0, 9, 5, 2, 10, 7, 3, 0, 8, 5, 1, 10, 6, 3, 11, 8, 4, 1, 9, 6, 2, 11, 7];
      const keyId = `${pcs[index]}:${major ? "major" : "minor"}`;
      return [keyId, { count: 1, lastPracticedAt: at, lastSessionId: `seed-${index}` }];
    }));
    localStorage.setItem("loop-vault:harmony-lab-v1:data", JSON.stringify({
      app: "loopvault-harmony-lab", fileVersion: 3, version: 1, contentVersion: 1, revision: 1,
      units: {}, circleOfFifthsKeys: {}, tenTriadKeys: {}, loop24Keys,
    }));
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await openMap(page);
  await page.getByTestId("harmony-lab-map-loop24").click({ position: { x: 20, y: 20 } });
  await expect(page.getByTestId("loop24-view")).toHaveAttribute("data-key-index", "23");
  await playKey(page, 23);
  await expect(page.getByTestId("warmup-complete-count")).toBeVisible();
  await expect(page.getByTestId("warmup-complete-count")).toHaveText("768", { timeout: 5_000 });
  const completion = page.getByRole("dialog", { name: /24 調.*コンプリート/ });
  const checklist = completion.getByTestId("loop24-completed-keys");
  await expect(checklist.getByRole("listitem")).toHaveText(LOOP24_KEYS.map(loop24ShortKeyName));
  await expect(checklist.locator("li[data-minor=true]")).toHaveCount(12);
  await expect(completion).toContainText("8 拍 × 4 音 × 24 調");
  await expect(completion.getByTestId("warmup-back")).toBeFocused();
  await page.screenshot({ path: `${SHOTS}/u2-complete-1280.png` });
  for (const [width, height] of [[1440, 900], [1920, 1080]] as const) {
    await page.setViewportSize({ width, height });
    await page.screenshot({ path: `${SHOTS}/u2-complete-${width}.png` });
  }
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("warmup-complete-count")).toHaveCount(0);
  await page.getByTestId("lp-key-23").click();
  await playKey(page, 23);
  await expect(page.getByTestId("warmup-complete-count")).toHaveCount(0, { timeout: 2_000 });
});

test("V440 U2: the six bands keep their position through two keys and every control change", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openLoop(page);
  const before = await stageRects(page);
  await playKey(page, 0);
  await page.getByTestId("lp-key-1").click();
  await playKey(page, 1);
  await page.getByTestId("lp-guide").click();
  await expect(page.getByTestId("lp-fingering")).toBeDisabled();
  await expect(page.getByTestId("lp-fingering")).toHaveText("運指 OFF");
  expect(await stageRects(page)).toEqual(before);
  await page.getByTestId("lp-guide").click();
  await expect(page.getByTestId("lp-fingering")).toBeEnabled();
  await page.getByTestId("lp-fingering").click();
  await page.getByRole("radio", { name: "覚える", exact: true }).click();
  await page.getByRole("radio", { name: "左手", exact: true }).click();
  const after = await stageRects(page);
  expect(after).toEqual(before);
  expect(await page.evaluate(() => document.documentElement.scrollHeight > innerHeight + 1)).toBe(false);
});

test("V440 U2: a wrong note writes もう一度 and the next finger, and the rows keep their height", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openLoop(page);
  await page.getByRole("radio", { name: "覚える", exact: true }).click();
  const before = await stageRects(page);
  await emit(page, [61]);
  await page.waitForTimeout(80);
  await expect(page.locator(".lp-wrong .hl-feedback-badge")).toHaveText("もう一度");
  await expect(page.locator(".lp-wrong")).toContainText("右手は");
  const positions = await page.evaluate(() => {
    const now = document.querySelector<HTMLElement>('[data-testid="lp-now"]')!.getBoundingClientRect();
    const wrong = document.querySelector<HTMLElement>(".lp-wrong")!.getBoundingClientRect();
    const streak = document.querySelector<HTMLElement>(".lp-streak")!.getBoundingClientRect();
    return { nowRight: now.right, wrongLeft: wrong.left, wrongRight: wrong.right, streakLeft: streak.left, color: getComputedStyle(document.querySelector<HTMLElement>(".lp-wrong")!).color };
  });
  expect(positions.wrongLeft).toBeGreaterThan(positions.nowRight / 2);
  expect(positions.wrongRight).toBeLessThanOrEqual(positions.streakLeft + 1);
  expect(positions.color).not.toBe("rgb(242, 193, 78)");
  expect(await stageRects(page)).toEqual(before);
  await page.screenshot({ path: `${SHOTS}/u2-miss-1280.png` });
  await emit(page, [61], false);
  await expect(page.getByTestId("lp-now")).not.toHaveClass(/lp-now-wrong/);
  await expect(page.locator(".lp-wrong .hl-feedback-badge")).toHaveCount(0);
  await expect(page.locator(".lp-wrong")).toContainText("右手は");
  await page.screenshot({ path: `${SHOTS}/u2-miss-released-1280.png` });
  for (const [width, height] of [[1440, 900], [1920, 1080]] as const) {
    await page.setViewportSize({ width, height });
    await page.screenshot({ path: `${SHOTS}/u2-miss-${width}.png` });
  }
});

test("V440 U2: guide OFF hides names, fingers, badges and the keyboard's guide marks", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openLoop(page);
  await expect(page.locator(".lp-card").first().locator(".lp-card-name")).toBeVisible();
  await page.getByTestId("lp-guide").click();
  await expect(page.getByTestId("lp-guide")).toHaveText("ガイド OFF");
  expect(await page.locator(".lp-card[data-blind]").count()).toBe(8);
  for (const selector of [".lp-card-name", ".lp-card-fingers", ".lp-badge"]) {
    const visible = await page.locator(selector).evaluateAll((items) => items.filter((item) => getComputedStyle(item).visibility !== "hidden").length);
    expect(visible).toBe(0);
  }
  await expect(page.locator(".lp-bracket-lines span")).toHaveCount(2);
  await expect(page.locator(".lp-bracket-lines span[data-hand='left'] b")).toHaveText("左手");
  await expect(page.locator(".lp-bracket-lines span[data-hand='right'] b")).toHaveText("右手");
  await expect(page.locator("[data-answer-marker]")).toHaveCount(0);
  await expect(page.locator("[data-guide-hand]")).toHaveCount(0);
  await expect(page.locator("[data-next-guide]")).toHaveCount(0);
  await expect(page.locator("[data-finger-label]")).toHaveCount(0);
  await expect(page.locator(".lp-keyboard-head")).toContainText("ガイドを消しています。手の位置だけ出します");
  await page.screenshot({ path: `${SHOTS}/u2-practice-guide-off-1280.png` });
  for (const [width, height] of [[1440, 900], [1920, 1080]] as const) {
    await page.setViewportSize({ width, height });
    await page.screenshot({ path: `${SHOTS}/u2-practice-guide-off-${width}.png` });
  }
});

test("R6 wide Paper keeps the real Loop24 current note and amber change-finger instruction readable", async ({page}) => {
  await page.setViewportSize({width:1440,height:900});
  await page.addInitScript(() => localStorage.setItem("loop-vault:app-skin:v1","paper"));
  await openDojo(page,"no-midi");
  await page.getByRole("button",{name:"和声ラボ",exact:true}).click();
  await page.getByTestId("harmony-lab-map-loop24").click({position:{x:20,y:20}});
  const loop=page.getByTestId("loop24-view");
  const note=loop.locator('.lp-card-name > span[data-state="current"]').first();
  const hint=loop.locator(".lp-badge-f3");
  await expect(note).toHaveText("C");
  await expect(note).toHaveCSS("color","rgb(53, 89, 66)");
  await expect(hint).toHaveCount(2);
  await expect(hint.first()).toHaveText("中指に替える");
  await expect(hint.first()).toHaveCSS("color","rgb(117, 74, 19)");
  await expect(hint.first()).toHaveCSS("background-color","rgb(240, 229, 206)");
});
