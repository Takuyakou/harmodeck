import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { emptyStore } from "../src/domain/chordDojo/store";
import { emptyMaster, type CellKey } from "../src/domain/master251/model";
import { openDojo } from "./helpers/p12";

/**
 * One keyboard position and one readable header, checked on the P29 screen. The old top row (a 42px strip with
 * 学習/復習/Mixed Test radios, a Form progress bar and the 48セル disclosure) is gone; what it promised is now the
 * three-tab switch, the Form row, the twelve-key strip, the MASTER count and the MIDI button.
 */
const PRACTICE_FILE = "loop-vault:chord-dojo-txt-jazz-v1:data";
const at = "2026-10-01T00:00:00Z";

async function openMaster(page: Page, options: { master?: (master: ReturnType<typeof emptyMaster>) => void } = {}) {
 const file = emptyStore();
 file.master251 = emptyMaster();
 options.master?.(file.master251);
 await page.addInitScript(({ key, value }) => window.localStorage.setItem(key, value), { key: PRACTICE_FILE, value: JSON.stringify(file) });
 await openDojo(page, "midi");
 await page.getByRole("button", { name: "2-5-1 Master 続きから" }).click();
 await expect(page.getByTestId("master251")).toBeVisible();
}

const header = (page: Page) => page.locator(".p29-master-head");

