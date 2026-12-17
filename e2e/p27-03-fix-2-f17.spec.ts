import { test, expect, type Page } from "@playwright/test";
import { assertNoHorizontalOverflow } from "./helpers/app";
import { openDojo, selectDojoCategory } from "./helpers/p12";

/**
 * P27-03-fix-2 F17: 和声ラボのマップ・定番の進行・ボイシングドリル keep their heading row on top of the screen while the
 * page scrolls. The scroller is the app's <main>; the band is `position: sticky; top: 0` inside it. At all three sizes the
 * band's top must stay at <main>'s top after scrolling to the end, the back button must still be the topmost element at its
 * centre, and nothing may spill sideways.
 */
const SHOTS = "p89-generated/P27-03-fix-2";

const SIZES = [{ width: 1440, height: 900 }, { width: 1024, height: 720 }, { width: 960, height: 720 }];

/** The band's own box, <main>'s top, the back button's hit test and the sideways spill. */
const readBand = (page: Page, bandSelector: string) => page.evaluate((selector) => {
  const main = document.getElementById("main-content")!;
  const element = document.querySelector(selector) as HTMLElement;
  const rect = element.getBoundingClientRect();
  const mainRect = main.getBoundingClientRect();
  const back = document.querySelector('[data-testid="dojo-back"]') as HTMLElement;
  const backRect = back.getBoundingClientRect();
  const hit = document.elementFromPoint(backRect.x + backRect.width / 2, backRect.y + backRect.height / 2);
  return {
    height: Math.round(rect.height),
    top: Math.round(rect.top),
    mainTop: Math.round(mainRect.top),
    bandTopAboveMain: Math.round(rect.top - mainRect.top),
    backHit: hit === back || back.contains(hit),
    atBottom: main.scrollTop + main.clientHeight >= main.scrollHeight - 1,
    scrollTop: Math.round(main.scrollTop),
    horizontal: document.documentElement.scrollWidth - window.innerWidth,
  };
}, bandSelector);

async function scrollToEnd(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const main = document.getElementById("main-content")!;
    main.scrollTop = main.scrollHeight;
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  });
}

async function openStandardList(page: Page): Promise<void> {
  await page.getByTestId("home-standard").getByRole("button", { name: "定番の進行", exact: true }).click();
  await expect(page.locator(".dojo-builtin-page")).toBeVisible();
}

async function openDrillList(page: Page): Promise<void> {
  await page.getByTestId("home-drill").getByRole("button", { name: "ボイシングドリル", exact: true }).click();
  await expect(page.getByTestId("drill-list")).toBeVisible();
}

for (const size of SIZES) {
  test(`P27-03-fix-2 F17: the three heads stay on top at ${size.width}×${size.height}`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize(size);
    const rows: { screen: string; height: number; top: number; mainTop: number; backHit: boolean; horizontal: number }[] = [];

    // 和声ラボのマップ.
    await openDojo(page, "no-midi");
    await page.getByTestId("home-harmony-lab").getByRole("button", { name: "和声ラボ", exact: true }).click();
    await expect(page.getByTestId("harmony-lab-map")).toBeVisible();
    await scrollToEnd(page);
    const map = await readBand(page, ".hl-map-head");
    expect(map.atBottom, "the map scrolled to its end").toBe(true);
    // The R6 map has its own 9px top inset.
    expect(map.bandTopAboveMain, `map band top ${map.top} vs main ${map.mainTop}`).toBe(9);
    expect(map.backHit, "the back button is the topmost element at its centre").toBe(true);
    expect(map.horizontal).toBe(0);
    await page.screenshot({ path: `${SHOTS}/F17-map-bottom-${size.width}x${size.height}.png` });
    await page.getByTestId("dojo-back").click();
    await expect(page.getByTestId("dojo-home")).toBeVisible();
    rows.push({ screen: "map", ...map });

    // 定番の進行: the heading and the category buttons form one sticky band, even within a long category.
    await openStandardList(page);
    await selectDojoCategory(page, "jazz-progressions");
    await scrollToEnd(page);
    const builtin = await readBand(page, ".dojo-builtin-sticky");
    expect(builtin.atBottom, "the list scrolled to its end").toBe(true);
    expect(builtin.bandTopAboveMain, `builtin band top ${builtin.top} vs main ${builtin.mainTop}`).toBe(0);
    expect(builtin.backHit, "the back button is the topmost element at its centre").toBe(true);
    expect(builtin.horizontal).toBe(0);
    await page.screenshot({ path: `${SHOTS}/F17-builtin-bottom-${size.width}x${size.height}.png` });
    await selectDojoCategory(page, "jpop");
    await expect(page.locator("#dojo-builtin-jazz-progressions")).toHaveCount(0);
    const heading = page.locator("#dojo-builtin-jpop > h2");
    await expect(heading).toBeInViewport();
    const band = (await page.locator(".dojo-builtin-sticky").boundingBox())!;
    expect((await heading.boundingBox())!.y, "the selected category starts under the band").toBeGreaterThanOrEqual(band.y + band.height - 1);
    await page.getByTestId("dojo-back").click();
    await expect(page.getByTestId("dojo-home")).toBeVisible();
    rows.push({ screen: "builtin", ...builtin });

    // ボイシングドリル: the same band, and a stage's heading stays under it when the list opens at that stage.
    await openDrillList(page);
    await scrollToEnd(page);
    const drill = await readBand(page, ".dojo-drill-sticky");
    expect(drill.atBottom, "the drill list scrolled to its end").toBe(true);
    expect(drill.bandTopAboveMain, `drill band top ${drill.top} vs main ${drill.mainTop}`).toBe(0);
    expect(drill.backHit, "the back button is the topmost element at its centre").toBe(true);
    expect(drill.horizontal).toBe(0);
    await page.screenshot({ path: `${SHOTS}/F17-drill-bottom-${size.width}x${size.height}.png` });
    const stage = await page.evaluate(async () => {
      const section = document.querySelector('[data-testid="drill-stage-section-3"]') as HTMLElement;
      section.scrollIntoView({ block: "start" });
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      const band = document.querySelector(".dojo-drill-sticky")!.getBoundingClientRect();
      const heading = section.querySelector("h2")!.getBoundingClientRect();
      return { bandBottom: band.bottom, headingTop: heading.top, headingText: section.querySelector("h2")!.textContent };
    });
    expect(stage.headingTop, `「${stage.headingText}」 starts under the band`).toBeGreaterThanOrEqual(stage.bandBottom - 1);
    await assertNoHorizontalOverflow(page);
    await page.getByTestId("dojo-back").click();
    await expect(page.getByTestId("dojo-home")).toBeVisible();
    rows.push({ screen: "drill", ...drill });

    console.log(`F17 ${size.width}×${size.height}: ${JSON.stringify(rows)}`);
  });
}
