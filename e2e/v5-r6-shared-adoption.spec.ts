import { expect, test } from "@playwright/test";
import { assertNoHorizontalOverflow, openApp } from "./helpers/app";
import { openMaster } from "./helpers/master251Loop";

test("R6 common BPM stays between the two one-step controls at 768 × 640 and keeps its non-modal interactions", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 640 });
  await openApp(page);
  await page.evaluate(() => {
    localStorage.setItem("loop-vault:app-skin:v1", "paper");
  });
  await page.reload();
  const bpm = page.getByTestId("global-bpm-value");
  await expect(bpm).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-app-skin", "paper");
  await bpm.focus();
  await bpm.press("Enter");
  const menu = page.getByTestId("global-bpm-popover");
  await expect(menu).toBeVisible();
  await menu.getByRole("button", { name: "80", exact: true }).click();
  await expect(bpm).toHaveAttribute("aria-valuenow", "80");
  const [minus, value, plus] = await Promise.all([
    page.getByTestId("global-bpm-down").boundingBox(),
    bpm.boundingBox(),
    page.getByTestId("global-bpm-up").boundingBox(),
  ]);
  if (!minus || !value || !plus) throw new Error("The three BPM controls are not visible");
  expect(minus.x + minus.width).toBeLessThanOrEqual(value.x + 1);
  expect(value.x + value.width).toBeLessThanOrEqual(plus.x + 1);
  expect(Math.abs(minus.y + minus.height / 2 - (plus.y + plus.height / 2))).toBeLessThanOrEqual(1);
  await page.getByTestId("global-bpm-up").click();
  await expect(bpm).toHaveAttribute("aria-valuenow", "81");
  await bpm.focus();
  await bpm.press("ArrowDown");
  await expect(bpm).toHaveAttribute("aria-valuenow", "80");
  await bpm.press("Enter");
  await expect(menu).toBeVisible();
  await bpm.hover();
  await page.mouse.wheel(0, -80);
  await expect(bpm).toHaveAttribute("aria-valuenow", "81");
  await expect(menu).toBeVisible();
  await bpm.press("Escape");
  await expect(menu).toHaveCount(0);
  await bpm.dblclick();
  await page.getByTestId("global-bpm-input").fill("90");
  await page.getByTestId("global-bpm-input").press("Enter");
  await expect(bpm).toHaveAttribute("aria-valuenow", "90");
});

test("R6 app skins apply immediately, persist across reload and preserve app navigation", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 640 });
  await openApp(page);
  await page.locator('[data-nav="settings"]').click();
  const selector = page.getByRole("radiogroup", { name: "配色" });
  const html = page.locator("html");
  for (const [label, id, rgb] of [
    ["白墨", "mono", "#1d1c1f"], ["薄紅", "rose", "#251f25"],
    ["生成り", "paper", "#f4efe5"], ["若葉", "moss", "#1c2320"],
  ]) {
    await selector.getByRole("radio", { name: label }).click();
    await expect(html).toHaveAttribute("data-app-skin", id);
    expect(await html.evaluate(el => getComputedStyle(el).getPropertyValue("--lv-bg").trim())).toBe(rgb);
  }
  await selector.getByRole("radio", { name: "生成り" }).click();
  await page.locator('[data-nav="home"]').click();
  await expect(html).toHaveAttribute("data-app-skin", "paper");
  await page.reload();
  await expect(html).toHaveAttribute("data-app-skin", "paper");
  await expect(page.locator('[data-nav="capture"]')).toBeVisible();
  const second = await page.context().newPage();
  await second.goto("/");
  await expect(second.locator("html")).toHaveAttribute("data-app-skin", "paper");
  await page.evaluate(() => localStorage.setItem("loop-vault:app-skin:v1", "rose"));
  await expect(second.locator("html")).toHaveAttribute("data-app-skin", "rose");
  await second.close();
});

