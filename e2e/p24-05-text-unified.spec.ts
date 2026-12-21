import { expect, test, type Page } from "@playwright/test";
import { openTextCapture, chooseTextSetting, openApp } from "./helpers/app";

// V432-R H (V431s E-2): the tests of this file run side by side; alone with --workers=6, three runs in a row were green.
test.describe.configure({ mode: "parallel" });


/**
 * P24-05 05-c: the one text intake, end to end — the design's three screens (empty / pasted / errors),
 * the normalising band, the row faces, the two-way card selection, the error list and the photos.
 */
const MAIN = [
  "夜あけの坂道",
  "",
  "[Aメロ]",
  "| Fmaj7 | Em7 A7 | Dm7 G7 | Cmaj7 |",
  "坂の上まで 風がのぼる",
  "まだ眠たい 街をぬけて",
  "",
  "[サビ]",
  "｜　Ｆmaj7　　G7 ｜　Em7　　Am7 ｜",
  "手をふるよ 朝のひかりに",
  "| Dm7 G7 | C△7 C7 |",
  "きみの声が まだ聞こえる",
].join("\n");

const ERRORS = [
  "| Dm7 G7 | Cmaj7 Am7 |",
  "| Fmaj7 Xm7 | G7 |",
  "| Em7 Am7 | Hm7 G7 |",
  "| Fmaj7 G7 | Cmaj7 |",
].join("\n");

const captureOf = (page: Page) => page.getByTestId("text-progression-capture");
const inputOf = (page: Page) => captureOf(page).getByTestId("text-progression-input");

/** Hovers a line of the editor by its y position (the rows themselves do not take the pointer). */
async function hoverLine(page: Page, line: number) {
  const frame = captureOf(page).getByTestId("text-intake-editor");
  const box = (await frame.boundingBox())!;
  await page.mouse.move(box.x + Math.min(200, box.width / 2), box.y + 8 + 28 * (line - 0.5));
}

test("1: the empty screen shows the example and the writing face (four dotted bars, no quick reference)", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const capture = await openTextCapture(page);
  const input = inputOf(page);
  // V433 U20: the box also says how a chart of several progressions is written.
  expect(await input.getAttribute("placeholder")).toBe("例: | Fmaj7 | Em7 A7 | Dm7 G7 | Cmaj7 |\n--- の行で区切ると、まとめて保存できます");
  await expect(capture.getByText("書く、または貼り付ける", { exact: true })).toBeVisible();
  await expect(capture.getByText("コード譜をそのまま貼っても読めます。歌詞の行は自動で読み飛ばします。", { exact: true })).toBeVisible();
  await expect(capture.getByTestId("text-empty-bar")).toHaveCount(4);
  // P24-07 item 2: the quick reference is gone; the same words are in the 「?」 help.
  await expect(capture.getByTestId("text-writing-guide")).toHaveCount(0);
  await expect(capture.getByText("書き方の早見")).toHaveCount(0);
  await expect(capture.getByTestId("text-progression-save")).toBeDisabled();
  await expect(capture.getByTestId("text-transport-primary")).toBeDisabled();
  // The design asks for no 「why it cannot be used」 sentence on the empty screen.
  await expect(capture.locator("#text-progression-save-reason")).toHaveCount(0);
  await expect(capture.getByTestId("text-save-blocked-hint")).toHaveCount(0);
  await expect(page.getByText("コードを入れると聴けます")).toHaveCount(0);
  await expect(page.getByText("コードを入れると保存できます")).toHaveCount(0);
});

test("2: the pasted lyric chart reads 5 skipped lines, 2 headings, 8 bars and 14 chords, and replaces in 5 lines", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const capture = await openTextCapture(page);
  await inputOf(page).fill(MAIN);
  const band = capture.getByTestId("text-normalize-band");
  await expect(band).toContainText("コード譜として読みました。");
  await expect(band).toContainText("歌詞らしい 5 行を読み飛ばし");
  await expect(capture.locator("[data-layer='over'] [data-line-kind='skipped']")).toHaveCount(5);
  await expect(capture.locator("[data-layer='over'] [data-line-kind='heading']")).toHaveCount(2);
  await expect(capture.getByTestId("text-preview-heading")).toHaveCount(2);
  await expect(capture.getByTestId("text-preview-heading").nth(0)).toHaveText("Aメロ");
  await expect(capture.getByTestId("text-preview-heading").nth(1)).toHaveText("サビ");
  await expect(capture.getByTestId("extended-text-bar")).toHaveCount(8);
  await expect(capture.getByTestId("text-preview-band")).toHaveCount(14);
  await expect(capture.getByTestId("text-preview-count")).toHaveText("8 小節 · 14 コード");
  // The row faces and the legend (the design's input pane).
  await expect(capture.locator("[data-layer='over'] [data-line-kind='skipped']").first()).toContainText("歌詞");
  await expect(capture.locator("[data-layer='over'] [data-line-kind='heading']").first()).toContainText("見出し");
  await expect(capture.getByTestId("text-intake-legend")).toContainText("コードの行");
  await expect(capture.getByTestId("text-intake-legend")).toContainText("読み飛ばした行");
  await expect(capture.getByTestId("text-intake-legend")).toContainText("表記をそろえた所");
  // A normalised spelling keeps a dotted underline and the reading as its tooltip.
  await expect(capture.locator("[data-changed='true']").first()).toBeVisible();
  // Replace with the cleaned text, then put the 12 lines back.
  await capture.getByTestId("text-normalize-replace").click();
  await expect(inputOf(page)).toHaveValue("[Aメロ]\n| Fmaj7 | Em7 A7 | Dm7 G7 | Cmaj7 |\n[サビ]\n| Fmaj7 G7 | Em7 Am7 |\n| Dm7 G7 | Cmaj7 C7 |");
  await expect(capture.getByTestId("text-normalize-band")).toContainText("整えたテキストに置き換えました。");
  await expect(capture.getByTestId("text-normalize-band")).toContainText("12 行 → 5 行。音は変わっていません。");
  await capture.getByTestId("text-normalize-undo").click();
  await expect(inputOf(page)).toHaveValue(MAIN);
});

