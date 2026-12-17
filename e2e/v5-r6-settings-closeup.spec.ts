import { expect, test, type Page } from "@playwright/test";
import { createSavedProgression, openApp } from "./helpers/app";

async function openMidiPanel(page: Page) {
  await openApp(page, "?p12=midi");
  await page.evaluate(async () => {
    await (window as Window & { __p12Midi: { connect: () => Promise<void> } }).__p12Midi.connect();
  });
  const chip = page.getByRole("button", { name: /^MIDI 入力：/ });
  await chip.click();
  const panel = page.getByTestId("midi-panel");
  await expect(panel).toBeVisible();
  return { chip, panel };
}

test("the MIDI connection panel stays open for its portalled device list and its own settings", async ({ page }) => {
  const { chip, panel } = await openMidiPanel(page);
  const device = panel.getByRole("combobox", { name: "使う機器" });
  await device.click();
  const list = page.locator("#lv-select-menu");
  await expect(list).toBeVisible();
  await list.getByRole("option", { name: "合成入力2", exact: true }).click();
  await expect(panel).toBeVisible();
  await expect(device).toHaveValue("p12-second");
  await expect(device).toBeFocused();

  await device.press("F4");
  await expect(list).toBeVisible();
  await expect(list).toHaveAccessibleName("使う機器");
  await page.keyboard.press("Escape");
  await expect(list).toBeHidden();
  await expect(panel).toBeVisible();
  await expect(device).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(chip).toBeFocused();

  await chip.click();
  await panel.getByRole("button", { name: "詳しい設定を開く" }).click();
  await expect(panel.getByTestId("midi-input-keys").locator("[data-midi]")).toHaveCount(88);
  await expect(panel.getByRole("button", { name: "戻る" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(panel.getByRole("button", { name: "詳しい設定を開く" })).toBeFocused();
  await panel.getByRole("button", { name: "詳しい設定を開く" }).click();
  await panel.getByRole("button", { name: "すべてのMIDI設定を開く" }).click();
  const dialog = page.getByRole("dialog", { name: "Live MIDI の設定" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "閉じる", exact: true })).toBeFocused();
  await expect(dialog.getByTestId("settings-midi-keys").locator("[data-midi]")).toHaveCount(88);
  await expect(dialog.locator("#settings-record-channel")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(chip).toBeFocused();
});

test("the connected Paper MIDI popover stays inside the viewport and keeps device actions reachable during resize", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 640 });
  await page.addInitScript(() => localStorage.setItem("loop-vault:app-skin:v1", "paper"));
  const { chip, panel } = await openMidiPanel(page);
  const device = panel.getByRole("combobox", { name: "使う機器" });
  const details = panel.getByRole("button", { name: "詳しい設定を開く" });
  for (const [width, height] of [[768, 640], [1440, 900], [768, 640]] as const) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => panel.evaluate((element) => {
      const box = element.getBoundingClientRect();
      return box.left >= 7.5 && box.right <= innerWidth - 7.5 && box.top >= 0 && box.bottom <= innerHeight;
    }), `${width}×${height}`).toBe(true);
    await device.hover();
    await details.hover();
  }
  await device.click();
  const options = page.locator("#lv-select-menu");
  await options.getByRole("option", { name: "合成入力2", exact: true }).click();
  await expect(device).toHaveValue("p12-second");
  await expect(panel).toBeVisible();
  await device.press("F4");
  await expect(options).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(options).toBeHidden();
  await expect(device).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(chip).toBeFocused();
});

test("the real Live MIDI panel takes the large layout at 720 by 420 and not below either edge", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("loop-vault:app-skin:v1", "paper"));
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp(page, "?p12=midi");
  await page.evaluate(async () => {
    await (window as Window & { __p12Midi: { connect: () => Promise<void> } }).__p12Midi.connect();
  });
  await page.locator('[data-nav="live-midi"]').click();
  const panel = page.getByTestId("live-midi-web-preview");
  const keys = panel.getByTestId("live-midi-mini-keys");
  await expect(panel).toBeVisible();
  await page.evaluate(() => {
    (window as Window & { __p12Midi: { emit: (notes: number[], on: boolean, spread: number) => void } }).__p12Midi.emit([60, 64, 67], true, 0);
  });
  const chord = panel.getByTestId("live-midi-mini-card").first().locator("b");
  await expect(chord).toBeVisible();
  const ink = await panel.evaluate((element) => getComputedStyle(element.querySelector(".lv-live-mini")!).color);
  await expect(chord).toHaveCSS("color", ink);
  for (const [width, height, large] of [[320, 200, false], [719, 420, false], [720, 419, false], [720, 420, true]] as const) {
    await panel.evaluate((element, [w, h]) => {
      element.style.width = `${w}px`;
      element.style.height = `${h}px`;
    }, [width, height] as const);
    const bounds = (await panel.boundingBox())!;
    const keyboard = (await keys.boundingBox())!;
    expect(keyboard.height >= 72, `${width}×${height}`).toBe(large);
    expect(keyboard.x).toBeGreaterThanOrEqual(bounds.x);
    expect(keyboard.y + keyboard.height).toBeLessThanOrEqual(bounds.y + bounds.height);
    await expect(keys.locator("[data-midi]")).toHaveCount(88);
  }
});

