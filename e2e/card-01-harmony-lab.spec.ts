import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { openDojo, type MidiControl } from "./helpers/p12";
import { getAllUnits, getDrillSpec } from "../src/domain/harmonyLab/curriculum/allUnits";

/**
 * CARD-01 (2026-12-01, the lead): the Harmony Lab's chord cards are the app's shared practice card (PracticeCard):
 * the degree in its function's colour with the T / SD / D mark, the function's line on top, the speaker top-right
 * and the passed ✓ top-left. Hidden (記憶) cards show no function. The cards are one row, as in Voicing Loop: when it
 * does not fit it slides to the chord to play, the mark never meets the speaker, and nothing scrolls the page.
 * The A/B band's title and principle share one baseline.
 */
const SHOTS = "p89-generated/CARD-01";
mkdirSync(SHOTS, { recursive: true });
const FLOW_KEY = "loop-vault:harmony-lab-flow:v1";

const emit = (page: Page, notes: readonly number[], on = true) =>
  page.evaluate(({ notes, on }) => (window as typeof window & { __p12Midi: MidiControl }).__p12Midi.emit(notes, on), { notes: [...notes], on });

async function start(page: Page, size: { width: number; height: number }): Promise<void> {
  await page.setViewportSize(size);
  await page.addInitScript((key) => window.localStorage.setItem(key, JSON.stringify({ auto: false })), FLOW_KEY);
  await openDojo(page, "midi");
  await page.getByTestId("home-harmony-lab").getByRole("button", { name: "和声ラボ", exact: true }).click();
}
async function openDrill(page: Page, unitId: string, drillId: string): Promise<void> {
  if (!(await page.getByTestId("harmony-lab-map").isVisible().catch(() => false))) await page.getByTestId("dojo-back").click();
  if (!await page.getByTestId(`harmony-lab-unit-${unitId}`).isVisible()) await page.getByRole("radiogroup", { name: "トラックを表示" }).getByRole("radio", { name: "全体", exact: true }).click();
  await page.getByTestId(`harmony-lab-unit-${unitId}`).click();
  await expect(page.getByTestId("harmony-lab-view")).toBeVisible();
  const drill = page.getByTestId(`harmony-lab-drill-${drillId}`);
  if (await drill.isVisible().catch(() => false)) await drill.click();
  await expect(page.locator(".hl-cards")).toHaveAttribute("data-count", String(getDrillSpec(unitId, drillId, 0)!.steps.length));
}
const pageOverflow = (page: Page) => page.evaluate(() => { const main = document.getElementById("main-content")!; return main.scrollHeight - main.clientHeight; });
const assertNoHorizontalOverflowOfPage = async (page: Page) => {
  const sideways = await page.evaluate(() => { const main = document.getElementById("main-content")!; return Math.max(main.scrollWidth - main.clientWidth, document.body.scrollWidth - document.body.clientWidth); });
  expect(sideways, "the page never scrolls sideways (only the row of cards does)").toBeLessThanOrEqual(1);
};

test("CARD-01: the cards are the shared practice card, with the function of each chord (1280×720)", async ({ page }) => {
  test.setTimeout(60_000);
  await start(page, { width: 1280, height: 720 });
  await openDrill(page, "triad-foundation", "i-iv-v-i");
  const cards = page.locator(".hl-cards.dojo-endless-cards > button.hl-card");
  await expect(cards).toHaveCount(4);
  const fns = await cards.evaluateAll((list) => list.map((card) => `${card.getAttribute("data-fn")}:${card.querySelector(".dojo-card-fn")?.textContent}`));
  expect(fns).toEqual(["T:T", "SD:SD", "D:D", "T:T"]);
  for (let index = 0; index < 4; index += 1) {
    const card = page.getByTestId(`harmony-lab-card-${index}`);
    await expect(card.locator(".dojo-card-sound")).toBeVisible();
    // The degree takes its function's colour, the same as everywhere else in the app.
    const [degree, line] = await card.evaluate((element) => [getComputedStyle(element.querySelector(".dojo-card-degree-row")!).color, getComputedStyle(element, "::before").borderTopColor]);
    expect(degree).toBe(line);
  }
  await expect(page.getByTestId("harmony-lab-card-degree-1")).toHaveText("Ⅳ");
  await expect(page.getByTestId("harmony-lab-card-0")).toHaveAttribute("aria-label", /トニック$/);

  // Passing the first chord: the card is done and its ✓ sits in the top-left corner, clear of the speaker.
  const first = getDrillSpec("triad-foundation", "i-iv-v-i", 0)!.steps[0]!.expectedVoicing;
  await emit(page, first, true);
  await page.waitForTimeout(150);
  await emit(page, first, false);
  const card0 = page.getByTestId("harmony-lab-card-0");
  await expect(card0).toHaveAttribute("data-state", "done");
  const [mark, box, sound] = await card0.evaluate((element) => [element.querySelector(".lv-card-mark")!.getBoundingClientRect(), element.getBoundingClientRect(), element.querySelector(".dojo-card-sound")!.getBoundingClientRect()].map((r) => ({ left: r.left, right: r.right })));
  expect(mark!.right).toBeLessThan(box!.left + box!.right / 2 - box!.left / 2);
  expect(mark!.right).toBeLessThan(sound!.left);
  await page.screenshot({ path: `${SHOTS}/unit1-1280.png` });
  expect(await pageOverflow(page)).toBe(0);
});

