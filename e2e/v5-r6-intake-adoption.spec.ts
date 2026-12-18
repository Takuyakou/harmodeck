import { createIntakeExampleMidi } from "./helpers/intakeExampleMidi";
import { expect, test } from "@playwright/test";
import { analyzeCurrentMidi, dropMidi, openApp, openCapture, openTextCapture } from "./helpers/app";

test.beforeEach(({ page }) => {
  page.on("pageerror", (error) => console.error(error.message));
  page.on("console", (message) => { if (message.type() === "error") console.error(message.text()); });
});

async function saveChart(page: Parameters<typeof openTextCapture>[0], title: string, text: string): Promise<void> {
  const capture = await openTextCapture(page, "?p528Direct=1");
  await capture.getByTestId("text-progression-input").fill(text);
  await capture.getByTestId("text-progression-name").fill(title);
  await capture.getByTestId("text-progression-save").click();
  await expect(page.locator("#main-content")).toHaveAttribute("aria-label", "Deck");
}

test("R6 dropping MIDI opens the real MIDI source picker and supports two-click A/B", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp(page);
  await openCapture(page);
  await expect(page.getByRole("button", { name: "サンプル MIDI を開く" })).toHaveCount(0);
  await expect(page.getByTestId("capture-choose-midi")).toBeVisible();
  await dropMidi(page, createIntakeExampleMidi(), "Three Parts.mid");
  const parts = page.getByTestId("pre-analysis-workspace");
  await expect(parts).toBeVisible();
  await expect(parts.locator("[data-voice-id]")).toHaveCount(3);
  await analyzeCurrentMidi(page);
  const workspace = page.getByTestId("correction-workspace");
  const cards = workspace.getByTestId("correction-card");
  await cards.nth(0).click({ button: "right" });
  await expect(workspace.getByTestId("correction-range-state")).toContainText("B を右クリック");
  await cards.nth(2).click({ button: "right" });
  await expect(workspace.getByTestId("correction-range-state")).toContainText("A–B");
  await expect(workspace.getByTestId("correction-overview-range")).toBeVisible();
  await cards.nth(1).click({ button: "right" });
  await expect(workspace.getByTestId("correction-overview-range")).toHaveCount(0);
  await cards.nth(1).click({ button: "right", modifiers: ["Alt"] });
  await expect(page.getByRole("menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(cards.nth(1)).toBeFocused();
});

test("R6 Voicing shows four preview cards without changing the full saved progression", async ({ page }) => {
  await saveChart(page, "Voicing R6 disclosure", "| Cmaj7 | Am7 | Dm7 | G7 | Fmaj7 | Em7 | A7 | Dm7 |");
  await page.locator('[data-nav="voicing-loop"]').click();
  const preview = page.getByTestId("voicing-loop-preview");
  await expect(preview.getByTestId("voicing-loop-preview-chord")).toHaveCount(4);
  await expect(preview.getByTestId("voicing-loop-preview-more-chord").first()).toBeHidden();
  await preview.getByText("全 8 コードを見る", { exact: true }).click();
  await expect(preview.getByTestId("voicing-loop-preview-more-chord").last()).toBeVisible();
  await expect(preview.getByTestId("voicing-loop-preview-chord")).toHaveCount(4);
  const facts = preview.getByTestId("voicing-loop-preview-last");
  expect((await facts.boundingBox())!.y).toBeLessThan((await preview.getByTestId("voicing-loop-preview-chords").boundingBox())!.y);
});

test("R6 Deck keeps a folder row instance through the fold and restores the overflow trigger", async ({ page }) => {
  await openApp(page, "?p104=vault");
  await page.locator('[data-nav="vault"]').click();
  const header = page.locator(".lv-folder-header").filter({ hasText: "制作中の曲 A" });
  const row = header.locator(".lv-folder-row");
  await expect(row).toBeVisible();
  const menuButton = header.getByTestId("vault-folder-menu");
  await menuButton.click();
  await expect(page.getByRole("menuitem", { name: "名前を変更" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menuButton).toBeFocused();
  if (await row.getAttribute("aria-expanded") === "false") await row.click();
  const group = page.locator(".lv-folder-drawer").filter({ hasText: "夜のスケッチ" });
  const item = group.locator(".lv-vault-row").first();
  await expect(item).toBeVisible();
  const node = await item.elementHandle();
  await row.click();
  await expect(group).toHaveAttribute("inert", "");
  await expect(item).toBeHidden();
  await row.click();
  await expect(item).toBeVisible();
  expect(await node!.evaluate((element) => element === element.closest(".lv-folder-drawer")?.querySelector(".lv-vault-row"))).toBe(true);
  await item.getByTestId("vault-row-menu").click();
  await expect(page.getByRole("menuitem", { name: /未分類/ })).toBeVisible();
  await expect(page.getByTestId("vault-preview-dates")).toHaveCount(0);
});

test("R6 saved detail retains the natural completion cursor; replay starts from the head", async ({ page }) => {
  await saveChart(page, "R6 completion", "| Cmaj7 | G7 |");
  await page.locator('[data-nav="vault"]').click();
  await page.getByTestId("vault-preview").getByRole("button", { name: "開いて編集" }).click();
  const workspace = page.getByTestId("correction-workspace");
  await workspace.getByTestId("correction-card").nth(1).click();
  const play = workspace.getByTestId("correction-play-song");
  await play.click();
  await expect(play).toHaveAttribute("aria-pressed", "true");
  const line = workspace.getByTestId("correction-playhead");
  await expect(line).toHaveAttribute("data-completed-beat", "8", { timeout: 15_000 });
  await expect(play).toHaveAttribute("aria-pressed", "false");
  await play.click();
  await expect.poll(() => page.evaluate(() => (window as Window & { __lvWorkspaceSong?: { fromBeat: number } }).__lvWorkspaceSong?.fromBeat)).toBe(0);
});

test("R6 saved progression inserts real pitches, supports drag and keyboard reorder, and saves through the existing history", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await saveChart(page, "R6 structural history", "| Cmaj7 | Dm7 | G7 |");
  await page.getByTestId("vault-preview").getByRole("button", { name: "開いて編集" }).click();
  const workspace = page.getByTestId("correction-workspace");
  const cards = workspace.getByTestId("correction-card");
  const labels = () => cards.locator("[data-full-name]").evaluateAll(nodes => nodes.map(node => node.getAttribute("data-full-name")));
  await expect.poll(labels).toEqual(["Cmaj7", "Dm7", "G7"]);
  await cards.first().click();
  await workspace.getByTestId("progression-insert-chord").click();
  const insert = page.getByRole("dialog", { name: "コードを追加" });
  await expect(insert.getByRole("textbox", { name: "コード名" })).toBeFocused();
  await insert.getByRole("textbox", { name: "コード名" }).fill("not a chord");
  await insert.getByRole("spinbutton", { name: "追加する拍数" }).fill("1");
  await insert.getByRole("button", { name: "追加", exact: true }).click();
  await expect(insert.getByRole("alert")).toContainText("コード名を確認");
  await insert.getByRole("textbox", { name: "コード名" }).fill("Am7");
  await insert.getByRole("button", { name: "追加", exact: true }).click();
  await expect(insert).toBeHidden();
  await expect.poll(labels).toEqual(["Cmaj7", "Am7", "Dm7", "G7"]);
  await expect(cards.nth(1)).toHaveAttribute("aria-pressed", "true");
  await expect(workspace.locator(".lv-cw-note").first()).toBeVisible();
  await cards.nth(3).dragTo(cards.nth(1));
  await expect.poll(labels).toEqual(["Cmaj7", "G7", "Am7", "Dm7"]);
  await workspace.getByTestId("correction-undo").click();
  await expect.poll(labels).toEqual(["Cmaj7", "Am7", "Dm7", "G7"]);
  await cards.nth(1).click();
  const step = workspace.getByRole("button", { name: "選択したカードを後ろに移動" });
  await step.focus();
  await page.keyboard.press("Enter");
  await expect.poll(labels).toEqual(["Cmaj7", "Dm7", "Am7", "G7"]);
  const overwrite = workspace.getByRole("button", { name: "上書き保存", exact: true });
  await overwrite.click();
  await expect(overwrite).toBeDisabled();
  await page.locator('[data-nav="vault"]').click();
  await page.getByTestId("vault-preview").getByRole("button", { name: "開いて編集" }).click();
  await expect.poll(labels).toEqual(["Cmaj7", "Dm7", "Am7", "G7"]);
});

test("R6 next-chord candidates have color and degree, and clicking the face only previews", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 720 });
  const capture = await openTextCapture(page, "?p528Direct=1");
  const source = capture.getByTestId("text-progression-input");
  await source.fill("| Fmaj7 | E7 | Am7 | C7 |");
  const trigger = capture.getByTestId("text-suggestion-toolbar");
  await trigger.click();
  await expect(page.getByRole("dialog", { name: "次のコード" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await capture.getByTestId("text-suggestion-ghost").click();
  const palette = page.getByRole("dialog", { name: "次のコード" });
  const face = palette.getByTestId("text-suggestion-preview").first();
  const add = palette.getByTestId("text-suggestion-add").first();
  await expect(face).toBeVisible();
  await expect(face.locator(".lv-suggestion-role")).toHaveText(/[ⅠⅡⅢⅣⅤⅥⅦ]/);
  expect(await face.locator("..").evaluate(node => getComputedStyle(node).borderTopColor !== getComputedStyle(node).borderBottomColor)).toBe(true);
  // Read both surfaces in the same animation frame while the palette enters.
  const gap = await palette.evaluate(dialog => {
    const upper = dialog.querySelector('[data-testid="text-suggestion-preview"]')!.getBoundingClientRect();
    const lower = dialog.querySelector('[data-testid="text-suggestion-add"]')!.getBoundingClientRect();
    return lower.top - upper.bottom;
  });
  expect(gap).toBeGreaterThanOrEqual(-1);
  await face.click();
  await expect(source).toHaveValue("| Fmaj7 | E7 | Am7 | C7 |");
  await palette.getByRole("button", { name: "1 小節 1" }).click();
  await add.click();
  await expect.poll(() => source.inputValue()).not.toBe("| Fmaj7 | E7 | Am7 | C7 |");
});

test("R6 intake left story and illustration respond without reflow, including reduced motion", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 640 });
  await openApp(page);
  await openCapture(page);
  const title = page.getByRole("heading", { name: /MIDI から.*コード進行を拾う/ });
  const flow = page.locator(".lv-capture-flow");
  const motif = flow.locator(".lv-capture-step-pic").first();
  const style = (target: typeof title, property: string) => target.evaluate((node, name) => getComputedStyle(node).getPropertyValue(name), property);
  const step = flow.locator(".lv-capture-step-n").first();
  const before = await flow.boundingBox();
  const color = await style(step, "background-color");
  await title.hover();
  await expect.poll(() => style(title, "transform")).not.toBe("none");
  await expect.poll(() => style(step, "background-color")).not.toBe(color);
  expect(await flow.boundingBox()).toEqual(before);
  await motif.hover();
  await expect.poll(() => style(motif, "transform")).not.toBe("none");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(() => style(motif, "transform")).toBe("none");
  await title.hover();
  await expect.poll(() => style(title, "transform")).toBe("none");
});