test("3: 「コードとして読む」 turns a skipped line into a code line", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const capture = await openTextCapture(page);
  await inputOf(page).fill("夜あけ\n| C |");
  await expect(capture.locator("[data-layer='over'] [data-line-kind='skipped']")).toHaveCount(1);
  await hoverLine(page, 1);
  const readAsCode = capture.getByTestId("text-read-as-code");
  await expect(readAsCode).toBeVisible();
  await readAsCode.click();
  await expect(capture.locator("[data-layer='over'] [data-line-kind='skipped']")).toHaveCount(0);
  await expect(capture.locator("[data-layer='over'] [data-line-kind='code']")).toHaveCount(2);
  // The line is read now, so the grammar says why its words are not chords.
  await expect(capture.getByTestId("text-progression-diagnostics")).toContainText("「夜あけ」");
  await expect(inputOf(page)).toHaveValue("夜あけ\n| C |");
});

test("4: the preview card and the input's characters select each other", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const capture = await openTextCapture(page);
  const input = inputOf(page);
  await input.fill("| Cmaj7 Am7 | Dm7 G7 |");
  const am = capture.getByTestId("text-preview-band").filter({ hasText: "Am7" });
  await am.click();
  expect(await input.evaluate((element: HTMLTextAreaElement) => element.value.slice(element.selectionStart, element.selectionEnd))).toBe("Am7");
  await expect(capture.locator("[data-layer='under'] [data-selected-token='true']").first()).toHaveText("Am7");
  // Clicking the typed characters selects the same card and its row.
  const token = capture.locator("[data-layer='over'] [data-mark='token']").filter({ hasText: /^Dm7$/ }).first();
  await token.click();
  expect(await input.evaluate((element: HTMLTextAreaElement) => element.value.slice(element.selectionStart, element.selectionEnd))).toBe("Dm7");
  await expect(capture.getByTestId("text-preview-band").filter({ hasText: "Dm7" })).toHaveAttribute("data-selected", "true");
  await expect(capture.getByTestId("text-card-dock").getByTestId("text-dock-name")).toContainText("Dm7");
});

test("5: the two errors are named, only H→B can be fixed, and the readable cards still play", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const capture = await openTextCapture(page);
  await inputOf(page).fill(ERRORS);
  await chooseTextSetting(capture, "text-progression-key", "C major");
  await expect(capture.getByTestId("text-progression-diagnostics")).toContainText("直す所が 2 か所あります");
  const items = capture.getByTestId("text-progression-diagnostics").locator("li");
  await expect(items).toHaveCount(2);
  await expect(items.nth(0)).toContainText("2 行目 · 3 小節目");
  await expect(items.nth(0)).toContainText("Xm7");
  await expect(items.nth(0).getByTestId("text-diagnostic-fix")).toHaveCount(0);
  await expect(items.nth(1)).toContainText("3 行目 · 6 小節目");
  await expect(items.nth(1)).toContainText("Hm7");
  await expect(capture.getByTestId("text-preview-count")).toHaveText("8 小節のうち 6 小節は読めています");
  await expect(capture.getByTestId("text-preview-card-error")).toHaveCount(2);
  // The unreadable card shows 「読めません」; the readable Fmaj7 next to it still plays.
  await expect(capture.getByTestId("text-preview-card-error").first()).toContainText("読めません");
  await capture.getByTestId("text-preview-band").filter({ hasText: "Fmaj7" }).first().click();
  await expect(capture.getByTestId("text-card-dock").getByTestId("text-dock-name")).toContainText("Fmaj7");
  // 「ここへ移動」 selects the typed text.
  await items.nth(0).getByTestId("text-diagnostic-move").click();
  expect(await inputOf(page).evaluate((element: HTMLTextAreaElement) => element.value.slice(element.selectionStart, element.selectionEnd))).toBe("Xm7");
  // 「Bm7 に直す」 rewrites only that word.
  await items.nth(1).getByTestId("text-diagnostic-fix").click();
  await expect(inputOf(page)).toHaveValue("| Dm7 G7 | Cmaj7 Am7 |\n| Fmaj7 Xm7 | G7 |\n| Em7 Am7 | Bm7 G7 |\n| Fmaj7 G7 | Cmaj7 |");
  await expect(capture.getByTestId("text-progression-diagnostics")).toContainText("直す所が 1 か所あります");
  await expect(capture.getByTestId("text-preview-card-error")).toHaveCount(1);
  // The save line says how many places are left and the save stays closed.
  await expect(capture.getByTestId("text-save-error-count")).toHaveText("直す所が 1 か所あります");
  await expect(capture.getByTestId("text-progression-save")).toBeDisabled();
});

