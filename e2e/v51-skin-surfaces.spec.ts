import { expect, test, type Locator } from "@playwright/test";
import { openApp } from "./helpers/app";

const skins = [
  ["mono", "白墨", "rgb(241, 234, 227)"],
  ["rose", "薄紅", "rgb(232, 186, 203)"],
  ["paper", "生成り", "rgb(53, 89, 66)"],
  ["moss", "若葉", "rgb(183, 206, 172)"],
] as const;

async function background(el: Locator) {
  return el.evaluate(node => getComputedStyle(node).backgroundColor);
}

for (const width of [1440, 768]) {
  test(`Deck and both import modes follow live skin changes at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 768 ? 640 : 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openApp(page, "?p104=vault");
    const settings = page.locator('[data-nav="settings"]');
    await expect(settings).toHaveAccessibleName("設定");
    await expect(settings.locator('svg circle[r="3"]')).toHaveCount(1);
    const panels = new Set<string>();
    const selections = new Set<string>();
    for (const [name, label, accent] of skins) {
      await settings.click();
      await page.getByText(label, { exact: true }).click();
      await expect(page.locator("html")).toHaveAttribute("data-app-skin", name);
      await page.locator('[data-nav="vault"]').click();
      const rows = page.locator(".lv-vault-row");
      // Clicking an already-selected progression opens its editor.
      if (await rows.last().getAttribute("data-selected") !== "true") {
        await rows.last().click({ position: { x: 85, y: 24 } });
      }
      await page.mouse.move(1, 1);
      const row = rows.first();
      const selected = page.locator('.lv-vault-row[data-selected="true"]');
      await expect.poll(() => selected.evaluate(el => getComputedStyle(el).boxShadow)).toContain(accent);
      // v5.1: the list's rows and folder headers lie on the page (transparent); the skin's panel surface the rows
      // used to carry is now read from the chosen progression's chord cards (still the capture zone's colour).
      const color = await background(page.getByTestId("vault-preview").locator(".lv-progression-chord").first());
      panels.add(color);
      selections.add(await background(selected));
      expect(color).not.toBe("rgb(16, 25, 41)");
      expect(await background(row)).toBe("rgba(0, 0, 0, 0)");
      if (name !== "paper") {
        await expect(page.locator(".lv-folder-row").first()).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      }
      await page.locator('[data-nav="capture"]').click();
      const mode = page.getByTestId("capture-input-mode");
      await mode.getByRole("button", { name: "MIDI", exact: true }).click();
      await expect(page.locator(".lv-capture-hero")).toHaveCSS("background-image", "none");
      if (name !== "paper") await expect(page.locator(".lv-capture-zone")).toHaveCSS("background-color", color);
      await mode.getByRole("button", { name: "テキスト" }).click();
      await expect(page.locator(".lv-text-empty-face svg")).toHaveCSS("stroke", accent);
    }
    expect(panels.size).toBe(4);
    expect(selections.size).toBe(4);
  });
}
