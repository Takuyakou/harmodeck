import { expect, test, type Page } from "@playwright/test";
import { openDojo } from "./helpers/p12";
import { openMaster } from "./helpers/master251Loop";

/**
 * UI-01 (2026-12-01, the lead): the user's four requests and the lead's finds.
 * - 2-5-1 Master: the chord cards stand under their beats (ii 2 · V 2 · I 4), fill the banner and carry a large name;
 *   the MIDI notice is one line; the staff shows the whole grand staff in a tall window; tall windows get taller keys.
 * - Harmony Lab: the map's three day cards stand at one height under the resume band; the A/B band never moves the page while it plays;
 *   the principle is always shown (no 解説を隠す / 解説を表示); a tall window gets the larger stage type when it fits.
 */
async function openLabUnit1(page: Page): Promise<void> {
  await openDojo(page, "no-midi");
  await page.getByTestId("home-harmony-lab").getByRole("button", { name: "和声ラボ", exact: true }).click();
  await expect(page.getByTestId("harmony-lab-map")).toBeVisible();
  await page.locator('[data-testid^="harmony-lab-unit-"]').first().click();
  await expect(page.getByTestId("harmony-lab-view")).toBeVisible();
}

const box = (page: Page, selector: string) => page.locator(selector).first().evaluate((element) => {
  const rect = element.getBoundingClientRect();
  return { x: rect.x, y: rect.y, width: rect.width, height: rect.height, right: rect.right, bottom: rect.bottom };
});