test("C12s: the red row's background stays on the under layer, so the selection and caret show", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const capture = await openTextCapture(page);
  await inputOf(page).fill("| Amaj9 Xm7 |");
  const diagnostic = capture.getByTestId("text-progression-diagnostics").locator("li").first();
  await expect(diagnostic).toBeVisible();
  await diagnostic.getByTestId("text-diagnostic-move").click();
  const colours = await page.evaluate(() => {
    const row = (layer: string) => document.querySelector<HTMLElement>(`[data-layer="${layer}"] [data-line="1"]`)!;
    return {
      over: getComputedStyle(row("over")).backgroundColor,
      under: getComputedStyle(row("under")).backgroundColor,
    };
  });
  expect(colours.over).toBe("rgba(0, 0, 0, 0)");
  expect(colours.under).toBe("rgb(66, 27, 34)");
  await page.screenshot({ path: "p89-generated/P26-C12/text-red-row-selection-1440x900.png" });
  // A click in the line puts the caret there (the over layer must not cover it).
  const line = page.locator('[data-layer="over"] [data-line="1"]');
  const box = (await line.boundingBox())!;
  await page.mouse.click(box.x + 120, box.y + box.height / 2);
  await page.screenshot({ path: "p89-generated/P26-C12/text-red-row-cursor-1440x900.png" });
});

test("C12y: a text save says 保存しました in the button and shows no toast", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const capture = await openTextCapture(page);
  const save = capture.getByTestId("text-progression-save");
  await expect(page.locator(".lv-toast")).toHaveCount(0);
  await inputOf(page).fill("| C | F | G |");
  await chooseTextSetting(capture, "text-progression-key", "C major");
  await capture.getByTestId("text-progression-name").fill("C12y 練習できる進行");
  await save.click();
  await expect(page.locator("#main-content")).toHaveAttribute("aria-label", "Deck"); // V432-2 U16: the screen word is Deck now (was Vault)
  await expect(page.locator(".lv-toast")).toHaveCount(0);
  await page.locator('[data-nav="capture"]').click();
  await page.getByTestId("capture-input-mode").getByRole("button", { name: /テキスト/ }).click();

  // A practice-incompatible text also saves without a toast.
  await inputOf(page).fill("| C Dm G7 F Am |");
  await capture.getByTestId("text-progression-name").fill("C12y 練習できない進行");
  await save.click();
  await expect(page.locator("#main-content")).toHaveAttribute("aria-label", "Deck"); // V432-2 U16: the screen word is Deck now (was Vault)
  await expect(page.locator(".lv-toast")).toHaveCount(0);
});

test("C12r: the text loop starts on, and an off choice survives a sound change", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const capture = await openTextCapture(page);
  await inputOf(page).fill("| C | F | G |");
  const loop = capture.getByTestId("text-transport-loop");
  await expect(loop).toHaveAttribute("aria-pressed", "true");
  await loop.click();
  await expect(loop).toHaveAttribute("aria-pressed", "false");
  for (const sound of ["electric-piano", "piano", "electric-piano"]) {
    await page.locator(`button[data-value="${sound}"]`).click();
    await expect(loop, sound).toHaveAttribute("aria-pressed", "false");
  }
});

test("C12q: the name field is 320px wide and the footer stays on one line", async ({ page }) => {
  test.setTimeout(120_000);
  for (const [width, height] of [[1440, 900], [1280, 720], [1024, 720]] as const) {
    await page.setViewportSize({ width, height });
    const capture = await openTextCapture(page);
    await inputOf(page).fill("| C | F | G |");
    const measured = await capture.getByTestId("text-progression-name").evaluate((input) => {
      const box = input.getBoundingClientRect();
      const footer = input.closest("footer")!;
      const tops = [...footer.children].map((child) => Math.round(child.getBoundingClientRect().top));
      return {
        width: Math.round(box.width),
        scroll: footer.scrollWidth,
        client: footer.clientWidth,
        spread: Math.max(...tops) - Math.min(...tops),
      };
    });
    expect(measured.width, `${width}: name field`).toBe(320);
    expect(measured.scroll, `${width}: no sideways overflow`).toBeLessThanOrEqual(measured.client + 1);
    expect(measured.spread, `${width}: one line`).toBeLessThanOrEqual(2);
  }
});

test("C12p: Am6/9 is one readable card with no place to fix", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const capture = await openTextCapture(page);
  await inputOf(page).fill("| Amaj9 Am6/9 |");
  await expect(capture.getByTestId("text-progression-diagnostics")).toHaveCount(0);
  await expect(capture.getByTestId("text-save-error-count")).toHaveCount(0);
  await expect(capture.getByTestId("text-progression-save")).toBeEnabled();
  await expect(capture.getByTestId("text-preview-band").filter({ hasText: "Am6/9" })).toHaveCount(1);
  await expect(capture.getByTestId("text-preview-card-error")).toHaveCount(0);
});

test("6: three and five chords in a bar are read (no error), equally divided", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const capture = await openTextCapture(page);
  await inputOf(page).fill("| C Dm G7 |\n| C Dm G7 F Am |");
  await expect(capture.getByTestId("text-progression-diagnostics")).toHaveCount(0);
  await expect(capture.getByTestId("extended-text-bar")).toHaveCount(2);
  await expect(capture.getByTestId("text-preview-band")).toHaveCount(8);
  await expect(capture.getByTestId("text-progression-save")).toBeEnabled();
});

test("7: 3/4 can be chosen and saved", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const capture = await openTextCapture(page);
  await chooseTextSetting(capture, "text-progression-meter", "3/4");
  await expect(capture.getByTestId("text-progression-meter")).toHaveAttribute("data-value","3/4");
  await inputOf(page).fill("| C | Dm |");
  await expect(capture.getByTestId("extended-text-bar")).toHaveCount(2);
  await expect(capture.getByTestId("text-progression-save")).toBeEnabled();
  await capture.getByTestId("text-progression-save").click();
  await expect(page.locator("#main-content")).toHaveAttribute("aria-label", "Deck"); // V432-2 U16: the screen word is Deck now (was Vault)
  await page.locator('[data-nav="capture"]').click();
  await page.getByTestId("capture-input-mode").getByRole("button", { name: /テキスト/ }).click();
});

