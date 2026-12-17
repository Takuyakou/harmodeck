import { expect, test } from "@playwright/test";
import { openDojo } from "./helpers/p12";

for (const size of [{ width: 1440, height: 900 }, { width: 768, height: 640 }]) {
  test(`R6 real fifths wheel dialog preserves the current step and restores focus at ${size.width}`, async ({ page }, info) => {
    await page.setViewportSize(size);
    await page.addInitScript(() => localStorage.setItem("loop-vault:app-skin:v1", "paper"));
    await openDojo(page, "no-midi");
    await page.getByTestId("home-harmony-lab").getByRole("button", { name: "和声ラボ", exact: true }).click();
    await page.getByTestId("harmony-lab-map-cof").click();
    const stage = page.getByTestId("harmony-lab-cof");
    const keyboard = stage.getByTestId("harmony-lab-cof-keyboard").locator("svg").first();
    const total = stage.getByTestId("cof-total");
    const inputs = stage.getByTestId("harmony-lab-cof-inputs");
    const trigger = stage.getByTestId("cof-wheel-trigger");
    const dialog = page.getByRole("dialog", { name: "5度圏ホイール", exact: true });
    const activeC = dialog.getByTestId("cof-wheel-modal-key-0");
    const activeG = dialog.getByTestId("cof-wheel-modal-key-7");
    await expect(stage).toHaveAttribute("data-step", "1");
    await expect(trigger).toBeInViewport({ ratio: 1 });
    await expect(keyboard).toBeInViewport({ ratio: 1 });
    const before = await keyboard.boundingBox();
    await trigger.click();
    await expect(dialog).toBeInViewport({ ratio: 1 });
    await expect(activeC).toBeFocused();
    await expect(activeC).toHaveAttribute("aria-pressed", "true");
    const wheelButtons = dialog.locator("[data-wheel-key]");
    await expect(wheelButtons).toHaveCount(12);
    const measurement = await wheelButtons.evaluateAll(buttons => buttons.map(button => {
      const r = button.getBoundingClientRect(), target = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return { label: button.textContent, x: r.x, y: r.y, w: r.width, h: r.height, hit: !!target && button.contains(target) };
    }));
    expect(measurement.every(m => m.hit && m.w >= 30 && m.h >= 30)).toBe(true);
    await page.screenshot({path:info.outputPath("paper-fifths-open.png"),animations:"disabled"});
    await page.keyboard.press("ArrowRight");
    await expect(activeG).toBeFocused();
    await page.keyboard.press("Home");
    await expect(activeC).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await expect(stage).toHaveAttribute("data-step", "1");
    await expect(inputs).toHaveText("入力 0 / 19");
    expect(await keyboard.boundingBox()).toEqual(before);

    await stage.getByTestId("cof-partial-2").click();
    await expect(inputs).toHaveText("入力 8 / 19");
    await trigger.click();
    await dialog.getByRole("button", { name: "閉じる", exact: true }).click();
    await expect(stage).toHaveAttribute("data-step", "2");
    await expect(inputs).toHaveText("入力 8 / 19");
    await expect(trigger).toBeFocused();

    await trigger.click();
    await activeG.click();
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await expect(stage.getByRole("heading", { name: "G メジャー", exact: true })).toBeVisible();
    await expect(stage).toHaveAttribute("data-step", "1");
    await expect(inputs).toHaveText("入力 0 / 19");
    await expect(total).toHaveText("通算 0 回");
    await info.attach("circle-real-controls",{body:JSON.stringify({measurement,focusReturned:true,partialPreserved:true,selectedRealG:true}),contentType:"application/json"});
  });
}
