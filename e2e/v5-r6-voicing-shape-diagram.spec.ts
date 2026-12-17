import { expect, test, type Locator } from "@playwright/test";

async function diagramAppearance(diagram: Locator) {
  return diagram.evaluate(node => {
    const style = getComputedStyle(node);
    const matrix = new DOMMatrixReadOnly(style.transform === "none" ? undefined : style.transform);
    const rect = node.getBoundingClientRect();
    return { opacity: Number(style.opacity), scale: matrix.a, shiftX: matrix.e, fontSize: Number.parseFloat(style.fontSize), left: rect.left, right: rect.right };
  });
}

for (const { skin, width, height, reducedMotion } of [
  { skin: "moss", width: 1440, height: 900, reducedMotion: "no-preference" },
  { skin: "moss", width: 768, height: 640, reducedMotion: "no-preference" },
  { skin: "paper", width: 768, height: 640, reducedMotion: "reduce" },
] as const) {
  test(`R6 Voicing shape diagrams respond without moving the picker: ${skin} ${width}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion });
    await page.addInitScript(s => localStorage.setItem("loop-vault:app-skin:v1", s), skin);
    await page.goto("/?p104=none&p528Direct=1&p12=no-midi");
    await page.locator('[data-nav="capture"]').click();
    await page.getByTestId("capture-input-mode").getByRole("button", { name: "テキスト", exact: true }).click();
    const capture = page.getByTestId("text-progression-capture");
    await capture.getByTestId("text-progression-name").fill("循環進行");
    await capture.getByTestId("text-progression-input").fill("Key: Bb major\nBPM: 120\n| Bbmaj7{Bb2 A3 D4 F4} | Gm7{G3 Bb3 D4 F4} | Cm7{C3 Bb3 Eb4 G4} | F7{F3 A3 Eb4 G4} |");
    await capture.getByTestId("text-progression-save").click();
    await expect(page.getByTestId("vault-preview")).toContainText("循環進行");
    await page.locator('[data-nav="voicing-loop"]').click();
    await page.getByTestId("voicing-loop-preview-practice").click();
    const studio = page.getByTestId("voicing-loop-workspace");
    await studio.getByRole("radio", { name: "自動生成", exact: true }).click();
    const trigger = studio.getByTestId("voicing-loop-shape-button");
    const menu = studio.getByTestId("voicing-loop-shape-menu");
    const rootless = menu.locator('[data-shape="rootless"]');
    const diagram = rootless.locator('span[aria-hidden="true"]').last();
    const keys = studio.getByTestId("voicing-loop-detail").locator('[data-keyboard-layout="wide-88"] svg').first();
    const stage = studio.getByTestId("voicing-loop-current-panel");
    await trigger.click();
    await expect(menu).toHaveAttribute("data-presence", "shown");
    await expect(menu).toHaveCSS("transform", "none");
    await expect(menu).toHaveCSS("opacity", "1");
    await page.evaluate(() => document.fonts.ready);
    await page.mouse.move(2, 2);
    await expect(diagram).toHaveCSS("opacity", "0.69");
    const quiet = await diagramAppearance(diagram);
    const geometry = () => Promise.all([menu.boundingBox(), rootless.boundingBox(), keys.boundingBox(), stage.boundingBox()]);
    const before = await geometry();
    expect(before.every(Boolean)).toBe(true);

    await rootless.hover();
    const wanted = reducedMotion === "reduce" ? { opacity: 1, scale: 1, shiftX: 0 } : { opacity: 1, scale: 1.03, shiftX: expect.any(Number) };
    await expect.poll(() => diagramAppearance(diagram)).toMatchObject(wanted);
    const hover = await diagramAppearance(diagram);
    expect(hover.shiftX).toBeCloseTo(reducedMotion === "reduce" ? 0 : 0.3 * hover.fontSize, 2);
    expect(hover.right).toBeLessThanOrEqual(before[1]!.x + before[1]!.width);
    expect(await geometry()).toEqual(before);
    await page.screenshot({ path: info.outputPath("shape-hover.png"), animations: "disabled" });

    await page.mouse.move(2, 2);
    const close = menu.getByRole("button", { name: "形の選択を閉じる", exact: true });
    await close.focus();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await expect(rootless).toBeFocused();
    await expect.poll(() => diagramAppearance(diagram)).toMatchObject(wanted);
    const focus = await diagramAppearance(diagram);
    expect(focus.shiftX).toBeCloseTo(hover.shiftX, 2);
    expect(await geometry()).toEqual(before);
    const smooth = menu.getByTestId("voicing-loop-shape-smooth");
    await smooth.getByText("なめらかにつなぐ", { exact: true }).hover();
    await expect(menu.locator('[data-tip^="最後から先頭まで"]')).toHaveCount(0);
    await expect(smooth).toContainText("進行全体で、上の音と内側の音がなるべく動かない押さえ方を選びます");
    await expect(menu.getByTestId("voicing-loop-shape-tension")).toBeVisible();
    await expect(menu.getByTestId("voicing-loop-shape-spread")).toBeVisible();
    await expect(trigger.locator('[data-tip="自動生成で作る形"]')).toHaveCount(1);

    // Existing selection/close behavior still works; choosing Rootless does not
    // change how its A/B controls are reached, used, or dismissed.
    await menu.locator('[data-shape="rootless"]').press("Enter");
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(trigger).toBeFocused();
    await expect(trigger).toContainText("ルートレス");
    await trigger.press("Enter");
    await expect(menu.getByRole("group", { name: "ルートレスの並び", exact: true })).toBeVisible();
    const order = menu.getByRole("button", { name: "B", exact: true });
    await order.press("Enter");
    await expect(order).toHaveAttribute("aria-pressed", "true");
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Escape");
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(trigger).toBeFocused();
    await trigger.click();
    await expect(order).toHaveAttribute("aria-pressed", "true");
    await close.click();
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(trigger).toBeFocused();
    await info.attach("shape-emphasis", { body: JSON.stringify({ quiet, hover, focus, before }), contentType: "application/json" });
  });
}
