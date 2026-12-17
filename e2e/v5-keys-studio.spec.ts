import { expect, test, type Page } from "@playwright/test";
import { openDojo, selectDojoCategory } from "./helpers/p12";
import { openMaster } from "./helpers/master251Loop";

/** Bounding boxes can pass while a scroll container clips the bottom of the actual keys. */
const clippedBottom = (element: Element) => {
  let bottom = innerHeight;
  for (let ancestor = element.parentElement; ancestor; ancestor = ancestor.parentElement) {
    if (["hidden", "clip", "auto", "scroll"].includes(getComputedStyle(ancestor).overflowY)) {
      bottom = Math.min(bottom, ancestor.getBoundingClientRect().top + ancestor.clientTop + ancestor.clientHeight);
    }
  }
  return element.getBoundingClientRect().bottom - bottom;
};
const noPageOverflow = (page: Page) => page.evaluate(() => {
  const content = document.getElementById("main-content")!;
  return { width: document.documentElement.scrollWidth - innerWidth, height: content.scrollHeight - content.clientHeight };
});

for (const skin of ["paper", "moss"] as const) {
  test(`R6 ${skin} has the record masthead and actual-pitch rolls in Standard, without adding page overflow`, async ({ page }, info) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.addInitScript((value) => localStorage.setItem("loop-vault:app-skin:v1", value), skin);
    await openDojo(page, "no-midi");
    await page.getByRole("button", { name: "定番の進行", exact: true }).click();
    await selectDojoCategory(page, "jpop");
    await page.getByRole("button", { name: "王道進行 を練習する", exact: true }).click();
    const stage = page.locator("[data-dojo-screen=practice]");
    await expect(stage.locator('.keys-studio-cover[data-family="dojo"]')).toBeVisible();
    await expect(stage.getByTestId("keys-mini-roll").first()).toBeVisible();
    await expect(stage.locator(".keys-roll-note").first()).toBeAttached();
    await expect(stage.locator(".dojo-keyboard-head").first()).toBeVisible();
    const roll = await stage.getByTestId("keys-mini-roll").first().boundingBox();
    const score = await stage.locator(".dojo-score").boundingBox();
    expect(score!.x).toBeGreaterThan(roll!.x + roll!.width);
    const keyboard = await stage.locator(".dojo-keyboard svg").first().boundingBox();
    expect(keyboard!.height).toBeGreaterThanOrEqual(200);
    expect(await stage.locator(".dojo-keyboard svg").first().evaluate(clippedBottom)).toBeLessThanOrEqual(1);

    expect(await noPageOverflow(page)).toEqual({ width: 0, height: 0 });
    await page.screenshot({ path: info.outputPath(`actual-standard-${skin}.png`) });
  });
}

test("R6 Master shows Side and amber/cyan guide keys, while hidden mode has neither keys nor pitch sketches", async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openMaster(page, { prefs: { bpm: 120, routeId: "single" }, link: "turn" });
  const stage = page.getByTestId("master251");
  await expect(stage.locator('.keys-studio-cover[data-family="master"]')).toBeVisible();
  await expect(stage.getByRole("button", { name: "Side A", exact: true })).toBeVisible();
  await expect(stage.getByTestId("keys-mini-roll")).toHaveCount(3);
  await expect(stage.locator('[data-studio-guide="left"]').first()).toBeVisible();
  await expect(stage.locator('[data-studio-guide="right"]').first()).toBeVisible();
  expect(await noPageOverflow(page)).toEqual({ width: 0, height: 0 });
  await page.screenshot({ path: info.outputPath("actual-251-moss.png") });
  await stage.getByTestId("master251-guide-chord").click();
  await expect(stage.getByTestId("keys-mini-roll")).toHaveCount(0);
  await expect(stage.locator("[data-studio-guide]")).toHaveCount(0);
  await stage.getByTestId("master251-tab-test").click();
  await expect(stage.getByTestId("master251-matrix-A:0")).toHaveAttribute("aria-label", /^Side A C/);
});

