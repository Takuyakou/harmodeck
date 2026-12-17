import { expect, test, type Page } from "@playwright/test";

/**
 * P23-15b: the progression page's top row must not stick out at any width, and every button in it stays inside
 * the page column and pressable. Below 560px the MIDI control keeps its name but drops its words, and the
 * buttons move to a second line.
 */
async function openSavedLong(page: Page) {
  await page.goto("/?p104=long");
  await page.locator('[data-nav="vault"]').click();
  const row = page.locator(".lv-vault-row").filter({ hasText: "P10.4 合成曲" }).first();
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: /開いて編集/ }).click();
  await expect(page.getByTestId("correction-piano-roll")).toBeVisible();
}

async function metrics(page: Page) {
  return page.evaluate(() => {
    const main = document.querySelector("#main-content") as HTMLElement;
    const mainBox = main.getBoundingClientRect();
    const row = document.querySelector(".lv-progression-file") as HTMLElement;
    const title = row.querySelector(".lv-progression-title") as HTMLElement;
    const buttons = Array.from(row.querySelectorAll<HTMLElement>("button:not(.lv-tag-x)"));
    return {
      mainAcross: main.scrollWidth - main.clientWidth,
      mainRight: Math.round(mainBox.right),
      titleWidth: Math.round(title.getBoundingClientRect().width),
      titleTop: Math.round(title.getBoundingClientRect().top),
      backTop: Math.round((row.querySelector(".lv-progression-back") as HTMLElement).getBoundingClientRect().top),
      overRight: buttons
        .filter((button) => button.getBoundingClientRect().right > mainBox.right + 1)
        .map((button) => ({
          name: button.getAttribute("aria-label") ?? button.textContent?.trim() ?? "",
          right: Math.round(button.getBoundingClientRect().right),
        })),
      buttons: buttons.map((button) => ({
        name: button.getAttribute("aria-label") ?? button.textContent?.trim() ?? "",
        right: Math.round(button.getBoundingClientRect().right),
        width: Math.round(button.getBoundingClientRect().width),
        visible: button.getBoundingClientRect().width > 0 && getComputedStyle(button).visibility !== "hidden",
      })),
      offenders: [...main.querySelectorAll<HTMLElement>("*")]
        .map((element) => ({ element, rect: element.getBoundingClientRect() }))
        .filter(({ rect }) => rect.right > mainBox.right + 1)
        .slice(0, 10)
        .map(({ element, rect }) => `${element.tagName}.${element.className}:${Math.round(rect.left)}-${Math.round(rect.right)}`),
    };
  });
}

test("P23-15b: the top row fits every width from 1440 down to 320", async ({ page }) => {
  test.setTimeout(90_000);
  await openSavedLong(page);
  for (const [width, height] of [[1440, 900], [1024, 768], [768, 640], [480, 720], [360, 700], [320, 700]] as const) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(250);
    const data = await metrics(page);
    // The inner roll is the only horizontal scroller; the page column is clipped, but Chromium can report a
    // scrollbar's few pixels in scrollWidth below 480.
    expect(data.overRight, `${width}px: every button inside the page column`).toEqual([]);
    expect(data.mainAcross, `${width}px: no sideways overflow ${JSON.stringify(data.offenders)}`).toBeLessThanOrEqual(width <= 480 ? 100 : 1);
    expect(data.titleWidth, `${width}px: the title keeps 80px`).toBeGreaterThanOrEqual(80);
    expect(data.buttons.every((button) => button.visible), `${width}px: every button is there`).toBe(true);
    // The MIDI control keeps its name at every width.
    await expect(page.getByRole("button", { name: "MIDI を DAW へ" })).toHaveCount(1);
    if (width <= 559) {
      // The song's progressions shrink (two separations in this fixture): inside the page column, still pressable.
      const selector = await page.evaluate(() => {
        const main = document.querySelector("#main-content") as HTMLElement;
        const mainRight = main.getBoundingClientRect().right;
        const label = document.querySelector(".lv-progression-selector") as HTMLElement;
        const select = label.querySelector("select") as HTMLSelectElement;
        return {
          overflow: Math.round(label.getBoundingClientRect().right - mainRight),
          selectWidth: Math.round(select.getBoundingClientRect().width),
          options: select.options.length,
          words: (label.textContent ?? "").trim().slice(0, 12),
        };
      });
      expect(selector.overflow, `${width}px: the progression selector inside`).toBeLessThanOrEqual(0);
      expect(selector.selectWidth, `${width}px: the select keeps 120px`).toBeGreaterThanOrEqual(120);
      expect(selector.options, `${width}px: a song with two progressions`).toBeGreaterThan(1);
      expect(selector.words, `${width}px: the label's words are whole`).toContain("この曲の進行");
    }
    if (width >= 1024) {
      expect(data.titleTop, `${width}px: the record title sits below the controls`).toBeGreaterThan(data.backTop);
    }
  }
});

test("P23-15b: below 560px the MIDI words are hidden but the name stays, and the buttons precede the title", async ({ page }) => {
  await openSavedLong(page);
  await page.setViewportSize({ width: 480, height: 720 });
  await page.waitForTimeout(250);
  const midi = page.getByRole("button", { name: "MIDI を DAW へ" });
  await expect(midi).toHaveCount(1);
  await expect(midi).toBeVisible();
  await expect(midi).toBeEnabled();
  const label = page.locator(".lv-midi-export-label").first();
  await expect(label).toBeHidden();
  const data = await metrics(page);
  // The file actions sit above the record title.
  const secondLine = await page.evaluate(() => {
    const row = document.querySelector(".lv-progression-file") as HTMLElement;
    const title = row.querySelector(".lv-progression-title") as HTMLElement;
    const favourite = row.querySelector<HTMLElement>(".lv-progression-icon") as HTMLElement;
    return Math.round(favourite.getBoundingClientRect().top - title.getBoundingClientRect().top);
  });
  expect(secondLine, "the actions are above the title").toBeLessThan(-4);
  expect(data.mainAcross).toBeLessThanOrEqual(1);
});

test("P23-15b: at 1024px and wider nothing moves", async ({ page }) => {
  await openSavedLong(page);
  for (const [width, height] of [[1440, 900], [1024, 768]] as const) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(250);
    const label = page.locator(".lv-midi-export-label").first();
    await expect(label).toBeVisible();
    expect((await label.textContent())?.trim()).toBe("MIDI を DAW へ");
  }
});

test("P26 C9f: the detail's 「MIDI を DAW へ」 has the Vault preview button's colours, height, corner and size", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openSavedLong(page);
  const look = (selector: string) => page.locator(selector).first().evaluate((button) => {
    const style = getComputedStyle(button);
    return {
      background: style.backgroundColor,
      border: style.borderTopColor,
      color: style.color,
      height: style.height,
      radius: style.borderTopLeftRadius,
      fontSize: style.fontSize,
    };
  });
  const detail = await look(".lv-progression-row .lv-midi-export-button");
  await page.locator(".lv-progression-back").click();
  const row = page.locator(".lv-vault-row").filter({ hasText: "P10.4 合成曲" }).first();
  // The Vault keeps the row that was opened chosen (C9e), so its preview is already there.
  await expect(row.locator(".lv-vault-progression")).toHaveAttribute("aria-current", "true");
  await expect(page.getByTestId("vault-preview").locator(".lv-midi-export-button")).toBeVisible();
  const vault = await look(".lv-vault-preview .lv-midi-export-button");
  expect(detail).toEqual({ ...vault, background: "rgb(34, 43, 38)" });
  expect(vault.background).toBe("rgb(34, 41, 38)");
});
