import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { assertNoHorizontalOverflow, openApp, openTextCapture, chooseTextSetting } from "./helpers/app";


/**
 * P23-17: テキスト取り込み — the one-line band, the big preview cards, the chosen card's row and the save line.
 * P24-05: one grammar and one screen; the 「通常 / 拡張」 checks of C1-C12 stay, the switch between them does not.
 */
const captureOf = (page: Page) => page.getByTestId("text-progression-capture");

async function openReader(page: Page) {
  await openTextCapture(page);
  return captureOf(page);
}

async function fill(page: Page, text: string) {
  const capture = captureOf(page);
  await capture.getByTestId("text-progression-input").fill(text);
  return capture;
}

test("C1: the band, the help, the input's rules and the preview cards (V1-V4, V7, V8)", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const capture = await openReader(page);

  // V1: the band is two faces with their labels; the name and save are not in it.
  await expect(capture.locator(".lv-text-topgroup[aria-label='読み方の設定']")).toBeVisible();
  await expect(capture.locator(".lv-text-topgroup[aria-label='試聴']")).toBeVisible();
  // P26 C7j: the small heading texts are gone (the groups keep their aria-labels).
  await expect(capture.getByTestId("text-capture-toolbar")).not.toContainText("読み方の設定");
  await expect(capture.locator(".lv-text-toplabel")).toHaveCount(0);
  // P25-01 B: the 「?」 is a third child at the band's right end, on the two faces' row.
  const bandBox = (await capture.getByTestId("text-capture-toolbar").boundingBox())!;
  const helpBox = (await capture.getByTestId("text-help").boundingBox())!;
  const listenBox = (await capture.locator(".lv-text-topgroup[aria-label='試聴']").boundingBox())!;
  const modeBox = (await capture.locator(".lv-text-topgroup[aria-label='読み方の設定']").boundingBox())!;
  // P25 V36: the 「?」 sits 12px in from the band's right end.
  expect(Math.abs((bandBox.x + bandBox.width) - (helpBox.x + helpBox.width) - 12)).toBeLessThanOrEqual(2);
  expect(Math.abs((helpBox.y + helpBox.height / 2) - (listenBox.y + listenBox.height / 2))).toBeLessThanOrEqual(2);
  expect(Math.abs(modeBox.y - listenBox.y)).toBeLessThanOrEqual(1);
  await expect(capture.getByTestId("text-capture-toolbar").getByTestId("text-progression-name")).toHaveCount(0);
  await expect(capture.getByTestId("text-capture-toolbar").getByTestId("text-progression-save")).toHaveCount(0);

  // V3: the 「?」 face: the write rules and the key note; Esc closes it.
  await fill(page, "| Cmaj7 Dm7 |");
  await expect(page.getByTestId("text-help-face")).toHaveCount(0);
  await capture.getByTestId("text-help").click();
  // P25 V19: the writing rules are one table (書く | 意味); the prose (the automatic key and the rest) is gone.
  const writing = page.getByTestId("text-help-writing");
  await expect(writing.locator("tbody tr")).toHaveCount(11); // P25 V37: + the {C3 G3 …} row; V420-REL 1-10: + the 2・1・1 row
  await expect(writing).toContainText("1 小節に 2 つ(等分)");
  await expect(writing).toContainText("のばす");
  await expect(writing).toContainText("行の頭に付けるとメモ");
  await expect(page.getByTestId("text-help-face")).not.toContainText("キーは自動で決まり");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("text-help-face")).toHaveCount(0);

  // V4: the rule line, the example and the empty screen's writing face.
  await fill(page, "");
  await expect(capture.getByText("書く、または貼り付ける", { exact: true })).toBeVisible();
  // P24-07 item 2: the empty preview is the four dotted bars only.
  await expect(capture.getByTestId("text-empty-bar")).toHaveCount(4);
  await expect(capture.getByTestId("standard-text-preview")).not.toContainText("書き方の早見");
  const placeholder = await capture.getByTestId("text-progression-input").getAttribute("placeholder");
  // V433 U20: the box also says how a chart of several progressions is written.
  expect(placeholder).toBe("例: | Fmaj7 | Em7 A7 | Dm7 G7 | Cmaj7 |\n--- の行で区切ると、まとめて保存できます");
  await expect(capture.getByText("小節は | で区切る。貼ったコード譜もそのまま読めます")).toBeVisible();

  // V7/V8: a card per chord, the degree above, the chord name large. P23-33: this ii–V–I settles C major
  // automatically, so the degrees and roles are drawn before a manual pick; choosing the same key keeps them.
  await fill(page, "| Dm7 G7 | Cmaj7 |");
  await expect(capture.getByTestId("text-preview-band")).toHaveCount(3);
  await expect(capture.getByTestId("text-preview-degree")).toHaveCount(3);
  await chooseTextSetting(capture, "text-progression-key", "C major");
  await expect(capture.getByTestId("text-preview-degree").nth(0)).toHaveText("Ⅱm7");
  await expect(capture.getByTestId("text-preview-degree").nth(1)).toHaveText("Ⅴ7");
  await expect(capture.getByTestId("text-preview-degree").nth(2)).toHaveText("Ⅰmaj7");
  expect(await capture.getByTestId("text-preview-band").nth(0).getAttribute("data-role")).toBe("SD");
  expect(await capture.getByTestId("text-preview-band").nth(1).getAttribute("data-role")).toBe("D");
  expect(await capture.getByTestId("text-preview-band").nth(2).getAttribute("data-role")).toBe("T");
  // The chord name uses the symbol font's ♯/♭ (the written name is kept as it is).
  await fill(page, "| F#m7b5 Bbmaj7 |");
  await expect(capture.getByTestId("text-preview-band").first()).toContainText("F♯m7♭5");
});

test("C1/C6/C7/C8: the card list is gone, the chosen card's band, the save line and the reset (V9-V11, V14)", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const capture = await openReader(page);
  await fill(page, "| Cmaj7 Dm7 | G7 |");

  // V9: no card list; the preview card is the card.
  await expect(capture.getByTestId("standard-text-card-details")).toHaveCount(0);
  await expect(capture.getByTestId("text-preview-band")).toHaveCount(3);

  // P25-03 C1: with no card chosen the band is the one closed line; choosing a card opens the card's band (C12: the
  // old row, 「音を細かく直す」 and 「保存予定音を再生」 are gone).
  await expect(capture.getByTestId("text-card-dock-closed")).toContainText("カードを選ぶと、ここでそのカードの音を直せます");
  await capture.getByTestId("text-preview-band").nth(1).click();
  const dock = capture.getByTestId("text-card-dock");
  await expect(dock).toBeVisible();
  await expect(dock.getByTestId("text-dock-name")).toContainText("Dm7");
  await expect(dock.getByTestId("text-dock-source")).toContainText("おすすめの形 · 基本");
  // Leave the card: Delete removes the card under the pointer even while typing (P24-07 item 3).
  await page.mouse.move(0, 0);
  await expect(capture.getByTestId("text-progression-inspector-row")).toHaveCount(0);
  await expect(capture.getByTestId("text-progression-convert")).toHaveCount(0);
  await expect(capture.getByTestId("text-progression-preview")).toHaveCount(0);

  // V10: the save line — the name blocks the save and gives the reason; a save says so.
  await expect(capture.getByTestId("text-progression-save")).toContainText("Deck に保存"); // V432-2 U16: the screen word is Deck now (was Vault)
  await capture.getByTestId("text-progression-name").fill("");
  await expect(capture.getByTestId("text-progression-save")).toBeDisabled();
  await capture.getByTestId("text-progression-name").fill("新しい進行");
  await chooseTextSetting(capture, "text-progression-key", "C major");
  await capture.getByTestId("text-progression-bpm").fill("96"); await capture.getByTestId("text-progression-bpm").press("Enter");
  await expect(capture.getByTestId("text-progression-save")).toBeEnabled();
  await capture.getByTestId("text-progression-save").click();
  // V410-01: the save lands in the Vault with the new progression chosen.
  await expect(page.locator("#main-content")).toHaveAttribute("aria-label", "Deck"); // V432-2 U16: the screen word is Deck now (was Vault)
  await expect(page.getByTestId("vault-preview")).toContainText("新しい進行");
});