test("8: P25-03 C12: 「音を細かく直す」 is gone for every way of writing", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const capture = await openTextCapture(page);
  for (const text of ["| C Dm |", "| C Dm G7 |"]) {
    await inputOf(page).fill(text);
    await expect(capture.getByTestId("text-preview-band").first()).toBeVisible();
    await expect(capture.getByTestId("text-progression-convert")).toHaveCount(0);
  }
  await chooseTextSetting(capture, "text-progression-meter", "3/4");
  await inputOf(page).fill("| C |");
  await expect(capture.getByTestId("text-progression-convert")).toHaveCount(0);
});

// ---- e2e/p25-v24-fixes.spec.ts: moved here in P26 B3. ----

/** P25 V24: the fixes the lead's check 4 asked for (palette, band, help, transport). */
const V24_PROGRESSION = "[Aメロ]\n| Fmaj7 | Em7 A7 | Dm7 G7 | Cmaj7 |";

async function v24TextCapture(page: Page, width = 1440, height = 900, text = V24_PROGRESSION) {
  await page.setViewportSize({ width, height });
  await openApp(page);
  await page.locator('[data-nav="capture"]').click();
  await page.getByTestId("capture-input-mode").getByRole("button", { name: "テキスト" }).click();
  const capture = page.getByTestId("text-progression-capture");
  await capture.getByTestId("text-progression-input").fill(text);
  await page.evaluate(() => document.fonts.ready);
  return capture;
}

test("V24-1/2 the palette shows the card's degrees and chord names", async ({ page }) => {
  const capture = await v24TextCapture(page, 1440, 900, "| C7 |");
  await capture.getByTestId("text-suggestion-ghost").click();
  const palette = page.getByRole("dialog", { name: "次のコード" });
  await expect(palette).toBeVisible();
  const first = palette.getByTestId("text-suggestion-preview").first();
  // The degree is a roman numeral (not the old semitone+1 number) and the name uses ♯/♭.
  await expect(first.locator("span").first()).toHaveText(/[ⅠⅡⅢⅣⅤⅥⅦ]/);
  const keyChord = palette.getByTestId("text-key-chord-preview").first();
  await expect(keyChord.locator("span").first()).toHaveText(/[ⅠⅡⅢⅣⅤⅥⅦ]/);
  // C7 never comes back (same root), so the old C7sus4 candidate is gone.
  await expect(palette.getByTestId("text-suggestion-preview").filter({ hasText: "C7sus4" })).toHaveCount(0);
});

test("V24-5/6 the palette is inside the preview and the open bar is one cell", async ({ page }) => {
  for (const [width, height] of [[1024, 720], [1280, 720], [1440, 900]] as const) {
    const capture = await v24TextCapture(page, width, height);
    await capture.getByTestId("text-suggestion-ghost").click();
    const palette = page.getByRole("dialog", { name: "次のコード" });
    await expect(palette).toBeVisible();
    await page.waitForTimeout(450);
    const preview = capture.getByTestId("standard-text-preview-scroll");
    const [box, frame] = await Promise.all([palette.boundingBox(), preview.boundingBox()]);
    expect(box).not.toBeNull();
    expect(frame).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(frame!.x + 13.5);
    expect(box!.x + box!.width).toBeLessThanOrEqual(frame!.x + frame!.width - 13.5);
    // V26-1: the sides are the preview's frame; the height is the working area (to 12px above the window's bottom).
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.y + box!.height).toBeLessThanOrEqual((page.viewportSize()?.height ?? 0) - 12 + 0.5);
    // A 2-beat chord stays in the open bar: one dashed cell holding the card and the remaining +.
    await palette.getByRole("button", { name: "2 拍 2" }).click();
    await palette.getByTestId("text-suggestion-add").first().click();
    const cell = capture.getByTestId("text-suggestion-ghost");
    const cellBox = (await cell.boundingBox())!;
    const card = cell.locator("[data-pending='true']").first();
    const plus = cell.getByRole("button", { name: "次のコードを足す" });
    const cardBox = (await card.boundingBox())!;
    const plusBox = (await plus.boundingBox())!;
    expect(cardBox.x).toBeGreaterThanOrEqual(cellBox.x);
    expect(plusBox.x + plusBox.width).toBeLessThanOrEqual(cellBox.x + cellBox.width + 0.5);
    await page.keyboard.press("Escape");
    await capture.getByTestId("text-progression-input").fill("");
  }
});

test("V24-8 the help face reaches the window bottom and its inside scrolls", async ({ page }) => {
  const capture = await v24TextCapture(page);
  await capture.getByTestId("text-help").click();
  const face = page.getByTestId("text-help-face");
  await expect(face).toBeVisible();
  await page.waitForTimeout(250);
  const box = (await face.boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(901);
  expect(box.y + box.height).toBeGreaterThanOrEqual(888);
  await face.evaluate((element) => { element.scrollTop = element.scrollHeight; });
  await expect(face.getByText("元に戻す(入力欄の外でも)")).toBeVisible();
});

test("V24-9 the band's header items do not overlap", async ({ page }) => {
  const capture = await v24TextCapture(page, 1024, 720);
  await capture.locator("[data-testid='text-preview-band']").first().click();
  const head = page.getByTestId("text-dock-head");
  await expect(head).toBeVisible();
  for (const [width, height] of [[768, 640], [1024, 720], [1280, 720], [1440, 900]] as const) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => document.fonts.ready);
    const boxes = await head.evaluate((element) => [...element.children]
      .map((child) => child.getBoundingClientRect())
      .filter((rect) => rect.width > 0 && rect.height > 0)
      .map((rect) => ({ left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom })));
    for (let i = 0; i < boxes.length; i += 1) {
      for (let j = i + 1; j < boxes.length; j += 1) {
        const a = boxes[i]!;
        const b = boxes[j]!;
        const overlap = a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
        expect(overlap, `${width}: ${i} and ${j} overlap`).toBe(false);
      }
    }
  }
});

