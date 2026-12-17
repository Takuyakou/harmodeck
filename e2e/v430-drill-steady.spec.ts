import { expect, test, type Page } from "@playwright/test";
import { settlePaint } from "./helpers/settle";
import { openApp } from "./helpers/app";

/**
 * V430-FIX1b 2-3: the Custom Drill practice screen keeps one shape. An eight-card chart (①) and the
 * one-card stage (②) are opened at 1440×900 and 1280×800, and the 今 chord's top, the lane's top and the
 * keyboard's top stay within 0.5px through four states: before starting, just after starting, after a
 * lap's band appears and after switching ① ↔ ②.
 *
 * The 意識する所 box and the 今/次 row have no reserved gap between them (16px at most), and the lap's band
 * lives in the transport now: one line, at most 44px high, its <b> never cut — 1024×768 included. The ①
 * cards (which show the model's note names) keep their contents inside their box.
 *
 * The pack is the same shape as the sample packs: seeded under `loop-vault:custom-drill-v1:`, opened with
 * the `?p12&cdprobe` MIDI fixture `e2e/v420-cd.spec.ts` and `e2e/v420-cd345.spec.ts` use.
 */

const TOLERANCE = 0.5;
const STORAGE_PREFIX = "loop-vault:custom-drill-v1:";

/** Eight chords, two rows of four cards at 1440 and 1280. 200 BPM: stage ② plays it at 140, one lap ≈ 14s. */
const EIGHT_PACK = {
  schemaVersion: 1, kind: "comping", title: "見本：8 枚の進行",
  goal: "8 枚の進行を、段が変わっても同じ高さで弾く", focus: "左手は 1 拍目と 3 拍目で動かない。右手の先取りは短く軽く",
  tags: ["test"], key: "C", timeSignature: "4/4", bpm: 200, slotsPerBeat: 2,
  chart: "| Cmaj7 | Am7 | Dm7 | G7 | Fmaj7 | Bm7b5 | Em7 | A7 |",
  voicing: { shape: "shell" },
  pattern: { rh: ["X.X.|X.X."], lh: ["B...|B..."] },
};

const file = () => ({
  app: "loopvault-custom-drill", fileVersion: 1, version: 1, contentVersion: 1, revision: 1,
  entries: {
    eight: { id: "eight", pack: EIGHT_PACK, createdAt: "2026-12-05T00:00:00.000Z", progress: { passedStage: 2, streak: 0 } },
  },
  seededSamples: ["sample-anticipation", "sample-shuffle", "sample-thirds"],
  calibration: { offsetMs: 0, sdMs: 12, kept: 16, at: "2026-12-01T00:00:00.000Z" },
});

interface Box { readonly x: number; readonly y: number; readonly width: number; readonly height: number; readonly bottom: number }

interface Snapshot {
  readonly at: string;
  readonly chord: Box;
  readonly lane: Box;
  readonly keyboard: Box;
  readonly focus: Box;
  readonly now: Box;
  readonly transport: Box;
}

/** The list with the eight-chord pack seeded, then the pack's stage screen. */
async function openEight(page: Page): Promise<void> {
  await page.addInitScript(({ data, prefix }) => {
    if (sessionStorage.getItem("__v430_steady_ready")) return;
    sessionStorage.setItem("__v430_steady_ready", "1");
    for (const key of Object.keys(localStorage)) if (key.startsWith(prefix)) localStorage.removeItem(key);
    localStorage.setItem(`${prefix}data`, data);
  }, { data: JSON.stringify(file()), prefix: STORAGE_PREFIX });
  await page.goto("/?p12&cdprobe");
  await page.evaluate(async () => { await (window as unknown as { __p12Midi: { connect(): Promise<void> } }).__p12Midi.connect(); });
  await page.locator('[data-nav="custom-drill"]').click();
  await expect(page.getByTestId("cd-list")).toBeVisible();
  await page.getByTestId("cd-card-eight").click();
  await expect(page.getByTestId("cd-stage")).toBeVisible();
}

/** ① (8 cards, with the model's note names) or ② (the chart's first chord only). A passed stage keeps
 * `data-state="done"` (no `aria-current`); the phase row is what says the screen has switched. */
async function toStage(page: Page, stage: 1 | 2): Promise<void> {
  await page.getByTestId(`cd-stage-${stage}`).click();
  await expect(page.getByTestId("cd-phase")).toContainText(stage === 1 ? "お手本を最後まで聴く" : "最初のコードだけ");
  await settlePaint(page);
}