test("C2/C3: the playback row and the try-out speed (V5, V6)", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const capture = await openReader(page);
  await fill(page, "| C G | Am F |");
  const primary = capture.getByTestId("text-transport-primary");
  await expect(primary).toContainText("▶ 再生");
  await primary.click();
  await expect(primary).toContainText("Ⅱ 一時停止");
  await primary.click();
  await expect(primary).toContainText("▶ 再開");
  await primary.click();
  await expect(primary).toContainText("Ⅱ 一時停止");
  await capture.getByTestId("text-transport-stop").click();
  await expect(primary).toContainText("▶ 再生");
  await capture.getByTestId("text-transport-beginning").click();
  // Space is ignored while a button has the focus (the same rule as before); put the focus back on the page.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("Space");
  await expect(primary).toContainText("Ⅱ 一時停止");
  await page.keyboard.press("Space");
  await expect(primary).toContainText("▶ 再開");
  // The loop button is there and switches; with it on, the run continues from the start after the end.
  const loop = capture.getByTestId("text-transport-loop");
  // P26 C12r: the loop is on from the start; it still switches off and back on.
  await expect(loop).toHaveAttribute("aria-pressed", "true");
  await loop.click();
  await expect(loop).toHaveAttribute("aria-pressed", "false");
  await loop.click();
  await expect(loop).toHaveAttribute("aria-pressed", "true");
  await capture.getByTestId("text-transport-beginning").click();
  await primary.click();
  await page.waitForTimeout(5200);
  await expect(primary).toContainText("Ⅱ 一時停止");

  // Explicit BPM applies directly without a separate global-BPM match toggle.
  await capture.getByTestId("text-transport-stop").click();
  await capture.getByTestId("text-progression-bpm").fill("96"); await capture.getByTestId("text-progression-bpm").press("Enter");
  await expect(capture.getByTestId("text-match-global-bpm")).toHaveCount(0);
  await expect(capture.getByTestId("text-progression-bpm")).toHaveValue("96");

  // Long chord names fit inside their preview cards without overflowing past the card border.
  await fill(page, "| Abmaj9/G Gbmaj7(#11) | Fm9 Bb13/D | Cm9 F7(#9,b13) | Bbm9 Eb13 |");
  const cards = capture.getByTestId("standard-text-preview").getByTestId("text-preview-band");
  const count = await cards.count();
  expect(count).toBe(8);
  for (let i = 0; i < count; i += 1) {
    const card = cards.nth(i);
    const cardBox = await card.boundingBox();
    const nameEl = card.locator(".lv-text-card-root").locator("..");
    const overflow = await nameEl.evaluate((el) => ({
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      right: el.getBoundingClientRect().right,
    }));
    expect(overflow.right, `card ${i} right edge`).toBeLessThanOrEqual(cardBox!.x + cardBox!.width + 0.5);
    // A name too long for the smallest size is allowed to end in an ellipsis (the author's decision), so the
    // check is that the text stays inside the card's border and would be clipped with `...` — not that every glyph fits.
    await expect(nameEl, `card ${i} ellipsis`).toHaveCSS("text-overflow", "ellipsis");
    await expect(nameEl, `card ${i} clips`).toHaveCSS("overflow", "hidden");
  }
});

test("C11/C12: four widths, axe, the tab order and the bottom line inside the window (V13)", async ({ page }) => {
  for (const size of [{ width: 1440, height: 900 }, { width: 1280, height: 720 }, { width: 1024, height: 768 }, { width: 768, height: 640 }]) {
    await page.setViewportSize(size);
    const capture = await openReader(page);
    await fill(page, "| Cmaj7 Dm7 | G7 Cmaj7 |");
    await assertNoHorizontalOverflow(page);
    // P24-fix-2: measure after the pane/sidebar entrance has settled (a mid-fade read can tip the contrast).
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(async () => {
      const animations = typeof document.getAnimations === "function" ? document.getAnimations() : [];
      await Promise.all(animations.map((animation) => animation.finished.catch(() => undefined)));
    });
    await page.waitForTimeout(80);
    const axe = await new AxeBuilder({ page: page as never }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    const blocking = axe.violations.filter((violation) => violation.impact === "critical" || violation.impact === "serious");
    expect(blocking.map((violation) => ({ id: violation.id, nodes: violation.nodes.map((node) => node.target) })), `${size.width}`).toEqual([]);
    // C12: the save button is inside the window at the two wide sizes; at all sizes nothing runs sideways.
    const save = await capture.getByTestId("text-progression-save").boundingBox();
    if (size.width >= 1280) expect(save!.y + save!.height).toBeLessThanOrEqual(size.height);
    // The narrow tabs are still there (P24-05 keeps the P23-17 pane tabs below 899px).
    if (size.width < 899) await expect(capture.getByRole("tablist", { name: "テキスト作業領域" })).toBeVisible();
  }

  // C11: the tab order follows the page: the band, the input, the preview, the chosen card's row, the save line.
  await page.setViewportSize({ width: 1440, height: 900 });
  const capture = await openReader(page);
  await fill(page, "| Cmaj7 Dm7 |");
  await capture.getByTestId("text-preview-band").first().click();
  const order = await capture.evaluate((root) =>
    [...root.querySelectorAll("button, input, select, textarea, [tabindex]")]
      .filter((node) => !(node as HTMLButtonElement).disabled && node.getBoundingClientRect().width > 0)
      .map((node) => node.getAttribute("data-testid") ?? node.getAttribute("aria-label") ?? node.tagName));
  const at = (id: string) => order.indexOf(id);
  expect(at("text-progression-input")).toBeGreaterThanOrEqual(0);
  expect(at("text-preview-band") === -1 || at("text-preview-band") > at("text-progression-input")).toBe(true);
  expect(at("text-progression-save")).toBeGreaterThan(at("text-progression-input"));
});

// ---- e2e/p23-33-fix-1-key-roundtrip.spec.ts: moved here in P26 B3. ----

/**
 * P23-33-fix-1: browser verification for automatic and manual keys across standard text,
 * extended text, Vault save, and screen navigation (Home -> Vault -> open again).
 * File persistence round-trip is verified by `src/store/vaultStore.test.ts`.
 */

async function kOpenSaved(page: Page, name: string) {
  await page.locator('[data-nav="vault"]').click();
  const row = page.locator(".lv-vault-row").filter({ hasText: name }).first();
  await expect(row).toBeVisible();
  const preview = page.getByTestId("vault-preview");
  if (!(await preview.isVisible())) {
    await row.click({ position: { x: 12, y: 12 } });
  }
  await expect(preview).toBeVisible();
  await expect(preview).toContainText(name);
  await preview.getByRole("button", { name: /開いて編集/ }).click();
  await expect(page.getByTestId("progression-title")).toBeVisible();
  return page.locator("[data-progression-detail-view]");
}

async function kLeaveAndReopen(page: Page, name: string) {
  await page.locator('[data-nav="home"]').click();
  await expect(page.locator("#main-content")).toHaveAttribute("aria-label", "ホーム");
  // P26 C9e: from another screen the left nav's Vault reopens the progression page that was left; only a fresh
  // list goes through the row.
  await page.locator('[data-nav="vault"]').click();
  const detail = page.locator("[data-progression-detail-view]");
  await expect.poll(async () => (await detail.isVisible())
    || (await page.locator(".lv-vault-row").filter({ hasText: name }).first().isVisible())).toBe(true);
  if (await detail.isVisible()) return detail;
  return kOpenSaved(page, name);
}

test("K1: standard text C Am F G C infers C major automatically and keeps it after Vault save and navigation", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openTextCapture(page);
  const capture = page.getByTestId("text-progression-capture");
  await capture.getByTestId("text-progression-input").fill("C Am F G C");
  await expect(capture.getByTestId("text-progression-key")).toHaveAttribute("data-value","auto");
  await expect(capture.getByTestId("text-progression-key-value")).toHaveText("自動: C メジャー");
  await capture.getByTestId("text-progression-name").fill("K1 自動通常");
  await capture.getByTestId("text-progression-save").click();
  await expect(page.locator("#main-content")).toHaveAttribute("aria-label", "Deck"); // V432-2 U16: the screen word is Deck now (was Vault)

  const detail = await kOpenSaved(page, "K1 自動通常");
  await expect(detail.locator(".lv-progression-fact").first()).toHaveText("Cメジャー");

  const detailAfterNav = await kLeaveAndReopen(page, "K1 自動通常");
  await expect(detailAfterNav.locator(".lv-progression-fact").first()).toHaveText("Cメジャー");
});

