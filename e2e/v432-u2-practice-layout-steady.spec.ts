import { test as base, expect, chromium, type Browser, type Page } from "@playwright/test";
import { openDojo, selectDojoCategory, type MidiControl } from "./helpers/p12";

/**
 * V432-U1 U2: opening a section that grows (the drill's 判定の様子, Jazz's 続き) must not make the practice screen
 * shake. usePracticeLayout used to measure the practice area itself, whose height follows its content: a taller area
 * gave the stacked layout, which changed the area again, and back. For one second after a section opens or closes,
 * the layout (`data-practice-layout`) and the keyboard's height change at most once. Resizing the window still
 * changes the layout.
 *
 * The loop comes from #main-content's scrollbar: a section that opens makes the page scroll, the scrollbar takes 10px of
 * the width, the width falls under 1000 and the layout turns compact, the page fits again, the scrollbar goes, and back,
 * about 60 times a second at 1240x960. The app shows its scrollbars; the test browser hides them by default, so these
 * tests run in a browser of their own that shows them (the same flags otherwise).
 */
const SIZES = [{ width: 1280, height: 720 }, { width: 1366, height: 768 }, { width: 1920, height: 1080 }, { width: 1240, height: 960 }] as const;

const test = base.extend<object, { scrollbarBrowser: Browser }>({
  // eslint-disable-next-line no-empty-pattern -- a worker fixture that needs no other fixture
  scrollbarBrowser: [async ({}, use) => {
    const browser = await chromium.launch({ ignoreDefaultArgs: ["--hide-scrollbars"], args: ["--disable-audio-output"] });
    await use(browser);
    await browser.close();
  }, { scope: "worker" }],
  page: async ({ scrollbarBrowser, baseURL }, use) => {
    const context = await scrollbarBrowser.newContext({ baseURL });
    await use(await context.newPage());
    await context.close();
  },
});

const emit = (page: Page, notes: readonly number[], on = true, spread = 0) =>
  page.evaluate(({ notes, on, spread }) => (window as typeof window & { __p12Midi: MidiControl }).__p12Midi.emit(notes, on, spread), { notes: [...notes], on, spread });

/** Clicks `target` and counts, frame by frame for one second, how often the layout and the keyboard's height change. */
async function changesAfterClick(page: Page, click: () => Promise<void>): Promise<{ layout: number; keys: number; trace: string[] }> {
  await page.evaluate(() => {
    const read = () => {
      const area = document.querySelector<HTMLElement>("[data-practice-layout]");
      const keys = area?.querySelector<SVGElement>(".dojo-keyboard svg");
      return { layout: area?.dataset.practiceLayout ?? "", keys: Math.round(keys?.getBoundingClientRect().height ?? 0) };
    };
    const state = { start: read(), layout: 0, keys: 0, trace: [] as string[], done: false };
    (window as typeof window & { __u2Steady?: typeof state }).__u2Steady = state;
    let last = state.start;
    let until = 0;
    const tick = (now: number) => {
      if (!until) until = now + 1000;
      const seen = read();
      if (seen.layout !== last.layout) { state.layout += 1; state.trace.push(`${Math.round(now)} ${last.layout}->${seen.layout}`); }
      if (seen.keys !== last.keys) { state.keys += 1; state.trace.push(`${Math.round(now)} keys ${last.keys}->${seen.keys}`); }
      last = seen;
      if (now < until) requestAnimationFrame(tick); else state.done = true;
    };
    requestAnimationFrame(tick);
  });
  await click();
  await expect.poll(() => page.evaluate(() => (window as typeof window & { __u2Steady?: { done: boolean } }).__u2Steady?.done)).toBe(true);
  return page.evaluate(() => {
    const state = (window as typeof window & { __u2Steady?: { layout: number; keys: number; trace: string[] } }).__u2Steady!;
    return { layout: state.layout, keys: state.keys, trace: state.trace };
  });
}

