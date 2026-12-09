import { expect, test } from "@playwright/test";
import { SAMPLE_PACKS } from "../src/domain/customDrill/samples";
import { openApp } from "./helpers/app";

/**
 * V431c §1: the Custom Drill list's 並び順 is the app's shared Select (the `lv-select` wrapper with the chevron),
 * not a bare <select>; it still sorts the list and keeps the choice for the next visit.
 */
const base = SAMPLE_PACKS[0].pack;

test.beforeEach(async ({ page }) => {
  await page.addInitScript((data) => {
    localStorage.setItem("loop-vault:custom-drill-v1:data", data);
  }, JSON.stringify({
    app: "loopvault-custom-drill", fileVersion: 1, version: 1, contentVersion: 1, revision: 1,
    entries: {
      "z-first": { id: "z-first", pack: { ...base, title: "ん の練習" }, createdAt: "2026-12-01T00:00:00.000Z", progress: { passedStage: 0, streak: 0 } },
      "a-second": { id: "a-second", pack: { ...base, title: "あ の練習" }, createdAt: "2026-12-02T00:00:00.000Z", progress: { passedStage: 0, streak: 0 } },
    },
    seededSamples: [],
    calibration: { offsetMs: 0, sdMs: 12, kept: 16, at: "2026-12-01T00:00:00.000Z" },
  }));
});

test("V431c §1: the Custom Drill sort is the shared select and keeps its value", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp(page);
  await page.locator('[data-nav="custom-drill"]').click();
  await expect(page.getByTestId("cd-list")).toBeVisible();

  const sort = page.getByTestId("cd-sort");
  const wrapper = page.locator(".lv-select").filter({ has: sort });
  await expect(wrapper).toHaveCount(1);
  await expect(wrapper.locator("svg")).toHaveCount(1);
  await expect(sort).toHaveValue("played");

  const titles = () => page.locator(".cd-card-title").allInnerTexts();
  const order = async () => {
    const list = await titles();
    return [list.indexOf("ん の練習"), list.indexOf("あ の練習")];
  };
  await sort.selectOption("created");
  await expect(sort).toHaveValue("created");
  const [nCreated, aCreated] = await order();
  expect(aCreated, "作った順: 新しく作った あ が上").toBeLessThan(nCreated);
  await sort.selectOption("name");
  await expect(sort).toHaveValue("name");
  const [nName, aName] = await order();
  expect(aName, "名前順: あ が上").toBeLessThan(nName);

  // Leaving and coming back keeps 名前順.
  await page.locator('[data-nav="home"]').click();
  await page.locator('[data-nav="custom-drill"]').click();
  await expect(page.getByTestId("cd-sort")).toHaveValue("name");
  const [nBack, aBack] = await order();
  expect(aBack).toBeLessThan(nBack);
});