test("R6 MIDI drop enters real pre-analysis and stopped roll seek stays separate from play", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp(page);
  await openCapture(page);
  await expect(page.getByTestId("capture-choose-midi")).toHaveText("ファイルを選ぶ");
  // The separate Windows picker requires Tauri. Chromium exercises the production DOM drop path.
  const { createMidiFixture } = await import("./helpers/midiFixture");
  await dropMidi(page, createMidiFixture({ bars: 8, voiceCount: 3 }), "role-check.mid");
  const parts = page.getByTestId("pre-analysis-workspace");
  const toggle = parts.getByTestId("pre-analysis-playback-toggle");
  const roll = parts.getByTestId("pre-analysis-piano-roll");
  const rollBox = (await roll.boundingBox())!;
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await roll.click({ position: { x: rollBox.width / 3, y: rollBox.height / 3 } });
  const seek = await roll.getAttribute("data-playhead-beat");
  expect(Number(seek)).toBeGreaterThan(0);
  await roll.focus();
  await page.keyboard.press("ArrowRight");
  await expect(roll).toHaveAttribute("data-playhead-beat", String(Math.round(Number(seek)) + 1));
  const before = await toggle.boundingBox();
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  expect(await toggle.boundingBox()).toEqual(before);
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  expect(await toggle.boundingBox()).toEqual(before);
  expect(Number(await roll.getAttribute("data-playhead-beat"))).toBeGreaterThan(0);
});