const measure = (page: Page, at: string): Promise<Snapshot> => page.evaluate((label) => {
  const box = (selector: string): Box => {
    const element = document.querySelector<HTMLElement>(selector);
    if (!element) throw new Error(`${selector} is not on the screen`);
    const rect = element.getBoundingClientRect();
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height, bottom: rect.bottom };
  };
  return {
    at: label,
    chord: box(".cd-now-chord"),
    lane: box(".cd-lane"),
    keyboard: box(".cd-keyboard"),
    focus: box(".cd-focus"),
    now: box(".cd-now"),
    transport: box(".cd-transport"),
  };
}, at);

/** The three tops the document names; only the top edge has to stay (the words inside may change). */
function expectSteady(name: string, snapshots: readonly Snapshot[]): void {
  const first = snapshots[0]!;
  for (const snapshot of snapshots.slice(1)) {
    for (const key of ["chord", "lane", "keyboard"] as const) {
      expect(Math.abs(snapshot[key].y - first[key].y), `${name} ${snapshot.at}: ${key} top ${first[key].y} → ${snapshot[key].y}`)
        .toBeLessThanOrEqual(TOLERANCE);
    }
  }
}

/** 意識する所's bottom to the 今/次 row's top: there is no box of reserved space between them. */
function expectNoGapBox(name: string, snapshot: Snapshot): void {
  expect(snapshot.now.y - snapshot.focus.bottom, `${name} ${snapshot.at}: 意識する所 → 今/次 gap`)
    .toBeLessThanOrEqual(16);
}

/** ①'s cards show the model's note names and keep every word inside the card (no clipped content). */
async function expectCardsIntact(page: Page, count: number): Promise<void> {
  const cards = page.locator(".cd-now .cd-chart-card");
  await expect(cards).toHaveCount(count);
  const overflow = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>(".cd-now .cd-chart-card")].map((card) => {
    const rect = card.getBoundingClientRect();
    const style = getComputedStyle(card);
    const innerBottom = rect.bottom - Number.parseFloat(style.borderBottomWidth) - Number.parseFloat(style.paddingBottom);
    const bottoms = [...card.children].map((child) => child.getBoundingClientRect().bottom);
    return {
      scroll: card.scrollHeight - card.clientHeight,
      outside: bottoms.length ? Math.max(...bottoms) - innerBottom : 0,
    };
  }));
  for (const [index, item] of overflow.entries()) {
    expect(item.scroll, `card ${index}: its content scrolls by ${item.scroll}px`).toBeLessThanOrEqual(0);
    expect(item.outside, `card ${index}: its content spills ${item.outside}px below the padding`).toBeLessThanOrEqual(TOLERANCE);
  }
}

/** The band sits in the transport's free space: one line, at most 44px, its <b> never cut. */
async function expectBandOneLine(page: Page, name: string): Promise<void> {
  const transport = page.locator(".cd-transport");
  await expect(transport).toHaveAttribute("data-band", "true");
  const height = (await transport.boundingBox())?.height ?? Number.POSITIVE_INFINITY;
  expect(height, `${name}: the transport is ${height}px high with the band`).toBeLessThanOrEqual(44);
  const band = page.getByTestId("cd-lap-band");
  await expect(band).toBeVisible();
  const cut = await band.locator("b").evaluate((element) => element.scrollWidth - element.clientWidth);
  expect(cut, `${name}: the band's <b> is cut by ${cut}px`).toBeLessThanOrEqual(0);
  // V430-REL2b 1: the detail can be shortened with an ellipsis; its whole words sit in the shared hover chip
  // (the app keeps native `title` off its elements), so hovering the detail shows the full sentence.
  const detail = band.locator(".cd-lap-detail");
  await expect(detail).toHaveCount(1);
  const detailText = (await detail.textContent()) ?? "";
  expect(detailText.length, `${name}: the band's detail is empty`).toBeGreaterThan(0);
  const tip = detail.locator(".lv-tip");
  await expect(tip).toHaveAttribute("data-tip", detailText);
  await detail.hover();
  await expect(tip, `${name}: the band's detail has no hover tip`).toBeVisible();
}