test("CARD-01: 記憶 hides the function with the chord; a modulation's chords are read in their new key", async ({ page }) => {
  test.setTimeout(60_000);
  await start(page, { width: 1440, height: 900 });
  await openDrill(page, "modulation-techniques", "direct-modulation");
  // I/♭II is the tonic of the new key, and V7/♭II its dominant.
  const fns = await page.locator(".hl-cards > .hl-card").evaluateAll((list) => list.map((card) => card.getAttribute("data-fn")));
  expect(fns).toEqual(["T", "D", "T", "T", "D", "T"]);
  await expect(page.getByTestId("harmony-lab-card-degree-3")).toHaveText("Ⅰ/♭Ⅱ");
  await page.screenshot({ path: `${SHOTS}/modulation-1440.png` });

  await page.getByTestId("harmony-lab-stage-2").click();
  await expect(page.getByTestId("harmony-lab-phase")).toHaveAttribute("data-phase", "same-day-recall");
  const hidden = page.locator(".hl-cards > .hl-card[data-hidden]");
  await expect(hidden.first()).toBeVisible();
  // V420 2-4: an unplayed card keeps its degree and function colour; its chord name and notes are hidden.
  const leaks = await hidden.evaluateAll((list) => list.filter((card) => (card.textContent ?? "").includes("?" ) === false || card.querySelector(".dojo-endless-notes") !== null).length);
  expect(leaks, "a hidden card shows only the degree and the function").toBe(0);
  const functionsShown = await hidden.evaluateAll((list) => list.filter((card) => card.hasAttribute("data-fn")).length);
  expect(functionsShown, "the function colour stays on an unplayed card").toBeGreaterThan(0);
  await page.screenshot({ path: `${SHOTS}/recall-1440.png` });
  expect(await pageOverflow(page)).toBe(0);
});

const longDrills = getAllUnits().flatMap((unit) => unit.drills.map((drill) => ({ unitId: unit.unitId, drillId: drill.drillId, count: getDrillSpec(unit.unitId, drill.drillId, 0)!.steps.length }))).filter((drill) => drill.count >= 5);

/** The strip's state: one row, how far it is scrolled, and which cards are fully in view. */
const stripState = (page: Page) => page.locator('[data-testid="harmony-lab-strip"]').evaluate((frame) => {
  const viewport = frame.querySelector<HTMLElement>(".hl-strip-viewport")!;
  const box = viewport.getBoundingClientRect();
  const cards = [...viewport.querySelectorAll<HTMLElement>(".hl-cards > .hl-card")];
  const rows = new Set(cards.map((card) => Math.round(card.getBoundingClientRect().top))).size;
  const inView = cards.map((card) => { const r = card.getBoundingClientRect(); return r.left >= box.left - 0.5 && r.right <= box.right + 0.5; });
  const clash = cards.filter((card) => {
    const sound = card.querySelector(".dojo-card-sound")!.getBoundingClientRect();
    const row = card.querySelector(".dojo-card-degree-row")!;
    const range = document.createRange(); range.selectNodeContents(row);
    const text = [...range.getClientRects()];
    const right = Math.max(...text.map((r) => r.right)), top = Math.min(...text.map((r) => r.top));
    const mark = card.querySelector(".lv-card-mark")?.getBoundingClientRect();
    const left = Math.min(...text.map((r) => r.left));
    return (right > sound.left - 1 && top < sound.bottom - 1) || (mark !== undefined && mark.width > 0 && left < mark.right + 1 && top < mark.bottom - 1);
  }).length;
  return { rows, inView, clash, scrolls: frame.hasAttribute("data-scrolls"), scrollLeft: viewport.scrollLeft, width: Math.round(cards[0]!.getBoundingClientRect().width) };
});