test("R6 Today's Loop follows the current beat instead of jumping back when BPM changes", async ({ page }) => {
  await page.goto("/?p104=gaps");
  const roll = page.getByTestId("home-loop-roll");
  const head = page.getByTestId("home-loop-roll-head");
  await expect(roll).toBeVisible({ timeout: 30_000 });
  await page.getByTestId("global-bpm-value").focus();
  await page.getByTestId("global-bpm-value").press("Enter");
  await page.getByTestId("global-bpm-popover").getByRole("button", { name: "80", exact: true }).click();
  await page.getByRole("button", { name: "今日のループを再生" }).click();
  const position = () => head.evaluate(el => Number(/translateX\(([\d.]+)px\)/.exec((el as HTMLElement).style.transform)?.[1] ?? 0));
  await expect.poll(position, { timeout: 15_000 }).toBeGreaterThan(35);
  const before = await position();
  const b = page.getByTestId("global-bpm-value");
  await b.focus();
  await b.press("Shift+ArrowUp");
  await expect(b).toHaveAttribute("aria-valuenow", "85");
  const after = await position();
  expect(after).toBeGreaterThanOrEqual(before - 2);
  await expect.poll(position).toBeGreaterThan(after + 12);
  await expect(page.getByTestId("home-loop-eq")).toBeVisible();
});

test("R6 vinyl pauses at its current position and lets users cue another chord without remounting", async ({ page }) => {
  await page.goto("/?p104=gaps");
  const card = page.getByTestId("home-today-loop");
  const active = card.getByTestId("home-loop-eq");
  const head = card.getByTestId("home-loop-roll-head");
  await expect(card).toBeVisible({ timeout: 30_000 });
  await card.getByRole("button", { name: "今日のループを再生" }).click();
  const position = () => head.evaluate(el => Number(/translateX\(([\d.]+)px\)/.exec((el as HTMLElement).style.transform)?.[1] ?? 0));
  await expect.poll(position, { timeout: 15_000 }).toBeGreaterThan(25);
  await card.locator(".lv-home-loop-transport").getByRole("button", { name: "一時停止", exact: true }).click();
  await expect(active).toHaveCount(0);
  await expect(head).not.toHaveAttribute("hidden");
  const paused = await position();
  await page.waitForTimeout(160);
  expect(await position()).toBeCloseTo(paused, 3);
  await card.getByRole("button", { name: "今日のループを続けて再生" }).click();
  await expect.poll(position).toBeGreaterThan(paused + 6);
  await card.locator('[data-roll-chord="2"]').click();
  await expect(card.locator('[data-home-loop-chord="2"]')).toHaveAttribute("data-current", "true");
  await card.getByRole("button", { name: "停止", exact: true }).click();
  await expect(card.getByRole("button", { name: "今日のループを再生" })).toBeVisible();
});

test("R6 Home transpose is temporary and separate from normal Deck navigation", async ({ page }) => {
  await page.goto("/?p104=gaps");
  const card = page.getByTestId("home-today-loop");
  await expect(card).toBeVisible({ timeout: 30_000 });
  const picker = card.getByRole("group", { name: "移調して聴く" });
  const notes = card.locator("[data-home-loop-chord]");
  const first = notes.first().locator(".lv-home-chip-name");
  await expect(first).toHaveText("Cmaj7");
  const original = picker.locator("button[aria-pressed='true']");
  await expect(original).toHaveCount(1);
  const originalName = (await original.getAttribute("aria-label"))!;
  expect(originalName).not.toBe("Dメジャーに移調して聴く");
  await picker.getByRole("button", { name: "Dメジャーに移調して聴く", exact: true }).click();
  await expect(first).toHaveText("Dmaj7");
  await expect(notes.first()).toHaveAccessibleDescription("試聴: Dmaj7");
  // 前へ戻す is gone from the shelf; pressing the loop's own key again brings it back.
  await expect(card.getByRole("button", { name: "前へ戻す" })).toHaveCount(0);
  // (Pressing a key plays the loop in it; the old 前へ戻す also restored the stopped 今日のループを再生 state.)
  await picker.getByRole("button", { name: originalName, exact: true }).click();
  await expect(first).toHaveText("Cmaj7");
  await expect(notes.first()).toHaveAccessibleDescription("試聴: Cmaj7");
  await expect(picker.getByRole("button", { name: originalName, exact: true })).toHaveAttribute("aria-pressed", "true");
});

