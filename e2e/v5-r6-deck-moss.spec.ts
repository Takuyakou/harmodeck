import { expect, test, type Locator, type Page } from "@playwright/test";

async function openDeck(page: Page, skin = "moss") {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript((name) => localStorage.setItem("loop-vault:app-skin:v1", name), skin);
  await page.goto("/?p104=vault");
  await page.locator('[data-nav="vault"]').click();
  await expect(page.locator(".lv-vault-row").first()).toBeVisible();
  await page.mouse.move(1, 1);
}

function settledBackground(row: Locator) {
  return row.evaluate(async (element) => {
    await Promise.all(element.getAnimations().map((animation) => animation.finished));
    return getComputedStyle(element).backgroundColor;
  });
}

for (const viewport of [{ width: 1440, height: 900 }, { width: 768, height: 640 }]) {
  test(`Moss Deck surfaces and saved playback at ${viewport.width}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await openDeck(page);
    const row = page.locator(".lv-vault-row").first();
    const preview = page.getByTestId("vault-preview");
    // v5.1: rows lie on the page (transparent) and only the chosen one is lit; the detail keeps its surface.
    await expect(row).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(preview).toHaveCSS("background-color", "rgb(28, 35, 32)");
    const colors = new Set<string>();
    for (const fn of ["T", "SD", "D"]) {
      const card = preview.locator(`.lv-progression-chord[data-fn="${fn}"]`).first();
      await expect(card).toHaveCSS("background-color", "rgb(34, 41, 38)");
      const edge = await card.evaluate((el) => getComputedStyle(el).borderTopColor);
      await expect(card.locator("small")).toHaveCSS("color", edge);
      colors.add(edge);
    }
    expect(colors.size).toBe(3);

    const buttons = preview.locator(".lv-vault-preview-play-pair button");
    const lower = preview.locator(".lv-vault-preview-two button");
    await expect(buttons).toHaveCount(2);
    const frames = await buttons.evaluateAll((els) => els.map((el) => getComputedStyle(el).border));
    expect(frames[0]).toBe(frames[1]);
    for (const index of [0, 1]) {
      const box = (await buttons.nth(index).boundingBox())!;
      const below = (await lower.nth(index).boundingBox())!;
      expect(box.x).toBeCloseTo(below.x);
      expect(box.width).toBeCloseTo(below.width);
    }

    await row.locator(".lv-vault-progression-primary").click();
    await page.mouse.move(1, 1);
    await expect(row).toHaveCSS("background-color", "rgb(40, 49, 43)");
    await preview.getByRole("button", { name: "開いて編集", exact: true }).click();
    const play = page.getByTestId("correction-play-song");
    await expect(play).toBeVisible();
    const start = await play.boundingBox();
    for (const pressed of ["false", "true"]) {
      await expect(play).toHaveAttribute("aria-pressed", pressed);
      await expect(play).toHaveCSS("width", "89px");
      await expect(play).toHaveCSS("height", "34px");
      expect(await play.boundingBox()).toEqual(start);
      await play.click();
    }
    await expect(play).toHaveAttribute("aria-pressed", "false");
    expect(await play.boundingBox()).toEqual(start);
  });
}

test("compact Moss keeps the Deck actions beside the independently scrolling list", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 640 });
  await openDeck(page);
  const zone = page.getByTestId("vault-list-zone");
  const preview = page.getByTestId("vault-preview");
  const play = preview.locator(".lv-vault-preview-play-pair");
  const list = (await zone.boundingBox())!;
  const panel = (await preview.boundingBox())!;
  expect(panel.x).toBeGreaterThan(list.x + list.width);
  expect(panel.width).toBeGreaterThanOrEqual(250);
  expect(panel.x + panel.width).toBeLessThanOrEqual(768);
  const initial = await play.boundingBox();
  const actions = preview.locator(".lv-vault-preview-play-pair button, .lv-vault-preview-actions button");
  await expect(actions).toHaveCount(8);
  for (const action of await actions.all()) await expect(action).toBeInViewport({ ratio: 1 });

  await page.locator(".lv-folder-row").first().click();
  await expect(page.locator(".lv-vault-folder-child").first()).toBeVisible();
  const text = page.locator(".lv-vault-progression-primary, .lv-vault-progression-facts, .lv-progression-chord b, .lv-vault-go-name");
  expect(await text.evaluateAll((items) => items.filter((el) =>
    el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1
  ).map((el) => el.className))).toEqual([]);
  for (const scroller of [zone, preview.locator(".lv-progression-chords")]) {
    await scroller.evaluate((el) => { el.scrollTop = el.scrollHeight; });
    expect(await scroller.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    expect(await play.boundingBox()).toEqual(initial);
  }
  await expect(page.locator("#main-content")).toHaveJSProperty("scrollTop", 0);
  for (const action of await actions.all()) await expect(action).toBeInViewport({ ratio: 1 });
});

for (const skin of ["moss", "mono", "rose", "paper"]) {
  test(`Deck folder highlights the whole header on hover and keyboard focus in ${skin}`, async ({ page }) => {
    await openDeck(page, skin);
    const header = page.locator(".lv-folder-header").first();
    const row = header.locator(".lv-folder-row");
    const count = row.locator(".lv-folder-count");
    const menu = header.getByTestId("vault-folder-menu");
    const countBox = (await count.boundingBox())!;
    const gap = (await menu.boundingBox())!.x - countBox.x - countBox.width;
    expect(gap).toBeGreaterThanOrEqual(0);
    expect(gap).toBeLessThan(24);

    const rest = await settledBackground(row);
    await row.hover();
    const lit = await settledBackground(row);
    expect(lit).not.toBe(rest);
    await count.hover();
    expect(await settledBackground(row)).toBe(lit);
    await menu.hover();
    expect(await settledBackground(row)).toBe(lit);
    await row.click();
    await page.mouse.move(1, 1);
    expect(await settledBackground(row)).not.toBe(lit);
    await row.focus();
    await page.keyboard.press("Tab");
    await expect(menu).toBeFocused();
    await expect(row).toHaveCSS("background-color", lit);
  });
}

test("Deck only marks the header for a move between folders", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openDeck(page);
  const header = page.locator(".lv-folder-row").first();
  await header.click();
  const child = page.locator(".lv-vault-folder-child .lv-vault-row").first();
  await expect(child).toBeVisible();
  await page.locator(".lv-vault-row").filter({ hasText: "朝のスケッチ" }).locator(".lv-vault-drag").hover();
  await page.mouse.down();
  for (const target of [child, header]) {
    const box = (await target.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 8 });
    await expect(page.locator(".lv-midi-drag-ghost")).toBeVisible();
    await expect(page.locator('.lv-folder-row[data-drop="over"]')).toHaveCount(target === header ? 1 : 0);
    await expect(page.locator('.lv-vault-folder-child[data-drop="over"]')).toHaveCount(0);
  }
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(page.locator(".lv-midi-drag-ghost")).toHaveCount(0);
});

for (const skin of ["moss", "mono", "rose", "paper"]) {
  test(`${skin} Deck and Voicing Loop use the same row playback states`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.addInitScript(s => localStorage.setItem("loop-vault:app-skin:v1", s), skin);
    await page.goto("/?p104=vault&p528Direct=1&p12=no-midi");
    async function inspect(button: Locator) {
      const paint = () => button.evaluate(async el => {
        await Promise.all(el.getAnimations().map(a => a.finished));
        const style = getComputedStyle(el);
        return [style.color, style.backgroundColor, style.borderColor, style.width, style.height];
      });
      await page.mouse.move(1, 1);
      await expect(button).toHaveAttribute("aria-pressed", "false");
      const rest = await paint();
      await button.hover();
      const hover = await paint();
      await button.click();
      await expect(button).toHaveAttribute("aria-pressed", "true");
      const stop = await paint();
      expect(stop[0]).not.toEqual(hover[0]);
      await page.mouse.move(1, 1);
      expect(await paint()).toEqual(stop);
      await button.click();
      await expect(button).toHaveAttribute("aria-pressed", "false");
      expect(await paint()).toEqual(hover);
      await page.mouse.move(1, 1);
      expect(await paint()).toEqual(rest);
      return { rest, hover, stop };
    }
    await page.locator('[data-nav="vault"]').click();
    const deck = await inspect(page.locator(".lv-vault-play-button").first());
    await page.locator('[data-nav="voicing-loop"]').click();
    expect(await inspect(page.getByTestId("voicing-loop-row-play").first())).toEqual(deck);
  });
}