for (const size of [{ width: 1280, height: 720 }, { width: 1440, height: 900 }, { width: 1920, height: 1080 }]) {
  test(`UI-01 2-5-1 Master: the cards under their beats, one-line MIDI notice, no page scroll (${size.width}×${size.height})`, async ({ page }) => {
    await page.setViewportSize(size);
    await openMaster(page, { link: "turn", midi: false });
    const beats = page.getByTestId("master251-beats").locator(".p29-beat");
    await expect(beats).toHaveCount(8);
    const beat = async (index: number) => beats.nth(index).evaluate((element) => { const r = element.getBoundingClientRect(); return { left: r.left, right: r.right }; });
    const card = (index: number) => box(page, `[data-testid="master251-chord-${index}"]`);
    const [ii, v, i] = [await card(0), await card(1), await card(2)];
    expect(Math.abs(ii.x - (await beat(0)).left)).toBeLessThanOrEqual(1);
    expect(Math.abs(ii.right - (await beat(1)).right)).toBeLessThanOrEqual(1);
    expect(Math.abs(v.x - (await beat(2)).left)).toBeLessThanOrEqual(1);
    expect(Math.abs(i.x - (await beat(4)).left)).toBeLessThanOrEqual(1);
    expect(Math.abs(i.right - (await beat(7)).right)).toBeLessThanOrEqual(1);
    expect(ii.height).toBeGreaterThanOrEqual(size.height > 760 ? 96 : 78);
    const nameSize = await page.locator('[data-testid="master251-chord-0"] > b').evaluate((element) => getComputedStyle(element).fontSize);
    // R6 scales the chord name with the viewport up to 58px.
    expect(parseFloat(nameSize)).toBeCloseTo(Math.min(size.height * .054,58),1);
    const keys = await page.locator('[data-testid="master251-turn-keyboard"] svg').evaluate((element) => Math.round(element.getBoundingClientRect().height));
    // M251-01: from 200px, a tall window also gives the keys the height left under them (up to 240px).
    if (size.height > 760) expect(keys, "the keys grow in a tall window").toBeGreaterThanOrEqual(200);
    else expect(keys).toBe(128);
    await expect(page.getByTestId("midi-required-notice")).toHaveAttribute("data-compact", "true");
    const dashed = await page.locator(".p29-disconnected").evaluate((element) => getComputedStyle(element).borderTopStyle);
    expect(dashed).toBe("none");
    const scroll = await page.evaluate(() => { const main = document.getElementById("main-content")!; return main.scrollHeight - main.clientHeight; });
    expect(scroll).toBe(0);
    await page.screenshot({ path: `p89-generated/UI-01/master-turn-${size.width}x${size.height}.png` });
    await page.getByTestId("master251-tab-grab").click();
    await expect(page.getByTestId("master251-grab-staff-view")).toBeVisible();
    if (size.height > 820) {
      const staff = await page.locator('[data-testid="master251-grab-staff-view"] .dojo-score-scroll').evaluate((element) => element.scrollHeight - element.clientHeight);
      expect(staff, "the whole grand staff is shown").toBeLessThanOrEqual(0);
    }
    await page.screenshot({ path: `p89-generated/UI-01/master-grab-${size.width}x${size.height}.png` });
  });

  test(`UI-01 Harmony Lab: the A/B band never moves the page, the principle has no switch, the three day cards stand at one height (${size.width}×${size.height})`, async ({ page }) => {
    await page.setViewportSize(size);
    await openLabUnit1(page);
    await page.getByTestId("harmony-lab-compare-open").click();
    await expect(page.getByRole("dialog", { name: "A/B 聴き比べ" })).toBeVisible();
    await expect(page.getByTestId("harmony-lab-principle")).toBeVisible();
    await expect(page.getByTestId("harmony-lab-compare-stop")).toBeEnabled();
    if (size.height > 820) await expect(page.getByTestId("harmony-lab-view")).toHaveAttribute("data-roomy", "true");
    else await expect(page.getByTestId("harmony-lab-view")).not.toHaveAttribute("data-roomy", /.*/);
    const staff = await page.locator(".hl-staff .dojo-score-scroll").evaluate((element) => element.scrollHeight - element.clientHeight);
    expect(staff, "the staff draws no scroll bar").toBeLessThanOrEqual(0);
    await page.evaluate(() => {
      const w = window as typeof window & { __ui01: string[] };
      w.__ui01 = [];
      const tick = () => {
        w.__ui01.push(['[data-testid="harmony-lab-compare"]', ".hl-cards", '[data-testid="harmony-lab-keyboard"]']
          .map((selector) => { const r = document.querySelector(selector)!.getBoundingClientRect(); return `${Math.round(r.y)},${Math.round(r.height)}`; }).join("|"));
        if (w.__ui01.length < 240) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await page.locator('[data-testid^="harmony-lab-example-"]').first().click();
    await expect(page.getByTestId("harmony-lab-compare-stop")).toBeVisible();
    await page.waitForTimeout(300);
    await page.locator('[data-testid$="-chord-1"]').first().click();
    await page.waitForTimeout(2500);
    const frames = await page.evaluate(() => (window as typeof window & { __ui01: string[] }).__ui01);
    expect(new Set(frames).size, "nothing moved while the examples played").toBe(1);
    await page.screenshot({ path: `p89-generated/UI-01/lab-${size.width}x${size.height}.png` });
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("harmony-lab-compare-open")).toBeFocused();
    await page.getByTestId("dojo-back").click();
    await expect(page.getByTestId("harmony-lab-map-resume")).toBeVisible();
    const resume = await box(page, '[data-testid="harmony-lab-map-resume"]');
    // V440-REL: V440-U2 §3.1 changed this on purpose: below 1680px the resume card is a band above the day cards,
    // and the three day cards (5度圏・10トライアド・24調ループ) share one row at one width and one height.
    if (size.width < 1680) {
      const days = await Promise.all(["cof", "ten-triads", "loop24"].map((name) => box(page, `[data-testid="harmony-lab-map-${name}-card"]`)));
      expect(resume.bottom, "the resume band sits above the day cards").toBeLessThanOrEqual(days[0]!.y + 1);
      for (const day of days.slice(1)) {
        expect(Math.abs(day.y - days[0]!.y), "the day cards share one row").toBeLessThanOrEqual(1);
        expect(Math.abs(day.height - days[0]!.height), "the day cards stand at one height").toBeLessThanOrEqual(1);
        expect(Math.abs(day.width - days[0]!.width), "the day cards stand at one width").toBeLessThanOrEqual(1);
      }
    }
    await page.screenshot({ path: `p89-generated/UI-01/map-${size.width}x${size.height}.png` });
  });
}
