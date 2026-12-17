import { expect, test, type Locator } from "@playwright/test";
import { openMaster } from "./helpers/master251Loop";

const fit = (locator: Locator) => locator.evaluate(node => {
  const rect = node.getBoundingClientRect();
  let left = 0, right = innerWidth, top = 0, bottom = innerHeight;
  const clips = (value: string) => ["auto", "scroll", "clip", "hidden"].includes(value);
  for (let e = node.parentElement; e; e = e.parentElement) {
    const style = getComputedStyle(e), r = e.getBoundingClientRect();
    if (clips(style.overflowX)) {
      left = Math.max(left, r.left + e.clientLeft);
      right = Math.min(right, r.left + e.clientLeft + e.clientWidth);
    }
    if (clips(style.overflowY)) {
      top = Math.max(top, r.top + e.clientTop);
      bottom = Math.min(bottom, r.top + e.clientTop + e.clientHeight);
    }
  }
  return { x: rect.x, y: rect.y, height: rect.height, right: rect.right, bottom: rect.bottom,
    clip: Math.max(0, left - rect.left, rect.right - right, top - rect.top, rect.bottom - bottom) };
});

for (const size of [{ width: 768, height: 640 }, { width: 1440, height: 900 }]) {
  test(`R6 Paper Master actual right-hand score, whole keys, and answer disclosure ${size.width}`, async ({ page }, info) => {
    await page.setViewportSize(size);
    await page.addInitScript(() => localStorage.setItem("loop-vault:app-skin:v1", "paper"));
    await openMaster(page, { midi: false, link: "turn", prefs: { guide: "keys", routeId: "single", staffVisible: false } });
    const view = page.getByTestId("master251");
    const roll = view.getByTestId("keys-mini-roll");
    const hiddenAnswers = view.locator('[data-answer-marker], [data-studio-guide], [data-finger-label], [data-score-midi], .keys-roll-note');
    await expect(roll).toHaveCount(3);
    for (const item of await roll.all()) {
      await expect(item).toBeVisible();
      await expect.poll(() => fit(item).then(v=>v.clip)).toBeLessThanOrEqual(1);
    }
    await expect.poll(() => fit(view.getByTestId("master251-turn-keyboard").locator("svg").first()).then(v=>v.clip)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: info.outputPath("actual-paper-251-stage.png") });

    for (const [guide, hidesNames] of [["chord", false],["key", true]] as const) {
      await view.getByTestId(`master251-guide-${guide}`).click();
      await expect(view).toHaveAttribute("data-guide", guide);
      await expect(roll).toHaveCount(0);
      await expect(hiddenAnswers).toHaveCount(0);
      const names = await view.locator(".p29-chord > b").allTextContents();
      expect(names.every(n=>n==="？")).toBe(hidesNames);
    }
    await view.getByTestId("master251-guide-keys").click();
    await view.getByTestId("master251-tab-grab").click();
    const staff = view.getByTestId("master251-grab-staff-view");
    const staffArt = staff.locator(".dojo-grand-staff");
    const keys = view.getByTestId("master251-grab-keyboard").locator("svg").first();
    const cards = view.getByTestId("master251-chords");
    await expect(staff.locator("[data-score-midi]").first()).toBeAttached();
    await expect.poll(async () => (await fit(staffArt)).x >= (await fit(cards)).right && (await fit(staffArt)).y < (await fit(cards)).bottom).toBe(true);
    for (const note of await staff.locator("[data-score-midi]").all())
      await expect.poll(() => fit(note).then(v=>v.clip)).toBeLessThanOrEqual(1);
    await expect.poll(() => fit(keys).then(v=>v.clip)).toBeLessThanOrEqual(1);
    await expect.poll(() => fit(keys).then(v=>v.height)).toBeGreaterThanOrEqual(size.width===1440 ? 175 : 128);
    await page.screenshot({ path: info.outputPath("actual-paper-251-grab.png") });
    const staffToggle=view.getByTestId("master251-grab-staff");
    await staffToggle.click();
    await expect(staff).toHaveCount(0);
    await expect.poll(() => fit(keys).then(v=>v.clip)).toBeLessThanOrEqual(1);
    await staffToggle.click();
    await expect(staff).toBeVisible();
  });

  test(`R6 Paper Master practice test keeps all three existing guide levels ${size.width}`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.addInitScript(() => localStorage.setItem("loop-vault:app-skin:v1", "paper"));
    await openMaster(page, { midi: false, link: "test" });
    const view = page.getByTestId("master251");
    await view.getByTestId("master251-matrix-A:0").click();
    const testGuide = view.getByRole("group", {name:"テストのガイド"});
    for (const guide of ["コード名のみ","キー名のみ","鍵盤あり"] as const) {
      await testGuide.getByRole("button", {name:guide, exact:true}).click();
      await expect(testGuide.getByRole("button", {name:guide, exact:true})).toHaveAttribute("aria-pressed", "true");
      if (guide!=="鍵盤あり")
        await expect(view.locator('[data-studio-guide], [data-finger-label], [data-score-midi], .keys-roll-note')).toHaveCount(0);
    }
    await expect(view.getByTestId("master251-test-title")).toContainText("Side A");
  });
}