test("V24-11 the transport has no 「1 / N 小節」; the playhead line marks the bar", async ({ page }) => {
  const capture = await v24TextCapture(page, 1440, 900, Array.from({ length: 8 }, () => "| Cmaj7 |").join("\n"));
  await expect(capture.getByTestId("text-transport-position")).toHaveCount(0);
  await capture.getByTestId("text-transport-primary").click();
  await expect(capture.locator("[data-testid='extended-text-bar'][data-playhead-visible='true']").first()).toBeVisible();
});

async function v24Loop(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?p527Status=p533-rules");
  await page.evaluate(() => document.fonts.ready);
  await page.locator('[data-nav="voicing-loop"]').click();
  await page.getByLabel("カウントイン").selectOption("0");
  return page.getByTestId("voicing-loop-transport-primary");
}

test("V25-8 Space starts and pauses wherever the focus is, and presses nothing", async ({ page }) => {
  const primary = await v24Loop(page);
  await expect(primary).toContainText("開始");
  // V411-02 §4-2-1: 開始 says what it does; the chip that repeated the Space key is gone.
  await expect(page.getByRole("button", { name: "開始", exact: true })).not.toHaveAttribute("title");
  await expect(page.getByRole("button", { name: "開始", exact: true }).locator(".lv-tip")).toHaveCount(0);
  const fingering = page.getByRole("button", { name: "運指", exact: true });
  const card = page.getByTestId("voicing-loop-event").nth(2);
  const places = [
    { name: "a button", focus: () => fingering.focus() },
    { name: "a card", focus: () => card.focus() },
    { name: "a plain button", focus: () => page.getByRole("radio", { name: "覚える（Voicing表示）" }).focus() },
  ];
  for (const place of places) {
    await place.focus();
    const checkedBefore = await fingering.getAttribute("aria-pressed");
    const pressedBefore = await card.getAttribute("aria-pressed");
    await page.keyboard.press("Space");
    await expect(primary, place.name).toContainText("一時停止");
    await page.keyboard.press("Space");
    await expect(primary, place.name).toContainText("再開");
    // The focused button was not pressed by the Space.
    expect(await fingering.getAttribute("aria-pressed"), place.name).toBe(checkedBefore);
    expect(await card.getAttribute("aria-pressed"), place.name).toBe(pressedBefore);
  }
  // Inside the 「形 ▼」 menu (it needs 自動生成).
  await page.getByTestId("voicing-loop-source-group").locator("summary").click();
  await page.getByRole("radio", { name: "自動生成", exact: true }).click();
  await page.getByTestId("voicing-loop-shape-button").click();
  const menu = page.getByTestId("voicing-loop-shape-menu");
  await menu.getByRole("switch").first().focus();
  const smooth = await menu.getByRole("switch").first().getAttribute("aria-checked");
  await page.keyboard.press("Space");
  await expect(primary).toContainText("一時停止");
  expect(await menu.getByRole("switch").first().getAttribute("aria-checked")).toBe(smooth);
  await page.keyboard.press("Escape");
});

test("V25-8 Space works while the loop is playing (it keeps re-rendering); Enter still presses; Shift does nothing", async ({ page }) => {
  const primary = await v24Loop(page);
  await page.getByRole("button", { name: "開始", exact: true }).click();
  await expect(primary).toContainText("一時停止");
  await page.waitForTimeout(400);
  await page.keyboard.press("Space");
  await expect(primary).toContainText("再開");
  await page.keyboard.down("Shift");
  await page.keyboard.up("Shift");
  await expect(primary).toContainText("再開");
  // Enter on the focused button presses it.
  const fingering = page.getByRole("button", { name: "運指", exact: true });
  const before = await fingering.getAttribute("aria-pressed");
  await fingering.focus();
  await page.keyboard.press("Enter");
  await expect(fingering).not.toHaveAttribute("aria-pressed", before!);
});

test("V25-10 Space does nothing inside a text field", async ({ page }) => {
  const primary = await v24Loop(page);
  // A text field that really exists (the BPM field, or else the Ctrl+K search); no field fails the test.
  let input = page.locator("input[type='text']:visible, input[type='number']:visible, input:not([type]):visible, textarea:visible").first();
  if (await input.count() === 0) {
    await page.keyboard.press("Control+k");
    input = page.getByRole("dialog", { name: "探す" }).locator("input").first();
  }
  await expect(input).toBeVisible();
  await input.focus();
  await expect(input).toBeFocused();
  await page.keyboard.press("Space");
  await expect(primary).toContainText("開始");
  await page.keyboard.press("Escape");
});

// ---- e2e/p25-v25-fixes.spec.ts: moved here in P26 B3. ----

/** P25 V25: the fixes the lead's check 5 asked for (band keys and note names, the palette's rows and frame, the help table). */
async function v25TextCapture(page: Page, width: number, height: number, text: string) {
  await page.setViewportSize({ width, height });
  await openApp(page);
  await page.locator('[data-nav="capture"]').click();
  await page.getByTestId("capture-input-mode").getByRole("button", { name: "テキスト" }).click();
  const capture = page.getByTestId("text-progression-capture");
  await capture.getByTestId("text-progression-input").fill(text);
  await page.evaluate(() => document.fonts.ready);
  return capture;
}