test("K2: the one grammar reads the extended chart and keeps its automatic key after Vault save and navigation", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openTextCapture(page);
  const capture = page.getByTestId("text-progression-capture");
  await capture.getByTestId("text-progression-input").fill("| Dm7 | G7 | Cmaj7 | Cmaj7 |");
  await expect(capture.getByTestId("text-progression-key")).toHaveAttribute("data-value","auto");
  await expect(capture.getByTestId("text-progression-key-value")).toHaveText("\u81ea\u52d5: C \u30e1\u30b8\u30e3\u30fc");
  await capture.getByTestId("text-progression-name").fill("K2 \u81ea\u52d5\u62e1\u5f35");
  await capture.getByTestId("text-progression-save").click();
  await expect(page.locator("#main-content")).toHaveAttribute("aria-label", "Deck"); // V432-2 U16: the screen word is Deck now (was Vault)

  const detail = await kOpenSaved(page, "K2 自動拡張");
  await expect(detail.locator(".lv-progression-fact").first()).toHaveText("C\u30e1\u30b8\u30e3\u30fc");

  const detailAfterNav = await kLeaveAndReopen(page, "K2 \u81ea\u52d5\u62e1\u5f35");
  await expect(detailAfterNav.locator(".lv-progression-fact").first()).toHaveText("C\u30e1\u30b8\u30e3\u30fc");
});

test("K3: manually chosen A minor is preserved without being overwritten by automatic inference", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openTextCapture(page);
  const capture = page.getByTestId("text-progression-capture");
  await capture.getByTestId("text-progression-input").fill("C Am F G C");
  await chooseTextSetting(capture, "text-progression-key", "A minor");
  await expect(capture.getByTestId("text-progression-key-value")).toHaveText("A マイナー");
  await capture.getByTestId("text-progression-name").fill("K3 手動キー");
  await capture.getByTestId("text-progression-save").click();
  await expect(page.locator("#main-content")).toHaveAttribute("aria-label", "Deck"); // V432-2 U16: the screen word is Deck now (was Vault)

  const detail = await kOpenSaved(page, "K3 手動キー");
  await expect(detail.locator(".lv-progression-fact").first()).toHaveText("Aマイナー");

  const detailAfterNav = await kLeaveAndReopen(page, "K3 手動キー");
  await expect(detailAfterNav.locator(".lv-progression-fact").first()).toHaveText("Aマイナー");
});

test("K4: an undecidable C F# Bb E Ab stays 自動: 未確定 and saves without forcing a key", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openTextCapture(page);
  const capture = page.getByTestId("text-progression-capture");
  // P25 V39: relative keys are settled by the first chord; C Am F G is C major now.
  await capture.getByTestId("text-progression-input").fill("C Am F G");
  await expect(capture.getByTestId("text-progression-key-value")).toHaveText("自動: C メジャー");
  await capture.getByTestId("text-progression-input").fill("Am F C G");
  await expect(capture.getByTestId("text-progression-key-value")).toHaveText("自動: A マイナー");
  await capture.getByTestId("text-progression-input").fill("C F# Bb E Ab");
  await expect(capture.getByTestId("text-progression-key")).toHaveAttribute("data-value","auto");
  await expect(capture.getByTestId("text-progression-key-value")).toHaveText("自動: 未確定");
  await capture.getByTestId("text-progression-name").fill("K4 未確定");
  await capture.getByTestId("text-progression-save").click();
  await expect(page.locator("#main-content")).toHaveAttribute("aria-label", "Deck"); // V432-2 U16: the screen word is Deck now (was Vault)

  const detail = await kOpenSaved(page, "K4 未確定");
  await expect(detail.locator(".lv-progression-fact").first()).toHaveText("キー未設定");

  const detailAfterNav = await kLeaveAndReopen(page, "K4 未確定");
  await expect(detailAfterNav.locator(".lv-progression-fact").first()).toHaveText("キー未設定");
});

// ---- e2e/p25-v23-next-chord.spec.ts: moved here in P26 B3. ----

/** P25 V23 Stage 1: the dotted 「＋」 and the palette over the preview (proposal v4 §8.3). */
const V23_PROGRESSION = "[Aメロ]\n| Fmaj7 | Em7 A7 | Dm7 G7 | Cmaj7 |";

async function v23Capture(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await openApp(page);
  await page.locator('[data-nav="capture"]').click();
  await page.getByTestId("capture-input-mode").getByRole("button", { name: "テキスト" }).click();
  const view = page.getByTestId("text-progression-capture");
  await view.getByTestId("text-progression-input").fill(V23_PROGRESSION);
  await page.evaluate(() => document.fonts.ready);
  return view;
}

async function v23Geometry(page: Page) {
  return page.evaluate(() => [...document.querySelectorAll<HTMLElement>("[data-testid='extended-text-bar']")]
    .map((node) => { const rect = node.getBoundingClientRect(); return { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.width), h: Math.round(rect.height) }; }));
}

async function v23FoldedInPalette(page: Page) {
  return page.evaluate(() => {
    const palette = document.querySelector<HTMLElement>("[role='dialog'][aria-label='次のコード']");
    if (!palette) return ["no palette"];
    const isInline = (element: Element) => getComputedStyle(element).display.startsWith("inline") && getComputedStyle(element).display !== "inline-block" && getComputedStyle(element).display !== "inline-flex";
    const found: string[] = [];
    for (const button of palette.querySelectorAll("button")) {
      const runs = new Map<Element, DOMRect[]>();
      const walker = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.textContent?.trim()) continue;
        let box = node.parentElement!;
        while (box !== button && isInline(box)) box = box.parentElement!;
        const range = document.createRange();
        range.selectNodeContents(node);
        runs.set(box, [...(runs.get(box) ?? []), ...range.getClientRects()]);
      }
      for (const rects of runs.values()) {
        const tops = new Set(rects.filter((rect) => rect.width > 0 && rect.height > 0).map((rect) => Math.round(rect.top)));
        if (tops.size > 1) found.push(`${(button.textContent ?? "").trim()} (${tops.size})`);
      }
    }
    return found;
  });
}

for (const [width, height] of [[1024, 720], [1280, 720], [1440, 900]] as const) {
  test(`V23 the palette keeps the preview and itself inside the window at ${width}`, async ({ page }) => {
    const view = await v23Capture(page, width, height);
    const ghost = view.getByTestId("text-suggestion-ghost");
    await expect(ghost).toBeVisible();
    await expect(ghost).toHaveAttribute("aria-label", "次のコードを足す");
    const before = await v23Geometry(page);
    await ghost.click();
    const palette = page.getByRole("dialog", { name: "次のコード" });
    await expect(palette).toBeVisible();
    const after = await v23Geometry(page);
    expect(after, "opening the palette does not move the preview").toEqual(before);
    const box = (await palette.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width + 0.5);
    expect(box.y + box.height).toBeLessThanOrEqual(height + 0.5);
    const inner = await palette.evaluate((element) => {
      const scroll = element.querySelector<HTMLElement>("[data-testid='text-suggestion-scroll']") ?? element;
      return { scrollLeft: scroll.scrollWidth - scroll.clientWidth, scrollTop: scroll.scrollHeight - scroll.clientHeight };
    });
    expect(inner.scrollLeft, "the palette does not scroll sideways").toBeLessThanOrEqual(1);
    expect(await v23FoldedInPalette(page), "no button's words fold in the palette").toEqual([]);
    await palette.getByRole("button", { name: "閉じる(Esc)" }).click();
    await expect(palette).toBeHidden({ timeout: 2000 });
    expect(await v23Geometry(page)).toEqual(before);
  });
}

