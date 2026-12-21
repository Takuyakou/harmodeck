import { expect, test, type Locator } from "@playwright/test";

const description = "カードにはコード名だけを出して、押さえ方を思い出す";

async function tooltipGeometry(tip: Locator) {
  return tip.evaluate(element => {
    const rect = element.getBoundingClientRect();
    const clip = { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
    for (let parent = element.parentElement; parent; parent = parent.parentElement) {
      const style = getComputedStyle(parent);
      const box = parent.getBoundingClientRect();
      const left = box.left + parent.clientLeft, top = box.top + parent.clientTop;
      if (style.overflowX !== "visible") {
        clip.left = Math.max(clip.left, left);
        clip.right = Math.min(clip.right, left + parent.clientWidth);
      }
      if (style.overflowY !== "visible") {
        clip.top = Math.max(clip.top, top);
        clip.bottom = Math.min(clip.bottom, top + parent.clientHeight);
      }
    }
    return {
      rect: rect.toJSON(), clip,
      fits: rect.left >= clip.left - .5 && rect.right <= clip.right + .5
        && rect.top >= clip.top - .5 && rect.bottom <= clip.bottom + .5,
      content: getComputedStyle(element, "::after").content,
      pointerEvents: getComputedStyle(element).pointerEvents,
    };
  });
}

for (const { skin, width, height, reducedMotion } of [
  { skin: "moss", width: 768, height: 640, reducedMotion: "no-preference" },
  { skin: "paper", width: 768, height: 640, reducedMotion: "reduce" },
  { skin: "moss", width: 1440, height: 900, reducedMotion: "no-preference" },
  { skin: "paper", width: 1440, height: 900, reducedMotion: "no-preference" },
] as const) {
  test(`R6 Voicing Recall hint fits on focus and hover: ${skin} ${width}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion });
    await page.addInitScript(value => localStorage.setItem("loop-vault:app-skin:v1", value), skin);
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
    const learn = studio.getByRole("radio", { name: "覚える（Voicing表示）", exact: true });
    const recall = studio.getByRole("radio", { name: "思い出す（コード名のみ）", exact: true });
    const tip = recall.locator(".lv-tip");
    const keyboard = studio.getByTestId("voicing-loop-detail").locator('[data-keyboard-layout="wide-88"] svg').first();
    const controls = studio.getByTestId("voicing-loop-controls");
    const answerGuides = keyboard.locator("[data-readable-finger],[data-finger-label],[data-studio-guide]");
    const rolls = studio.getByTestId("keys-mini-roll");
    await page.evaluate(() => document.fonts.ready);
    await expect(tip).toBeHidden();

    await learn.click();
    await page.mouse.move(4, 4);
    await page.keyboard.press("ArrowRight");
    await expect(recall).toBeFocused();
    await expect(tip).toHaveAttribute("aria-hidden", "true");
    await expect(tip).toBeVisible();
    const focused = await tooltipGeometry(tip);
    expect(focused.fits, JSON.stringify(focused)).toBe(true);
    expect(focused.content).toBe(`"${description}"`);
    expect(focused.pointerEvents).toBe("none");
    const keyboardWithTip = await keyboard.boundingBox();
    const headerWithTip = await controls.boundingBox();
    await page.keyboard.press("Tab");
    await expect(recall).not.toBeFocused();
    await expect(tip).toBeHidden();
    expect(await keyboard.boundingBox()).toEqual(keyboardWithTip);
    expect(await controls.boundingBox()).toEqual(headerWithTip);

    await page.keyboard.press("Shift+Tab");
    await expect(recall).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(recall).toHaveAttribute("aria-checked", "true");
    await expect(recall).toBeFocused();
    await expect(rolls).toHaveCount(0);
    await expect(answerGuides).toHaveCount(0);
    await expect(keyboard.locator("[data-midi-note]")).toHaveCount(88);
    await learn.click();
    await recall.hover();
    await expect(tip).toHaveCSS("opacity", "1");
    const hovered = await tooltipGeometry(tip);
    expect(hovered.fits, JSON.stringify(hovered)).toBe(true);
    await recall.click();
    await expect(recall).toHaveAttribute("aria-checked", "true");
    await expect(rolls).toHaveCount(0);
    await expect(answerGuides).toHaveCount(0);
    await info.attach("tip-geometry", { body: JSON.stringify({ focused, hovered }), contentType: "application/json" });
  });
}
