import { expect, test, type Locator, type Page } from "@playwright/test";
import { openApp } from "./helpers/app";

const longTitle = "青い部屋の窓辺で、いつか聴いた午後のレコード";
const shortTitle = "Midnight Turnaround";
const otherTitle = "照合用 となりの行";
const shortChart = "| Dm7 | G7 | Cmaj7 | Am7 |";
const longChart = "| F#m7(b5) | B7 | Em7 | A7 | Dm7 | G7 | Cmaj7 | Cmaj9 | F#m7(b5) | B7 | Em7 | A7 | Dm7 | G7 | Cmaj7 | Cmaj9 |";
const otherChart = "| Cmaj7 | Fmaj7 | Em7 | Am7 |";

async function start(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await page.addInitScript(() => localStorage.setItem("loop-vault:app-skin:v1", "paper"));
  await openApp(page);
  await expect(page.locator("html")).toHaveAttribute("data-app-skin", "paper");
}

async function saveText(page: Page, title: string, chart: string) {
  await page.locator('[data-nav="capture"]').click();
  await page.getByTestId("capture-input-mode").getByRole("button", { name: "テキスト", exact: true }).click();
  const form = page.getByTestId("text-progression-capture");
  await form.getByTestId("text-progression-input").fill(chart);
  await form.getByTestId("text-progression-name").fill(title);
  await form.getByTestId("text-progression-key").click();
  await form.getByTestId("text-progression-key-list").locator('[data-value="C major"]').click();
  await form.getByTestId("text-progression-save").click();
  await expect(page.getByTestId("vault-preview").getByRole("heading", { name: title, exact: true })).toBeVisible();
}

async function openPalette(page: Page) {
  await page.keyboard.press("Control+k");
  const panel = page.getByRole("dialog", { name: "探す", exact: true });
  const input = panel.getByRole("combobox");
  const list = panel.getByRole("listbox");
  const items = list.getByRole("group", { name: "進行", exact: true }).getByRole("option");
  await expect(input).toBeFocused();
  return { panel, input, list, items };
}

function inspectRow(row: Locator) {
  return row.evaluate(element => {
    const [title, chords, detail] = Array.from(element.children) as HTMLElement[];
    const fields = [title, chords, detail].map(node => {
      const bounds = node.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(node);
      const textRects = [...range.getClientRects()].filter(rect => rect.width > 0);
      return {
        text: node.textContent,
        fullyVisible: textRects.length > 0
          && textRects.every(rect => rect.left >= bounds.left - 0.75 && rect.right <= bounds.right + 0.75
            && rect.top >= bounds.top - 0.75 && rect.bottom <= bounds.bottom + 0.75),
        lines: new Set(textRects.map(rect => Math.round(rect.top))).size,
        left: bounds.left,
        right: bounds.right,
      };
    });
    return {
      fields,
      height: element.getBoundingClientRect().height,
      separated: fields[0].right < fields[1].left && fields[1].right < fields[2].left,
    };
  });
}

for (const viewport of [{ width: 768, height: 640 }, { width: 1440, height: 900 }]) {
  test(`Paper degree results keep the full titles, chords and bars at ${viewport.width}x${viewport.height}`, async ({ page }, info) => {
    await start(page, viewport.width, viewport.height);
    await saveText(page, otherTitle, otherChart);
    await saveText(page, longTitle, longChart);
    await saveText(page, shortTitle, shortChart);
    const settings = page.locator('[data-nav="settings"]');
    await settings.click();
    const general = page.locator('.lv-settings-nav [aria-controls="settings-general"]');
    await general.click();
    await settings.focus();
    const { panel, input, items } = await openPalette(page);
    await expect(panel).toHaveCSS("width", "560px");
    await input.fill("2-5-1");
    await expect(items).toHaveCount(2);
    await expect(panel).toBeInViewport({ ratio: 1 });
    await expect(panel).toHaveCSS("width", "700px");
    await expect(items.filter({ hasText: otherTitle })).toHaveCount(0);

    const first = items.filter({ hasText: shortTitle });
    const second = items.filter({ hasText: longTitle });
    await expect(first).toHaveAttribute("aria-selected", "true");
    await expect(second).toBeInViewport({ ratio: 1 });
    await page.evaluate(() => document.fonts.ready);
    const rows = await Promise.all([inspectRow(first), inspectRow(second)]);
    expect(rows.map(row => row.fields.map(field => field.text))).toEqual([
      [shortTitle, "Dm7  G7  Cmaj7  Am7", "4小節"],
      [longTitle, "F♯m7(♭5)  B7  Em7  A7  Dm7  G7 …", "16小節"],
    ]);
    for (const row of rows) {
      expect(row.separated).toBe(true);
      expect(row.height).toBeLessThanOrEqual(40);
      expect(row.fields.every(field => field.fullyVisible)).toBe(true);
    }
    await info.attach("paper-degree-search-measurement", { body: JSON.stringify(rows), contentType: "application/json" });
    await page.screenshot({ path: info.outputPath("paper-degree-search-two-results.png") });

    await input.press("ArrowDown");
    await expect(second).toHaveAttribute("aria-selected", "true");
    await expect(input).toHaveAttribute("aria-activedescendant", (await second.getAttribute("id"))!);
    await input.press("ArrowUp");
    await expect(first).toHaveAttribute("aria-selected", "true");
    await input.press("Escape");
    await expect(panel).toHaveCount(0);
    await expect(settings).toBeFocused();

    await openPalette(page);
    await input.fill("2-5-1");
    await input.press("ArrowDown");
    await input.press("Enter");
    await expect(panel).toHaveCount(0);
    await expect(page.locator("[data-progression-detail-view]")).toContainText(longTitle);
  });
}

test("Paper keeps a long six-result list inside the dialog with arrow scroll", async ({ page }) => {
  await start(page, 768, 640);
  const titles = ["あ", "い", "う", "え", "お", "か", "き"].map(prefix => `容量検査${prefix.repeat(75)}`);
  for (const title of titles) await saveText(page, title, shortChart);
  const { panel, input, list, items } = await openPalette(page);
  await input.fill("容量検査");
  await expect(items).toHaveCount(6);
  await expect(panel).toBeInViewport({ ratio: 1 });
  const last = items.last();
  await input.press("ArrowUp");
  await expect(last).toHaveAttribute("aria-selected", "true");
  await expect(last).toBeInViewport({ ratio: 1 });
  const measured = await inspectRow(last);
  expect(measured.fields[0].lines).toBeGreaterThan(1);
  expect(measured.fields.every(field => field.fullyVisible)).toBe(true);
  const bounds = await list.evaluate(element => ({ height: element.clientHeight, max: window.innerHeight * 0.52, scroll: element.scrollTop }));
  expect(bounds.height).toBeLessThanOrEqual(bounds.max + 1);
  expect(bounds.scroll).toBeGreaterThan(0);
  await input.press("ArrowDown");
  await expect(items.first()).toHaveAttribute("aria-selected", "true");
  await expect(items.first()).toBeInViewport({ ratio: 1 });
  await expect(input).toBeFocused();
});