test("V25-1/2 the band's note names spell the tension from the chord's degree (Em7 rootless: F♯, not G♭)", async ({ page }) => {
  const capture = await v25TextCapture(page, 1440, 900, "| Fmaj7 | Em7 A7 | Dm7 G7 | Cmaj7 |");
  await capture.locator('[data-testid="text-preview-band"][data-chord="Em7"]:visible').first().click();
  const dock = capture.getByTestId("text-card-dock");
  await expect(dock).toBeVisible();
  await dock.locator("[data-shape='rootless']").click();
  const notes = dock.getByTestId("text-dock-notes");
  await expect(notes).toContainText("F♯");
  await expect(notes).not.toContainText("G♭");
});

test("C10f: Key: D major Dmaj7 names the 7th C♯4, not the root's D♭4", async ({ page }) => {
  const capture = await v25TextCapture(page, 1440, 900, "Key: D major\n| Dmaj7 |");
  await capture.locator('[data-testid="text-preview-band"]:visible').first().click();
  const dock = capture.getByTestId("text-card-dock");
  await expect(dock).toBeVisible();
  await expect(dock.getByTestId("text-dock-notes")).toHaveText("D3 · C♯4 · F♯4 · A4");
});

test("V25-3 the key-chord row listens (no text change); its + adds", async ({ page }) => {
  const capture = await v25TextCapture(page, 1440, 900, "| Cmaj7 | Am7 |");
  const input = capture.getByTestId("text-progression-input");
  await capture.getByTestId("text-suggestion-ghost").click();
  const palette = page.getByRole("dialog", { name: "次のコード" });
  await expect(palette).toBeVisible();
  const before = await input.inputValue();
  await palette.getByTestId("text-key-chord-preview").first().click();
  expect(await input.inputValue()).toBe(before);
  await expect(palette.getByTestId("text-key-chord-preview").first()).toBeVisible();
  await palette.getByTestId("text-key-chord-add").first().click();
  await expect.poll(async () => (await input.inputValue()).length).toBeGreaterThan(before.length);
});

test("V25-4 one key: the screen's A minor heads the chords and reads the degrees of every candidate", async ({ page }) => {
  const capture = await v25TextCapture(page, 1440, 900, "| Fmaj7 | E7 | Am7 | C7 |");
  await capture.getByTestId("text-suggestion-ghost").click();
  const palette = page.getByRole("dialog", { name: "次のコード" });
  await expect(palette).toBeVisible();
  // V420-REL 1-6: the graded fit reads this progression as F major (was A minor before the fit).
  await expect(palette).toContainText("F メジャーのコード");
  const fmaj7 = palette.getByTestId("text-key-chord-preview").filter({ hasText: "Fmaj7" }).first();
  await expect(fmaj7.locator("span").first()).toContainText("Ⅰ");
});

test("V25-7 the help lists Ctrl+Z once", async ({ page }) => {
  const capture = await v25TextCapture(page, 1440, 900, "| Cmaj7 |");
  await capture.getByTestId("text-help").click();
  const face = page.getByTestId("text-help-face");
  await expect(face).toBeVisible();
  await expect(face.getByText("元に戻す(入力欄の外でも)")).toHaveCount(1);
  await expect(face.getByText("1 つ戻す(入力欄の外)")).toHaveCount(0);
});

for (const [width, height] of [[1024, 720], [1280, 720], [1440, 900]] as const) {
  for (const place of ["top", "middle", "bottom"] as const) {
    test(`V25-6 the palette's header and × stay in sight, every row can be reached (${width}, + at the ${place})`, async ({ page }) => {
      const bars = place === "top" ? 1 : place === "middle" ? 9 : 24;
      const capture = await v25TextCapture(page, width, height, Array.from({ length: bars }, (_, index) => ["| Cmaj7 |", "| Am7 |", "| Dm7 |", "| G7 |"][index % 4]).join("\n"));
      const ghost = capture.getByTestId("text-suggestion-ghost");
      const scroller = capture.getByTestId("standard-text-preview-scroll");
      if (place === "middle") await scroller.evaluate((element) => { element.scrollTop = (element.scrollHeight - element.clientHeight) / 2; });
      if (place === "bottom") await scroller.evaluate((element) => { element.scrollTop = element.scrollHeight; });
      await ghost.scrollIntoViewIfNeeded();
      await ghost.click();
      const palette = page.getByRole("dialog", { name: "次のコード" });
      await expect(palette).toBeVisible();
      await page.waitForTimeout(450);
      // V26-1: the height is the working area (under the reading-settings row, to 12px above the window's bottom).
      const toolbar = (await capture.getByTestId("text-capture-toolbar").boundingBox())!;
      const box = (await palette.boundingBox())!;
      expect(box.y).toBeGreaterThanOrEqual(toolbar.y + toolbar.height - 0.5);
      expect(box.y + box.height).toBeLessThanOrEqual(height - 12 + 0.5);
      const head = (await palette.getByTestId("text-suggestion-head").boundingBox())!;
      const close = (await palette.getByRole("button", { name: "閉じる(Esc)" }).boundingBox())!;
      expect(head.y).toBeGreaterThanOrEqual(box.y - 0.5);
      expect(close.y).toBeGreaterThanOrEqual(box.y - 0.5);
      expect(close.y + close.height).toBeLessThanOrEqual(box.y + box.height + 0.5);
      // Scrolling the body never moves the header row.
      const body = palette.getByTestId("text-suggestion-scroll");
      await body.evaluate((element) => { element.scrollTop = element.scrollHeight; });
      const headAfter = (await palette.getByTestId("text-suggestion-head").boundingBox())!;
      expect(Math.abs(headAfter.y - head.y)).toBeLessThan(0.5);
      // The last of the seven chords and the first of the five can both be reached by scrolling.
      const last = palette.getByTestId("text-key-chord-preview").last();
      await last.scrollIntoViewIfNeeded();
      const lastBox = (await last.boundingBox())!;
      const bodyBox = (await body.boundingBox())!;
      expect(lastBox.y + lastBox.height).toBeLessThanOrEqual(bodyBox.y + bodyBox.height + 0.5);
      expect(lastBox.y).toBeGreaterThanOrEqual(bodyBox.y - 0.5);
      const firstChip = palette.getByTestId("text-suggestion-preview").first();
      await firstChip.scrollIntoViewIfNeeded();
      const chipBox = (await firstChip.boundingBox())!;
      expect(chipBox.y).toBeGreaterThanOrEqual(bodyBox.y - 0.5);
      expect(await palette.getByTestId("text-suggestion-preview").count()).toBe(5);
      expect(await palette.getByTestId("text-key-chord-preview").count()).toBe(7);
    });
  }
}