for (const viewport of [{ width: 1440, height: 900 }, { width: 1280, height: 800 }] as const) {
  test(`V430-FIX1b 2-3: the practice screen keeps its shape at ${viewport.width}×${viewport.height}`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize(viewport);
    await openEight(page);
    const name = `${viewport.width}×${viewport.height}`;

    await toStage(page, 1);
    const first = await measure(page, "① 始める前");
    await expectCardsIntact(page, 8);
    await expect(page.locator(".cd-now .cd-chart-card .dojo-original-notes")).toHaveCount(8);
    expectNoGapBox(name, first);

    await toStage(page, 2);
    const oneCard = await measure(page, "② 始める前");
    await expectCardsIntact(page, 1);
    expectNoGapBox(name, oneCard);

    await page.getByTestId("cd-start").click();
    await expect(page.getByTestId("cd-stop")).toBeVisible({ timeout: 20_000 });
    await settlePaint(page);
    const running = await measure(page, "始めた直後");
    expectNoGapBox(name, running);

    // Nothing played: the lap fails and its band shows in the transport while the run stays on.
    await expect(page.getByTestId("cd-lap-band")).toBeVisible({ timeout: 60_000 });
    await settlePaint(page);
    const banded = await measure(page, "1 周の帯が出た後");
    expectNoGapBox(name, banded);
    await expectBandOneLine(page, name);

    // 止める shows the lap's result; its stage row still switches, and ① keeps the same shape.
    await page.getByTestId("cd-stop").click();
    await expect(page.getByTestId("cd-result")).toBeVisible();
    await toStage(page, 1);
    const switched = await measure(page, "① と ② を切り替えた後");
    await expectCardsIntact(page, 8);

    expectSteady(name, [first, oneCard, running, banded, switched]);
  });
}

test("V430-FIX1b 2-3: the band keeps to one transport line at 1024×768", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1024, height: 768 });
  await openEight(page);
  await toStage(page, 2);
  await page.getByTestId("cd-start").click();
  await expect(page.getByTestId("cd-lap-band")).toBeVisible({ timeout: 60_000 });
  await settlePaint(page);
  await expectBandOneLine(page, "1024×768");
});

// ---------------------------------------------------------------------------------------------------------
// V430-FIX1d: cards come in pages of eight, and the create screen keeps four rows.

const packOf = (chart: string, bpm: number, title: string) => ({ ...EIGHT_PACK, chart, bpm, title });
const SIXTEEN_PACK = packOf(
  "| C7 | D7 | E7 | F7 | G7 | A7 | B7 | C7 | D7 | E7 | F7 | G7 | A7 | B7 | C7 | D7 |",
  200,
  "16 小節の進行",
);
const THIRTY_TWO_PACK = packOf(
  "| C7 D7 | E7 F7 | G7 A7 | B7 C7 | D7 E7 | F7 G7 | A7 B7 | C7 D7 | E7 F7 | G7 A7 | B7 C7 | D7 E7 | F7 G7 | A7 B7 | C7 D7 | E7 F7 |",
  200,
  "32 枚の進行",
);

/** The list with all three packs seeded (the stage's own fixtures, one entry per length). */
const seededFile = () => {
  const base = file();
  return {
    ...base,
    entries: {
      ...base.entries,
      sixteen: { id: "sixteen", pack: SIXTEEN_PACK, createdAt: "2026-12-05T00:00:00.000Z", progress: { passedStage: 2, streak: 0 } },
      thirtytwo: { id: "thirtytwo", pack: THIRTY_TWO_PACK, createdAt: "2026-12-05T00:00:00.000Z", progress: { passedStage: 2, streak: 0 } },
    },
  };
};

async function openSeeded(page: Page): Promise<void> {
  await page.addInitScript(({ data, prefix }) => {
    if (sessionStorage.getItem("__v430_pages_ready")) return;
    sessionStorage.setItem("__v430_pages_ready", "1");
    for (const key of Object.keys(localStorage)) if (key.startsWith(prefix)) localStorage.removeItem(key);
    localStorage.setItem(`${prefix}data`, data);
  }, { data: JSON.stringify(seededFile()), prefix: STORAGE_PREFIX });
  await page.goto("/?p12&cdprobe");
  await page.evaluate(async () => { await (window as unknown as { __p12Midi: { connect(): Promise<void> } }).__p12Midi.connect(); });
  await page.locator('[data-nav="custom-drill"]').click();
  await expect(page.getByTestId("cd-list")).toBeVisible();
}

async function openEntry(page: Page, id: string): Promise<void> {
  await page.locator('[data-nav="custom-drill"]').click();
  await expect(page.getByTestId("cd-list")).toBeVisible();
  await page.getByTestId(`cd-card-${id}`).click();
  await expect(page.getByTestId("cd-stage")).toBeVisible();
}