test("Paper confirmation uses the current surface text and danger roles with cancel focused at 768 × 640", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 640 });
  await page.addInitScript(() => localStorage.setItem("loop-vault:app-skin:v1", "paper"));
  await openApp(page);
  await createSavedProgression(page, "共有表示テスト");
  await page.locator('[data-nav="vault"]').click();
  await page.locator(".lv-vault-row").first().click({ button: "right" });
  await page.getByText("進行を削除", { exact: true }).last().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: /戻る|取り消す/ })).toBeFocused();
  const colors = await dialog.evaluate((element) => {
    const css = getComputedStyle(element);
    const cancel = element.querySelector(".lv-dlg-back")!;
    const deleteButton = element.querySelector(".lv-dlg-danger-solid")!;
    const parse = (color: string) => {
      const probe = document.createElement("span");
      probe.style.color = color; element.append(probe);
      const result = getComputedStyle(probe).color; probe.remove(); return result;
    };
    return {
      cancel: getComputedStyle(cancel).color, expectedCancel: parse(css.getPropertyValue("--lv-text")),
      danger: getComputedStyle(deleteButton).backgroundColor, expectedDanger: parse(css.getPropertyValue("--lv-danger")),
      dangerText: getComputedStyle(deleteButton).color, expectedDangerText: parse(css.getPropertyValue("--lv-text-on-accent")),
    };
  });
  expect(colors.cancel).toBe(colors.expectedCancel);
  expect(colors.danger).toBe(colors.expectedDanger);
  expect(colors.dangerText).toBe(colors.expectedDangerText);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId("vault-preview-delete")).toBeVisible();
});

for (const [width, height] of [[1440, 900], [768, 640]] as const) {
  test(`Paper Settings keeps all four sections readable at ${width} × ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.addInitScript(() => localStorage.setItem("loop-vault:app-skin:v1", "paper"));
    await openApp(page, "?p12=midi");
    await page.evaluate(async () => {
      await (window as Window & { __p12Midi: { connect: () => Promise<void> } }).__p12Midi.connect();
    });
    await page.locator('[data-nav="settings"]').click();
    const settings = page.getByTestId("settings-view");
    const index = settings.getByRole("navigation", { name: "設定の欄" });
    await expect(index.getByRole("button")).toHaveCount(4);
    const selectSection = async (name: string) => {
      const item = index.getByRole("button", { name, exact: true });
      await item.click();
      await expect(item).toHaveAttribute("aria-current", "true");
    };
    await selectSection("表示");
    for (const timing of ["即時", "次回起動"]) await expect(settings.getByText(timing, { exact: true }).first()).toBeVisible();
    await selectSection("MIDI 入力");
    const keys = settings.getByTestId("settings-midi-keys");
    await expect(keys.locator("[data-midi]")).toHaveCount(88);
    expect((await keys.boundingBox())?.height).toBeGreaterThanOrEqual(37);
    await expect(keys.locator('[data-midi="60"]')).toHaveCSS("background-color", "rgb(242, 243, 237)");
    await expect(keys.locator('[data-midi="61"]')).toHaveCSS("background-color", "rgb(23, 29, 25)");
    await settings.locator("#settings-live-midi-device").hover();
    await settings.locator("#settings-record-channel").hover();
    await selectSection("データ");
    const data = settings.locator("#settings-data");
    await expect(data.locator(".lv-settings-io-card")).toHaveCount(2);
    await data.getByRole("button", { name: /JSON\s*を書き出す/ }).hover();
    await data.getByRole("button", { name: /JSON\s*を読み込む/ }).hover();
    await selectSection("このアプリについて");
    const about = settings.locator("#settings-about");
    await expect(about.getByTestId("loop-vault-format-info").getByRole("heading")).toHaveCount(2);
    await expect(about.getByTestId("loop-vault-build-info")).toBeVisible();
    await expect(about.getByTestId("piano-sample-attribution")).toContainText("CC BY 3.0");
    expect((await about.locator(".lv-settings-about-logo").boundingBox())?.width).toBeGreaterThanOrEqual(62);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}