test("V23 a 2-beat bar stays open in the palette and joins the text when it fills", async ({ page }) => {
  const view = await v23Capture(page, 1440, 900);
  await view.getByTestId("text-suggestion-ghost").click();
  const palette = page.getByRole("dialog", { name: "次のコード" });
  await palette.getByRole("button", { name: "2 拍 2" }).click();
  const input = view.getByTestId("text-progression-input");
  const before = await input.inputValue();
  await palette.getByTestId("text-suggestion-add").first().click();
  expect(await input.inputValue()).toBe(before);
  await expect(view.locator("[data-testid='text-suggestion-ghost'] [data-pending='true']").first()).toBeVisible();
  await palette.getByTestId("text-suggestion-add").first().click();
  await expect.poll(async () => (await input.inputValue()).length).toBeGreaterThan(before.length);
  expect((await input.inputValue()).split("|").length).toBeGreaterThan(before.split("|").length);
});

// ---- e2e/p25-v26-fixes.spec.ts: moved here in P26 B3. ----

/** P25 V26: the palette's room is the whole working area, its tooltips are not cut, and its length follows the bar before. */
async function v26TextCapture(page: Page, width: number, height: number, text: string) {
  await page.setViewportSize({ width, height });
  await openApp(page);
  await page.locator('[data-nav="capture"]').click();
  await page.getByTestId("capture-input-mode").getByRole("button", { name: "テキスト" }).click();
  const capture = page.getByTestId("text-progression-capture");
  await capture.getByTestId("text-progression-input").fill(text);
  await page.evaluate(() => document.fonts.ready);
  return capture;
}

async function v26SaveOnce(page: Page, text: string) {
  const capture = page.getByTestId("text-progression-capture");
  await capture.getByTestId("text-progression-name").fill("P25 V26 保存");
  await capture.getByTestId("text-progression-save").click();
  // V410-01: the save goes to the Vault; come back to the text reader for the measurement.
  await expect(page.locator("#main-content")).toHaveAttribute("aria-label", "Deck"); // V432-2 U16: the screen word is Deck now (was Vault)
  await page.locator('[data-nav="capture"]').click();
  await page.getByTestId("capture-input-mode").getByRole("button", { name: /テキスト/ }).click();
  await page.getByTestId("text-progression-capture").getByTestId("text-progression-input").fill(text);
}

const V26_TEXT = "| Fmaj7 | E7 | Am7 | C7 |";
for (const saved of [false, true]) {
  for (const [width, height] of [[1024, 720], [1280, 720], [1440, 900]] as const) {
    test(`V26-1 the header row and all seven 「＋」 are in sight without scrolling (${width}x${height}, saved panel ${saved ? "shown" : "not shown"})`, async ({ page }) => {
      const capture = await v26TextCapture(page, width, height, V26_TEXT);
      if (saved) await v26SaveOnce(page, V26_TEXT);
      await capture.getByTestId("text-suggestion-ghost").click();
      const palette = page.getByRole("dialog", { name: "次のコード" });
      await expect(palette).toBeVisible();
      await page.waitForTimeout(450);
      const box = (await palette.boundingBox())!;
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(height - 12 + 0.5);
      const body = palette.getByTestId("text-suggestion-scroll");
      const scrolls = await body.evaluate((element) => element.scrollHeight > element.clientHeight + 1);
      expect(scrolls).toBe(false);
      const head = (await palette.getByTestId("text-suggestion-head").boundingBox())!;
      expect(head.y).toBeGreaterThanOrEqual(box.y - 0.5);
      const adds = palette.getByTestId("text-key-chord-add");
      expect(await adds.count()).toBe(7);
      for (let index = 0; index < 7; index += 1) {
        const add = (await adds.nth(index).boundingBox())!;
        expect(add.y).toBeGreaterThanOrEqual(box.y - 0.5);
        expect(add.y + add.height).toBeLessThanOrEqual(box.y + box.height + 0.5);
      }
      // The sides stay inside the preview's frame.
      const frame = (await capture.getByTestId("standard-text-preview-scroll").boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(frame.x - 0.5);
      expect(box.x + box.width).toBeLessThanOrEqual(frame.x + frame.width + 0.5);
    });
  }
}

test("V26-2 a palette tooltip is drawn whole over the palette's own edge (the first chip's 「＋」)", async ({ page }) => {
  const capture = await v26TextCapture(page, 1280, 900, V26_TEXT);
  await capture.getByTestId("text-suggestion-ghost").click();
  const palette = page.getByRole("dialog", { name: "次のコード" });
  await expect(palette).toBeVisible();
  await page.waitForTimeout(450);
  async function wholeTip(target: ReturnType<typeof palette.locator>, above: boolean) {
    await target.hover();
    const tip = page.getByRole("tooltip").filter({ visible: true }).first();
    await expect(tip).toBeVisible();
    const box = (await tip.boundingBox())!;
    const targetBox = (await target.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(1280);
    expect(above ? box.y + box.height <= targetBox.y + 0.5 : box.y >= targetBox.y + targetBox.height - 0.5).toBe(true);
    // On the top layer (a child of the body, above the popover layer) and its text is whole (not cut by any frame).
    const facts = await tip.evaluate((element) => ({
      parent: element.parentElement === document.body,
      z: Number(getComputedStyle(element).zIndex),
      cut: element.scrollWidth > element.clientWidth + 1 || element.scrollHeight > element.clientHeight + 1,
      palette: Number(getComputedStyle(document.querySelector("[role='dialog'][aria-label='次のコード']")!).zIndex),
    }));
    expect(facts.parent).toBe(true);
    expect(facts.z).toBeGreaterThan(facts.palette);
    expect(facts.cut).toBe(false);
  }
  await wholeTip(palette.getByTestId("text-suggestion-add").first(), false);
  // V28: the candidate body and the key chords carry no explanation tooltip.
  await palette.getByTestId("text-suggestion-preview").first().hover();
  await expect(page.getByRole("tooltip").filter({ visible: true })).toHaveCount(0);
  await palette.getByTestId("text-key-chord-preview").first().hover();
  await expect(page.getByRole("tooltip").filter({ visible: true })).toHaveCount(0);
});

test("V29 the palette's chord names are never cut and every chip stays inside", async ({ page }) => {
  const text = "| Fmaj7 | E7 | Am7 | C7 |";
  const capture = await v26TextCapture(page, 1440, 900, text);
  for (let index = 1; index <= 3; index += 1) {
    const reader = page.getByTestId("text-progression-capture");
    await reader.getByTestId("text-progression-name").fill(`P25 V29 丸サ ${index}`);
    await reader.getByTestId("text-progression-save").click();
    // V410-01: each save lands in the Vault; come back to the reader for the next one.
    await expect(page.locator("#main-content")).toHaveAttribute("aria-label", "Deck"); // V432-2 U16: the screen word is Deck now (was Vault)
    await page.locator('[data-nav="capture"]').click();
    await page.getByTestId("capture-input-mode").getByRole("button", { name: /テキスト/ }).click();
    await page.getByTestId("text-progression-capture").getByTestId("text-progression-input").fill(text);
  }
  const close = page.locator(".lv-toast-close");
  while (await close.count() > 0) await close.first().click();
  for (const [width, height] of [[1024, 720], [1280, 900], [1440, 900]] as const) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => document.fonts.ready);
    await capture.getByTestId("text-suggestion-ghost").click();
    const palette = page.getByRole("dialog", { name: "次のコード" });
    await expect(palette).toBeVisible();
    await page.waitForTimeout(450);
    expect(await palette.locator("[data-category='好み']").count()).toBeGreaterThan(0);
    const names = await palette.getByTestId("text-suggestion-name").evaluateAll((nodes) => nodes.map((node) => ({
      scroll: node.scrollWidth, client: node.clientWidth, text: node.textContent,
    })));
    for (const name of names) expect(name.scroll, `${width}: ${name.text}`).toBeLessThanOrEqual(name.client);
    const frame = (await palette.boundingBox())!;
    const chips = await palette.locator(".lv-suggestion-chip").evaluateAll((nodes) => nodes.map((node) => {
      const rect = node.getBoundingClientRect();
      return { left: rect.left, right: rect.right };
    }));
    for (const chip of chips) {
      expect(chip.left).toBeGreaterThanOrEqual(frame.x - 0.5);
      expect(chip.right).toBeLessThanOrEqual(frame.x + frame.width + 0.5);
    }
    await palette.getByRole("button", { name: "閉じる(Esc)" }).click();
    await expect(palette).toBeHidden({ timeout: 2000 });
  }
});