for (const viewport of [{ width: 1440, height: 900 }, { width: 1280, height: 800 }] as const) {
  test(`V430-FIX1d §1: the cards come eight at a time at ${viewport.width}×${viewport.height}`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize(viewport);
    await openSeeded(page);
    await openEntry(page, "sixteen");
    await toStage(page, 1);
    const pager = page.getByTestId("cd-chart-pager");
    const pagebox = page.locator(".cd-now-page");
    await expect(pager).toBeVisible();
    await expect(pager).toContainText("1–8 / 16 枚");
    const pageboxSixteen = (await pagebox.boundingBox())!;
    const before = await measure(page, "16 枚 始める前");

    await page.getByTestId("cd-chart-next").click();
    await expect(pager).toContainText("9–16 / 16 枚");
    await expect(page.locator(".cd-now .cd-chart-card")).toHaveCount(8);
    // The ninth card ("D7" in this chart) is the page's first.
    await expect(page.locator(".cd-now .cd-chart-card").first()).toContainText("D7");
    const paged = await measure(page, "9–16 枚");
    expectSteady("page turn", [before, paged]);
    expect(paged.keyboard.bottom, "the keyboard stays on the screen").toBeLessThanOrEqual(viewport.height);

    // Starting goes back to the first page and the arrows stop.
    await page.getByTestId("cd-start").click();
    await expect(page.getByTestId("cd-stop")).toBeVisible({ timeout: 20_000 });
    await expect(pager).toContainText("1–8 / 16 枚");
    await expect(page.getByTestId("cd-chart-prev")).toBeDisabled();
    await expect(page.getByTestId("cd-chart-next")).toBeDisabled();

    // Bar 9 shows the second page by itself.
    await expect(pager).toContainText("9–16 / 16 枚", { timeout: 25_000 });
    const running = await measure(page, "9 小節目");
    expect(Math.abs(running.chord.y - before.chord.y), "今's top while the page follows").toBeLessThanOrEqual(0.5);
    expect(Math.abs(running.keyboard.y - before.keyboard.y), "keyboard's top while the page follows").toBeLessThanOrEqual(0.5);
    await page.getByTestId("cd-stop").click();

    // Eight cards or fewer: the pager is only a same-size empty space, so the column keeps its width.
    await openEntry(page, "eight");
    await toStage(page, 1);
    await expect(page.getByTestId("cd-chart-pager")).toHaveCSS("visibility", "hidden");
    const pageboxEight = (await pagebox.boundingBox())!;
    expect(Math.abs(pageboxEight.width - pageboxSixteen.width), "the fourth column's width").toBeLessThanOrEqual(0.5);
    expect(Math.abs(pageboxEight.x - pageboxSixteen.x), "the fourth column's left edge").toBeLessThanOrEqual(0.5);

    // Thirty-two cards: the keyboard is still on the screen.
    await openEntry(page, "thirtytwo");
    await toStage(page, 1);
    const thirtyTwo = await measure(page, "32 枚");
    expect(thirtyTwo.keyboard.bottom).toBeLessThanOrEqual(viewport.height);
  });
}

test("V430-FIX1d §2: the create screen keeps four rows and scrolls inside", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp(page);
  await page.locator('[data-nav="custom-drill"]').click();
  await expect(page.getByTestId("cd-list")).toBeVisible();
  await page.getByTestId("cd-new").click();
  await expect(page.getByTestId("cd-create")).toBeVisible();

  const scrollBox = page.locator(".cd-chart-scroll");
  await page.getByTestId("cd-paste").fill(JSON.stringify(THIRTY_TWO_PACK, null, 2));
  await expect(page.getByTestId("cd-read-ok")).toBeVisible();
  await expect(page.locator(".cd-chart-scroll .cd-chart-card")).toHaveCount(32);
  const fourRows = await scrollBox.evaluate((element) => {
    const style = getComputedStyle(element);
    return Number.parseFloat(style.maxHeight);
  });
  expect(Number.isFinite(fourRows) && fourRows > 0, "the chart box has a height limit").toBe(true);
  const thirtyTwo = await scrollBox.evaluate((element) => ({
    height: element.getBoundingClientRect().height,
    overflow: element.scrollHeight - element.clientHeight,
    limit: Number.parseFloat(getComputedStyle(element).maxHeight),
  }));
  expect(thirtyTwo.height).toBeLessThanOrEqual(thirtyTwo.limit + 0.5);
  expect(thirtyTwo.overflow, "32 cards scroll inside the box").toBeGreaterThan(0);

  // Sixteen cards fill four rows exactly: no scrollbar.
  const sixteen = packOf("| C7 | D7 | E7 | F7 | G7 | A7 | B7 | C7 | D7 | E7 | F7 | G7 | A7 | B7 | C7 | D7 |", 200, "16 枚");
  await page.getByTestId("cd-paste").fill(JSON.stringify(sixteen, null, 2));
  await expect(page.getByTestId("cd-read-ok")).toBeVisible();
  await expect(page.locator(".cd-chart-scroll .cd-chart-card")).toHaveCount(16);
  const sixteenData = await scrollBox.evaluate((element) => ({
    height: element.getBoundingClientRect().height,
    overflow: element.scrollHeight - element.clientHeight,
  }));
  expect(sixteenData.overflow, "16 cards do not scroll").toBeLessThanOrEqual(0);
  expect(sixteenData.height).toBeLessThanOrEqual(thirtyTwo.limit + 0.5);
});

