import { expect, test } from "@playwright/test";
import { openApp } from "./helpers/app";

const charts = [
  ["循環進行", 83, "| Bbmaj7 | Gm7 | Cm7 | F7 |"],
  ["雨のボサ", 24, "| Gm9 | C13 | Fmaj9 | D7 |"],
  ["夜の散歩", 8, "| Cmaj7 | Am7 | Dm7 | G7 |"],
] as const;
const fence = String.fromCharCode(96).repeat(3);
const batch = ["# 合成コード譜", ...charts.flatMap(([name, likes, chords], index) => [
  `## No.${101 + index} ${name}`, `- 閲覧数: 20 / いいね数: ${likes}`, fence, chords, fence,
])].join("\n");

const viewports = [{ width: 768, height: 640 }, { width: 1440, height: 900 }];
const cases = (["moss", "paper"] as const).flatMap(skin => viewports.map(viewport => ({ skin, viewport })));
for (const { skin, viewport } of cases) {
  test(`${skin} batch save count has no prefix and saves the selected chart at ${viewport.width}x${viewport.height}`, async ({ page }, info) => {
    await page.setViewportSize(viewport);
    await page.addInitScript(skin => localStorage.setItem("loop-vault:app-skin:v1", skin), skin);
    await openApp(page);
    await expect(page.locator("html")).toHaveAttribute("data-app-skin", skin);
    await page.locator('[data-nav="capture"]').click();
    await page.getByTestId("capture-input-mode").getByRole("button", { name: "テキスト", exact: true }).click();
    const source = page.getByTestId("text-progression-input");
    await source.fill(batch);
    const rows = page.locator("[data-batch-row]");
    await expect(rows).toHaveCount(3);
    const save = page.getByTestId("text-batch-save");
    await expect(save).toBeEnabled();
    await expect(save).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: info.outputPath("batch-all-three.png"), animations: "disabled" });
    await expect(save).toHaveText("3 件を Deck に保存");
    await page.getByTestId("text-batch-likes").selectOption("custom");
    await page.getByTestId("text-batch-likes-custom").fill("30");
    const count = page.getByTestId("text-batch-filter-count");
    await expect(count).toHaveText("3 件中 1 件を保存します");
    await expect(count).toBeInViewport({ ratio: 1 });
    await expect(save).toHaveText("1 件を Deck に保存");
    await expect(rows.locator('[data-testid="text-batch-name"]')).toHaveText(charts.map(([name]) => name));
    await expect(rows.nth(0)).not.toHaveAttribute("data-save-excluded", /.*/);
    await expect(rows.locator('[data-testid="text-batch-excluded"]')).toHaveText(["保存対象外", "保存対象外"]);
    await expect(source).toHaveValue(batch);

    const ink = await count.evaluate(element => {
      const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
      const pixels = (cssColor: string) => {
        context.clearRect(0, 0, 1, 1);
        context.fillStyle = cssColor;
        context.fillRect(0, 0, 1, 1);
        return Array.from(context.getImageData(0, 0, 1, 1).data);
      };
      const weighted = (rgb: number[]) => rgb.slice(0, 3)
        .map(channel => (channel / 255 <= 0.04045 ? channel / 255 / 12.92 : ((channel / 255 + 0.055) / 1.055) ** 2.4))
        .reduce((value, channel, index) => value + channel * [0.2126, 0.7152, 0.0722][index], 0);
      const foreground = pixels(getComputedStyle(element).color);
      let parent: Element | null = element;
      let background = [0, 0, 0, 0];
      while (parent) {
        background = pixels(getComputedStyle(parent).backgroundColor);
        if (background[3] === 255) break;
        parent = parent.parentElement;
      }
      const [a, b] = [weighted(foreground), weighted(background)].sort((x, y) => y - x);
      const bar = element.closest(".lv-text-intake-savebar")!.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(element);
      return {
        foreground, background, contrast: (a + 0.05) / (b + 0.05),
        readable: [...range.getClientRects()].every(rect =>
          rect.left >= bar.left - 0.5 && rect.right <= bar.right + 0.5
          && rect.top >= bar.top - 0.5 && rect.bottom <= Math.min(bar.bottom + 0.5, innerHeight)),
      };
    });
    expect(ink.background[3]).toBe(255);
    expect(ink.contrast).toBeGreaterThanOrEqual(4.5);
    expect(ink.readable).toBe(true);
    await info.attach("batch-count-ink", { body: JSON.stringify(ink), contentType: "application/json" });
    await page.screenshot({ path: info.outputPath("batch-one-filtered.png") });

    await save.click();
    await expect(page.getByText("未分類に 1 件を保存しました", { exact: false })).toBeVisible();
    await page.locator('[data-nav="vault"]').click();
    const saved = page.locator(".lv-vault-row");
    await expect(saved.filter({ hasText: charts[0][0] })).toHaveCount(1);
    await expect(saved.filter({ hasText: charts[1][0] })).toHaveCount(0);
    await expect(saved.filter({ hasText: charts[2][0] })).toHaveCount(0);
  });
}