test("V26-3 the length starts like the bar before: | C G | gives 2 beats, two 「＋」 write | C G | X Y |", async ({ page }) => {
  const capture = await v26TextCapture(page, 1440, 900, "| C G |");
  const input = capture.getByTestId("text-progression-input");
  await capture.getByTestId("text-suggestion-ghost").click();
  const palette = page.getByRole("dialog", { name: "次のコード" });
  await expect(palette).toBeVisible();
  await expect(palette.getByRole("button", { name: "2 拍 2" })).toHaveAttribute("aria-pressed", "true");
  await palette.getByTestId("text-suggestion-add").first().click();
  await expect.poll(async () => await input.inputValue()).toBe("| C G |");
  await palette.getByTestId("text-suggestion-add").first().click();
  await expect.poll(async () => await input.inputValue()).toMatch(/^\| C G \| \S+ \S+ \|$/);
  await expect(palette.getByRole("button", { name: "2 拍 2" })).toHaveAttribute("aria-pressed", "true");
});

test("V26-3 a one-chord bar before gives one bar, and a picked length is kept", async ({ page }) => {
  const capture = await v26TextCapture(page, 1440, 900, "| C |");
  await capture.getByTestId("text-suggestion-ghost").click();
  const palette = page.getByRole("dialog", { name: "次のコード" });
  await expect(palette.getByRole("button", { name: "1 小節 1" })).toHaveAttribute("aria-pressed", "true");
  await palette.getByRole("button", { name: "1 拍 3" }).click();
  await palette.getByTestId("text-suggestion-add").first().click();
  await expect(palette.getByRole("button", { name: "1 拍 3" })).toHaveAttribute("aria-pressed", "true");
});

// ---- e2e/p25-v33-fixes.spec.ts: moved here in P26 B3. ----

/**
 * P25 V33: the six things the user found. This file holds the checks that need a real layout: the empty face
 * waiting for the keyboard band to close, the sheet's key without a `Key:` line, the two new words and the
 * direction of the 覚える / 思い出す swap.
 */
test("V33 the empty face waits for the keyboard band and the new words are on the screen", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const capture = await openTextCapture(page);
  // 2: 「音は下で直せます」 is gone from the sentence above the cards.
  await capture.getByTestId("text-progression-input").fill("| C Dm F G |");
  // R7/P26 C2: the sentence is replaced by the one 「押したら鳴らす」 switch.
  await expect(capture.getByTestId("card-preview-sound-toggle")).toBeVisible();
  await expect(capture.getByText("押したら鳴らす", { exact: true })).toBeVisible();
  await expect(capture).not.toContainText("カードを選ぶと鳴ります");
  await expect(capture).not.toContainText("音は下で直せます");

  // 6: the empty face fades in where it ends up, after the band has closed.
  await capture.getByTestId("text-progression-input").fill("");
  await capture.getByTestId("text-keyboard-toggle").click();
  await expect(capture.getByTestId("keyboard-entry-band")).toBeVisible();
  // 3: the band says 「MIDI 未接続」 (no MIDI keyboard is connected here), not 「つながっていません」.
  await expect(capture.getByTestId("keyboard-entry-band")).toContainText("MIDI 未接続");
  await expect(capture).not.toContainText("つながっていません");
  await capture.getByTestId("text-keyboard-toggle").click();
  const samples = await page.evaluate(async () => {
    const out: { t: number; opacity: number; top: number }[] = [];
    const start = performance.now();
    const look = () => {
      const node = document.querySelector<HTMLElement>(".lv-text-empty-face");
      const box = node?.getBoundingClientRect();
      out.push({
        t: Math.round(performance.now() - start),
        opacity: node === undefined || node === null ? 0 : Number(getComputedStyle(node).opacity),
        top: box === undefined ? Number.NaN : box.top,
      });
    };
    look();
    while (performance.now() - start < 400) {
      await new Promise((resolve) => setTimeout(resolve, 20));
      look();
    }
    return out;
  });
  const shown = samples.filter((sample) => sample.opacity > 0.05);
  expect(shown.length).toBeGreaterThan(0);
  const settled = samples[samples.length - 1]!.top;
  for (const sample of shown) expect(Math.abs(sample.top - settled)).toBeLessThanOrEqual(1);

  // 4: 覚える waits above and 思い出す below, the same way in and out.
  const directions = await page.evaluate(() => {
    const learn = document.createElement("div");
    learn.className = "lv-motion-swap";
    learn.dataset.presence = "enter";
    const recall = document.createElement("div");
    recall.className = "lv-motion-swap lv-vl-recall-box";
    recall.dataset.presence = "enter";
    document.body.append(learn, recall);
    const measured = { learn: getComputedStyle(learn).transform, recall: getComputedStyle(recall).transform };
    learn.remove();
    recall.remove();
    return measured;
  });
  expect(directions.learn).toBe("matrix(1, 0, 0, 1, 0, -6)");
  expect(directions.recall).toBe("matrix(1, 0, 0, 1, 0, 6)");
});

test("P26 C7f R3: switching MIDI → text shows 「書く、または貼り付ける」 in the same frame as the input", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp(page);
  await page.locator('[data-nav="capture"]').click();
  // Every animation frame from the click on: the effective opacity (the product over the ancestors) of both.
  await page.evaluate(() => {
    const effective = (node: Element | null) => {
      if (node === null) return undefined;
      let value = 1;
      for (let at: Element | null = node; at !== null; at = at.parentElement) value *= Number(getComputedStyle(at).opacity);
      return value;
    };
    const frames: { input?: number; face?: number }[] = [];
    (window as unknown as { __r3Frames: typeof frames }).__r3Frames = frames;
    const start = performance.now();
    const look = () => {
      const face = [...document.querySelectorAll(".lv-text-empty-face p")]
        .find((node) => node.textContent === "書く、または貼り付ける") ?? null;
      frames.push({ input: effective(document.querySelector("[data-testid='text-progression-input']")), face: effective(face) });
      if (performance.now() - start < 600) requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await page.getByTestId("capture-input-mode").getByRole("button", { name: /テキスト/ }).click();
  await page.waitForTimeout(700);
  const frames = await page.evaluate(() => (window as unknown as { __r3Frames: { input?: number; face?: number }[] }).__r3Frames);
  const first = frames.findIndex((frame) => frame.input !== undefined);
  expect(first).toBeGreaterThanOrEqual(0);
  // From the first frame with the input on, the face is there and as visible as the input, every frame.
  for (const frame of frames.slice(first)) {
    expect(frame.face).toBeDefined();
    expect(Math.abs(frame.face! - frame.input!)).toBeLessThanOrEqual(0.01);
  }
  expect(frames[frames.length - 1]!.face).toBe(1);
});

test("V36 the 「?」 sits 12px in from the toolbar's right edge", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openTextCapture(page);
  const help = await page.getByTestId("text-help").boundingBox();
  const toolbar = await page.getByTestId("text-capture-toolbar").boundingBox();
  expect(help).not.toBeNull();
  expect(toolbar).not.toBeNull();
  expect(toolbar!.x + toolbar!.width - (help!.x + help!.width)).toBeGreaterThanOrEqual(12);
});

test("V33/V39 the sheet without a Key: line settles on 自動: D マイナー", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const capture = await openTextCapture(page);
  await capture.getByTestId("text-progression-input").fill([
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
  ].join("\n"));
  const label = (await capture.getByTestId("text-progression-key-value").textContent())?.trim() ?? "";
  // P25 V39: 55% and the first chord (Dm) settle the sheet on D minor, not on its relative F major.
  expect(label).toBe("自動: D マイナー");
});