// ---------------------------------------------------------------------------------------------------------
// V430-FIX2 §3: the ② row's tops line up, and a one-bar pattern fills the lane's width.

const ONE_BAR_PACK = {
  ...EIGHT_PACK,
  title: "見本：1 小節の型",
  pattern: { rh: ["X.X.|X.X."], lh: ["B...|B..."] },
};

const oneBarFile = () => {
  const base = file();
  return {
    ...base,
    entries: {
      ...base.entries,
      onebar: { id: "onebar", pack: ONE_BAR_PACK, createdAt: "2026-12-05T00:00:00.000Z", progress: { passedStage: 2, streak: 0 } },
    },
  };
};

async function openOneBar(page: Page): Promise<void> {
  await page.addInitScript(({ data, prefix }) => {
    if (sessionStorage.getItem("__v430_onebar_ready")) return;
    sessionStorage.setItem("__v430_onebar_ready", "1");
    for (const key of Object.keys(localStorage)) if (key.startsWith(prefix)) localStorage.removeItem(key);
    localStorage.setItem(`${prefix}data`, data);
  }, { data: JSON.stringify(oneBarFile()), prefix: STORAGE_PREFIX });
  await page.goto("/?p12&cdprobe");
  await page.evaluate(async () => { await (window as unknown as { __p12Midi: { connect(): Promise<void> } }).__p12Midi.connect(); });
  await page.locator('[data-nav="custom-drill"]').click();
  await expect(page.getByTestId("cd-list")).toBeVisible();
  await page.getByTestId("cd-card-onebar").click();
  await expect(page.getByTestId("cd-stage")).toBeVisible();
}

for (const viewport of [{ width: 1440, height: 900 }, { width: 1280, height: 800 }] as const) {
  test(`R6: ② keeps the 今 row above the full-width chart at ${viewport.width}×${viewport.height}`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize(viewport);
    await openEight(page);
    await toStage(page, 2);
    const heading = (await page.locator(".cd-now-chord").first().boundingBox())!;
    const pill = (await page.locator(".cd-now-bar").boundingBox())!;
    const chart = (await page.locator(".cd-now .cd-chart").boundingBox())!;
    const now = (await page.locator(".cd-now").boundingBox())!;
    expect(chart.y).toBeGreaterThanOrEqual(heading.y + heading.height - 0.5);
    expect(chart.y).toBeGreaterThanOrEqual(pill.y + pill.height - 0.5);
    expect(Math.abs(now.width - chart.width), "the chart spans the Now section").toBeLessThanOrEqual(1);
    await expect(page.locator(".cd-now .cd-chart-card")).toHaveCount(1);
  });
}

test("V430-FIX2 §3b: a one-bar pattern fills the lane's width", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openOneBar(page);
  await toStage(page, 2);
  const lane = (await page.locator(".cd-lane").boundingBox())!;
  const now = (await page.locator(".cd-now").boundingBox())!;
  const bar = (await page.locator(".cd-lane-bar").first().boundingBox())!;
  expect(Math.abs(lane.width - now.width), `lane ${lane.width} / now ${now.width}`).toBeLessThanOrEqual(1);
  expect(Math.abs(bar.width - lane.width), `bar ${bar.width} / lane ${lane.width}`).toBeLessThanOrEqual(1);
});
