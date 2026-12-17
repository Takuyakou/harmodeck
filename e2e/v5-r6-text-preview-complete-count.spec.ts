import { expect, test } from "@playwright/test";
import { openTextCapture } from "./helpers/app";

const chart = "| Am9 | D13 | Gmaj9 | Cmaj9 |\n| F#m7b5 | B7#5 | Em9 | E7#5 |";

for (const [width, height] of [[768, 640], [1440, 900]] as const) {
  test(`Paper text preview shows both complete counts with eight chords and the note keyboard (${width}×${height})`, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript(() => localStorage.setItem("loop-vault:app-skin:v1", "paper"));
    const capture = await openTextCapture(page, "?p104=none&p12=no-midi");
    const input = capture.getByTestId("text-progression-input");
    await input.fill(chart);
    const preview = capture.getByTestId("standard-text-preview");
    const cards = preview.getByTestId("text-preview-band");
    const count = preview.getByTestId("text-preview-count");
    const sound = preview.getByTestId("card-preview-sound-toggle");
    const suggestion = preview.getByTestId("text-suggestion-toolbar");
    const save = capture.getByTestId("text-progression-save");
    await expect(cards).toHaveCount(8);
    await expect(count).toHaveText("8 小節 · 8 コード");
    await expect(sound).toBeInViewport({ ratio: 1 });
    await expect(suggestion).toBeInViewport({ ratio: 1 });
    if (await sound.getAttribute("aria-pressed") === "true") await sound.click();
    await expect(sound).toHaveAttribute("aria-pressed", "false");
    await cards.first().click();
    await expect(capture.getByTestId("text-card-dock-slot")).toHaveAttribute("data-open", "true");
    await expect(capture.getByTestId("text-dock-keyboard")).toBeVisible();
    await expect(save).toBeInViewport({ ratio: 1 });
    await expect(save).toBeEnabled();
    await expect(input).toHaveValue(chart);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: info.outputPath("paper-eight-chord-preview.png"), animations: "disabled" });
    const infoForCount = await count.evaluate((node) => {
      const countRect = node.getBoundingClientRect();
      const head = node.closest(".lv-text-unified-head")!;
      const headRect = head.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(node);
      const rects = [...range.getClientRects()];
      const controls = [...head.querySelectorAll("button")].map((button) => {
        const rect = button.getBoundingClientRect();
        return {
          label: button.getAttribute("aria-label") ?? button.textContent?.trim(),
          fits: rect.left >= headRect.left && rect.right <= headRect.right
            && rect.top >= headRect.top && rect.bottom <= headRect.bottom,
          hit: button.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)),
        };
      });
      return { width: countRect.width, inkWidth: range.getBoundingClientRect().width, headHeight: headRect.height, controls,
        inkFits: rects.length > 0 && rects.every((rect) => rect.left >= countRect.left - .5 && rect.right <= countRect.right + .5),
        mainScroll: document.querySelector("#main-content")?.scrollTop };
    });
    await info.attach("count-geometry", { body: JSON.stringify(infoForCount), contentType: "application/json" });
    expect(infoForCount.headHeight).toBe(38);
    expect(infoForCount.mainScroll).toBe(0);
    expect(infoForCount.inkFits, JSON.stringify(infoForCount)).toBe(true);
    expect(infoForCount.controls).toHaveLength(2);
    expect(infoForCount.controls.every(({ fits, hit }) => fits && hit)).toBe(true);
  });
}
