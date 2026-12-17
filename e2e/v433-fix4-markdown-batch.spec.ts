import { expect, test, type Page } from "@playwright/test";
import { settlePaint } from "./helpers/settle";

/**
 * V433 FIX4: a rechord-style Markdown export (headings, fenced code, 投稿者・いいね数) is read as a batch even
 * without a `---` line: one row per heading, only the fenced lines as chords, the `#` section names dropped, the
 * provenance in the memo, and the likes filter deciding what the save takes.
 */

const MARKDOWN = [
  "# a collection",
  "- 取得元: https://example.invalid/scores",
  "",
  "## No.101 2020/01/01: 夕方のループ",
  "",
  "- 投稿者: かるぱ",
  "- 閲覧数: 26 / いいね数: 7",
  "- 投稿日: 2020-01-01",
  "",
  "```",
  "# イントロ",
  "| C | G | Am | F |",
  "# VIsus4 => VI で終了",
  "| Dm7 | G7 | Cmaj7 | Cmaj7 |",
  "```",
  "",
  "## No.102 2020/01/02: 真夜中の進行",
  "",
  "- 投稿者: ミックス",
  "- 閲覧数: 9 / いいね数: 2",
  "- 投稿日: 2020-01-02",
  "",
  "```",
  "| Am | F | C | G |",
  "```",
  "",
  "## No.103 コードの無い件",
  "",
  "- 投稿者: だれか",
  "- 閲覧数: 1 / いいね数: 9",
  "",
  "## No.104 骨組みだけ",
  "",
  "- 投稿者: てすと",
  "- 閲覧数: 3 / いいね数: 5",
  "- 投稿日: 2020-01-04",
  "",
  "```",
  "| Dm | G | C | C |",
  "```",
  "",
  "## No.105 いいねなし",
  "",
  "- 投稿者: ななし",
  "",
  "```",
  "| Em | Am | Dm | G |",
  "```",
].join("\n");

async function openTextCapture(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?p104=normal");
  await page.locator('[data-nav="capture"]').click();
  await page.getByTestId("capture-input-mode").getByRole("button", { name: "テキスト" }).click();
  await expect(page.getByTestId("text-progression-capture")).toBeVisible();
}

test("V433 FIX4: a Markdown export becomes a batch list with names, memos and a likes filter", async ({ page }) => {
  test.setTimeout(180_000);
  await openTextCapture(page);
  await page.getByTestId("text-progression-input").fill(MARKDOWN);
  await settlePaint(page);

  // The plain-intake limit must not fire: the export is read as a batch, not as one 65k chart.
  await expect(page.getByText("文字が多すぎます", { exact: false })).toHaveCount(0);
  const rows = page.locator("[data-batch-row]");
  await expect(rows).toHaveCount(4);
  await expect(page.getByTestId("text-batch-name")).toHaveText([
    "夕方のループ", "真夜中の進行", "骨組みだけ", "いいねなし",
  ]);
  // The `#` section name and the `# VIsus4 => VI` note are not chords, so the first song reads its two chart lines
  // (8 bars) and is ready — no error row.
  await expect(rows.first()).toContainText("8 小節");
  await expect(rows.first()).toHaveAttribute("data-state", "ready");
  await expect(page.getByTestId("text-batch-skipped")).toContainText("1 件");
  await expect(page.getByTestId("text-batch-likes")).toBeVisible();

  // いいね 5 以上: 7 and 5 only (9 has no code and is not in the list at all).
  await page.getByTestId("text-batch-likes").selectOption("5");
  await expect(page.getByTestId("text-batch-filter-count")).toContainText("4 件中 2 件");
  await expect(page.getByTestId("text-batch-save")).toHaveText("2 件を Deck に保存");

  await page.getByTestId("text-batch-save").click();
  await expect(page.getByText("未分類に 2 件を保存しました", { exact: false })).toBeVisible({ timeout: 30_000 });
  await page.locator('[data-nav="vault"]').click();
  const deckNames = await page.locator(".lv-vault-row .lv-vault-progression-primary").allTextContents();
  // The fixture Deck already holds its own songs; the batch added exactly the two liked enough.
  expect(deckNames).toEqual(expect.arrayContaining(["夕方のループ", "骨組みだけ"]));
  expect(deckNames).not.toContain("真夜中の進行");
  expect(deckNames).not.toContain("いいねなし");
});

test("V433 FIX4: without a likes filter the whole list is saved, and a heading-only entry is not counted", async ({ page }) => {
  test.setTimeout(120_000);
  await openTextCapture(page);
  await page.getByTestId("text-progression-input").fill(MARKDOWN);
  await settlePaint(page);
  await expect(page.locator("[data-batch-row]")).toHaveCount(4);
  await expect(page.getByTestId("text-batch-save")).toHaveText("4 件を Deck に保存");
  await page.getByTestId("text-batch-save").click();
  await expect(page.getByText("未分類に 4 件を保存しました", { exact: false })).toBeVisible({ timeout: 30_000 });
});

test("R6 threshold uses the anchored choice menu and keeps source text at 768px", async ({ page }) => {
  await openTextCapture(page);
  await page.setViewportSize({ width: 768, height: 640 });
  const input = page.getByTestId("text-progression-input");
  await input.fill(MARKDOWN);
  const filter = page.getByTestId("text-capture-toolbar").getByRole("group", { name: "いいね数で絞り込む" });
  const cutoff = filter.getByTestId("text-batch-likes");
  await expect(cutoff).toBeVisible();
  expect(await cutoff.evaluate(node => node.closest(".lv-select") !== null)).toBe(true);
  await cutoff.focus();
  await page.keyboard.press("Enter");
  const menu = page.getByRole("listbox", { name: "いいね数の条件" });
  await expect(menu).toBeVisible();
  await menu.getByRole("option", { name: "5", exact: true }).click();
  await expect(cutoff).toBeFocused();
  await expect(filter).toHaveAttribute("data-filtered", "true");
  await expect(page.getByTestId("text-batch-filter-count")).toContainText("4 件中 2 件");
  await expect(input).toHaveValue(MARKDOWN);
});
