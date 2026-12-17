import { expect, test } from "@playwright/test";
import { openDojo } from "./helpers/p12";

const widths = [{ width: 768, height: 640 }, { width: 1440, height: 900 }];
const cases = (["moss", "paper"] as const).flatMap(skin => widths.map(viewport => ({ skin, viewport })));
for (const { skin, viewport } of cases) {
  test(`${skin} ${viewport.width}: actual A/B playback has separate chord, stop and OK states`, async ({ page }, info) => {
    await page.setViewportSize(viewport);
    await page.addInitScript(skin => localStorage.setItem("loop-vault:app-skin:v1", skin), skin);
    await openDojo(page, "no-midi");
    await page.getByTestId("home-harmony-lab-map").click();
    await page.getByTestId("harmony-lab-unit-triad-foundation").click();
    const stage = page.getByTestId("harmony-lab-view");
    const trigger = stage.getByTestId("harmony-lab-compare-open");
    const current = stage.locator('.hl-card[data-state="current"]');
    const state = () => page.evaluate(() => localStorage.getItem("loop-vault:harmony-lab-v1:data"));
    await expect(current).toHaveAttribute("data-testid", "harmony-lab-card-0");
    await expect.poll(state).not.toBeNull();
    const record = await state();
    // Measure the final font metrics on both sides of the dialog round trip.
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    });
    const cards = await stage.getByTestId("harmony-lab-strip").boundingBox();
    const keyboard = await stage.getByTestId("harmony-lab-keyboard").boundingBox();
    await trigger.click();
    const dialog = page.getByRole("dialog", { name: "A/B 聴き比べ" });
    const wholeA = dialog.getByTestId("harmony-lab-example-A");
    const wholeB = dialog.getByTestId("harmony-lab-example-B");
    const a0 = dialog.getByTestId("harmony-lab-example-A-chord-0");
    const b0 = dialog.getByTestId("harmony-lab-example-B-chord-0");
    const b1 = dialog.getByTestId("harmony-lab-example-B-chord-1");
    const idle = () => expect(dialog.locator('[aria-pressed="true"]')).toHaveCount(0);

    await expect(a0).toHaveAccessibleName("C を聴く");
    await a0.click();
    await page.screenshot({ path: info.outputPath("actual-individual-chord.png"), animations: "disabled" });
    await expect(a0).toHaveAttribute("aria-pressed", "true");
    await expect(b0).toHaveAttribute("aria-pressed", "false");
    await expect(wholeA).toHaveAttribute("aria-pressed", "false");
    await expect(a0).toHaveAttribute("aria-pressed", "false", { timeout: 9000 });

    await wholeA.click();
    await expect(wholeA).toHaveAttribute("aria-pressed", "true");
    await wholeB.click();
    await expect(wholeB).toHaveAttribute("aria-pressed", "true");
    await expect(wholeA).toHaveAttribute("aria-pressed", "false");
    await b1.click();  // An individual chord cancels the remaining three-chord preview.
    await expect(b1).toHaveAttribute("aria-pressed", "true");
    await expect(wholeB).toHaveAttribute("aria-pressed", "false");
    const stop = dialog.getByRole("button", { name: "再生を止める", exact: true });
    const ok = dialog.getByRole("button", { name: "OK", exact: true });
    await expect(stop).toBeInViewport({ ratio: 1 });
    await expect(ok).toBeInViewport({ ratio: 1 });
    const stopped = await stop.boundingBox();
    await stop.click();
    await idle();
    await expect(dialog).toBeVisible();
    expect(await stop.boundingBox()).toEqual(stopped);
    await a0.click();
    await expect(a0).toHaveAttribute("aria-pressed", "true");
    await ok.click();
    await expect(dialog).toBeHidden();
    await expect(current).toBeFocused();

    await trigger.click();
    await idle();
    await wholeA.click();
    await expect(wholeA).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
    await trigger.click();
    await idle();
    // At 120 BPM the gap between demo chords is 1000 ms; no previous demo may return after close.
    await page.waitForTimeout(1150);
    await idle();
    await page.keyboard.press("Escape");
    await expect(current).toHaveAttribute("data-testid", "harmony-lab-card-0");
    expect(await state()).toBe(record);
    expect(await stage.getByTestId("harmony-lab-strip").boundingBox()).toEqual(cards);
    expect(await stage.getByTestId("harmony-lab-keyboard").boundingBox()).toEqual(keyboard);
  });
}