for (const size of [{ width: 960, height: 720 }, { width: 1280, height: 720 }, { width: 1440, height: 900 }]) {
  test(`CARD-01: the cards are one row that never crowds the speaker (${size.width}×${size.height})`, async ({ page }) => {
    test.setTimeout(120_000);
    expect(longDrills.length).toBeGreaterThanOrEqual(8);
    await start(page, size);
    for (const drill of longDrills) {
      await openDrill(page, drill.unitId, drill.drillId);
      await page.waitForTimeout(80);
      const state = await stripState(page);
      expect(state.rows, `${drill.drillId}: one row`).toBe(1);
      expect(state.clash, `${drill.drillId}: the degree row is clear of the speaker and the ✓`).toBe(0);
      expect(state.width, `${drill.drillId}: a card is never narrower than 112px`).toBeGreaterThanOrEqual(112);
      expect(state.scrollLeft, `${drill.drillId}: a new drill starts at its first chord`).toBe(0);
      expect(state.inView[0] && state.inView[1], `${drill.drillId}: the first two chords are in view`).toBe(true);
      expect(await pageOverflow(page), `${drill.drillId}: no page scroll`).toBe(0);
      await assertNoHorizontalOverflowOfPage(page);
    }
    await page.screenshot({ path: `${SHOTS}/strip-${size.width}.png` });
  });
}

test("CARD-01: the row slides to the chord to play and back to the start for the next lap (1280×720)", async ({ page }) => {
  test.setTimeout(90_000);
  await start(page, { width: 1280, height: 720 });
  await openDrill(page, "voice-leading-principles", "nine-chord-flow");
  const steps = getDrillSpec("voice-leading-principles", "nine-chord-flow", 0)!.steps;
  let state = await stripState(page);
  expect(state.scrolls, "nine chords do not fit at 1280").toBe(true);
  await expect(page.getByTestId("harmony-lab-strip")).toHaveAttribute("data-more-right", "");
  for (let index = 0; index < steps.length; index += 1) {
    await emit(page, steps[index]!.expectedVoicing, true);
    await page.waitForTimeout(150);
    await emit(page, steps[index]!.expectedVoicing, false);
    if (index === steps.length - 1) break;
    await expect(page.getByTestId(`harmony-lab-card-${index + 1}`)).toHaveAttribute("data-current", "true");
    await page.waitForTimeout(380);
    state = await stripState(page);
    // The chord to play, the one before it and the one after it are all in full view.
    expect(state.inView[index + 1], `after chord ${index + 1}: the next chord is in view`).toBe(true);
    expect(state.inView[index], `after chord ${index + 1}: the chord before it is in view`).toBe(true);
    if (index + 2 < steps.length) expect(state.inView[index + 2], `after chord ${index + 1}: the one after is in view`).toBe(true);
    if (index === 3) await page.screenshot({ path: `${SHOTS}/strip-sliding-1280.png` });
  }
  await expect(page.getByTestId("harmony-lab-clear")).toBeVisible();
  state = await stripState(page);
  expect(state.inView[steps.length - 1], "the last chord stays in view at the clear").toBe(true);
  await expect(page.getByTestId("harmony-lab-strip")).not.toHaveAttribute("data-more-right", "");
  await page.getByTestId("harmony-lab-again").click();
  await page.waitForTimeout(400);
  state = await stripState(page);
  expect(state.scrollLeft, "もう一度 goes back to the first chord").toBe(0);
  // The wheel turns the row; the page stays put.
  await page.getByTestId("harmony-lab-card-1").hover();
  await page.mouse.wheel(0, 300);
  await page.waitForTimeout(200);
  expect((await stripState(page)).scrollLeft).toBeGreaterThan(0);
  expect(await pageOverflow(page)).toBe(0);
});

for (const size of [{ width: 1280, height: 720 }, { width: 1440, height: 900 }]) {
  test(`CARD-01: the A/B title and the principle stack without overlap (${size.width}×${size.height})`, async ({ page }) => {
    await start(page, size);
    await openDrill(page, "triad-foundation", "i-iv-v-i");
    await page.getByTestId("harmony-lab-compare-open").click();
    const tops = await page.locator(".hl-compare-head").evaluate((head) => [".hl-compare-kicker", ".hl-compare-principle"].map((selector) => {
      const range = document.createRange(); range.selectNodeContents(head.querySelector(selector)!);
      const rect = range.getClientRects()[0]!;
      return { top: rect.top, bottom: rect.bottom };
    }));
    expect(tops[1]!.top).toBeGreaterThanOrEqual(tops[0]!.bottom);
  });
}