test("R6 Ear, Guided, and Lab retain their real entry controls and cover identities", async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openDojo(page, "no-midi");
  await page.getByTestId("ear-open").click();
  await expect(page.getByTestId("ear-practice").locator('.practice-sleeve svg')).toBeVisible();
  await expect(page.getByTestId("ear-start")).toBeVisible();
  await page.screenshot({ path: info.outputPath("actual-ear-entry.png") });
  await openDojo(page, "no-midi");
  await page.getByTestId("home-guide-levels").click();
  await page.getByTestId("course-map-go").click();
  await expect(page.getByTestId("course-demo-card")).toBeVisible();
  await expect(page.locator('.gc-head .keys-studio-cover[data-family="guide"]')).toBeVisible();
  await page.screenshot({ path: info.outputPath("actual-guide-example.png") });
  await openDojo(page, "no-midi");
  await page.getByTestId("home-harmony-lab-map").click();
  await expect(page.getByTestId("harmony-lab-map").locator('.keys-studio-cover[data-family="lab"]')).toBeVisible();
  await expect(page.getByRole("radiogroup", { name: "トラックを表示" })).toBeVisible();
  await page.screenshot({ path: info.outputPath("actual-lab-map.png") });
});

test("R6 compact Paper Lab keeps notice, whole keyboard, and model controls above the first fold", async ({ page }, info) => {
  await page.setViewportSize({ width: 768, height: 640 });
  await page.addInitScript(() => localStorage.setItem("loop-vault:app-skin:v1", "paper"));
  await openDojo(page, "no-midi");
  await page.getByTestId("home-harmony-lab-map").click();
  await page.locator('[data-testid^="harmony-lab-unit-"]').first().click();
  const stage = page.getByTestId("harmony-lab-view");
  await expect(stage).toHaveAttribute("data-pocket", "true");
  await expect(stage.getByTestId("midi-required-notice")).toBeVisible();
  const keys = stage.getByTestId("harmony-lab-keyboard").locator("svg").first();
  await expect(keys).toBeVisible();
  expect(await keys.evaluate(clippedBottom)).toBeLessThanOrEqual(1);
  expect((await stage.getByTestId("harmony-lab-play-model").boundingBox())!.y).toBeLessThan(640);
  expect(await page.evaluate(() => document.getElementById("main-content")!.scrollTop)).toBe(0);
  await page.screenshot({ path: info.outputPath("actual-compact-lab-paper.png") });
  const trigger = stage.getByTestId("harmony-lab-compare-open");
  const compare = page.getByRole("dialog", { name: "A/B 聴き比べ" });
  const stable = await keys.boundingBox();
  await expect(compare).toHaveCount(0);
  await trigger.click();
  await expect(compare).toBeVisible();
  await expect(compare.getByTestId("harmony-lab-principle")).toBeVisible();
  expect(await keys.boundingBox()).toEqual(stable);
  const example = compare.getByTestId("harmony-lab-example-A");
  await example.click();
  await expect(example).toHaveAttribute("aria-pressed", "true");
  await compare.getByTestId("harmony-lab-compare-stop").click();
  await expect(compare).toBeVisible();
  await expect(example).toHaveAttribute("aria-pressed", "false");
  await compare.getByTestId("harmony-lab-compare-confirm").click();
  await expect(compare).toHaveCount(0);
  await expect(stage.locator('.hl-card[data-state="current"]')).toBeFocused();
  await trigger.click();
  await expect(example).toHaveAttribute("aria-pressed", "false");
  await page.keyboard.press("Escape");
  await expect(compare).toHaveCount(0);
  await expect(trigger).toBeFocused();
  expect(await keys.evaluate(clippedBottom)).toBeLessThanOrEqual(1);
  expect(await keys.boundingBox()).toEqual(stable);
});
