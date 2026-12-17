import { expect, test, type Locator } from "@playwright/test";

const SCORE = [
  "Key: C major",
  "BPM: 120",
  "| F#m7(b5){F#2 E3 A3 C4} | B7#5{B2 A3 D#4 G4} | Em9{E2 F#3 G3 B3 D4} | A7{A2 G3 C#4 E4} |",
  "| Dm9{D3 F3 A3 C4 E4} | G7(b9,#11){G2 F3 Ab3 B3 Db4} | Cmaj7/E{E2 C3 G3 B3 E4} | Fm6{F2 D3 Ab3 C4} |",
].join("\n");
const title = ".lv-vl-event-title > span:last-child";

async function measuredCards(cards: Locator) {
  return cards.evaluateAll((elements, title) => {
    const ctx = document.createElement("canvas").getContext("2d")!;
    ctx.textBaseline = "alphabetic";
    return elements.map((card) => {
      const label = card.querySelector(title)!;
      const clip = { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
      for (let ancestor: Element | null = label; ancestor; ancestor = ancestor.parentElement) {
        const style = getComputedStyle(ancestor);
        const rect = ancestor.getBoundingClientRect();
        if (/^(clip|hidden|scroll|auto)$/.test(style.overflowX)) {
          clip.left = Math.max(clip.left, rect.left + ancestor.clientLeft);
          clip.right = Math.min(clip.right, rect.left + ancestor.clientLeft + ancestor.clientWidth);
        }
        if (/^(clip|hidden|scroll|auto)$/.test(style.overflowY)) {
          clip.top = Math.max(clip.top, rect.top + ancestor.clientTop);
          clip.bottom = Math.min(clip.bottom, rect.top + ancestor.clientTop + ancestor.clientHeight);
        }
      }
      const walker = document.createTreeWalker(label, NodeFilter.SHOW_TEXT);
      const chars: { value: string; visible: boolean; clickable: boolean;
        rightMargin: number; inkTopMargin: number; inkBottomMargin: number;
        lineTopMargin: number; lineBottomMargin: number }[] = [];
      while (walker.nextNode()) {
        const node = walker.currentNode as Text;
        const font = getComputedStyle(node.parentElement!);
        // Range's top/bottom enclose the font box, telegraphing extra ascent/
        // descent even when all painted ink fits a tight line height. These
        // label runs are nowrap. A zero-size inline box gives the actual CSS
        // baseline of this run, even for slash bass spans on separate lines.
        const marker = document.createElement("span");
        marker.setAttribute("aria-hidden", "true");
        marker.style.cssText = "display:inline-block;width:0;height:0;margin:0;padding:0;border:0;vertical-align:baseline;line-height:0";
        node.after(marker);
        const baseline = marker.getBoundingClientRect().bottom;
        marker.remove();
        ctx.font = [font.fontStyle, font.fontWeight, font.fontSize, font.fontFamily].join(" ");
        for (let i = 0; i < node.length; i++) {
          const value = node.data[i]!;
          if (/\s/.test(value)) continue;
          const range = document.createRange();
          range.setStart(node, i);
          range.setEnd(node, i + 1);
          const glyph = range.getBoundingClientRect();
          const ink = ctx.measureText(value);
          const right = glyph.left + ink.actualBoundingBoxRight;
          const left = glyph.left - ink.actualBoundingBoxLeft;
          const top = baseline - ink.actualBoundingBoxAscent;
          const bottom = baseline + ink.actualBoundingBoxDescent;
          const hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
          chars.push({
            value,
            visible: glyph.width > 0 && right > left && bottom > top
              && left >= clip.left - .75 && right <= clip.right + .75
              && top >= clip.top - .75 && bottom <= clip.bottom + .75,
            clickable: hit?.closest('[data-testid="voicing-loop-event"]') === card,
            rightMargin: clip.right - right,
            inkTopMargin: top - clip.top,
            inkBottomMargin: clip.bottom - bottom,
            lineTopMargin: glyph.top - clip.top,
            lineBottomMargin: clip.bottom - glyph.bottom,
          });
        }
      }
      return { text: label.textContent, chars };
    });
  }, title);
}

for (const viewport of [{ width: 768, height: 640 }, { width: 1440, height: 900 }]) {
  test("R6 all eight Voicing titles show complete ink at " + viewport.width, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.addInitScript(() => localStorage.setItem("loop-vault:app-skin:v1", "paper"));
    await page.goto("/?p104=none&p528Direct=1&p12=no-midi");
    await page.locator('[data-nav="capture"]').click();
    await page.getByTestId("capture-input-mode").getByRole("button", { name: "テキスト", exact: true }).click();
    const capture = page.getByTestId("text-progression-capture");
    await capture.getByTestId("text-progression-name").fill("テンションと分数コード");
    await capture.getByTestId("text-progression-input").fill(SCORE);
    await capture.getByTestId("text-progression-save").click();
    await expect(page.getByTestId("vault-preview")).toContainText("テンションと分数コード");
    await page.locator('[data-nav="voicing-loop"]').click();
    await page.getByTestId("voicing-loop-preview-practice").click();
    const view = page.getByTestId("voicing-loop-workspace");
    const cards = view.getByTestId("voicing-loop-event");
    await expect(cards).toHaveCount(8);
    // Do not scroll individual cards into view. All eight strings must be
    // painted and belong to clickable cards in this single first viewport.
    await expect(cards.nth(5).locator(title)).toHaveText("G7(♭9,♯11)");
    await expect(cards.nth(6).locator(title)).toHaveText("Cmaj7/E");
    await page.evaluate(() => document.fonts.ready);
    const sizes = await measuredCards(cards);
    expect(sizes[5]?.chars.map(x => x.value).join("")).toBe("G7(♭9,♯11)");
    expect(sizes.every(card => card.chars.length > 0 && card.chars.every(glyph => glyph.visible && glyph.clickable)), JSON.stringify(sizes)).toBe(true);
    const keyboard = view.getByTestId("voicing-loop-detail").locator('[data-keyboard-layout="wide-88"] svg').first();
    await expect(keyboard).toBeInViewport({ ratio: 1 });
    await expect(view.getByTestId("voicing-loop-transport")).toBeInViewport({ ratio: 1 });
    if (viewport.width === 1440) {
      const long = cards.nth(5);
      const label = (await long.locator(title).boundingBox())!;
      const roll = (await long.locator(".keys-mini-roll").boundingBox())!;
      const footer = (await long.getByTestId("voicing-loop-event-timing").boundingBox())!;
      expect(label.y + label.height).toBeLessThanOrEqual(roll.y + .75);
      expect(roll.y + roll.height).toBeLessThanOrEqual(footer.y + .75);
    }
    await view.getByRole("button", { name: "思い出す（コード名のみ）", exact: true }).click();
    await expect(view.locator(".keys-mini-roll")).toHaveCount(0);
    await expect(cards).toHaveCount(8);
    expect((await measuredCards(cards))[5]?.chars.every(glyph => glyph.visible && glyph.clickable)).toBe(true);
  });
}