async function openMarusa(page: Page) {
  await openDojo(page, "midi");
  await page.getByRole("button", { name: "ボイシングドリル", exact: true }).click();
  await page.getByTestId("drill-open-micro-marusa").click();
  await expect(page.getByTestId("dojo-drill")).toBeVisible();
}

for (const size of SIZES) {
  test(`drill ${size.width}x${size.height}: opening and closing 判定の様子 (fixture build) does not shake the layout`, async ({ page }) => {
    await page.setViewportSize(size);
    await openMarusa(page);
    await page.getByTestId("drill-start").click();
    await expect(page.getByTestId("dojo-drill")).toHaveAttribute("data-drill-state", "ready");
    // a few rows in the table, as after a little playing (the author's case: the page then only just needs to scroll);
    // a key outside the cards, pressed and let go twice
    for (let step = 0; step < 2; step += 1) { await emit(page, [30], true); await emit(page, [30], false); }
    await expect(page.getByTestId("dojo-drill")).toHaveAttribute("data-drill-card", "0");

    const summary = page.getByTestId("drill-debug").locator("summary");
    const opened = await changesAfterClick(page, () => summary.click());
    await expect(page.getByTestId("drill-debug-row").first()).toBeVisible();
    expect(opened.layout, `layout changes after opening: ${opened.trace.join(", ")}`).toBeLessThanOrEqual(1);
    expect(opened.keys, `keyboard height changes after opening: ${opened.trace.join(", ")}`).toBeLessThanOrEqual(1);
    const closed = await changesAfterClick(page, () => summary.click());
    expect(closed.layout, `layout changes after closing: ${closed.trace.join(", ")}`).toBeLessThanOrEqual(1);
    expect(closed.keys, `keyboard height changes after closing: ${closed.trace.join(", ")}`).toBeLessThanOrEqual(1);
  });

  test(`jazz ${size.width}x${size.height}: opening and closing 続き does not shake the layout`, async ({ page }) => {
    await page.setViewportSize(size);
    await openDojo(page, "midi");
    await page.getByRole("button", { name: "定番の進行", exact: true }).click();
    await selectDojoCategory(page, "jazz-progressions");
    await page.locator("[data-jazz-item=jazz-progressions-009]").getByTestId("jazz-open").click();
    await expect(page.getByTestId("dojo-jazz")).toBeVisible();
    if (await page.locator("[data-practice-layout]").getAttribute("data-practice-layout") === "compact") {
      // compact: what is taught is in the caption of the staff, whole; there is no 続き to open
      await expect(page.getByTestId("dojo-jazz")).toHaveAttribute("data-focus-place", "staff");
      await expect(page.locator(".dojo-jazz-focus-more")).toHaveCount(0);
      return;
    }
    // a narrow column so that the text is cut and 続き is there at every size (the same way jazz-progressions does)
    await page.addStyleTag({ content: ".dojo-jazz-focus{max-width:320px !important;}" });
    const more = page.locator(".dojo-jazz-focus-more").first();
    await expect(more).toBeVisible();
    const opened = await changesAfterClick(page, () => more.click());
    expect(opened.layout, `layout changes after opening: ${opened.trace.join(", ")}`).toBeLessThanOrEqual(1);
    expect(opened.keys, `keyboard height changes after opening: ${opened.trace.join(", ")}`).toBeLessThanOrEqual(1);
    const closed = await changesAfterClick(page, () => page.locator(".dojo-jazz-focus-more").first().click());
    expect(closed.layout, `layout changes after closing: ${closed.trace.join(", ")}`).toBeLessThanOrEqual(1);
    expect(closed.keys, `keyboard height changes after closing: ${closed.trace.join(", ")}`).toBeLessThanOrEqual(1);
  });
}

test("resizing the window still changes the layout (compact at 1280x720, stacked at 1920x1080, and back)", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openMarusa(page);
  const area = page.locator("[data-practice-layout]");
  await expect(area).toHaveAttribute("data-practice-layout", "compact");
  await page.setViewportSize({ width: 1920, height: 1080 });
  await expect(area).toHaveAttribute("data-practice-layout", "stacked");
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(area).toHaveAttribute("data-practice-layout", "compact");
});