test("R6 Voicing entry moves the record and jacket independently, never their hit area", async ({ page }) => {
  await saveChart(page, "R6 motion cover", "| Cmaj7 | Am7 | Dm7 | G7 |");
  await page.locator('[data-nav="voicing-loop"]').click();
  const preview = page.getByTestId("voicing-loop-preview");
  const album = preview.locator(".lv-vl-picker-album");
  const disc = album.locator(".lv-vl-picker-disc");
  const jacket = album.locator(".lv-vl-picker-jacket");
  await expect(album).toBeVisible();
  const area = await album.boundingBox();
  const transform = (target: typeof album) => target.evaluate(node => getComputedStyle(node).transform);
  const idle = await transform(disc);
  await album.hover();
  await expect.poll(() => transform(disc)).not.toBe(idle);
  await expect.poll(() => transform(jacket)).not.toBe("none");
  expect(await album.boundingBox()).toEqual(area);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(() => transform(disc)).toBe("none");
  await expect.poll(() => transform(jacket)).toBe("none");
  expect(await album.boundingBox()).toEqual(area);
});

test("R6 selected record gives its metadata and actual timeline a separate visual hierarchy", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await saveChart(page, "R6 visible record", "| Cmaj7 | Dm7 | G7 | Cmaj7 |");
  const preview = page.getByTestId("vault-preview");
  // v5.1: the Deck's detail shows the progression's jacket (the editor's hero below keeps its record art).
  await expect(preview.locator(".lv-pm-jacket")).toBeVisible();
  expect((await preview.boundingBox())!.width).toBeGreaterThan(348);
  const name = preview.getByRole("heading", { name: /R6 visible record/ });
  expect(await name.evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(20);
  await preview.getByRole("button", { name: "開いて編集" }).click();
  const hero = page.getByTestId("progression-record-hero");
  await expect(hero.locator(".lv-r6-art")).toBeVisible();
  await expect(hero.getByTestId("progression-title")).toContainText("R6 visible record");
  await expect(hero).toContainText("4 コード");
  await expect(page.getByTestId("correction-card-position")).toHaveText("01 / 04");
  const cards = page.getByTestId("correction-card");
  await expect(cards).toHaveCount(4);
  await expect(cards.first()).toBeVisible();
  expect(await cards.first().locator(".lv-cw-card-name").evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(24);
  await page.setViewportSize({ width: 768, height: 640 });
  await expect(hero.getByTestId("progression-title")).toBeVisible();
  await expect(page.getByTestId("correction-play-song")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
});

test("R6 analysis uses the real file identity in its record header instead of sample metadata", async ({ page }) => {
  await openApp(page);
  await openCapture(page);
  await dropMidi(page, createIntakeExampleMidi(), "Three Parts.mid");
  await analyzeCurrentMidi(page);
  const hero = page.getByTestId("capture-record-hero");
  await expect(hero.locator(".lv-r6-art")).toBeVisible();
  await expect(hero.getByRole("heading")).toHaveText(/\.mid/);
  const summary = hero.getByTestId("capture-analysis-preset-summary");
  await expect(summary).toContainText("4/4");
  await expect(summary).not.toHaveAttribute("title");
  await summary.hover();
  const tip = summary.locator(".lv-tip");
  await expect(tip).toHaveCSS("opacity", "1");
  await expect(tip).toBeInViewport({ ratio: 1 });
  await expect(tip).toHaveAttribute("data-tip", (await summary.innerText()).trim());
  await expect(hero.getByTestId("correction-review-count")).toBeVisible();
});

test("R6 named Deck folders move by keyboard and the device order survives a reload", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp(page, "?p104=vault");
  await page.locator('[data-nav="vault"]').click();
  const names = () => page.locator(".lv-folder-header .lv-folder-label").allTextContents();
  await expect.poll(names).toEqual(["制作中の曲 A", "練習用 B"]);
  const header = page.locator(".lv-folder-header").filter({ hasText: "制作中の曲 A" });
  const row = header.locator(".lv-folder-row");
  const anchor = header.getByTestId("vault-folder-menu");
  if (await row.getAttribute("aria-expanded") === "false") await row.click();
  const child = () => header.evaluate(el => el.parentElement?.nextElementSibling?.textContent ?? "");
  expect(await child()).toContain("夜のスケッチ");
  await anchor.focus();
  await page.keyboard.press("Enter");
  const menu = page.getByRole("menu");
  await expect(menu.getByRole("menuitem", { name: "上に移動", exact: true })).toBeDisabled();
  const down = menu.getByRole("menuitem", { name: "下に移動", exact: true });
  for (let i = 0; i < 6 && !(await down.evaluate(el => el === document.activeElement)); i++) await page.keyboard.press("Tab");
  await expect(down).toBeFocused();
  await page.keyboard.press("Enter");
  await expect.poll(names).toEqual(["練習用 B", "制作中の曲 A"]);
  await expect(row).toHaveAttribute("aria-expanded", "true");
  await expect(anchor).toBeFocused();
  expect(await child()).toContain("夜のスケッチ");
  await page.reload();
  await page.locator('[data-nav="vault"]').click();
  await expect.poll(names).toEqual(["練習用 B", "制作中の曲 A"]);
  expect(await child()).toContain("夜のスケッチ");
  await page.locator("#vault-search").fill("夜");
  await anchor.click();
  await expect(menu.getByRole("menuitem", { name: "上に移動", exact: true })).toBeDisabled();
  await expect(menu.getByRole("menuitem", { name: "下に移動", exact: true })).toBeDisabled();
});