test("R6 Master at 80 BPM has unwrapped inline controls and keeps its range in Paper at 768 × 640", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("loop-vault:app-skin:v1", "paper"));
  await page.setViewportSize({ width: 768, height: 640 });
  await openMaster(page, { prefs: { bpm: 80, routeId: "single" } });
  const field = page.getByTestId("master251-bpm-value");
  await expect(field).toHaveAttribute("aria-valuenow", "80");
  const spans = await page.getByTestId("master251-bpm").evaluate(el => {
    const box = (selector: string) => {
      const child = el.querySelector<HTMLElement>(selector);
      if (!child) throw new Error(selector);
      const rect = child.getBoundingClientRect();
      return { left: rect.left, right: rect.right, center: rect.top + rect.height / 2 };
    };
    return [box(".lv-global-bpm-nudge:first-child"), box(".lv-global-bpm-value"), box(".lv-global-bpm-nudge:last-child")];
  });
  expect(spans[0]!.right).toBeLessThanOrEqual(spans[1]!.left + 1);
  expect(spans[1]!.right).toBeLessThanOrEqual(spans[2]!.left + 1);
  expect(Math.max(...spans.map(span => span.center)) - Math.min(...spans.map(span => span.center))).toBeLessThanOrEqual(1);
  await field.focus();
  await field.press("Enter");
  const menu = page.getByTestId("master251-bpm-popover");
  await expect(menu).toBeVisible();
  const rect = await menu.boundingBox();
  expect(rect!.x).toBeGreaterThanOrEqual(0);
  expect(rect!.x + rect!.width).toBeLessThanOrEqual(768);
  expect(rect!.y + rect!.height).toBeLessThanOrEqual(640);
  await field.press("Escape");
  await expect(field).toBeFocused();
  await field.press("Home");
  await expect(field).toHaveAttribute("aria-valuenow", "40");
  await expect(page.getByTestId("master251-bpm-down")).toBeDisabled();
  await field.press("ArrowDown");
  await expect(field).toHaveAttribute("aria-valuenow", "40");
  await assertNoHorizontalOverflow(page);
});

test("R6 four palettes render the real shell and its feature destinations at both supported sizes", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/?p104=gaps");
  const navs = [
    ["home", "ホーム"], ["capture", "取り込む"], ["vault", "Deck"], ["voicing-loop", "Voicing Loop"],
    ["chord-dojo", "Chord Dojo"], ["bass-practice", "Bass Practice"], ["custom-drill", "Custom Drill"], ["settings", "設定"],
  ] as const;
  for (const { width, height } of [{ width: 768, height: 640 }, { width: 1440, height: 900 }]) {
    await page.setViewportSize({ width, height });
    for (const skin of ["moss", "mono", "rose", "paper"]) {
      await page.evaluate(name => {
        const key = "loop-vault:app-skin:v1";
        localStorage.setItem(key, name);
        window.dispatchEvent(new StorageEvent("storage", { key, newValue: name }));
      }, skin);
      await expect(page.locator("html")).toHaveAttribute("data-app-skin", skin);
      const contrast = await page.locator("html").evaluate(el => {
        const colors = getComputedStyle(el);
        const linear = (hex: string) => hex.match(/.{2}/g)!.map(part => {
          const v = Number.parseInt(part, 16) / 255;
          return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
        });
        const luminance = (name: string) => linear(colors.getPropertyValue(name).trim().slice(1))
          .reduce((sum, value, i) => sum + value * [0.2126, 0.7152, 0.0722][i]!, 0);
        const fg = luminance("--lv-text-secondary");
        const bg = luminance("--lv-bg");
        return (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
      });
      expect(contrast, `${skin}: secondary text on base`).toBeGreaterThanOrEqual(4.5);
      for (const [route, label] of navs) {
        const button = page.locator(`[data-nav="${route}"]`);
        await button.click();
        const main = page.locator("main#main-content");
        await expect(main, `${skin} ${width} ${label}`).toBeVisible();
        await expect(button).toHaveAttribute("aria-current", "page");
        await assertNoHorizontalOverflow(page);
        if (skin === "paper" && (route === "home" || route === "settings")) {
          await test.info().attach(`Paper-${width}-${route}`, { body: await page.screenshot({ animations: "disabled" }), contentType: "image/png" });
        }
      }
    }
  }
});

