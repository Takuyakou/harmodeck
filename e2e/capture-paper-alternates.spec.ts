import { expect, test, type Locator, type Page } from "@playwright/test";
import { buildScenarioMidi, p10Scenario } from "../src/testing/p10SyntheticSongs";
import { analyzeCurrentMidi, dropMidi, openApp, openCapture, openTextCapture } from "./helpers/app";

const T = (p: Page | Locator, id: string) => p.getByTestId(id);

test.use({ viewport: { width: 768, height: 640 }, reducedMotion: "reduce" });
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("loop-vault:app-skin:v1", "paper"));
});

async function fullyVisibleInk(label: Locator) {
  await expect(label).toBeVisible();
  const result = await label.evaluate((node) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    const boxes = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0);
    const full = boxes.every((r) => {
      const clip = [0, 0, innerWidth, innerHeight];
      for (let el: Element | null = node; el; el = el.parentElement) {
        const outer = el.getBoundingClientRect(), css = getComputedStyle(el);
        if (/auto|hidden|scroll|clip/.test(css.overflowX)) {
          clip[0] = Math.max(clip[0]!, outer.left + el.clientLeft);
          clip[2] = Math.min(clip[2]!, outer.left + el.clientLeft + el.clientWidth);
        }
        if (/auto|hidden|scroll|clip/.test(css.overflowY)) {
          clip[1] = Math.max(clip[1]!, outer.top + el.clientTop);
          clip[3] = Math.min(clip[3]!, outer.top + el.clientTop + el.clientHeight);
        }
      }
      return r.left >= clip[0]! - 1 && r.right <= clip[2]! + 1 && r.top >= clip[1]! - 1 && r.bottom <= clip[3]! + 1;
    });
    return { full, visibleFragments: boxes.length, text: node.textContent };
  });
  expect(result.visibleFragments, result.text ?? "").toBeGreaterThan(0);
  expect(result.full, result.text ?? "").toBe(true);
}

test("R6 Paper actual MIDI read error does not cover other routes and a good drop retries", async ({ page }) => {
  await openApp(page, "?p104=none&p12=no-midi");
  await openCapture(page);
  await dropMidi(page, new TextEncoder().encode("synthetic unreadable MIDI"), "壊れた検証データ.mid");
  const alert = T(page, "capture-midi-read-error");
  await expect(alert).toContainText("別のファイルで試してください");
  await expect(page.locator(".lv-toast").filter({ hasText: /MIDI could not be read|MIDI を読み込めませんでした/ })).toHaveCount(0);
  await expect(page.locator(".lv-capture-album .lv-capture-jacket")).toBeVisible();
  await fullyVisibleInk(alert);
  await T(page, "capture-retry-midi").click({ trial: true });
  await T(page, "capture-entry-live-midi").click({ trial: true });
  await T(page, "capture-entry-text").click({ trial: true });
  await dropMidi(page, buildScenarioMidi(p10Scenario("plain-8")), "再試行の検証データ.mid");
  await expect(T(page, "pre-analysis-workspace")).toBeVisible();
  await expect(alert).toHaveCount(0);
  await expect(T(page, "correction-workspace")).toHaveCount(0);
  await page.locator('[data-nav="vault"]').click();
  await expect(page.locator(".lv-vault-row")).toHaveCount(0);
});

test("R6 Paper real next-chord palette is centered and audible/add/undo remain separate", async ({ page }) => {
  await openTextCapture(page, "?p104=none&p12=no-midi");
  const area = T(page, "text-progression-input");
  const raw = "| Dm9 | G13 | Cmaj9 | Cmaj9 |";
  await area.fill(raw);
  const trigger = T(page, "text-suggestion-toolbar");
  await trigger.click();
  const modal = page.getByRole("dialog", { name: "次のコード", exact: true });
  await expect(modal).toHaveAttribute("aria-modal", "true");
  const size = (await modal.boundingBox())!;
  expect(Math.abs(size.x + size.width / 2 - 384)).toBeLessThan(3);
  expect(Math.abs(size.y + size.height / 2 - 320)).toBeLessThan(3);
  expect(await modal.evaluate(el => getComputedStyle(el).backgroundColor)).not.toBe("rgb(15, 24, 40)");
  const labels = await T(modal, "text-suggestion-name").all();
  expect(labels.length).toBeGreaterThanOrEqual(4);
  for (const label of labels) await fullyVisibleInk(label);
  await T(modal, "text-suggestion-preview").first().click();
  await expect(area).toHaveValue(raw);
  await T(modal, "text-suggestion-add").first().click();
  await expect(area).not.toHaveValue(raw);
  const undo = modal.getByRole("button", { name: /1 つ戻す/ });
  await undo.click();
  await expect(undo).toBeDisabled();
  await expect(modal.locator('button[aria-pressed="true"]')).toBeFocused();
  await expect(area).toHaveValue(raw);
  await page.keyboard.press("Escape");
  await expect(modal).toBeHidden();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await expect(modal).toBeVisible();
  await expect(area).toHaveValue(raw);
});