// ---- e2e/p25-v31-card-hover.spec.ts: moved here in P26 B3. ----

/** P25 V31: the text card answers hover/focus like Voicing Loop's cards. */
test("V31 text cards lift on hover, keep the ring when selected, and do not lift with reduced motion", async ({ page }) => {
  const capture = await openTextCapture(page);
  await capture.getByTestId("text-progression-input").fill("| C Dm F G |");
  const bands = capture.getByTestId("standard-text-preview").getByTestId("text-preview-band");
  const second = bands.nth(1);

  await second.hover();
  await page.waitForTimeout(250);
  const shadow = await second.evaluate((element) => getComputedStyle(element).boxShadow);
  expect(shadow).toContain("rgba(0, 0, 0, 0.35)");

  await bands.first().click();
  await bands.first().hover();
  await page.waitForTimeout(250);
  const selectedShadow = await bands.first().evaluate((element) => getComputedStyle(element).boxShadow);
  expect(selectedShadow).toContain("rgb(183, 206, 172)");
  expect(selectedShadow).toContain("rgba(0, 0, 0, 0.35)");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await second.hover();
  // The transform comes back to none through the 140ms transition; wait for the settled value.
  await expect.poll(async () => second.evaluate((element) => getComputedStyle(element).transform), { timeout: 2_000 }).toBe("none");

  await page.emulateMedia({ reducedMotion: "no-preference" });
  await capture.getByTestId("standard-text-preview").getByTestId("text-preview-bar-select").first().focus();
  await page.keyboard.press("Tab");
  expect(await page.evaluate(() => document.activeElement?.getAttribute("data-testid"))).toBe("text-preview-band");
  await expect.poll(async () => page.evaluate(() => getComputedStyle(document.activeElement!).transform), { timeout: 2_000 })
    .toBe("matrix(1, 0, 0, 1, 0, -2)");
});

// ---- e2e/p25-v32-sheet-settings.spec.ts: moved here in P26 B3. ----

/**
 * P25 V32: a chord sheet's `Key:` / `BPM:` / `Time Signature:` lines are read as settings, `--- A Section ---`
 * lines as headings, and a row tag never sits under the editor's scrollbar.
 */
test("V32 reads the sheet's setting lines and keeps every row tag left of the scrollbar", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const capture = await openTextCapture(page);
  const sheet = [
    "Key: D minor",
    "BPM: 108",
    "Time Signature: 4/4",
    "",
    "--- A Section ---",
    "",
    "| Dm11 | Em11 |",
    "| Dm11 | Bbmaj9(#11) |",
    "| Gm9 | Abm9 |",
    "| Am11 | A7(#9,b13) |",
    "",
    "--- B Section ---",
    "",
    "| Dm9 | Fmaj9/E |",
    "| Ebmaj9(#11) | D13(#11) |",
    "| Gm11 | C13 |",
    "| Fmaj9 | Em11 Eb13(#11) |",
    ...Array.from({ length: 30 }, (_value, index) => `日本語の歌詞です ${index + 1}`),
  ].join("\n");
  await capture.getByTestId("text-progression-input").fill(sheet);

  const marks = page.getByTestId("text-intake-marks");
  // (a) the three setting lines and the two `---` headings carry their own tags.
  for (const line of [1, 2, 3]) {
    await expect(marks.locator(`[data-line="${line}"][data-line-kind="setting"]`)).toHaveCount(1);
    await expect(marks.locator(`[data-line="${line}"]`)).toContainText("設定");
  }
  for (const line of [5, 12]) {
    await expect(marks.locator(`[data-line="${line}"][data-line-kind="heading"]`)).toHaveCount(1);
    await expect(marks.locator(`[data-line="${line}"]`)).toContainText("見出し");
  }
  await expect(marks.locator('[data-line-kind="setting"]')).toHaveCount(3);
  await expect(marks.locator('[data-line-kind="heading"]')).toHaveCount(2);

  // (b) the editor really scrolls, and every tag ends at or left of the textarea's client area.
  const measured = await page.evaluate(() => {
    const textarea = document.querySelector<HTMLTextAreaElement>('[data-testid="text-progression-input"]')!;
    const limit = textarea.getBoundingClientRect().left + textarea.clientWidth;
    const tags = [...document.querySelectorAll<HTMLElement>('[data-testid="text-intake-marks"] > div > div')]
      .filter((row) => row.dataset.lineKind === "setting" || row.dataset.lineKind === "heading")
      .map((row) => row.lastElementChild!.getBoundingClientRect().right);
    return { limit, tags, scrolls: textarea.scrollHeight > textarea.clientHeight };
  });
  expect(measured.scrolls).toBe(true);
  expect(measured.tags).toHaveLength(5);
  for (const right of measured.tags) expect(right).toBeLessThanOrEqual(measured.limit + 1);

  // (c) the sheet's values reach the three fields.
  await expect(capture.getByTestId("text-progression-key-value")).toHaveText("譜面: D マイナー");
  await expect(capture.locator(".lv-text-toolbar-bpm input")).toHaveValue("108");
  await expect(capture.getByTestId("text-progression-meter-value")).toHaveText("4/4");
});