test("C1/C4: the header keeps its order, one row and a centred reading at 1440", async ({ page }) => {
 test.setTimeout(90_000);
 await page.setViewportSize({ width: 1440, height: 900 });
 await openMaster(page);

 // M1: the title is the screen's own, and the MASTER count sits beside it.
 await expect(header(page).getByRole("heading", { name: "2-5-1 Master" })).toBeVisible();
 await expect(page.getByTestId("master251-master-count")).toContainText("MASTER 0 / 48");

 // M2: three tabs, in order, with the first one on.
 const tabs = page.getByRole("tablist", { name: "練習のやり方" }).getByRole("tab");
 await expect(tabs).toHaveCount(3);
 expect(await tabs.evaluateAll((list) => list.map((tab) => tab.textContent))).toEqual(["まわす", "つかむ", "ためす"]);
 await expect(page.getByTestId("master251-tab-turn")).toHaveAttribute("aria-selected", "true");
 await expect(page.getByTestId("master251-tab-grab")).toHaveAttribute("aria-selected", "false");

 // M3-M6: Form A-D, the twelve keys, the range select and MIDI 設定 all sit in the header's own area.
 for (const form of ["A", "B", "C", "D"] as const) await expect(page.getByTestId(`master251-form-${form}`)).toBeVisible();
 await expect(page.getByTestId("master251-keys12")).toBeVisible();
 await expect(page.getByLabel("Masterの音域")).toBeVisible();
 await expect(page.getByTestId("master251-midi")).toBeVisible();

 // C4: nothing in the header overlaps anything else, and everything is inside it.
 const measured = await header(page).evaluate((element) => {
  const headerBox = element.getBoundingClientRect();
  const selectors = [".p29-title-cluster h1", "[data-testid=master251-master-count]", ".p29-mode-switch", ".p29-range", "[data-testid=master251-midi]"];
  const boxes = selectors.map((selector) => {
   const target = element.querySelector<HTMLElement>(selector)!;
   const rect = target.getBoundingClientRect();
   return { selector, left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
  });
  const overlaps: string[] = [];
  for (let index = 0; index < boxes.length; index += 1) {
   for (let other = index + 1; other < boxes.length; other += 1) {
    const left = boxes[index]!, right = boxes[other]!;
    if (left.left < right.right - 1 && left.right > right.left + 1 && left.top < right.bottom - 1 && left.bottom > right.top + 1) overlaps.push(`${left.selector} / ${right.selector}`);
   }
  }
  const title = element.querySelector<HTMLElement>(".p29-title-cluster h1")!;
  return {
   height: Math.round(headerBox.height),
   overlaps,
   inside: boxes.every((box) => box.left >= headerBox.left - 1 && box.right <= headerBox.right + 1 && box.top >= headerBox.top - 1 && box.bottom <= headerBox.bottom + 1),
   titleCut: title.scrollWidth - title.clientWidth,
   order: boxes.map((box) => box.selector),
  };
 });
 expect(measured.overlaps).toEqual([]);
 expect(measured.inside).toBe(true);
 expect(measured.titleCut).toBeLessThanOrEqual(0);
 expect(measured.order).toEqual([".p29-title-cluster h1", "[data-testid=master251-master-count]", ".p29-mode-switch", ".p29-range", "[data-testid=master251-midi]"]);
 expect(measured.height).toBeLessThanOrEqual(64);
});

test("C2: each tab changes the practice and a reload keeps the tab that was chosen", async ({ page }) => {
 test.setTimeout(90_000);
 await page.setViewportSize({ width: 1440, height: 900 });
 await openMaster(page);
 const root = page.getByTestId("master251");

 await page.getByTestId("master251-tab-grab").click();
 await expect(root).toHaveAttribute("data-tab", "grab");
 await expect(root).toHaveAttribute("data-phase", "idle");
 await expect(page.getByTestId("master251-grab-play")).toBeVisible();
 await expect(page.getByTestId("master251-play")).toHaveCount(0);
 await expect(page.getByTestId("master251-grab-staff-view")).toBeVisible();

 await page.getByTestId("master251-tab-test").click();
 await expect(root).toHaveAttribute("data-tab", "test");
 await expect(page.getByTestId("master251-matrix")).toBeVisible();
 await expect(page.locator(".p29-cell")).toHaveCount(48);

 await page.getByTestId("master251-tab-turn").click();
 await expect(root).toHaveAttribute("data-tab", "turn");
 await expect(page.getByTestId("master251-play")).toBeVisible();
 await expect(page.getByTestId("master251-beats")).toBeVisible();

 // The tab is a setting: a reload comes back to it.
 await page.getByTestId("master251-tab-test").click();
 await page.reload();
 await page.locator('[data-nav="chord-dojo"]').click();
 await page.evaluate(async () => { await (window as typeof window & { __p12Midi: { connect: () => Promise<void> } }).__p12Midi.connect(); });
 await page.getByRole("button", { name: "2-5-1 Master 続きから" }).click();
 await expect(page.getByTestId("master251")).toHaveAttribute("data-tab", "test");
});

test("C3: the Form row and the twelve keys are the Form's own, and no key cell shows a chord", async ({ page }) => {
 test.setTimeout(90_000);
 await page.setViewportSize({ width: 1440, height: 900 });
 await openMaster(page, {
  master: (master) => {
   for (const id of ["A:0", "A:10", "A:8"] as CellKey[]) Object.assign(master.cells[id], { learnedAt: at, status: "passed" });
  },
 });

 const items = page.getByTestId("master251-key12");
 await expect(items).toHaveCount(12);
 expect(await items.evaluateAll((list) => list.map((item) => Number(item.getAttribute("data-key"))))).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
 expect(await items.evaluateAll((list) => list.filter((item) => item.hasAttribute("data-learned")).length)).toBe(3);
 // One current key, and it is the Form key the screen is on.
 const current = await items.evaluateAll((list) => list.filter((item) => item.hasAttribute("data-current")).map((item) => item.getAttribute("data-key")));
 expect(current).toEqual(["0"]);
 await expect(page.getByTestId("master251")).toHaveAttribute("data-cell", "A:0");
 // The strip carries key names only.
 expect(await page.getByTestId("master251-keys12").innerText()).not.toMatch(/maj|min|m7|13|dim|aug/);

 // A different Form re-reads its own twelve cells.
 await page.getByTestId("master251-form-B").click();
 await expect(page.getByTestId("master251")).toHaveAttribute("data-form", "B");
 expect(await items.evaluateAll((list) => list.filter((item) => item.hasAttribute("data-learned")).length)).toBe(0);
 await page.getByTestId("master251-form-A").click();
 expect(await items.evaluateAll((list) => list.filter((item) => item.hasAttribute("data-learned")).length)).toBe(3);
});

test("C5/C6/C7: the 48-cell map, the MASTER count and one keyboard position", async ({ page }) => {
 test.setTimeout(120_000);
 await page.setViewportSize({ width: 1440, height: 900 });
 await openMaster(page, {
  master: (master) => {
   for (const cell of Object.values(master.cells)) Object.assign(cell, { learnedAt: at, status: "passed" });
   Object.assign(master.cells["A:0"], { status: "master", currentBpm: 80, qualifiedAt: at, attempts: 3, successes: 3 });
   Object.assign(master.cells["C:6"], { status: "master", currentBpm: 80, qualifiedAt: at, attempts: 2, successes: 2 });
  },
 });
 await expect(page.getByTestId("master251-master-count")).toContainText("MASTER 2 / 48");

 // C5: the map is Form A-D x twelve keys, with a status per cell.
 await page.getByTestId("master251-tab-test").click();
 await expect(page.locator(".p29-cell")).toHaveCount(48);
 for (const form of ["A", "B", "C", "D"] as const) await expect(page.locator(`.p29-cell[data-testid^="master251-matrix-${form}:"]`)).toHaveCount(12);
 await expect(page.getByTestId("master251-matrix-A:0")).toHaveAttribute("data-status", "master");
 await expect(page.getByTestId("master251-matrix-A:1")).toHaveAttribute("data-status", "passed");
 await expect(page.getByTestId("master251-matrix-B:0")).toHaveAttribute("data-status", "passed");

 // C7: the keyboard's top does not move between まわす's states.
 await page.getByTestId("master251-tab-turn").click();
 const keyboardTop = async () => Math.round((await page.locator(".master251-keyboard").boundingBox())!.y);
 const before = await keyboardTop();
 await page.getByTestId("master251-play").click();
 await expect(page.getByTestId("master251")).toHaveAttribute("data-phase", "playing");
 await page.waitForTimeout(400);
 expect(await keyboardTop()).toBe(before);
 await page.getByTestId("master251-play").click();
 await expect(page.getByTestId("master251")).toHaveAttribute("data-phase", "idle");
 expect(await keyboardTop()).toBe(before);

 // K9': the keyboard is inside the window at both sizes, and the main scroller is not used.
 for (const size of [{ width: 1440, height: 900 }, { width: 1280, height: 720 }]) {
  await page.setViewportSize(size);
  const box = await page.locator(".master251-keyboard").boundingBox();
  expect((box?.y ?? 0) + (box?.height ?? 0), `${size.width}x${size.height}`).toBeLessThanOrEqual(size.height);
  const main = await page.locator("#main-content").evaluate((element) => element.scrollHeight - element.clientHeight);
  expect(main).toBeLessThanOrEqual(1);
 }
});

test("C8: four widths, no horizontal overflow, no blocked accessibility findings", async ({ page }) => {
 test.setTimeout(120_000);
 for (const size of [{ width: 1440, height: 900 }, { width: 1280, height: 720 }, { width: 1024, height: 768 }, { width: 768, height: 640 }]) {
  await page.setViewportSize(size);
  await openMaster(page);
  const body = await page.locator("body").evaluate((element) => ({ client: element.clientWidth, scroll: element.scrollWidth }));
  expect(body.scroll, `${size.width}`).toBeLessThanOrEqual(body.client + 1);
  const title = await page.locator(".p29-title-cluster h1").evaluate((element) => element.scrollWidth - element.clientWidth);
  expect(title, `${size.width}: the title is not cut`).toBeLessThanOrEqual(0);
 }

 await page.setViewportSize({ width: 1440, height: 900 });
 await openMaster(page);
 await page.evaluate(() => Promise.all((document.getElementById("main-content")?.getAnimations() ?? [])
  .map((animation) => animation.finished.catch(() => undefined))));
 const axe = await new AxeBuilder({ page: page as never }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
 const blocking = axe.violations.filter((violation) => violation.impact === "critical" || violation.impact === "serious");
 expect(blocking.map((violation) => ({ id: violation.id, nodes: violation.nodes.map((node) => node.target) }))).toEqual([]);

 // P23-31b: the header never overlaps at the narrow widths either.
 for (const size of [{ width: 1024, height: 768 }, { width: 768, height: 640 }]) {
  await page.setViewportSize(size);
  await openMaster(page);
  const overlaps = await page.locator(".p29-master-head").evaluate((element) => {
   const selectors = [".p29-title-cluster", ".p29-mode-switch", ".p29-head-right"];
   const boxes = selectors.map((selector) => { const rect = element.querySelector(selector)!.getBoundingClientRect(); return { selector, left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom }; });
   const found: string[] = [];
   for (let index = 0; index < boxes.length; index += 1) for (let other = index + 1; other < boxes.length; other += 1) {
    const a = boxes[index]!, b = boxes[other]!;
    if (a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1) found.push(`${a.selector} / ${b.selector}`);
   }
   return found;
  });
  expect(overlaps, `${size.width}x${size.height}`).toEqual([]);
 }
});
