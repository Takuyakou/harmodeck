import { expect, test, type Locator } from "@playwright/test";

const progression = "| Bbmaj7{Bb2 A3 D4 F4} | Gm7{G3 Bb3 D4 F4} | Cm7{C3 Bb3 Eb4 G4} | F7{F3 A3 Eb4 G4} |";

async function cardAppearance(cards: Locator) {
  return cards.evaluateAll(elements => elements.map(card => {
    const style = getComputedStyle(card);
    const title = card.querySelector(".lv-vl-event-label")!;
    const timing = card.querySelector('[data-testid="voicing-loop-event-timing"]');
    return {
      title: title.textContent, textColor: getComputedStyle(title).color, fill: style.backgroundColor,
      border: style.borderColor, shadow: style.boxShadow, timingColor: timing ? getComputedStyle(timing).color : null,
      functionColor: getComputedStyle(card, "::before").backgroundColor,
    };
  }));
}

for (const { skin, width, height, reducedMotion } of [
  { skin: "moss", width: 1440, height: 900, reducedMotion: "no-preference" },
  { skin: "moss", width: 768, height: 640, reducedMotion: "no-preference" },
  { skin: "paper", width: 768, height: 640, reducedMotion: "reduce" },
] as const) {
  test(`R6 Voicing ${skin} ${width}: only the active underline moves in Guide and hidden Recall`, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion });
    await page.addInitScript(value => localStorage.setItem("loop-vault:app-skin:v1", value), skin);
    await page.goto("/?p104=none&p528Direct=1&p12=no-midi");
    await page.locator('[data-nav="capture"]').click();
    await page.getByTestId("capture-input-mode").getByRole("button", { name: "テキスト", exact: true }).click();
    const capture = page.getByTestId("text-progression-capture");
    await capture.getByTestId("text-progression-name").fill("循環進行");
    await capture.getByTestId("text-progression-input").fill(`Key: Bb major\nBPM: 120\n${progression}`);
    await capture.getByTestId("text-progression-save").click();
    await expect(page.getByTestId("vault-preview")).toContainText("循環進行");
    await page.locator('[data-nav="voicing-loop"]').click();
    await page.getByTestId("voicing-loop-preview-practice").click();
    const studio = page.getByTestId("voicing-loop-workspace");
    const cards = studio.getByTestId("voicing-loop-event");
    const marker = studio.getByTestId("voicing-loop-active-underline");
    const keys = studio.getByTestId("voicing-loop-detail").locator('[data-keyboard-layout="wide-88"] svg').first();
    const guides = keys.locator("[data-readable-finger],[data-finger-label],[data-studio-guide]");
    const rolls = studio.getByTestId("keys-mini-roll");
    await expect(cards.locator(".lv-vl-event-label")).toHaveText(["B♭maj7", "Gm7", "Cm7", "F7"]);
    await expect(marker).toHaveAttribute("aria-hidden", "true");
    if (reducedMotion === "reduce") {
      const duration = await marker.evaluate(element => Number.parseFloat(getComputedStyle(element).transitionDuration));
      expect(duration).toBeLessThan(.001);
    }
    await expect(keys.locator("[data-midi-note]")).toHaveCount(49);

    // In compact mode the comparison panel can resize between Playwright calls.
    // Measure both edges in one frame so scrolling cannot look like a drifting underline.
    const geometry = (index: number) => studio.evaluate((root, index) => {
      const card = root.querySelectorAll('[data-testid="voicing-loop-event"]')[index]!;
      const line = root.querySelector('[data-testid="voicing-loop-active-underline"]')!;
      return { card: card.getBoundingClientRect().toJSON(), line: line.getBoundingClientRect().toJSON() };
    }, index);

    async function advance(from: number, mode: "Guide" | "Recall") {
      await expect(cards.nth(from)).toHaveAttribute("aria-current", "step");
      const destination = (await cards.nth(from + 1).boundingBox())!;
      const before = await cardAppearance(cards);
      const { card: source, line: start } = await geometry(from);
      expect(Math.abs(start.x - source.x)).toBeLessThanOrEqual(1);
      expect(start.height).toBe(3);
      expect(start.y).toBeGreaterThanOrEqual(source.y + source.height - 1);
      // Arrows on a focused radio switch modes. Return focus to the keyboard.
      await studio.getByTestId("voicing-loop-detail").getByRole("region").focus();
      await page.keyboard.press("ArrowRight");
      await expect(cards.nth(from + 1)).toHaveAttribute("aria-current", "step");
      await expect(studio.locator('[data-testid="voicing-loop-event"][aria-current="step"]')).toHaveCount(1);
      await expect.poll(async () => Math.abs((await marker.boundingBox())!.x - destination.x)).toBeLessThanOrEqual(1);
      const { card: activeCard, line: end } = await geometry(from + 1);
      expect(end.x).toBeGreaterThan(start.x);
      // The workspace's comparison panel can resize at narrow widths; locally
      // the marker must stay on the same thin line below the active card.
      expect(Math.abs((end.y - activeCard.y - activeCard.height) - (start.y - source.y - source.height))).toBeLessThanOrEqual(1);
      expect(end.height).toBe(start.height);
      expect(await cardAppearance(cards)).toEqual(before);
      await info.attach(`${mode}-underline`, {
        body: JSON.stringify({ start, end, cards: before }),
        contentType: "application/json",
      });
    }

    await studio.getByRole("radio", { name: "覚える（Voicing表示）", exact: true }).click();
    await page.mouse.move(0, 0);
    await advance(0, "Guide");
    await studio.getByRole("radio", { name: "思い出す（コード名のみ）", exact: true }).click();
    await page.mouse.move(0, 0);
    await expect(rolls).toHaveCount(0);
    await expect(guides).toHaveCount(0);
    await advance(1, "Recall");
    await expect(rolls).toHaveCount(0);
    await expect(guides).toHaveCount(0);
    await expect(keys.locator("[data-midi-note]")).toHaveCount(88);
  });
}
