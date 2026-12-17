import { expect, test } from "@playwright/test";
import { openDojo } from "./helpers/p12";

const entries = [
  ["standard", "dojo-catalogue-category-jazz-progressions"],
  ["master", "master251-tab-turn"],
  ["ear", "ear-open-records"],
  ["drill", "drill-open-cycle-a"],
  ["guide", "course-map"],
  ["harmony-lab", "harmony-lab-map"],
] as const;

for (const skin of ["moss", "mono", "rose", "paper"]) {
  for (const width of [768, 1440]) {
    test(`six single-action practice covers, ${skin} at ${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: width === 768 ? 640 : 900 });
      await page.addInitScript(s => localStorage.setItem("loop-vault:app-skin:v1", s), skin);
      await openDojo(page, "no-midi");
      await expect(page.locator("html")).toHaveAttribute("data-app-skin", skin);
      await page.evaluate(() => document.fonts.ready.then(() => true));
      for (const [entry] of entries) {
        const card = page.getByTestId("home-" + entry);
        await expect(card.locator("button,a,input,select,[tabindex]")).toHaveCount(1);
        await card.scrollIntoViewIfNeeded();
        expect(await card.evaluate(el => {
          const { x, y, width, height } = el.getBoundingClientRect();
          return [.08, .48, .92].every(dx => [.1, .5, .9].every(dy =>
            document.elementFromPoint(x + width * dx, y + height * dy)?.closest("button") === el.querySelector("button")));
        }), entry).toBe(true);
      }
    });
  }
}

for (const [entry, target] of entries) {
  test(`clicking the statistics opens only the ${entry} menu`, async ({ page }) => {
    await openDojo(page, "no-midi");
    const card = page.getByTestId("home-" + entry);
    await card.scrollIntoViewIfNeeded();
    const r = (await card.boundingBox())!;
    await page.mouse.click(r.x + r.width * .83, r.y + r.height * .87);
    await expect(page.getByTestId(target)).toBeVisible();
  });
}

test("master keyboard entry, menu return and moving selection", async ({ page }) => {
  await openDojo(page, "no-midi");
  await page.getByTestId("home-master").getByRole("button").press("Enter");
  const trigger = page.getByTestId("master251-route-trigger");
  await trigger.click();
  const menu = page.getByTestId("master251-route-menu");
  await expect(menu).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await expect(menu).toHaveCount(0);
  const turn = page.getByTestId("master251-tab-turn");
  const offset = () => turn.evaluate(e => e.parentElement!.style.getPropertyValue("--lv-pick-x"));
  await expect.poll(offset).not.toBe("");
  const start = await offset();
  await turn.press("ArrowRight");
  await expect(page.getByTestId("master251-tab-grab")).toHaveAttribute("aria-selected", "true");
  await expect.poll(offset).not.toEqual(start);
});
