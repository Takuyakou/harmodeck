import { expect, test, type Page } from "@playwright/test";
import { openApp, openTextCapture } from "./helpers/app";
import { openRegistered } from "./helpers/p12";
import { displayChordLabel } from "../src/ui/chordText";

const dojo = (page: Page) => page.locator('[data-nav="chord-dojo"]');
const chart = "| Cmaj7{C3 E3 G3 B3} | Dbmaj7{Db3 F3 Ab3 C4} | Dm7{D3 F3 A3 C4} | Ebmaj7{Eb3 G3 Bb3 D4} | Em7{E3 G3 B3 D4} | Fmaj7{F3 A3 C4 E4} | G7{G3 B3 D4 F4} | Abmaj7{Ab3 C4 Eb4 G4} |";

test("Today heading and existing start button open the same plan, with focus restored to their respective triggers", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp(page);
  await dojo(page).click();
  const today = page.getByTestId("home-today");
  const title = today.getByRole("button", { name: "今日のおまかせを始める", exact: true });
  const start = today.getByTestId("practice-start");
  const details = today.getByTestId("home-today-details");
  await details.click();
  await expect(today.getByTestId("home-today-details-body")).toBeVisible();
  await title.press("Enter");
  const practice = page.locator("[data-dojo-screen=practice]");
  await expect(practice).toBeVisible();
  const task = await practice.locator(".dojo-center h1").innerText();
  await practice.getByTestId("dojo-back").click();
  await expect(title).toBeFocused();
  await start.click();
  await expect(practice.locator(".dojo-center h1")).toHaveText(task);
  await practice.getByTestId("dojo-back").click();
  await expect(start).toBeFocused();
});

for (const [width, height] of [[1440, 900], [768, 640]] as const) {
  test(`registered sounds: real saved notes, search and return to page at ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const capture = await openTextCapture(page);
    await capture.getByTestId("text-progression-input").fill(chart);
    await capture.getByTestId("text-progression-name").fill("登録した音のテスト");
    const save = capture.getByTestId("text-progression-save");
    await expect(save).toBeEnabled();
    await save.click();
    await expect(page.getByTestId("nav-vault-count")).toHaveText("1");
    await dojo(page).click();
    await openRegistered(page); // v5.1: 登録した音 opens from 自分の進行
    const list = page.getByRole("region", { name: "保存したボイシング" });
    const search = list.getByRole("searchbox", { name: "絞り込み" });
    const results = list.getByTestId("registered-results");
    const headings = results.getByRole("heading");
    const status = list.getByRole("status");
    const next = list.getByRole("button", { name: "次のページ" });
    const previous = list.getByRole("button", { name: "前のページ" });
    await expect(status).toHaveText("8 件 · 1 / 2 ページ");
    await expect(headings).toHaveCount(6);
    const first = await headings.allTextContents();
    await expect(previous).toBeDisabled();
    await next.click();
    await expect(headings).toHaveCount(2);
    await expect(next).toBeDisabled();
    const last = await headings.allTextContents();
    const picked = results.getByRole("button", { name: "これを練習する", exact: true }).last();
    await picked.click();
    const practice = page.locator("[data-dojo-screen=practice]");
    await expect(practice).toBeVisible();
    await expect.poll(async () => displayChordLabel(await practice.locator(".dojo-center h1").innerText())).toBe(last[last.length - 1]!);
    await practice.getByTestId("dojo-back").click();
    await expect(status).toHaveText("8 件 · 2 / 2 ページ");
    await expect(picked).toBeFocused();
    await search.fill("ＤｂＭＡＪ７");
    await search.press("Enter");
    await expect(headings).toHaveText(["D♭maj7"]);
    await search.fill("DB3");
    await list.getByRole("button", { name: "検索", exact: true }).click();
    await expect(headings).toHaveText(["D♭maj7"]);
    await search.fill("Not-a-chord");
    await search.press("Enter");
    await expect(status).toHaveText("検索条件に合う音はありません。");
    await expect(headings).toHaveCount(0);
    await list.getByRole("button", { name: "クリア", exact: true }).click();
    await expect(search).toBeFocused();
    await expect(status).toHaveText("8 件 · 1 / 2 ページ");
    await expect(headings).toHaveText(first);
    expect(await list.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(2);
    await list.screenshot({ path: test.info().outputPath(`registered-${width}.png`) });
  });
}

test("Saved and registered Dojo rows audition the stored music and choose the actual source theme", async ({ page }) => {
  const capture = await openTextCapture(page);
  await capture.getByTestId("text-progression-input").fill(chart);
  await capture.getByTestId("text-progression-name").fill("練習テーマの元進行");
  await capture.getByTestId("text-progression-save").click();
  await expect(page.getByTestId("nav-vault-count")).toHaveText("1");
  await dojo(page).click();
  await page.getByRole("button", { name: "自分の進行", exact: true }).click();
  const savedListen = page.getByRole("button", { name: "練習テーマの元進行を試聴", exact: true });
  await savedListen.click();
  await expect(savedListen).toHaveAttribute("aria-pressed", "true");
  await savedListen.click();
  await expect(savedListen).toHaveAttribute("aria-pressed", "false");
  // v5.1: 登録した音 opens from 自分の進行 itself (it left the home).
  await page.getByTestId("saved-open-registered").click();
  const list = page.getByRole("region", { name: "保存したボイシング" });
  const first = list.locator("article").first();
  const exactNotes = first.getByRole("button", { name: /を試聴$/ });
  await exactNotes.click();
  await expect(exactNotes).toHaveAttribute("aria-pressed", "true");
  await list.getByRole("button", { name: "次のページ" }).click();
  await expect(first.getByRole("button", { name: /を試聴$/ })).toHaveAttribute("aria-pressed", "false");
  await list.getByRole("button", { name: "前のページ" }).click();
  await first.getByRole("button", { name: "今日のテーマにする" }).click();
  const today = page.getByTestId("home-today");
  await today.getByTestId("home-today-details").click();
  await expect(today.getByTestId("home-today-details-body")).toContainText("練習テーマの元進行");
});
