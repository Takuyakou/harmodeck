import { expect, test, type Page } from "@playwright/test";
import { buildScenarioMidi, p10Scenario } from "../src/testing/p10SyntheticSongs";
import { dragSaveRange, dropMidi, openApp, openCapture, openTextCapture } from "./helpers/app";

/**
 * V430-C2: a text card shows its length in beats as dots at its bottom right — one 5px dot per beat,
 * a 3px dot for a half beat left over. The voicing mark keeps the bottom left, so the two never meet.
 */
const captureOf = (page: Page) => page.getByTestId("text-progression-capture");

test("C2: the text cards carry one dot per beat at their bottom right", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openTextCapture(page);
  const capture = captureOf(page);
  const card = (index: number) => capture.getByTestId("text-preview-band").nth(index);
  const dots = (index: number) => card(index).getByTestId("text-card-beat-dot");

  // Three chords in 4/4: the first holds two beats, the others one each.
  await capture.getByTestId("text-progression-input").fill("| Gm7 Fmaj9 B9(#11) |");
  await expect(capture.getByTestId("text-preview-band")).toHaveCount(3);
  await expect(dots(0)).toHaveCount(2);
  await expect(dots(1)).toHaveCount(1);
  await expect(dots(2)).toHaveCount(1);

  // Two chords in 4/4: two beats each.
  await capture.getByTestId("text-progression-input").fill("| C G |");
  await expect(capture.getByTestId("text-preview-band")).toHaveCount(2);
  await expect(dots(0)).toHaveCount(2);
  await expect(dots(1)).toHaveCount(2);

  // The dots sit at the card's bottom right, inside it.
  const box = (await card(0).boundingBox())!;
  const row = (await card(0).getByTestId("text-card-beat-dots").boundingBox())!;
  expect(box.x + box.width - (row.x + row.width)).toBeLessThanOrEqual(12);
  expect(box.y + box.height - (row.y + row.height)).toBeLessThanOrEqual(12);
  expect(row.x).toBeGreaterThan(box.x + box.width / 2);
});

async function importScenario(page: Page, id: string) {
  await openApp(page);
  await openCapture(page);
  await dropMidi(page, buildScenarioMidi(p10Scenario(id)), `${id}.mid`);
  await expect(page.locator('[data-capture-stage="pre-analysis"]')).toBeVisible();
  await page.getByTestId("pre-analysis-analyze").click();
  await expect(page.getByTestId("correction-workspace")).toBeVisible();
}

/** V430-W5: save the whole song, then edit it from the Vault — the same workspace in its progression form. */
async function saveAndReopenInVault(page: Page) {
  await importScenario(page, "plain-8");
  const workspace = page.getByTestId("correction-workspace");
  await workspace.getByTestId("correction-save-name").fill("V430 W5");
  await workspace.getByTestId("correction-save-direct").click();
  await expect(page.getByTestId("vault-preview")).toBeVisible();
  await page.locator(".lv-vault-row").filter({ hasText: "V430 W5" }).first().getByRole("button", { name: /開いて編集/ }).click();
  await expect(page.getByTestId("correction-piano-roll")).toBeVisible();
}

test("W6: 最初からやり直す says it in the bottom-right toast and the control bar does not move", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await importScenario(page, "plain-8");
  const workspace = page.getByTestId("correction-workspace");
  // Something to undo, so the restart is enabled.
  await workspace.getByTestId("correction-card").first().click();
  await workspace.getByTestId("correction-mode-edit").click();
  await workspace.getByTestId("correction-note-list").getByRole("button", { name: "外す" }).first().click();
  const bar = workspace.getByTestId("correction-control-bar");
  const cards = workspace.locator(".lv-cw-cards");
  const roll = workspace.getByTestId("correction-piano-roll");
  const before = { bar: (await bar.boundingBox())!, cards: (await cards.boundingBox())!, roll: (await roll.boundingBox())! };

  await workspace.getByTestId("correction-settings").click();
  await workspace.getByTestId("correction-restart").click();
  await page.getByRole("dialog", { name: "最初からやり直しますか？" }).getByRole("button", { name: "最初からやり直す" }).click();
  const toast = page.locator(".lv-toast").filter({ hasText: "最初からやり直しました" });
  await expect(toast).toBeVisible();
  // It is the app's one toast (its bottom-right stack), not a line inside this screen.
  expect(await toast.evaluate((element) => Boolean(element.closest('[data-testid="correction-workspace"]')))).toBe(false);
  expect(await toast.evaluate((element) => Boolean(element.closest(".lv-toast-stack")))).toBe(true);
  await expect(workspace.getByTestId("correction-notice")).toHaveCount(0);

  // The bar keeps its height, and the cards and the roll keep their places (within half a pixel).
  const after = { bar: (await bar.boundingBox())!, cards: (await cards.boundingBox())!, roll: (await roll.boundingBox())! };
  for (const key of ["bar", "cards", "roll"] as const) {
    expect(Math.abs(after[key].height - before[key].height), `${key} height`).toBeLessThanOrEqual(0.5);
    expect(Math.abs(after[key].y - before[key].y), `${key} top`).toBeLessThanOrEqual(0.5);
  }
});

