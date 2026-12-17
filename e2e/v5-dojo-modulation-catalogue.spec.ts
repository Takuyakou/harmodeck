import { expect, test } from "@playwright/test";
import { DRILL_SETS } from "../src/domain/chordDojo/voicingDrill";
import { displayDegreeLabel } from "../src/ui/chordText";
import { openDojo } from "./helpers/p12";

const modulation = DRILL_SETS.filter((set) => set.stage === 4);

for (const viewport of [{ width: 768, height: 640 }, { width: 1440, height: 900 }]) {
  test(`all eight actual modulation drills can be opened without scrolling at ${viewport.width}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.addInitScript(() => localStorage.setItem("loop-vault:app-skin:v1", "paper"));
    await openDojo(page, "no-midi");
    await page.getByRole("button", { name: "ボイシングドリル", exact: true }).click();

    const list = page.getByTestId("drill-list");
    const chapter = list.getByRole("radiogroup", { name: "ドリルの章" });
    await expect(list.locator("[data-drill-set]")).toHaveCount(23);
    const shortModulation = chapter.getByRole("radio", { name: "④ 短い転調", exact: true });
    await shortModulation.click();
    await expect(shortModulation).toBeChecked();
    await expect(list.getByTestId("drill-stage-section-1")).toHaveCount(0);
    await expect(list.getByRole("status")).toHaveCount(0);
    await page.evaluate(() => document.fonts.ready);

    const catalogue = list.getByTestId("drill-stage-section-4");
    const cards = catalogue.locator("article[data-drill-set]");
    await expect(cards).toHaveCount(8);
    for (const [index, set] of modulation.entries()) {
      const article = cards.nth(index);
      await expect(article).toHaveAttribute("data-drill-set", set.id);
      await expect(article.getByTestId(`drill-open-${set.id}`)).toHaveAccessibleName(`${set.name} を練習する`);
      await expect(article.getByTestId(`drill-degrees-${set.id}`)).toHaveText(set.degrees.map(displayDegreeLabel).join(" – "));
      await expect(article).toContainText(`${set.cards.length} 枚`);
      await expect(article.getByTestId(`drill-best-${set.id}`)).toHaveText("まだ記録はありません");
    }

    const initial = await cards.evaluateAll((articles) => {
      const main = document.querySelector("#main-content")!;
      const bounds = main.getBoundingClientRect();
      return {
        scrollTop: main.scrollTop,
        horizontalOverflow: main.scrollWidth - main.clientWidth,
        verticalOverflow: main.scrollHeight - main.clientHeight,
        articles: articles.map((article) => {
          const box = article.getBoundingClientRect();
          const button = article.querySelector("button.dojo-card-primary")!;
          const buttonBox = button.getBoundingClientRect();
          const x = box.x + box.width / 2;
          const y = box.y + box.height / 2;
          const degreeLine = article.querySelector(".dojo-drill-degrees")!;
          const degreeBox = degreeLine.getBoundingClientRect();
          const degreeText = document.createRange();
          degreeText.selectNodeContents(degreeLine);
          const fragments = [...degreeText.getClientRects()];
          return {
            id: article.getAttribute("data-drill-set"),
            x, y,
            allInsideMain: box.left >= bounds.left && box.right <= bounds.right
              && box.top >= bounds.top && box.bottom <= bounds.bottom,
            buttonCenterHit: document.elementFromPoint(buttonBox.x + buttonBox.width / 2, buttonBox.y + buttonBox.height / 2)?.closest("button") === button,
            cardCenterHit: document.elementFromPoint(x, y)?.closest("button") === button,
            degreesFullyShown: fragments.length > 0 && fragments.every((fragment) =>
              fragment.left >= degreeBox.left - 1 && fragment.right <= degreeBox.right + 1
              && fragment.top >= box.top - 1 && fragment.bottom <= box.bottom + 1),
          };
        }),
      };
    });
    expect(initial.scrollTop).toBe(0);
    expect(initial.horizontalOverflow).toBeLessThanOrEqual(1);
    if (viewport.width === 768) expect(initial.verticalOverflow).toBeLessThanOrEqual(1);
    for (const article of initial.articles) {
      expect(article.allInsideMain, `${article.id}: full row visible`).toBe(true);
      expect(article.buttonCenterHit, `${article.id}: real title button receives the hit`).toBe(true);
      expect(article.cardCenterHit, `${article.id}: whole card receives the hit`).toBe(true);
      expect(article.degreesFullyShown, `${article.id}: every degree and separator fits inside the row`).toBe(true);
    }

    if (viewport.width === 768) {
      for (const set of modulation) {
        await page.keyboard.press("Tab");
        await expect(catalogue.getByTestId(`drill-open-${set.id}`)).toBeFocused();
      }
      expect(await page.locator("#main-content").evaluate((main) => main.scrollTop)).toBe(0);
      const last = initial.articles.at(-1)!;
      await page.mouse.click(last.x, last.y); // raw coordinates cannot scroll us to the card
      const practice = page.getByTestId("dojo-drill");
      await expect(practice).toHaveAttribute("data-drill-set", "micro-marusa");
      await expect(practice.getByTestId("drill-card")).toHaveCount(5);
      await expect(practice.locator(".dojo-keyboard")).toBeVisible();
      await expect(practice.getByTestId("drill-status")).toContainText("秒数は測らず記録もしません");
      await expect(practice).toHaveAttribute("data-drill-state", "running");
      const confirmPlayed = practice.getByTestId("drill-yes");
      await confirmPlayed.click();
      await expect(practice).toHaveAttribute("data-drill-card", "1");
      for (let i = 1; i < 5; i += 1) await confirmPlayed.click();
      await expect(practice.getByTestId("drill-result-total")).toHaveText("秒数は測っていません");
    }
  });
}