// ---- e2e/p25-v47-hscroll.spec.ts: moved here in P26 B3. ----

/**
 * P25 V47: a long line scrolls the input sideways when a card near its end is chosen. Both drawn layers
 * (the row numbers and the marks) must follow the textarea's `scrollLeft`, or the text is drawn twice.
 */
const V47_BAR = "Cmaj7{C3 G3 E4 B4 D5}";
const V47_LINE = `| ${Array.from({ length: 6 }, () => [V47_BAR, "Dm7", "G7", "Cmaj7"].join(" | ")).join(" | ")} |`;

test("V47 the editor's layers follow the textarea sideways", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const capture = await openTextCapture(page);
  await capture.getByTestId("text-progression-input").fill(V47_LINE);
  const cards = capture.getByTestId("text-preview-band");
  await expect(cards).toHaveCount(24);
  await cards.last().click();

  const read = () => page.evaluate(() => {
    const textarea = document.querySelector<HTMLTextAreaElement>('[data-testid="text-progression-input"]')!;
    const over = document.querySelector<HTMLElement>('[data-testid="text-intake-marks"] > div')!;
    const under = document.querySelector<HTMLElement>('[data-testid="text-intake-decorations"] > div')!;
    const style = getComputedStyle(textarea);
    const token = [...document.querySelectorAll<HTMLElement>('[data-testid="text-intake-marks"] [data-mark="token"]')]
      .find((mark) => mark.dataset.spanStart === String(textarea.selectionStart));
    const canvas = document.createElement("canvas").getContext("2d")!;
    canvas.font = `${style.fontSize} ${style.fontFamily}`;
    const prefix = textarea.value.slice(0, textarea.selectionStart);
    const box = textarea.getBoundingClientRect();
    const x = (transform: string) => {
      const matrix = /matrix\(([^)]+)\)/.exec(transform);
      return matrix === null ? undefined : Number(matrix[1]!.split(",")[4]!);
    };
    return {
      scrollLeft: textarea.scrollLeft,
      overX: x(getComputedStyle(over).transform),
      underX: x(getComputedStyle(under).transform),
      tokenLeft: token?.getBoundingClientRect().left,
      expectedLeft: box.left + Number.parseFloat(style.paddingLeft) + canvas.measureText(prefix).width - textarea.scrollLeft,
      selectionStart: textarea.selectionStart,
    };
  });

  // A card at the end of a 24-bar line is chosen while the input is scrolled sideways.
  await expect.poll(async () => (await read()).scrollLeft, { timeout: 5_000 }).toBeGreaterThan(0);
  await expect.poll(async () => {
    const state = await read();
    return Math.abs((state.overX ?? Number.NaN) + state.scrollLeft) <= 1;
  }, { timeout: 5_000 }).toBe(true);
  const scrolled = await read();
  expect(scrolled.selectionStart).toBeGreaterThan(0);
  expect(Math.abs((scrolled.underX ?? Number.NaN) + scrolled.scrollLeft)).toBeLessThanOrEqual(1);
  expect(scrolled.tokenLeft).not.toBeUndefined();
  expect(Math.abs(scrolled.tokenLeft! - scrolled.expectedLeft)).toBeLessThanOrEqual(2);

  // Back to the first card: the caret goes home and the input follows it (the browser keeps the left
  // padding in view, so the scroll settles a few pixels in). Both layers must follow whatever it settles on.
  await cards.first().click();
  await capture.getByTestId("text-progression-input").press("Home");
  await expect.poll(async () => (await read()).scrollLeft, { timeout: 5_000 }).toBeLessThanOrEqual(59);
  // V432-RUN answer 7: the textarea's scroll event (which moves the layers) fires on the next frame, so the
  // layers are read once they have caught up; read at once they still sat at the end (-1685 + 59 = 1626).
  await expect.poll(async () => {
    const state = await read();
    return Math.abs((state.overX ?? Number.NaN) + state.scrollLeft) <= 1;
  }, { timeout: 5_000 }).toBe(true);
  const nearStart = await read();
  expect(Math.abs((nearStart.overX ?? Number.NaN) + nearStart.scrollLeft)).toBeLessThanOrEqual(1);
  expect(Math.abs((nearStart.underX ?? Number.NaN) + nearStart.scrollLeft)).toBeLessThanOrEqual(1);

  // At 0 (what the wheel or the scrollbar does) both layers sit at 0.
  await page.evaluate(() => {
    const textarea = document.querySelector<HTMLTextAreaElement>('[data-testid="text-progression-input"]')!;
    textarea.scrollLeft = 0;
    textarea.dispatchEvent(new Event("scroll"));
  });
  await expect.poll(async () => (await read()).scrollLeft, { timeout: 5_000 }).toBe(0);
  const start = await read();
  expect(Math.abs(start.overX ?? Number.NaN)).toBeLessThanOrEqual(1);
  expect(Math.abs(start.underX ?? Number.NaN)).toBeLessThanOrEqual(1);
});

// ---- e2e/p25-v-text.spec.ts: moved here in P26 B3. ----

/**
 * P25 V14 (the text band and 「鍵盤で入れる」 rise with the faces shrinking), V15 (one-line notice, five shapes inside),
 * V16 (three rows), V17 (「最初から」 beside ↶), V18 (MIDI swaps the right side in place), V20 (「鍵盤で入れる」).
 * V0: switching, coming and going move nothing else — measured with `getBoundingClientRect`.
 */
const VTEXT_PROGRESSION = "[Aメロ]\n| Fmaj7 | Em7 A7 | Dm7 G7 | Cmaj7 |\n[サビ]\n| Fmaj7 G7 | Em7 Am7 |\n| Dm7 G7 | Cmaj7 C7 |";
type VTextMidi = { connect: () => Promise<void>; emit: (notes: number[], on?: boolean) => void };

async function vTextOpen(page: Page, width: number, height: number, query = "") {
  await page.setViewportSize({ width, height });
  if (query === "") await openApp(page);
  else { await page.goto(`/${query}`); await page.evaluate(() => document.fonts.ready); }
  await page.locator('[data-nav="capture"]').click();
  await page.getByTestId("capture-input-mode").getByRole("button", { name: "テキスト" }).click();
  const capture = page.getByTestId("text-progression-capture");
  await capture.getByTestId("text-progression-input").fill(VTEXT_PROGRESSION);
  return capture;
}
const vTextChooseEm7 = (capture: ReturnType<Page["getByTestId"]>) => capture.getByTestId("text-preview-band").filter({ hasText: /^.*Em7/ }).first().click();

/** Every rise, fade and row has finished (CSS transitions are in `getAnimations`). */
async function vTextSettled(page: Page) {
  await page.waitForFunction(() => document.getAnimations().length === 0);
}

/** top / height (and left / width) of each part, rounded to 0.1px. */
async function vTextBoxes(page: Page, selectors: Record<string, string>) {
  await vTextSettled(page);
  return page.evaluate((map) => Object.fromEntries(Object.entries(map).map(([name, selector]) => {
    const box = document.querySelector(selector)?.getBoundingClientRect();
    return [name, box ? [box.top, box.height, box.left, box.width].map((value) => Math.round(value * 10) / 10) : null];
  })), selectors);
}
function vTextExpectSame(before: Record<string, unknown>, after: Record<string, unknown>, what: string) {
  for (const name of Object.keys(before)) {
    const a = before[name] as number[] | null; const b = after[name] as number[] | null;
    expect(a, `${what}: ${name} is there`).not.toBeNull();
    a!.forEach((value, index) => expect(Math.abs(value - b![index]!), `${what}: ${name} [top,height,left,width][${index}] ${value} → ${b![index]}`).toBeLessThan(0.5));
  }
}

