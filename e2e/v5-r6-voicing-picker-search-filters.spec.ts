import { expect, test } from "@playwright/test";
import { startPracticeNamed } from "./helpers/voicingLoopPicker";

const STAR = "サンプル：王道進行";
const RECENT = "サンプル：丸サ進行";
const OTHER = "サンプル：循環進行";

for (const [width, height] of [[1440, 900], [768, 640]] as const) {
  test(`R6 picker intersects search and tabs without moving a starred Recent row (${width}×${height})`, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript(() => {
      localStorage.setItem("loop-vault:app-skin:v1", "paper");
      const copies: string[] = [];
      Reflect.set(window, "__r6PickerCopies", copies);
      Object.defineProperty(navigator, "clipboard", { value: {
        writeText: async (value: string) => { copies.push(value); },
      } });
    });
    await page.goto("/?p104=none&p528Direct=1&p12=no-midi");
    await page.evaluate(() => document.fonts.ready);
    const openPicker = () => page.locator('[data-nav="voicing-loop"]').click();
    await openPicker();
    const picker = page.getByTestId("voicing-loop-workspace");
    await picker.getByTestId("voicing-loop-use-samples").click();
    await expect(picker.getByTestId("voicing-loop-progression-row")).toHaveCount(3);
    // Exercise the real practice and Deck persistence paths with supplied sample material.
    for (const title of [RECENT, STAR]) {
      await startPracticeNamed(page, title);
      await openPicker();
      await expect(picker.getByTestId("voicing-loop-picker-tools")).toBeVisible();
    }
    const all = picker.getByTestId("voicing-loop-filter-all");
    const favorites = picker.getByTestId("voicing-loop-filter-favorites");
    const recent = picker.getByTestId("voicing-loop-filter-recent");
    const search = picker.locator('input[type="search"]');
    const rows = picker.getByTestId("voicing-loop-progression-row");
    const titles = rows.getByTestId("voicing-loop-progression-choice").locator("p:first-child > span");
    const star = (title: string) => rows.filter({ hasText: title }).getByTestId("voicing-loop-favorite");
    const previewTitle = picker.getByTestId("voicing-loop-preview-title");
    const reset = picker.getByTestId("voicing-loop-filter-reset");
    const clearSearch = async () => {
      await search.press("ControlOrMeta+a");
      await search.press("Backspace");
      await expect(search).toHaveValue("");
    };
    const measure = async (label: string) => {
      const tested = await picker.evaluate((element) => {
        const controls = [...element.querySelectorAll<HTMLElement>('[data-testid="voicing-loop-picker-tools"] :is(button,input)')];
        return controls.map((control) => {
          const { x, y, width, height } = control.getBoundingClientRect();
          return {
            label: control.getAttribute("data-testid") ?? control.id,
            inViewport: x >= 0 && y >= 0 && x + width <= innerWidth && y + height <= innerHeight,
            hit: control.contains(document.elementFromPoint(x + width / 2, y + height / 2)),
          };
        });
      });
      expect(tested.every(({ hit, inViewport }) => hit && inViewport), label).toBe(true);
      await page.screenshot({ path: info.outputPath(`${label}.png`), animations: "disabled" });
      return tested;
    };

    await star(STAR).click();
    await expect(star(STAR)).toHaveAttribute("aria-pressed", "true");
    const allTitles = await titles.allTextContents();
    expect([...allTitles].sort()).toEqual([STAR, RECENT, OTHER].sort());
    await search.fill("サンプル");
    await expect(titles).toHaveCount(3);
    await favorites.click();
    await expect(search).toHaveValue("サンプル");
    await expect(favorites).toHaveAttribute("aria-checked", "true");
    await expect(titles).toHaveText([STAR]);
    await expect(picker.getByTestId("voicing-loop-section-results")).toBeVisible();
    const favoriteIntersection = await measure("01-favorites-and-search");

    // A match outside Favorites must not leak into the list or leave an actionable preview.
    await search.fill(RECENT);
    await expect(rows).toHaveCount(0);
    await expect(picker.getByText("条件に合う進行はありません。", { exact: true })).toBeVisible();
    await expect(picker.getByTestId("voicing-loop-preview-empty")).toBeVisible();
    await expect(picker.getByTestId("voicing-loop-preview-practice")).toHaveCount(0);

    await recent.click();
    await expect(recent).toHaveAttribute("aria-checked", "true");
    await expect(search).toHaveValue(RECENT);
    await expect(titles).toHaveText([RECENT]);
    await expect(previewTitle).toHaveText(RECENT);
    await clearSearch();
    await expect(recent).toHaveAttribute("aria-checked", "true");
    await expect(titles).toHaveText([STAR, RECENT]);
    await search.fill("サンプル");
    await expect(titles).toHaveText([STAR, RECENT]);
    const recentIntersection = await measure("02-recent-and-search");
    const receiptBytes = () => page.evaluate(() => [
      localStorage.getItem("loop-vault:voicing-loop-recents:v1"),
      localStorage.getItem("loop-vault:voicing-loop-last:v1"),
    ]);
    const historyBefore = await receiptBytes();
    expect(historyBefore.every(Boolean)).toBe(true);
    expect(historyBefore[0]).not.toContain('"at"');
    expect(historyBefore[1]).toContain('"at"');
    const priorPractice = await picker.getByTestId("voicing-loop-preview-last").innerText();
    const barFacts = await rows.filter({ hasText: RECENT }).locator(".lv-vl-row-facts").evaluate((el) => {
      const row = el.getBoundingClientRect();
      return [...el.querySelectorAll("span:not([aria-hidden])")].map((part) => {
        const range = document.createRange(); range.selectNodeContents(part);
        const boxes = [...range.getClientRects()];
        return { label: part.textContent?.trim(), clip: Math.max(0, ...boxes.map((b) => Math.max(b.right - row.right, row.left - b.left))) };
      });
    });
    expect.soft(priorPractice).toBe("最近使った（日付不明）");
    expect(barFacts.find((f) => f.label === "4 小節")).toBeDefined();
    expect.soft(barFacts.every(({ clip }) => clip <= .5), JSON.stringify(barFacts)).toBe(true);
    await expect(picker.getByTestId("voicing-loop-resume")).toBeInViewport({ ratio: 1 });
    const preview = picker.getByTestId("voicing-loop-preview");
    const disclosure = preview.getByText("全 5 コードを見る", { exact: true });
    await expect(disclosure).toBeInViewport({ ratio: 1 });
    const longPreview = await preview.evaluate((element) => {
      const previewBox = element.getBoundingClientRect();
      const within = (rect: DOMRect) => rect.x >= previewBox.x - .5 && rect.right <= previewBox.right + .5
        && rect.y >= previewBox.y - .5 && rect.bottom <= Math.min(previewBox.bottom, innerHeight) + .5;
      const measures = (node: HTMLElement) => {
        const rect = node.getBoundingClientRect();
        const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
        const text = document.createRange();
        text.selectNodeContents(node);
        const boxes = [...text.getClientRects()];
        return { label: node.textContent?.trim(), fontSize: getComputedStyle(node).fontSize, rect: rect.toJSON(),
          fits: within(rect) && boxes.every(within), hit: node.contains(hit) };
      };
      const controls = [...element.querySelectorAll<HTMLElement>(".lv-vl-preview-actions button")].map(measures);
      const cards = [...element.querySelectorAll<HTMLElement>('[data-testid="voicing-loop-preview-chord"]')].map(measures);
      const roll = element.querySelector<HTMLElement>(".lv-home-roll")!;
      return {
        controls, cards, preview: previewBox.toJSON(), scrollTop: element.scrollTop,
        surplusY: element.scrollHeight - element.clientHeight, roll: roll.getBoundingClientRect().toJSON(),
        rollCards: roll.querySelectorAll("[data-roll-chord]").length,
      };
    });
    expect(longPreview.scrollTop, JSON.stringify(longPreview)).toBe(0);
    expect(longPreview.surplusY, JSON.stringify(longPreview)).toBeLessThanOrEqual(1);
    expect(longPreview.controls).toHaveLength(4);
    expect(longPreview.cards).toHaveLength(4);
    expect(longPreview.rollCards).toBe(5);
    expect([...longPreview.controls, ...longPreview.cards].every(({ hit, fits }) => hit && fits),
      JSON.stringify(longPreview)).toBe(true);

    await disclosure.click();
    await expect(preview.getByTestId("voicing-loop-preview-more-chord")).toHaveCount(1);
    await expect(preview.getByTestId("voicing-loop-preview-more-chord")).toHaveText(/F7/u);
    await disclosure.click();
    await expect(preview.locator(".lv-vl-full-chords[open]")).toHaveCount(0);
    await preview.getByRole("button", { name: "コードをコピー", exact: true }).click();
    const clipboard: string[] = await page.evaluate(() => Reflect.get(window, "__r6PickerCopies"));
    expect(clipboard).toHaveLength(1);
    expect(clipboard[0]).toMatch(/F7/u);

    // Keep the same recent entries and selection when starring with an active query.
    await star(RECENT).click();
    await expect(star(RECENT)).toHaveAttribute("aria-pressed", "true");
    await expect(titles).toHaveText([STAR, RECENT]);
    await expect(previewTitle).toHaveText(RECENT);
    await expect(favorites.locator(".lv-vl-filter-count")).toHaveText("2");
    await favorites.click();
    await expect(titles).toHaveCount(2);
    expect((await titles.allTextContents()).sort()).toEqual([STAR, RECENT].sort());
    await search.fill(RECENT);
    await expect(titles).toHaveText([RECENT]);
    await picker.getByTestId("voicing-loop-preview-favorite").press("Space");
    await expect(favorites).toBeFocused();
    await expect(favorites).toHaveAttribute("aria-checked", "true");
    await expect(search).toHaveValue(RECENT);
    await expect(rows).toHaveCount(0);
    await expect(previewTitle).toHaveCount(0);
    await expect(favorites.locator(".lv-vl-filter-count")).toHaveText("1");

    await clearSearch();
    await expect(favorites).toHaveAttribute("aria-checked", "true");
    await expect(titles).toHaveText([STAR]);
    await search.fill(OTHER);
    await expect(rows).toHaveCount(0);
    await all.click();
    await expect(search).toHaveValue(OTHER);
    await expect(titles).toHaveText([OTHER]);
    await expect(previewTitle).toHaveText(OTHER);
    await expect(picker.getByTestId("voicing-loop-preview-last")).toHaveText("まだ");
    await reset.click();
    await expect(all).toHaveAttribute("aria-checked", "true");
    await expect(search).toHaveValue("");
    await expect(search).toBeFocused();
    expect((await titles.allTextContents()).sort()).toEqual([STAR, RECENT, OTHER].sort());
    await expect(picker.getByTestId("voicing-loop-current-panel")).toHaveCount(0);
    const allRestored = await measure("03-all-and-search-cleared");
    await page.locator('[data-nav="home"]').click();
    await expect(picker).toHaveCount(0);
    await openPicker();
    await expect(star(STAR)).toHaveAttribute("aria-pressed", "true");
    await expect(star(RECENT)).toHaveAttribute("aria-pressed", "false");
    await recent.click();
    await expect(titles).toHaveText([STAR, RECENT]);
    await expect(picker.getByTestId("voicing-loop-preview-last")).toHaveText("きょう");
    expect(await receiptBytes()).toEqual(historyBefore);
    await info.attach("picker-intersection-measurements", {
      body: JSON.stringify({ width, height, favoriteIntersection, recentIntersection, allRestored, longPreview, priorPractice, barFacts, historyUnchanged: true }, null, 2),
      contentType: "application/json",
    });
  });
}
