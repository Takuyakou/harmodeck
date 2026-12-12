import { expect, test, type Locator, type Page } from "@playwright/test";
import { SAMPLE_PACKS, SEQUENCE_SAMPLE } from "../src/domain/customDrill/samples";

/**
 * V434-RUN A (author, 2026-12-11): the Custom Drill list's small staff goes back to the note colours it had before
 * V433 U21 — cyan right hand, orange left hand, lilac single line — and the hover's running line brightens those
 * colours instead of turning them gold. The pack is seeded so the right hand has an accent (>) to check.
 */

const RH = "rgb(34, 211, 238)";
const RH_ACCENT = "rgb(165, 243, 252)";
const LH = "rgb(245, 158, 11)";
const LINE = "rgb(196, 188, 255)";

const compingPack = {
  ...SAMPLE_PACKS[0]!.pack,
  title: "アクセントの見本",
  chart: "| Cmaj7 | Fmaj7 |",
  pattern: { rh: [">..X|X..>"], lh: ["B...|B..."] },
};
const sequencePack = { ...SEQUENCE_SAMPLE, title: "単音の見本" };

async function openList(page: Page): Promise<void> {
  await page.addInitScript((data) => {
    for (const key of Object.keys(localStorage)) if (key.startsWith("loop-vault:custom-drill-v1:")) localStorage.removeItem(key);
    localStorage.setItem("loop-vault:custom-drill-v1:data", data);
  }, JSON.stringify({
    app: "loopvault-custom-drill", fileVersion: 1, version: 1, contentVersion: 1, revision: 1,
    entries: {
      "a-comping": { id: "a-comping", pack: compingPack, createdAt: "2026-12-01T00:00:00.000Z", progress: { passedStage: 0, streak: 0 } },
      "a-sequence": { id: "a-sequence", pack: sequencePack, createdAt: "2026-12-02T00:00:00.000Z", progress: { passedStage: 0, streak: 0 } },
    },
    seededSamples: [],
    calibration: { offsetMs: 0, sdMs: 12, kept: 16, at: "2026-12-01T00:00:00.000Z" },
  }));
  await page.goto("/?p12&cdprobe");
  await page.locator('[data-nav="custom-drill"]').click();
  await expect(page.getByTestId("custom-drill")).toBeVisible();
}

const background = (locator: Locator) => locator.evaluate((el) => getComputedStyle(el).backgroundColor);
const opacity = (locator: Locator) => locator.evaluate((el) => getComputedStyle(el).opacity);
const filterOf = (locator: Locator) => locator.evaluate((el) => getComputedStyle(el).filter);

test("A1 resting: the small staff keeps cyan, orange and lilac; the bed is opaque", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openList(page);
  const comping = page.getByTestId("cd-card-a-comping");
  await expect(comping).toBeVisible();

  await expect.poll(() => background(comping.locator('.cd-mini-base .cd-mini-row[data-row="0"] i[data-on]:not([data-accent])').first())).toBe(RH);
  await expect.poll(() => background(comping.locator('.cd-mini-base .cd-mini-row[data-row="0"] i[data-accent]').first())).toBe(RH_ACCENT);
  await expect.poll(() => background(comping.locator('.cd-mini-base .cd-mini-row[data-row="1"] i[data-on]').first())).toBe(LH);
  await expect.poll(() => opacity(comping.locator(".cd-mini-base"))).toBe("1");

  const sequence = page.getByTestId("cd-card-a-sequence");
  await expect(sequence).toBeVisible();
  const lineNote = sequence.locator(".cd-mini-base .cd-mini-line i:not([data-rest])").first();
  await expect.poll(() => background(lineNote)).toBe(LINE);
});

test("A2 hover: the passed notes keep their colours brighter (not gold); the unpassed side dims", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openList(page);
  const comping = page.getByTestId("cd-card-a-comping");
  await comping.hover();
  await page.waitForTimeout(400);

  const lit = comping.locator(".cd-mini-lit");
  await expect.poll(() => background(lit.locator('.cd-mini-row[data-row="0"] i[data-on]:not([data-accent])').first())).toBe(RH);
  await expect.poll(() => background(lit.locator('.cd-mini-row[data-row="0"] i[data-accent]').first())).toBe(RH_ACCENT);
  await expect.poll(() => background(lit.locator('.cd-mini-row[data-row="1"] i[data-on]').first())).toBe(LH);
  await expect.poll(() => filterOf(lit.locator(".cd-mini"))).toBe("brightness(1.3) saturate(1.15)");
  await expect.poll(() => opacity(comping.locator(".cd-mini-base"))).toBe("0.4");
  await expect.poll(() => comping.locator(".cd-mini-wrap").evaluate((el) => getComputedStyle(el).animationName)).toBe("cd-mini-sweep");

  const sequence = page.getByTestId("cd-card-a-sequence");
  await sequence.hover();
  await page.waitForTimeout(400);
  await expect.poll(() => background(sequence.locator(".cd-mini-lit .cd-mini-line i:not([data-rest])").first())).toBe(LINE);
  await expect.poll(() => opacity(sequence.locator(".cd-mini-base"))).toBe("0.4");
});

test("A3 reduced motion: the bed stays opaque and nothing runs", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openList(page);
  const comping = page.getByTestId("cd-card-a-comping");
  await comping.hover();
  await page.waitForTimeout(300);
  await expect.poll(() => opacity(comping.locator(".cd-mini-base"))).toBe("1");
  await expect.poll(() => comping.locator(".cd-mini-wrap").evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
});
