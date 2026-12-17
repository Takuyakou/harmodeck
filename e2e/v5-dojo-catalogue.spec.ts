import { expect, test } from "@playwright/test";
import { openDojo } from "./helpers/p12";

for (const viewport of [{ width: 1440, height: 900 }, { width: 768, height: 640 }]) {
  test(`R6 one real Dojo catalogue at ${viewport.width}×${viewport.height}; keyboard selection and active key survive practice`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.addInitScript(() => localStorage.setItem("loop-vault:app-skin:v1", "paper"));
    await openDojo(page, "no-midi");
    await page.getByRole("button", {name:"定番の進行",exact:true}).click();
    const shelf=page.locator(".dojo-builtin-page");
    const category=(id:string)=>page.getByTestId(`dojo-catalogue-category-${id}`);
    const rail=page.getByRole("navigation", {name:"まとまりへ移る"});
    await expect(rail.getByRole("button")).toHaveCount(8);
    await expect(category("basics")).toHaveAttribute("aria-pressed","true");
    await expect(shelf.locator(".dojo-builtin-card")).toHaveCount(6);
    await expect(shelf.locator(".dojo-builtin-group")).toHaveCount(1);
    await expect(shelf.locator(".dojo-catalogue-footer")).toHaveText("全 6 件");
    await expect(shelf.locator(".dojo-catalogue-footer")).toBeInViewport();
    const main=page.locator("#main-content");
    expect(await main.evaluate(e=>e.scrollHeight-e.clientHeight)).toBeLessThanOrEqual(1);
    expect(await main.evaluate(e=>e.scrollTop)).toBe(0);

    const rootSelect=page.getByTestId("dojo-key-choice-3");
    await rootSelect.check();
    await category("basics").focus();
    await page.keyboard.press("ArrowRight");
    await expect(category("jpop")).toBeFocused();
    await expect(category("jpop")).toHaveAttribute("aria-pressed", "true");
    await expect(shelf.locator(".dojo-builtin-card")).toHaveCount(8);
    await expect(shelf.locator("#dojo-builtin-basics")).toHaveCount(0);
    await expect(rootSelect).toBeChecked();
    const start=page.getByRole("button",{name:"王道進行 を練習する",exact:true});
    await expect(start.locator("xpath=ancestor::article").locator(".dojo-builtin-chords")).toContainText("E♭：A♭maj7");
    await start.click();
    await expect(page.getByTestId("practice-layout")).toHaveAttribute("data-dojo-screen", "practice");
    await page.getByTestId("dojo-back").click();
    await expect(category("jpop")).toHaveAttribute("aria-pressed", "true");
    await expect(rootSelect).toBeChecked();
    await expect(start).toBeFocused();

    await category("jpop").focus();
    await page.keyboard.press("End");
    await expect(category("jazz-progressions")).toBeFocused();
    await expect(shelf.locator(".dojo-jazz-card")).toHaveCount(12);
    await expect(shelf.locator("#dojo-builtin-jpop")).toHaveCount(0);
    const fourth=shelf.locator("[data-jazz-item=jazz-progressions-004]");
    const variant=fourth.getByTestId("jazz-list-version").nth(1);
    await variant.click();
    await expect(variant).toHaveAttribute("aria-pressed","true");
    const jazzStart=fourth.getByTestId("jazz-open");
    await jazzStart.click();
    await expect(page.getByTestId("dojo-jazz")).toHaveAttribute("data-jazz-id","jazz-progressions-004-a");
    await page.getByTestId("dojo-back").click();
    await expect(category("jazz-progressions")).toHaveAttribute("aria-pressed","true");
    await expect(variant).toHaveAttribute("aria-pressed","true");
    await expect(jazzStart).toBeFocused();

    await category("jazz-progressions").focus();
    await page.keyboard.press("ArrowLeft");
    await expect(category("original")).toBeFocused();
    await expect(shelf.locator(".dojo-original-card")).toHaveCount(2);
    await expect(shelf.locator(".dojo-jazz-card")).toHaveCount(0);
    const original=shelf.locator(".dojo-original-card[data-original=op-traditional-passing]");
    await original.locator("select").selectOption("-1");
    await original.getByRole("button",{name:/ を練習する$/}).click();
    await expect(page.getByTestId("dojo-original")).toHaveAttribute("data-original-key","-1");
    await page.getByTestId("dojo-back").click();
    await expect(category("original")).toHaveAttribute("aria-pressed","true");
    await expect(original.locator("select")).toHaveValue("-1");

    await category("original").focus();
    await page.keyboard.press("Home");
    await expect(category("basics")).toHaveAttribute("aria-pressed","true");
    await expect(shelf.locator(".dojo-builtin-card")).toHaveCount(6);
    await expect(rootSelect).toBeChecked();
  });
}