test("R6 undo of Another Loop restores the old record, transposition and exact paused or playing position", async ({ page }) => {
  await page.goto("/?p104=vault");
  const card = page.getByTestId("home-today-loop");
  const head = card.getByTestId("home-loop-roll-head");
  const actions = { swap: "他のループ", undo: "元に戻す", pause: "一時停止", resume: "今日のループを続けて再生" };
  await expect(card).toBeVisible({ timeout: 30_000 });
  const original = await card.getAttribute("data-progression-id");
  const cursor = () => head.evaluate(el => Number(/translateX\(([\d.]+)px\)/.exec((el as HTMLElement).style.transform)?.[1] ?? 0));
  await card.getByRole("button", { name: "Dメジャーに移調して聴く", exact: true }).click();
  await card.locator('[data-roll-chord="1"]').click();
  await expect(card.locator('[data-home-loop-chord="1"]')).toHaveAttribute("data-current","true");
  await card.locator(".lv-home-loop-transport").getByRole("button", { name: actions.pause, exact: true }).click();
  await expect(head).not.toHaveAttribute("hidden");
  const parked = await cursor();
  expect(parked).toBeGreaterThan(50);
  const chord = card.locator('[data-home-loop-chord="1"] .lv-home-chip-name');
  const label = await chord.innerText();
  expect(label.trim()).not.toBe("");
  await card.getByRole("button", { name: actions.swap }).click();
  await expect(card).not.toHaveAttribute("data-progression-id", original ?? "");
  await expect(card.getByRole("button", { name: "今日のループを再生", exact: true })).toBeVisible();
  await page.getByRole("button", { name: actions.undo, exact: true }).last().click();
  await expect(card).toHaveAttribute("data-progression-id", original ?? "");
  await expect(card.getByRole("button", { name: actions.resume, exact: true })).toBeVisible();
  await expect(chord).toHaveText(label, { useInnerText: true });
  expect(await cursor()).toBeCloseTo(parked, 2);

  await card.getByRole("button", { name: actions.resume, exact: true }).click();
  await expect.poll(cursor).toBeGreaterThan(parked + 6);
  await card.getByRole("button", { name: actions.swap }).click();
  await expect(card).not.toHaveAttribute("data-progression-id", original ?? "");
  await expect(card.locator(".lv-home-loop-transport").getByRole("button", { name: actions.pause, exact: true })).toBeVisible();
  await page.getByRole("button", { name: actions.undo, exact: true }).last().click();
  await expect(card).toHaveAttribute("data-progression-id", original ?? "");
  await expect(card.locator(".lv-home-loop-transport").getByRole("button", { name: actions.pause, exact: true })).toBeVisible();
  await expect.poll(cursor).toBeGreaterThan(parked + 6);
  await expect(chord).toHaveText(label, { useInnerText: true });
});

test("R6 Home keyboard shortcuts work from the page without taking over the BPM popover", async ({ page }) => {
  await page.goto("/?p104=vault");
  const main = page.locator("#main-content");
  const card = page.getByTestId("home-today-loop");
  await expect(card).toBeVisible({ timeout: 30_000 });
  await main.focus();
  await page.keyboard.press("Space");
  await expect(card.locator(".lv-home-loop-transport").getByRole("button", { name: "一時停止", exact: true })).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(card.locator('[data-home-loop-chord="1"]')).toHaveAttribute("data-current","true");
  const bpm = page.getByTestId("global-bpm-value");
  await bpm.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("global-bpm-popover")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("global-bpm-popover")).toHaveCount(0);
  await expect(card.locator(".lv-home-loop-transport").getByRole("button", { name: "一時停止", exact: true })).toBeVisible();
  await main.focus();
  await page.keyboard.press("Space");
  await expect(card.getByRole("button", { name: "今日のループを続けて再生" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(card.getByRole("button", { name: "今日のループを再生", exact: true })).toBeVisible();
  const resume = page.getByTestId("home-continue").getByRole("button", { name: "続ける", exact: true });
  await expect(resume).toBeVisible();
  await main.focus();
  await page.keyboard.press("Enter");
  await expect(card).toHaveCount(0);
});