for (const [width, height] of [[1024, 768], [1280, 720], [1440, 900], [1470, 919], [1920, 1080]] as const) {
  test(`V15: at ${width} the five shapes are inside the band, the notice is one line, and the band keeps its height across shapes`, async ({ page }) => {
    const capture = await vTextOpen(page, width, height);
    await capture.getByTestId("text-progression-input").fill("| Cm7b5 | Em7 |");
    await capture.getByTestId("text-preview-band").first().click();
    const dock = capture.getByTestId("text-card-dock");
    await expect(dock).toHaveAttribute("data-presence", "shown");
    const heights = new Set<number>();
    for (const shape of ["basic", "shell", "rootless", "triad", "quartal"]) {
      await dock.locator(`[data-shape="${shape}"]`).click();
      await expect(dock.locator(`[data-shape="${shape}"]`)).toHaveAttribute("aria-pressed", "true");
      const fit = await dock.evaluate((element) => {
        const band = element.getBoundingClientRect();
        const shapes = [...element.querySelectorAll<HTMLElement>("[data-shape]")];
        const notice = element.querySelector<HTMLElement>("[data-testid='text-dock-notice']");
        return {
          height: Math.round(band.height * 10) / 10,
          inside: shapes.every((item) => item.getBoundingClientRect().right <= band.right - 15 && item.getBoundingClientRect().left >= band.left),
          whole: shapes.every((item) => item.scrollWidth <= item.clientWidth
            && [...item.querySelectorAll<HTMLElement>("[data-testid='text-dock-shape-name']")].every((name) => name.scrollWidth <= name.clientWidth)),
          noticeLines: notice ? Math.round(notice.getBoundingClientRect().height / 15) : 1,
          noticeWhole: notice ? notice.scrollWidth <= notice.clientWidth : true,
        };
      });
      expect(fit, `${width} ${shape}`).toMatchObject({ inside: true, whole: true, noticeLines: 1, noticeWhole: true });
      heights.add(fit.height);
    }
    expect([...heights], `${width}: one band height for every shape`).toHaveLength(1);
    await dock.locator('[data-shape="triad"]').click();
    await expect(dock.getByTestId("text-dock-notice")).toHaveText("代わり:ルートレス + 広げる");
    await expect(dock.getByTestId("text-dock-notice")).toHaveAttribute("title", "Cm7♭5 は シェル+三和音 にできないので、ルートレス + 広げる で鳴らしています");
  });
}

test("V16・V17: the three rows' buttons start on one line; 「最初から」 sits right of ↶ and is off until something changed", async ({ page }) => {
  const capture = await vTextOpen(page, 1440, 900);
  await vTextChooseEm7(capture);
  const dock = capture.getByTestId("text-card-dock");
  await expect(dock).toHaveAttribute("data-presence", "shown");
  const lefts = await dock.evaluate((element) => [...element.querySelectorAll<HTMLElement>(".lv-dock-face > [role='group']")]
    .map((group) => Math.round((group.firstElementChild as HTMLElement).getBoundingClientRect().left)));
  expect(new Set(lefts).size, `the rows start at ${lefts.join(", ")}`).toBe(1);
  const undo = (await dock.getByRole("button", { name: "元に戻す" }).boundingBox())!;
  const reset = (await dock.getByTestId("text-dock-reset").boundingBox())!;
  expect(reset.x).toBeGreaterThan(undo.x + undo.width);
  expect(reset.x - (undo.x + undo.width)).toBeLessThanOrEqual(8);
  await expect(dock.getByTestId("text-dock-reset")).toBeDisabled();
  await dock.getByRole("button", { name: "転回を上げる" }).click();
  await expect(dock.getByTestId("text-dock-reset")).toBeEnabled();
  await expect(dock.getByTestId("text-dock-approach")).toHaveText("前のコードに近づけるS");
});

for (const [width, height] of [[1024, 768], [1440, 900]] as const) {
  test(`V18: at ${width}, 「MIDI 鍵盤で弾いて入れる」 swaps the right side in place — nothing else moves`, async ({ page }) => {
    const capture = await vTextOpen(page, width, height);
    await vTextChooseEm7(capture);
    const dock = capture.getByTestId("text-card-dock");
    await expect(dock).toHaveAttribute("data-presence", "shown");
    const parts = {
      band: "[data-testid='text-card-dock']", keyboard: "[data-testid='text-dock-keyboard']", right: "[data-testid='text-dock-right']",
      under: "[data-testid='text-dock-under']", preview: "[data-testid='standard-text-preview']", editor: "[data-testid='text-intake-editor']",
      play: "[data-testid='text-dock-play']", status: ".lv-text-status-bar",
    };
    const before = await vTextBoxes(page, parts);
    await dock.getByTestId("text-dock-midi").click();
    await expect(dock.getByTestId("text-dock-midi-face")).not.toHaveAttribute("data-off", /.*/);
    await page.waitForTimeout(300);
    await expect(dock.getByTestId("text-dock-midi-face")).toContainText("MIDI 未接続");
    await expect(dock.getByTestId("text-dock-connect")).toBeVisible();
    const on = await vTextBoxes(page, parts);
    vTextExpectSame(before, on, "MIDI on");
    await page.keyboard.press("Escape");
    await expect(dock.getByTestId("text-dock-midi")).toHaveAttribute("aria-pressed", "false");
    await page.waitForTimeout(300);
    vTextExpectSame(before, await vTextBoxes(page, parts), "MIDI off");
    console.log(`V18 ${width}: ${JSON.stringify({ before, on })}`);
  });
}

/** Per frame for `ms` after `start` runs: the height of each selector (0 when missing). */
async function vTextFramesAfter(page: Page, start: string, selectors: readonly string[], ms: number) {
  await vTextSettled(page);
  return page.evaluate(async ({ start: script, selectors: list, ms: wait }) => {
    const frames: number[][] = [];
    const read = () => list.map((selector) => Math.round((document.querySelector(selector)?.getBoundingClientRect().height ?? 0) * 10) / 10);
    frames.push(read());
    const node = document.querySelector<HTMLElement>(script)!;
    node.click();
    const end = performance.now() + wait;
    await new Promise<void>((resolve) => {
      const tick = () => { frames.push(read()); if (performance.now() < end) requestAnimationFrame(tick); else resolve(); };
      queueMicrotask(tick);
    });
    return frames;
  }, { start, selectors, ms });
}

test("V14: the band's row grows while the faces above shrink, at the same time (open 220ms, close 140ms)", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const capture = await vTextOpen(page, 1440, 900);
  const grid = ".lv-text-intake-grid"; const slot = "[data-testid='text-card-dock-slot']"; const closed = "[data-testid='text-card-dock-closed']";
  await expect(capture.getByTestId("text-card-dock-closed")).toBeVisible();
  await page.evaluate(() => { document.querySelectorAll<HTMLElement>("[data-testid='text-preview-band']")[2]!.dataset.v14 = "em7"; });
  const open = await vTextFramesAfter(page, "[data-v14='em7']", [grid, slot, closed], 500);
  const first = open[0]!; const last = open[open.length - 1]!;
  // The face does not jump: right after the click the grid is where it was, and grid + band stay one sum.
  expect(Math.abs(open[1]![0]! - first[0]!), "no instant shrink").toBeLessThan(2);
  const sums = open.map(([g, s, c]) => g! + s! + c!);
  expect(Math.max(...sums) - Math.min(...sums), "the grid and the band move together").toBeLessThan(1.5);
  const between = open.filter(([g]) => g! < first[0]! - 2 && g! > last[0]! + 2);
  expect(between.length, `frames in between: ${open.map(([g]) => g).join(",")}`).toBeGreaterThanOrEqual(2);
  console.log(`V14 open grid heights: ${open.map(([g]) => g).join(",")}`);
  const close = await vTextFramesAfter(page, "[data-testid='text-dock-close']", [grid, slot, closed], 400);
  const cFirst = close[0]!; const cLast = close[close.length - 1]!;
  expect(Math.abs(cLast[0]! - first[0]!), "closed again: the grid is back where it was").toBeLessThan(1);
  expect(close.filter(([g]) => g! > cFirst[0]! + 2 && g! < cLast[0]! - 2).length, `closing frames: ${close.map(([g]) => g).join(",")}`).toBeGreaterThanOrEqual(1);
  console.log(`V14 close grid heights: ${close.map(([g]) => g).join(",")}`);
});