// ---- e2e/p25-v37-voicing-braces.spec.ts: moved here in P26 B3. ----

/**
 * P25 V37: a chord's notes written in `{ }` become that card's sound — on the screen, in the Vault, and in
 * Voicing Loop — while an unreadable brace is named and stops the save.
 */
const V37_SHEET = "| Cmaj7{C3 G3 E4 B4 D5} | Dm7 | G7{F3 B3 E4 A4} | Cmaj7 |";

test("V37 the braces set the card's notes, travel to the Vault, and a bad brace stops the save", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const capture = await openTextCapture(page);
  const editor = capture.getByTestId("text-progression-input");
  await editor.fill(V37_SHEET);

  // The first card sounds the five notes its braces name (the band's keyboard shows them).
  await capture.getByTestId("text-preview-band").first().click();
  const litNotes = async () => await capture.getByTestId("text-dock-key").evaluateAll((keys) => keys
    .filter((key) => key.getAttribute("aria-pressed") === "true")
    .map((key) => Number((key as HTMLElement).dataset.note))
    .sort((left, right) => left - right));
  await expect.poll(litNotes).toEqual([48, 55, 64, 71, 74]);

  // A note that does not read is named once, the chord is still read, and the save waits.
  await editor.fill("| Cmaj7{C3 G3 E4 H4} | Dm7 |");
  await expect(capture.getByTestId("text-save-error-count")).toContainText("直す所が 1 か所あります");
  await expect(capture.getByTestId("text-progression-save")).toBeDisabled();
  await expect(capture.getByTestId("text-preview-band").first()).toContainText("Cmaj7");

  // The notes go with the save: the Vault has the progression. P26 C12y removed the success toast and its
  // 「Voicing Loopで練習」 button, so the notes were checked on this screen's keyboard above (they are the card's
  // sound before the save) and the save is checked by the list below; Voicing Loop's own reading of saved braces is
  // covered by the Voicing Loop specs.
  await editor.fill(V37_SHEET);
  await capture.getByTestId("text-progression-name").fill("P25 V37 braces");
  await capture.getByTestId("text-progression-save").click();
  await expect(page.locator("#main-content")).toHaveAttribute("aria-label", "Deck"); // V432-2 U16: the screen word is Deck now (was Vault)
  await expect(page.locator(".lv-vault-row").filter({ hasText: "P25 V37 braces" })).toHaveCount(1);
});

test("R1/R16/R17: spaced braces, madd9 and #Key read as one chart", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const capture = await openTextCapture(page);
  const chart = [
    "| Dmaj13 {D2 A3 C#4 F#4 B4 E5} |",
    "| Gmaj9(#11) {G2 B3 D4 F#4 A4 C#5} |",
    "| F#m9 {F#2 A3 C#4 E4 G#4} |",
    "| Em11 {E2 G3 B3 D4 F#4 A4} |",
    "| C#7sus4(b9) {C#2 G#3 B3 D4 F#4} |",
    "| C#7(b9) {C#2 G#3 B3 D4 F4} |",
    "| F#m11 {F#2 A3 C#4 E4 G#4 B4} |",
    "| A13sus4 {A2 G3 B3 D4 E4 F#4} |",
  ].join("\n");
  await capture.getByTestId("text-progression-input").fill(`#Key = Dm\n${chart}\n| Dmadd9 |`);
  await expect(capture.getByTestId("text-save-error-count")).toHaveCount(0);
  await expect(capture.getByTestId("text-progression-key")).toHaveAttribute("data-value", "auto");
  await expect(capture.getByTestId("text-progression-key-value")).toHaveText("譜面: D マイナー");
  await expect(capture.getByTestId("text-preview-band")).toHaveCount(9);
  await expect(capture.getByText("Dmadd9", { exact: true }).first()).toBeVisible();
});

test("R2: the splitter resizes the input and the diagnostics list, and resets to 190", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const capture = await openTextCapture(page);
  await capture.getByTestId("text-progression-input").fill("| Dmaj13 {C3 Z9} |");
  const splitter = capture.getByTestId("text-intake-splitter");
  await expect(splitter).toBeVisible();
  await expect(splitter).toHaveAttribute("aria-valuenow", "190");
  const editor = capture.locator(".lv-text-intake-editor");
  const before = (await editor.boundingBox())!;
  await splitter.focus();
  await page.keyboard.press("ArrowDown");
  await expect(splitter).toHaveAttribute("aria-valuenow", "166");
  await expect.poll(async () => (await editor.boundingBox())!.height).toBeLessThan(before.height - 10);
  await splitter.dblclick();
  await expect(splitter).toHaveAttribute("aria-valuenow", "190");
});
