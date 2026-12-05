import { expect, test, type Page } from "@playwright/test";
import { analyzeCurrentMidi, loadMidiForPreAnalysis, openApp } from "./helpers/app";
import { createMidiFixture } from "./helpers/midiFixture";

/**
 * V420-UI-1 item 4-2: switching 再生 ⇄ 停止 must not move the play row — not the row's height and not
 * any of its children. Measured before playing, while playing and just after the stop; every number has
 * to keep within 0.5px.
 */
const TOLERANCE = 0.5;

interface Box { readonly tag: string; readonly x: number; readonly y: number; readonly width: number; readonly height: number }
interface RowState { readonly height: number; readonly children: readonly Box[] }

const rowState = (page: Page, selector: string): Promise<RowState> => page.evaluate((rowSelector) => {
  const row = document.querySelector<HTMLElement>(rowSelector);
  if (!row) throw new Error(`row not found: ${rowSelector}`);
  const boxOf = (element: Element): Box => {
    const rect = element.getBoundingClientRect();
    const className = typeof element.className === "string" ? element.className : "";
    return {
      tag: `${element.tagName.toLowerCase()}${className ? `.${className.trim().split(/\s+/).join(".")}` : ""}`,
      x: rect.x, y: rect.y, width: rect.width, height: rect.height,
    };
  };
  return { height: row.getBoundingClientRect().height, children: [...row.children].map(boxOf) };
}, selector);

function expectSteady(name: string, states: readonly { readonly at: string; readonly row: RowState }[]): void {
  const first = states[0]!;
  for (const { at, row } of states.slice(1)) {
    expect(row.children.length, `${name} ${at}: child count`).toBe(first.row.children.length);
    expect(Math.abs(row.height - first.row.height), `${name} ${at}: row height ${first.row.height} → ${row.height}`).toBeLessThanOrEqual(TOLERANCE);
    row.children.forEach((child, index) => {
      const before = first.row.children[index]!;
      for (const key of ["x", "y", "width", "height"] as const) {
        expect(Math.abs(child[key] - before[key]), `${name} ${at}: ${before.tag} ${key} ${before[key]} → ${child[key]}`)
          .toBeLessThanOrEqual(TOLERANCE);
      }
    });
  }
}

/** V420-UI-2: the button's words must stay on one line (a wrapped 「停 / 止」 makes the row taller). */
const textBox = (page: Page, selector: string): Promise<{ height: number; size: number; lines: number }> => page.evaluate((rowSelector) => {
  const button = document.querySelector<HTMLElement>(rowSelector);
  if (!button) throw new Error(`button not found: ${rowSelector}`);
  const node = [...button.childNodes].find((child) => child.nodeType === Node.TEXT_NODE && (child.textContent ?? "").trim());
  if (!node) throw new Error(`no words in: ${rowSelector} — ${button.textContent}`);
  const range = document.createRange();
  range.selectNodeContents(node);
  const rect = range.getBoundingClientRect();
  return { height: rect.height, size: Number.parseFloat(getComputedStyle(button).fontSize), lines: range.getClientRects().length };
}, selector);

function expectOneLine(label: string, box: { height: number; size: number; lines: number }): void {
  expect(box.height, `${label}: the words' height ${box.height} for font ${box.size}`).toBeLessThanOrEqual(box.size * 1.6);
  expect(box.lines, `${label}: the words' lines`).toBe(1);
}

test("V420-UI-1 4-2: the pre-analysis play row stays still, and keeps its width at two-digit bars", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp(page);
  await loadMidiForPreAnalysis(page, createMidiFixture({ bars: 12, voiceCount: 3 }), "ui1-steady-pre.mid");
  const row = ".lv-pa-transport";
  const toggle = page.getByTestId("pre-analysis-playback-toggle");
  const barNumber = page.locator(".lv-pa-time > span");

  const before = await rowState(page, row);
  expectOneLine("再生の前", await textBox(page, "[data-testid='pre-analysis-playback-toggle']"));
  await toggle.click();
  await expect(toggle).toHaveAttribute("data-active", "true");
  await page.waitForTimeout(800);
  const playing = await rowState(page, row);
  expectOneLine("再生した直後", await textBox(page, "[data-testid='pre-analysis-playback-toggle']"));
  await toggle.click();
  await page.waitForTimeout(500);
  const stopped = await rowState(page, row);
  expectOneLine("止めた直後", await textBox(page, "[data-testid='pre-analysis-playback-toggle']"));
  expectSteady("pre-analysis", [
    { at: "再生の前", row: before },
    { at: "再生した直後", row: playing },
    { at: "止めた直後", row: stopped },
  ]);

  // The one-digit bar (1) and the two-digit bar (12) have to take the same room.
  await expect(barNumber).toHaveText("1");
  const oneDigit = await rowState(page, row);
  const overview = page.getByTestId("pre-analysis-overview");
  const box = (await overview.boundingBox())!;
  await page.mouse.click(box.x + box.width - 4, box.y + box.height / 2);
  await expect(barNumber).toHaveText("12");
  const twoDigits = await rowState(page, row);
  expectSteady("pre-analysis (桁)", [
    { at: "1 小節目", row: oneDigit },
    { at: "12 小節目", row: twoDigits },
  ]);
});

test("V420-UI-1 4-2: the correction play row stays still", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp(page);
  await loadMidiForPreAnalysis(page, createMidiFixture({ bars: 12, voiceCount: 3 }), "ui1-steady-post.mid");
  await analyzeCurrentMidi(page);
  const row = "[data-testid='correction-control-bar'] .lv-cw-bar-lead";
  const play = page.getByTestId("correction-play-song");

  const before = await rowState(page, row);
  await play.click();
  await expect(play).toHaveAttribute("aria-pressed", "true");
  await page.waitForTimeout(900);
  const playing = await rowState(page, row);
  await play.click();
  await page.waitForTimeout(500);
  const stopped = await rowState(page, row);
  expectSteady("correction", [
    { at: "再生の前", row: before },
    { at: "再生した直後", row: playing },
    { at: "止めた直後", row: stopped },
  ]);
});