test("W7: a command's words carry no trailing ellipsis", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await importScenario(page, "plain-8");
  const workspace = page.getByTestId("correction-workspace");
  await workspace.getByTestId("correction-settings").click();
  await expect(workspace.getByTestId("correction-restart")).toHaveText("最初からやり直す");
  await page.keyboard.press("Escape");
  await page.locator('[data-nav="bass-practice"]').click();
  await expect(page.locator("[data-testid='bass-practice-home']")).toBeVisible();
  await page.locator("[data-testid='bass-home-card'][data-mode='midi']").click();
  const library = page.getByTestId("midi-library-view");
  if (await library.count()) {
    const action = library.getByRole("button", { name: /を操作|操作/ }).first();
    if (await action.count()) {
      await action.click();
      await expect(page.getByRole("button", { name: "削除", exact: true })).toBeVisible();
    }
    await page.keyboard.press("Escape");
  }
});

test("W5: the bar row draws the save range on both screens", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });

  for (const screen of ["capture", "vault"] as const) {
    if (screen === "capture") await importScenario(page, "plain-8");
    else await saveAndReopenInVault(page);
    const workspace = page.getByTestId("correction-workspace");
    const band = workspace.getByTestId("correction-range-band");
    const words = workspace.getByTestId("correction-save-range");
    const cards = workspace.getByTestId("correction-card");

    // The card's menu no longer offers the range.
    await cards.first().click({ button: "right", modifiers: ["Alt"] });
    await expect(page.getByRole("menu")).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "ここから保存する範囲を選ぶ" })).toHaveCount(0);
    await expect(page.getByRole("menuitem", { name: "この小節を保存する範囲にする" })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);

    // Dragging bars 2 to 4 draws the band over those three bars.
    await dragSaveRange(page, 2, 4);
    const barPx = await workspace.evaluate((root) => Number.parseFloat(getComputedStyle(root.querySelector<HTMLElement>(".lv-cw-canvas")!).getPropertyValue("--lv-cw-bar")));
    expect((await band.boundingBox())!.width).toBeCloseTo(barPx * 3, 0);
    // The words are in the save form, and nowhere the eye can read in the control bar (its copy is the
    // screen-reader announcement only).
    await expect(words).toHaveText(/^2〜4小節（\d+コード）・ループもこの範囲$/);
    const seenInBar = await workspace.getByTestId("correction-control-bar").evaluate((element) => {
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      let text = "";
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (node.parentElement?.closest(".sr-only")) continue;
        text += node.textContent ?? "";
      }
      return text;
    });
    expect(seenInBar).not.toContain("保存する範囲");
    // Outside the range the cards and their notes are dimmed; inside they are not.
    await expect(cards.first()).toHaveCSS("opacity", "0.45");
    await expect(cards.nth(2)).toHaveCSS("opacity", "1");
    await expect(workspace.locator(".lv-cw-note[data-out-of-range]").first()).toHaveCSS("opacity", "0.35");

    // The right grip drags the end to bar 5.
    const grip = workspace.getByTestId("correction-range-grip-b");
    const gripBox = (await grip.boundingBox())!;
    await page.mouse.move(gripBox.x + gripBox.width / 2, gripBox.y + gripBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(gripBox.x + gripBox.width / 2 + barPx * 0.6, gripBox.y + gripBox.height / 2, { steps: 5 });
    await page.mouse.up();
    await expect(words).toContainText("2〜5小節");

    // The × drops it.
    await workspace.getByTestId("correction-range-clear").click();
    await expect(band).toHaveCount(0);
    await expect(words).toHaveText(/^曲全体（1〜8小節）$/);

    // Shift+→ starts the range at the chosen card's bar and grows it a bar at a time.
    await cards.nth(1).click();
    await page.keyboard.press("Shift+ArrowRight");
    await expect(band).toBeVisible();
    await expect(words).toHaveText(/^2〜3小節（\d+コード）・ループもこの範囲$/);
    await page.keyboard.press("Shift+ArrowRight");
    await expect(words).toHaveText(/^2〜4小節（\d+コード）・ループもこの範囲$/);
  }
});

test("W2: playing to the end stops at the song's end, not at the padding past it", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await importScenario(page, "plain-8");
  const workspace = page.getByTestId("correction-workspace");
  // Four bars a view: the eight-bar song is two views wide, so the view has to page to its end.
  await workspace.getByTestId("correction-zoom-4").click();
  await workspace.getByTestId("correction-play-song").click();
  // The view follows the cards to the song's end and stops there: reached, and never past it.
  const fromEnd = () => workspace.evaluate((root) => {
    const scroller = root.querySelector<HTMLElement>('[data-testid="correction-timeline-scroll"]')!;
    const canvas = root.querySelector<HTMLElement>(".lv-cw-canvas")!;
    return Math.round(scroller.scrollLeft - Math.max(0, canvas.getBoundingClientRect().width - scroller.clientWidth));
  });
  await expect.poll(fromEnd, { timeout: 45_000 }).toBe(0);
  const end = await workspace.evaluate((root) => {
    const scroller = root.querySelector<HTMLElement>('[data-testid="correction-timeline-scroll"]')!;
    const canvas = root.querySelector<HTMLElement>(".lv-cw-canvas")!;
    const cards = [...root.querySelectorAll<HTMLElement>('[data-testid="correction-card"]')].filter((card) => card.offsetParent !== null);
    const last = cards[cards.length - 1]!;
    const view = scroller.getBoundingClientRect();
    const card = last.getBoundingClientRect();
    return {
      scrollLeft: scroller.scrollLeft,
      viewport: scroller.clientWidth,
      canvas: canvas.getBoundingClientRect().width,
      lastCardInView: card.left >= view.left - 1 && card.right <= view.right + 1,
    };
  });
  // The view stays on the song: no scroll into the room the labels leave after the last beat.
  expect(end.scrollLeft).toBeLessThanOrEqual(Math.max(0, end.canvas - end.viewport) + 1);
  expect(end.lastCardInView).toBe(true);
});
