import { expect, test, type Locator } from "@playwright/test";
import { readFileSync } from "node:fs";
import type { JazzItem } from "../src/domain/chordDojo/jazzProgressions";

// Playwright loads this test as native Node ESM, not through Vite's JSON loader.
const jazzData = JSON.parse(readFileSync(new URL("../src/domain/chordDojo/jazzProgressions.json", import.meta.url), "utf8")) as {
  items: JazzItem[];
  progressions: { id: string; variantLabel: string | null }[];
};
const JAZZ_PROGRESSIONS_ITEMS = jazzData.items;
import { openDojo } from "./helpers/p12";

async function geometry(shelf: Locator) {
  return shelf.evaluate(element => {
    const main = document.querySelector<HTMLElement>("#main-content")!;
    const pane = main.getBoundingClientRect();
    const inside = (box: DOMRect, bounds: DOMRect) => box.left >= bounds.left - .75
      && box.top >= bounds.top - .75 && box.right <= bounds.right + .75 && box.bottom <= bounds.bottom + .75;
    const hit = (button: Element) => {
      const box = button.getBoundingClientRect();
      const x = (box.left + box.right) / 2, y = (box.top + box.bottom) / 2;
      return { x, y, visible: inside(box, pane),
        clicked: document.elementFromPoint(x,y)?.closest("button") === button };
    };
    const inkBoxes = (node: Element) => {
      const result: DOMRect[] = [];
      const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const text = walker.currentNode as Text;
        if (!text.data.trim()) continue;
        const range = document.createRange();
        range.selectNodeContents(text);
        result.push(...range.getClientRects());
      }
      return result;
    };
    const selector = (button: Element) => {
      const box = button.getBoundingClientRect();
      return { ...hit(button), text: button.textContent, fontSize: parseFloat(getComputedStyle(button).fontSize),
        textFits: inkBoxes(button).every(fragment => inside(fragment,box) && inside(fragment,pane)) };
    };
    const articles = [...element.querySelectorAll("[data-jazz-item]")].map(article => {
      const box = article.getBoundingClientRect();
      return {
        id: article.getAttribute("data-jazz-item"),
        withinPane: inside(box,pane),
        previewClear: article.querySelector(".dojo-badge")!.getBoundingClientRect().right <=
          article.querySelector(".dojo-listen-row")!.getBoundingClientRect().left,
        title: hit(article.querySelector('[data-testid="jazz-open"]')!),
        phrases: [...article.querySelectorAll(".dojo-builtin-title h3,.dojo-builtin-degrees,.dojo-builtin-chords")]
          .every(p => inkBoxes(p).every(fragment => inside(fragment,box) && inside(fragment,pane))),
        selectors: [...article.querySelectorAll("[data-jazz-version]")].map(selector),
      };
    });
    const footer = element.querySelector(".dojo-catalogue-footer");
    return { scrollTop: main.scrollTop, overflowX: main.scrollWidth-main.clientWidth,
      overflowY: main.scrollHeight-main.clientHeight,
      footer: footer ? inside(footer.getBoundingClientRect(),pane) : false,
      tabs: [...element.querySelectorAll(".dojo-builtin-jump button")].map(selector), articles };
  });
}