test("R6 Paper real partial batch keeps full error and shortcut ink and can focus the invalid source", async ({ page }) => {
  await openTextCapture(page, "?p104=none&p12=no-midi");
  const area = T(page, "text-progression-input");
  const fence = String.fromCharCode(96).repeat(3);
  const raw = ["# 合成テキスト", ...["循環進行", "雨のボサ", "夜の散歩"].flatMap((name, i) =>
    [`## No.${101+i} ${name}`, "- 閲覧数: 20 / いいね数: 24", fence,
      i === 2 ? "| Cmaj7 | H13 | Dm7 |" : "| Cmaj7 | Am7 | Dm7 | G7 |", fence])].join("\n");
  await area.fill(raw);
  const diagnostic = T(page, "text-batch-error");
  await expect(diagnostic).toHaveText(/H13.*コードとして読めません/);
  await fullyVisibleInk(diagnostic);
  await expect(T(page, "text-batch-save-shortcut")).toHaveText("Ctrl+Enter");
  await fullyVisibleInk(T(page, "text-batch-save-shortcut"));
  await expect(T(page, "text-batch-save")).toHaveText("2 件を Deck に保存");
  await T(page, "text-batch-go-to").click();
  expect(await area.evaluate(el => {
    const input = el as HTMLTextAreaElement;
    return input.value.slice(input.selectionStart, input.selectionEnd);
  })).toContain("H13");
  await expect(area).toHaveValue(raw);
});

for (const viewport of [{ width: 1440, height: 900 }, { width: 768, height: 640 }]) {
  test(`R6 Paper partial-range Capture save keeps the complete edit shortcuts visible at ${viewport.width}×${viewport.height}`, async ({ page }, info) => {
    await page.setViewportSize(viewport);
    const excerpt = "合成試験：1〜4小節だけ";
    await openApp(page, "?p104=none&p12=no-midi");
    await openCapture(page);
    await dropMidi(page, buildScenarioMidi(p10Scenario("plain-8")), "夕暮れの帰り道.mid");
    await analyzeCurrentMidi(page);
    const workspace = T(page, "correction-workspace");
    const cards = T(workspace, "correction-card");
    const notes = T(workspace, "correction-note-list");
    const outsideNote = notes.locator('[data-kind="manual"]');
    const addOutsideNote = async () => {
      await T(workspace, "correction-add-note").click();
      await workspace.getByRole("group", { name: "足す音を選ぶ", exact: true }).getByRole("button").nth(1).click();
      await expect(outsideNote).toHaveCount(1);
    };
    await expect(cards).toHaveCount(8);
    await cards.nth(6).click();
    await T(workspace, "correction-mode-edit").click();
    await addOutsideNote();
    await workspace.focus();
    await page.keyboard.press("Control+z");
    await expect(outsideNote).toHaveCount(0);
    await addOutsideNote();
    const outsidePitches = await outsideNote.allTextContents();

    await cards.first().click();
    for (let i = 0; i < 3; i += 1) await page.keyboard.press("Shift+ArrowRight");
    const form = T(workspace, "correction-save-form");
    const range = T(form, "correction-save-range");
    await expect(range).toContainText(/1〜4\s*小節/);
    await T(form, "correction-save-name").fill(excerpt);
    await page.locator('[data-nav="home"]').click();
    const guard = page.getByRole("dialog", { name: "保存していない変更があります", exact: true });
    await guard.getByRole("button", { name: "保存して移る", exact: true }).click();
    await expect(guard).toBeHidden();
    await expect(form).toHaveAttribute("data-leave-review", "true");
    await expect(workspace).toHaveAttribute("data-mode", "edit");

    const footer = T(workspace, "correction-keys-help");
    const line = footer.locator(".lv-cw-keys-line");
    await expect(line.locator('[data-key-help="done"]')).toHaveText("Enter 直し終わる");
    await expect(line.locator('[data-key-help="undo"]')).toHaveText("Ctrl+Z 元に戻す");
    await expect(line.locator("[data-key-help]")).toHaveCount(6);
    for (const instruction of await line.locator("[data-key-help]").all()) await fullyVisibleInk(instruction);
    expect(await line.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await fullyVisibleInk(notes.getByText("G4", { exact: true }));
    await fullyVisibleInk(T(form, "correction-save-shortcut"));
    const save = form.getByRole("button", { name: "この範囲だけ保存", exact: true });
    await fullyVisibleInk(save);
    expect(await page.locator("#main-content").evaluate((el) => [el.scrollTop, el.scrollHeight - el.clientHeight])).toEqual([0, 0]);

    await page.screenshot({ path: info.outputPath("paper-capture-range-edit-full-shortcuts.png") });

    await workspace.focus();
    await page.keyboard.press("Enter");
    await expect(workspace).toHaveAttribute("data-mode", "check");
    await expect(form).toHaveAttribute("data-leave-review", "true");
    await page.keyboard.press("n");
    await expect(workspace).toHaveAttribute("data-mode", "edit");
    const box = (await save.boundingBox())!;
    const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    expect(await save.evaluate((el, { x, y }) => el.contains(document.elementFromPoint(x, y)), point)).toBe(true);
    await page.mouse.click(point.x, point.y);
    await expect(range).toContainText("保存済み");
    await expect(page.locator('[data-nav="capture"]')).toHaveAttribute("aria-current", "page");
    await expect(cards).toHaveCount(8);
    await cards.nth(6).click();
    await T(workspace, "correction-mode-edit").click();
    await expect(outsideNote).toHaveText(outsidePitches);

    await page.locator('[data-nav="vault"]').click();
    await guard.getByRole("button", { name: "保存しない", exact: true }).click();
    const row = page.locator(".lv-vault-row").filter({ hasText: excerpt });
    await expect(row).toHaveCount(1);
    await row.getByRole("button", { name: "開いて編集", exact: true }).click();
    const saved = T(page.locator("[data-progression-detail-view]"), "correction-card");
    await expect(saved).toHaveCount(4);
    expect(await saved.locator("[data-full-name]").evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-full-name"))))
      .toEqual(["C", "Am", "F", "G7"]);
  });
}
