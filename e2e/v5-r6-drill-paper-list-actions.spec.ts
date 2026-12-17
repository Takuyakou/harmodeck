import { expect, test } from "@playwright/test";

for (const size of [{ width: 1440, height: 900 }, { width: 768, height: 640 }, { width: 950, height: 720 }, { width: 951, height: 720 }]) {
  test(`R6 Paper Drill list ${size.width}: operation menu visible before hover and never covers its state`, async ({ page }, info) => {
    await page.setViewportSize(size);
    await page.addInitScript(() => localStorage.setItem("loop-vault:app-skin:v1", "paper"));
    await page.goto("/?p12=no-midi");
    await page.locator('[data-nav="custom-drill"]').click();
    await page.mouse.move(0, 0);
    const list = page.getByTestId("cd-list");
    const cells = list.locator(".cd-cell");
    await expect(cells).toHaveCount(3);
    const titleUnit = page.getByTestId("cd-card-sample-thirds").locator(".cd-card-title-unit");
    await expect(titleUnit).toHaveText("3度");
    expect(await titleUnit.evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return [...range.getClientRects()].length;
    })).toBe(1);
    for (const cell of await cells.all()) {
      const state = cell.locator(".cd-state"), more = cell.locator(".cd-more");
      await expect(state).toBeVisible();
      await expect(more).toHaveCSS("opacity", "1");
      expect(await more.evaluate((el) => {
        const { x, y, width, height } = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(x + width / 2, y + height / 2));
      })).toBe(true);
    }
    await page.screenshot({ path: info.outputPath("drill-list-rest.png"), animations: "disabled" });
    for (const cell of [cells.first(), cells.last()]) {
      const more = cell.locator(".cd-more");
      await more.click();
      const menu = cell.getByRole("menu");
      await expect(menu).toBeVisible();
      await expect(menu.getByRole("menuitem").first()).toBeFocused();
      await expect(menu).toHaveCSS("opacity", "1");
      expect(await menu.evaluate(el => getComputedStyle(el).transitionProperty)).not.toContain("opacity");
      await page.mouse.move(0, 0);
      const b = await menu.boundingBox();
      expect(b).not.toBeNull();
      expect(b!.x).toBeGreaterThanOrEqual(0);
      expect(b!.x + b!.width).toBeLessThanOrEqual(size.width);
      for (const chip of await cell.locator(".cd-state,.cd-kind").all()) {
        const c = await chip.boundingBox();
        expect(c).not.toBeNull();
        expect(c!.x + c!.width <= b!.x || c!.y + c!.height <= b!.y || b!.x + b!.width <= c!.x || b!.y + b!.height <= c!.y).toBe(true);
      }
      const actionId = await more.getAttribute("data-testid");
      await page.screenshot({ path: info.outputPath(`drill-list-menu-${actionId}.png`), animations: "disabled" });
      await page.keyboard.press("Escape");
      await expect(menu).toHaveCount(0);
      await expect(more).toBeFocused();
      await more.press("Enter");
      await expect(menu).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(menu).toHaveCount(0);
      await expect(more).toBeFocused();
    }
    await expect(cells).toHaveCount(3);
  });
}