test("P26 R4: closing the card band fades its content (90ms) before the place shrinks (140ms), with no jump at the end", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const capture = await vTextOpen(page, 1440, 900);
  await expect(capture.getByTestId("text-card-dock-closed")).toBeVisible();
  await page.evaluate(() => { document.querySelectorAll<HTMLElement>("[data-testid='text-preview-band']")[2]!.dataset.v14 = "em7"; });
  await page.locator("[data-v14='em7']").click();
  await expect(capture.getByTestId("text-card-dock")).toBeVisible();
  await vTextSettled(page);
  const frames = await page.evaluate(async () => {
    const out: { t: number; grid: number; slot: number; closed: number; opacity: number | null }[] = [];
    const h = (selector: string) => Math.round((document.querySelector(selector)?.getBoundingClientRect().height ?? 0) * 10) / 10;
    const t0 = performance.now();
    const read = () => {
      const content = document.querySelector<HTMLElement>("[data-testid='text-card-dock']");
      out.push({ t: Math.round(performance.now() - t0), grid: h(".lv-text-intake-grid"), slot: h("[data-testid='text-card-dock-slot']"),
        closed: h("[data-testid='text-card-dock-closed']"), opacity: content ? Number(getComputedStyle(content).opacity) : null });
    };
    read();
    document.querySelector<HTMLElement>("[data-testid='text-dock-close']")!.click();
    await new Promise<void>((resolve) => {
      const tick = () => { read(); if (performance.now() - t0 < 450) requestAnimationFrame(tick); else resolve(); };
      queueMicrotask(tick);
    });
    return out;
  });
  const log = frames.map((f) => `${f.t}ms:${f.slot}/${f.opacity ?? "-"}/${f.closed}`).join(" ");
  console.log(`P26 R4 close (slot/opacity/closed): ${log}`);
  const open = frames[0]!;
  expect(open.slot, "the band was open").toBeGreaterThan(120);
  // The place does not move while any of the content is still showing.
  for (const f of frames.filter((frame) => frame.opacity !== null && frame.opacity > 0.01)) {
    expect(Math.abs(f.slot - open.slot), `place shrank before the content had gone: ${log}`).toBeLessThan(1);
  }
  // The place really shrinks over frames (not in one step), and the faces above take what it gives back, through
  // the hand-over to the closed line: grid + place + closed line stays one sum.
  const shrinking = frames.filter((f) => f.slot > 0 && f.slot < open.slot - 2 && f.closed === 0);
  expect(shrinking.length, `frames while the place shrinks: ${log}`).toBeGreaterThanOrEqual(3);
  const sums = frames.map((f) => f.grid + f.slot + f.closed);
  expect(Math.max(...sums) - Math.min(...sums), `no jump at the end: ${log}`).toBeLessThan(1.5);
  for (let i = 1; i < frames.length; i += 1) {
    const drop = frames[i - 1]!.slot - frames[i]!.slot;
    if (frames[i]!.slot > 0) expect(drop, `per-frame drop: ${log}`).toBeLessThan(open.slot / 2);
  }
  const last = frames[frames.length - 1]!;
  expect(last.slot, "the band has gone").toBe(0);
  expect(last.closed, "the closed line is back").toBeGreaterThan(0);
});

test("V14・V20: 「鍵盤で入れる」 rises while the input above shrinks, and its × closes it", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const capture = await vTextOpen(page, 1440, 900);
  const editor = "[data-testid='text-intake-editor']"; const slot = "[data-testid='keyboard-entry-slot']";
  const open = await vTextFramesAfter(page, "[data-testid='text-keyboard-toggle']", [editor, slot], 500);
  const first = open[0]!; const last = open[open.length - 1]!;
  expect(last[1]!, "the band is there").toBeGreaterThan(150);
  expect(Math.abs(open[1]![0]! - first[0]!), "no instant shrink").toBeLessThan(2);
  expect(open.filter(([e]) => e! < first[0]! - 2 && e! > last[0]! + 2).length, `editor heights: ${open.map(([e]) => e).join(",")}`).toBeGreaterThanOrEqual(2);
  console.log(`V20 open editor heights: ${open.map(([e]) => e).join(",")}`);
  // The band sits under the input.
  const band = (await capture.getByTestId("keyboard-entry-band").boundingBox())!;
  const input = (await capture.getByTestId("text-intake-editor").boundingBox())!;
  expect(band.y).toBeGreaterThanOrEqual(input.y + input.height - 1);
  const close = await vTextFramesAfter(page, "[data-testid='keyboard-close']", [editor, slot], 400);
  expect(close.filter(([e]) => e! > last[0]! + 2 && e! < first[0]! - 2).length, `closing: ${close.map(([e]) => e).join(",")}`).toBeGreaterThanOrEqual(1);
  await expect(capture.getByTestId("keyboard-entry-band")).toHaveCount(0);
  await expect(capture.getByTestId("text-keyboard-toggle")).toHaveAttribute("aria-pressed", "false");
});

test("V20: the held keys sink and light with their names, the chord is named, ‹ › mark notes outside, R adds %; nothing moves while holding", async ({ page }) => {
  const capture = await vTextOpen(page, 1440, 900, "?p12=midi");
  await capture.getByTestId("text-progression-input").fill("");
  await capture.getByTestId("text-keyboard-toggle").click();
  await page.evaluate(async () => { await (window as unknown as { __p12Midi: VTextMidi }).__p12Midi.connect(); });
  const band = capture.getByTestId("keyboard-entry-band");
  await expect(band.getByTestId("keyboard-device")).toBeVisible();
  await expect(band).toContainText("· 押さえて離すと、最後に足されます");
  await expect(band.getByTestId("keyboard-held-name")).toHaveText("—");
  await expect(band.getByTestId("keyboard-repeat")).toBeDisabled();
  const keysWidth = (await band.getByTestId("keyboard-keys").boundingBox())!.width;
  expect(keysWidth).toBeGreaterThanOrEqual(360);
  expect(keysWidth).toBeLessThanOrEqual(400);
  const parts = { band: "[data-testid='keyboard-entry-band']", keys: "[data-testid='keyboard-keys']", chord: "[data-testid='keyboard-held-chord']", editor: "[data-testid='text-intake-editor']" };
  const before = await vTextBoxes(page, parts);
  const emit = (notes: number[], on = true) => page.evaluate(([values, down]) => (window as unknown as { __p12Midi: VTextMidi }).__p12Midi.emit(values as number[], down as boolean), [notes, on] as const);
  await emit([60, 64, 67, 70]);
  await expect(band.getByTestId("keyboard-held-name")).toHaveText("C7");
  await expect(band.getByTestId("keyboard-held-notes")).toHaveText("C4 · E4 · G4 · A♯4");
  const held = await band.getByTestId("keyboard-keys").evaluate((element) => [...element.querySelectorAll<HTMLElement>("[data-held]")].map((key) => ({
    midi: Number(key.dataset.midi), top: getComputedStyle(key).top, background: getComputedStyle(key).backgroundColor, name: key.textContent,
  })));
  expect(held).toEqual([
    { midi: 60, top: "3px", background: "rgb(94, 234, 212)", name: "C4" }, { midi: 64, top: "3px", background: "rgb(94, 234, 212)", name: "E4" },
    { midi: 67, top: "3px", background: "rgb(94, 234, 212)", name: "G4" }, { midi: 70, top: "2px", background: "rgb(94, 234, 212)", name: "A♯4" },
  ]);
  vTextExpectSame(before, await vTextBoxes(page, parts), "holding C7");
  await emit([60, 64, 67, 70], false);
  await expect(capture.getByTestId("text-progression-input")).toHaveValue("| C7 |");
  await expect(band.getByTestId("keyboard-held-name")).toHaveText("—");
  vTextExpectSame(before, await vTextBoxes(page, parts), "released");
  await emit([36, 90]);
  await expect(band.getByTestId("keyboard-out-low")).toBeVisible();
  await expect(band.getByTestId("keyboard-out-high")).toBeVisible();
  await emit([36, 90], false);
  await expect(band.getByTestId("keyboard-repeat")).toBeEnabled();
  await page.keyboard.press("r");
  await expect(capture.getByTestId("text-progression-input")).toHaveValue("| C7 | % |");
});
