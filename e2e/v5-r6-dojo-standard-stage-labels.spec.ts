import { expect, test } from "@playwright/test";
import { openDojo } from "./helpers/p12";

for (const { skin, width, height, labels } of [
  { skin: "moss", width: 1440, height: 900, labels: true },
  { skin: "moss", width: 768, height: 640, labels: true },
  { skin: "paper", width: 768, height: 640, labels: true },
  { skin: "moss", width: 640, height: 800, labels: false },
]) {
  test(`R6 disconnected standard stage labels and manual controls: ${skin} ${width}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript(value => localStorage.setItem("loop-vault:app-skin:v1", value), skin);
    await openDojo(page, "no-midi&p104=none");
    await page.getByRole("button", { name: "定番の進行", exact: true }).click();
    await page.getByRole("button", { name: "ii–V–I を練習する", exact: true }).click();
    const practice = page.locator('[data-dojo-screen="practice"][data-practice-frame="a"]');
    const head = practice.locator(".dojo-practice-head");
    const see = head.getByTestId("dojo-stage-1"), recall = head.getByTestId("dojo-stage-2");
    const tempo = head.locator(".dojo-stage > span[data-off=true]");
    const title = head.locator(".dojo-endless-name > b");
    const keyboard = practice.locator(".dojo-keyboard svg");
    const done = practice.getByRole("button", { name: "弾けた（Y）", exact: true });
    const notYet = practice.getByRole("button", { name: "まだ（N）", exact: true });
    await expect(practice).toHaveAttribute("data-midi-kind", "no-device");
    await expect(practice).toHaveAttribute("data-dojo-midi-mode", "self");
    await expect(title).toHaveText("ii–V–I");
    await expect(practice.locator(".dojo-endless-chord")).toHaveText(["Dm7", "G7", "Cmaj7"]);
    await expect(see).toHaveAttribute("data-active", "true");
    await expect(tempo).toHaveCount(1);
    await expect(tempo).toHaveText("③ テンポで弾く");
    await expect(head.getByRole("button", { name: /テンポで弾く|^③/ })).toHaveCount(0);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: info.outputPath("standard-stage.png"), animations: "disabled" });
    const measured = await head.evaluate(el => {
      const box = el.getBoundingClientRect();
      const fits = (b: DOMRect) => b.width > 0 && b.height > 0 && b.left >= box.left && b.right <= box.right && b.top >= box.top && b.bottom <= box.bottom;
      const canvas = document.createElement("canvas");
      canvas.width = 1;
      canvas.height = 1;
      const paint = canvas.getContext("2d", { willReadFrequently: true })!;
      const pixel = () => Array.from(paint.getImageData(0, 0, 1, 1).data).slice(0, 3);
      const swatch = (color: string, opacity = 1) => {
        paint.globalAlpha = opacity;
        paint.fillStyle = color;
        paint.fillRect(0, 0, 1, 1);
      };
      const luma = (color: number[]) => color.map(x => x / 255).map(x => x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4)
        .reduce((sum, x, i) => sum + x * [.2126, .7152, .0722][i], 0);
      const rail = el.querySelector(".dojo-stage")!;
      const glyphs = Array.from(rail.querySelectorAll(".dojo-stage-name"), label => {
        const range = document.createRange();
        range.selectNodeContents(label);
        const ink = range.getBoundingClientRect();
        const segment = label.parentElement!;
        const parent = segment.getBoundingClientRect();
        const contains = fits(ink) && ink.left >= parent.left && ink.right <= parent.right;
        const style = getComputedStyle(segment);
        const opacity = Number(style.opacity);
        const color = getComputedStyle(label).color;
        // Composite the browser's actual CSS colors, including transparent
        // panels and color(srgb ...), before computing contrast.
        const layers: HTMLElement[] = [];
        for (let node: HTMLElement | null = segment; node; node = node.parentElement) layers.unshift(node);
        swatch("white");
        for (const layer of layers) {
          const layerStyle = getComputedStyle(layer);
          swatch(layerStyle.backgroundColor, Number(layerStyle.opacity));
        }
        const backgroundLuma = luma(pixel());
        swatch(color, opacity);
        const inkLuma = luma(pixel());
        const contrast = (Math.max(inkLuma, backgroundLuma) + .05) / (Math.min(inkLuma, backgroundLuma) + .05);
        return { label: label.textContent?.trim(), box: ink.toJSON(), contains, opacity, color, contrast };
      });
      const sides = Array.from(el.children, child => child.getBoundingClientRect());
      return { glyphs, rowFits: sides.every(b => b.left >= box.left && b.right <= box.right),
        nonoverlap: sides.every((b, i) => i === 0 || b.left >= sides[i-1].right - .5) };
    });
    expect(measured.glyphs.map(g => g.label)).toEqual(["見て弾く", "覚えて弾く", "テンポで弾く"]);
    expect(measured.glyphs.map(g => g.contains), JSON.stringify(measured)).toEqual([true, labels, labels]);
    expect(+measured.glyphs[2].opacity).toBeGreaterThan(0);
    expect(+measured.glyphs[2].opacity).toBeLessThan(+measured.glyphs[0].opacity);
    if (width === 768) {
      const tempoContrast = measured.glyphs[2].contrast;
      expect(tempoContrast, JSON.stringify(measured)).toBeGreaterThanOrEqual(2.5);
      expect(tempoContrast).toBeLessThan(measured.glyphs[1].contrast);
    }
    expect(measured.rowFits).toBe(true);
    expect(measured.nonoverlap).toBe(true);
    await expect(title).toBeInViewport({ ratio: 1 });
    await expect(head.getByRole("button", { name: "MIDI 設定", exact: true })).toBeInViewport({ ratio: 1 });
    await expect(recall).toBeInViewport({ ratio: 1 });
    if (width >= 768) {
      for (const target of [keyboard, done, notYet]) await expect(target).toBeInViewport({ ratio: 1 });
    }
    const keys = await keyboard.boundingBox();
    if (width === 768) expect(keys?.height).toBe(128);
    await recall.press("Enter");
    await expect(practice).toHaveAttribute("data-dojo-cursor", /:recall:0:0$/);
    await expect(recall).toHaveAttribute("data-active", "true");
    await expect(tempo).toHaveCount(1);
    await expect(practice.locator(".dojo-endless-chord")).toHaveText(["?", "?", "?"]);
    await see.click();
    await expect(practice).toHaveAttribute("data-dojo-cursor", /:see:0:0$/);
    await expect(see).toHaveAttribute("data-active", "true");
    await expect(practice.locator(".dojo-endless-chord")).toHaveText(["Dm7", "G7", "Cmaj7"]);
    await info.attach("stage-geometry", { body: JSON.stringify({ measured, keys }), contentType: "application/json" });
  });
}