for (const viewport of [{ width: 768, height: 640 }, { width: 1440, height: 900 }]) {
  test("Standard Jazz tab renders all twelve real lessons and variant targets at " + viewport.width, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.addInitScript(() => localStorage.setItem("loop-vault:app-skin:v1","paper"));
    await openDojo(page,"no-midi");
    await page.getByRole("button",{ name:"定番の進行", exact:true }).click();
    const shelf = page.locator(".dojo-builtin-page");
    await expect(shelf).toHaveAttribute("data-catalogue-group","basics");
    await page.evaluate(() => document.fonts.ready);
    const tabsBefore = await shelf.locator(".dojo-builtin-jump button").evaluateAll(buttons =>
      buttons.map(button => button.getBoundingClientRect().toJSON()));
    const JazzTab = shelf.getByTestId("dojo-catalogue-category-jazz-progressions");
    await JazzTab.click();
    await expect(JazzTab).toHaveAttribute("aria-pressed","true");
    await expect(shelf).not.toHaveAttribute("data-r6-category","jazz-progressions");
    await expect(shelf.getByTestId("dojo-key-choice-0")).toBeChecked();
    const cards = shelf.getByTestId("dojo-jazz-group").locator("[data-jazz-item]");
    await expect(cards).toHaveCount(12);
    await page.evaluate(() => document.fonts.ready);
    await page.mouse.move(0,0);

    // No locator is scrolled to. Measure every initial card, name and selector.
    const actual = await geometry(shelf);
    expect(await shelf.locator(".dojo-builtin-jump button").evaluateAll(buttons =>
      buttons.map(button => button.getBoundingClientRect().toJSON()))).toEqual(tabsBefore);
    expect(actual.articles.every(row => row.previewClear)).toBe(true);
    expect(actual.scrollTop).toBe(0);
    expect(actual.overflowX).toBeLessThanOrEqual(1);
    expect(actual.overflowY).toBeLessThanOrEqual(1);
    expect(actual.footer).toBe(true);
    expect(actual.tabs).toHaveLength(8);
    for (const tab of actual.tabs) {
      expect(tab.visible && tab.clicked && tab.textFits,JSON.stringify(tab)).toBe(true);
      expect(tab.fontSize).toBeGreaterThanOrEqual(12);
    }
    expect(actual.articles.map(row=>row.id)).toEqual(JAZZ_PROGRESSIONS_ITEMS.map(item=>item.id));
    for (const row of actual.articles) {
      expect(row.withinPane && row.title.visible && row.title.clicked && row.phrases,JSON.stringify(row)).toBe(true);
      for (const v of row.selectors) {
        expect(v.visible && v.clicked && v.textFits,JSON.stringify(v)).toBe(true);
        expect(v.fontSize).toBeGreaterThanOrEqual(10);
      }
    }

    // A variant click selects that real MIDI arrangement, not the card's play action.
    const item = JAZZ_PROGRESSIONS_ITEMS[9]!;
    const row = cards.nth(9);
    const variants = row.getByTestId("jazz-list-version");
    const chosen = item.progressions.at(-1)!;
    const chosenLabel = jazzData.progressions.find(content=>content.id===chosen)?.variantLabel;
    expect(chosenLabel).toBeTruthy();
    await expect(variants.last()).toHaveText(chosenLabel!);
    const bounds = actual.articles[9]!.selectors.at(-1)!;
    await page.mouse.click(bounds.x,bounds.y);
    await expect(row).toHaveAttribute("data-jazz-selected",chosen);
    await expect(variants.last()).toHaveAttribute("aria-pressed","true");
    await expect(shelf).toBeVisible();
    await variants.last().focus();
    await page.keyboard.press("Tab");
    // Item 11 is the next real title; Enter opens its genuine practice.
    await expect(cards.nth(10).getByTestId("jazz-open")).toBeFocused();
    await page.keyboard.press("Enter");
    const jazz = page.getByTestId("dojo-jazz");
    await expect(jazz).toHaveAttribute("data-jazz-id",JAZZ_PROGRESSIONS_ITEMS[10]!.progressions[0]!);
    await expect(jazz.locator(".dojo-keyboard svg").first()).toBeVisible();
  });
}

test("returning from Jazz resumed via Home at 768 does not use the embedded-only density rules", async ({ page }) => {
  await page.setViewportSize({ width:768,height:640 });
  await page.addInitScript(() => localStorage.setItem("loop-vault:app-skin:v1","paper"));
  await openDojo(page,"midi");
  // The shared Home shows its resume panel once there is a record in the Deck.
  await page.locator('[data-nav="home"]').click();
  await page.getByRole("button", { name: "サンプル 3 曲を入れる" }).click();
  await expect(page.getByTestId("first-record-sample")).toHaveCount(0);
  await page.locator('[data-nav="chord-dojo"]').click();
  await page.getByRole("button", { name: "定番の進行", exact: true }).click();
  await page.getByTestId("dojo-catalogue-category-jazz-progressions").click();
  await page.locator("[data-jazz-item]").first().getByTestId("jazz-open").click();
  await expect(page.getByTestId("dojo-jazz")).toBeVisible();
  await page.evaluate(() => {
    const input = (window as typeof window & { __p12Midi: { emit(notes: number[], on: boolean, spread: number): void } }).__p12Midi;
    input.emit([60], true, 0);
    input.emit([60], false, 0);
  });
  await expect.poll(() => page.evaluate(() =>
    JSON.parse(localStorage.getItem("loop-vault:dojo-recent:v1") ?? "{}").entries?.[0]?.kind)).toBe("jazz");
  await page.getByTestId("dojo-back").click();
  await page.getByTestId("dojo-back").click();
  await expect(page.getByTestId("home-standard-last")).toContainText("前回");
  await page.locator('[data-nav="home"]').click();
  const resume = page.getByTestId("home-continue");
  await expect(resume).toHaveAttribute("data-continue-kind", "chord-dojo");
  await resume.locator("[data-home-resume]").click();
  await expect(page.getByTestId("dojo-jazz")).toBeVisible();
  await page.getByTestId("dojo-back").click();
  const shelf=page.locator(".dojo-builtin-page");
  await expect(shelf).toHaveAttribute("data-r6-category","jazz-progressions");
  await expect(shelf).not.toHaveCSS("--dojo-shelf-inset","20px");
  await expect(shelf.getByTestId("dojo-jazz-group").locator("[data-jazz-item]")).toHaveCount(12);
  await expect(shelf.locator(".dojo-builtin-jump")).toHaveCount(0);
});
