import { expect, test, type Page } from "@playwright/test";
import { openDojo } from "./helpers/p12";

async function enterRecall(page: Page, skin: "paper" | "moss") {
  await page.addInitScript(skin => localStorage.setItem("loop-vault:app-skin:v1", skin), skin);
  await openDojo(page, "no-midi");
  await page.getByTestId("home-harmony-lab").getByRole("button", { name: "和声ラボ", exact: true }).click();
  await page.getByTestId("harmony-lab-unit-triad-foundation").click();
  const view = page.getByTestId("harmony-lab-view");
  await expect(view).toHaveAttribute("data-mode", "guided");
  const first = view.getByTestId("harmony-lab-card-0");
  await expect(first).toBeEnabled();
  await expect(first.locator(".dojo-original-notes")).not.toHaveCount(0);
  await view.getByTestId("harmony-lab-stage-2").click();
  await expect(view).toHaveAttribute("data-mode", "recall");
  return view;
}

for (const viewport of [{ width: 1440, height: 900 }, { width: 768, height: 640 }]) {
  test("Paper Recall teaching cues retain contrast without revealing answers at " + viewport.width, async ({ page }) => {
    await page.setViewportSize(viewport);
    const view = await enterRecall(page, "paper");
    const cards = view.locator(".hl-card[data-hidden]");
    await expect(cards).toHaveCount(3);
    await expect(view.getByTestId("harmony-lab-play-model")).toBeDisabled();

    for (const card of await cards.all()) {
      await expect(card).toBeDisabled();
      await expect(card).toHaveCSS("border-top-style", "dashed");
      await expect(card).toHaveAccessibleName(/^[123]番目の和音（[ⅠIV]+）/);
      await expect(card.locator(".dojo-endless-chord")).toHaveText("?");
      await expect(card.locator(".dojo-original-notes, .keys-mini-roll")).toHaveCount(0);
    }
    await expect(view.getByTestId("harmony-lab-staff").locator("[data-score-midi]")).toHaveCount(0);
    await expect(view.getByTestId("harmony-lab-keyboard").locator("[data-finger-label], [data-studio-guide], [data-answer-marker]")).toHaveCount(0);

    // Composite actual computed foreground/background and ancestor opacity,
    // not declared tokens alone. Canvas normalizes Chromium's color(srgb ...)
    // serialization for color-mix just like rgb() and hex colors.
    const contrast = await cards.evaluateAll(buttons => {
      type Rgba = [number, number, number, number];
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 1;
      const sample = canvas.getContext("2d", { willReadFrequently: true })!;
      function read(color: string): Rgba {
        sample.clearRect(0, 0, 1, 1);
        sample.fillStyle = "transparent";
        sample.fillStyle = color;
        sample.fillRect(0, 0, 1, 1);
        const [r, g, b, alpha] = sample.getImageData(0, 0, 1, 1).data;
        return [r!, g!, b!, alpha! / 255];
      }
      function over(a: Rgba, b: Rgba): Rgba {
        const alpha = a[3] + b[3] * (1 - a[3]);
        if (alpha === 0) return [0, 0, 0, 0];
        return [0, 1, 2].map(i => (a[i]! * a[3] + b[i]! * b[3] * (1 - a[3])) / alpha)
          .concat(alpha) as Rgba;
      }
      function actual(element: Element, isInk: boolean): Rgba {
        let color = isInk ? read(getComputedStyle(element).color) : read("transparent");
        for (let node: Element | null = element; node; node = node.parentElement) {
          const style = getComputedStyle(node);
          color = over(color, read(style.backgroundColor));
          color[3] *= Number(style.opacity);
        }
        return over(color, [255, 255, 255, 1]);
      }
      function lum(rgb: Rgba): number {
        const channels = rgb.slice(0, 3).map(value => value / 255).map(value =>
          value <= .04045 ? value / 12.92 : Math.pow((value + .055) / 1.055, 2.4));
        return channels[0]! * .2126 + channels[1]! * .7152 + channels[2]! * .0722;
      }
      return buttons.flatMap(card =>
        Array.from(card.querySelectorAll(".dojo-endless-degree, .dojo-card-fn, .dojo-endless-chord")).map(label => {
          const foreground = actual(label, true);
          const background = actual(label, false);
          const values = [lum(foreground), lum(background)];
          return { label: label.textContent, foreground, background,
            ratio: (Math.max(...values) + .05) / (Math.min(...values) + .05) };
        }),
      );
    });
    expect(contrast).toHaveLength(9);
    for (const cue of contrast) expect(cue.ratio, JSON.stringify(cue)).toBeGreaterThanOrEqual(4.5);
  });
}

test("the usual disabled appearance stays in Moss Recall", async ({ page }) => {
  const view = await enterRecall(page, "moss");
  const first = view.getByTestId("harmony-lab-card-0");
  await expect(first).toBeDisabled();
  await expect(first).toHaveCSS("opacity", "0.45");
});
