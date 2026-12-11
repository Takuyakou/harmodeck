import { expect, test, type Page } from "@playwright/test";
import { settlePaint } from "./helpers/settle";

/**
 * V433 FIX7: the rechord batch e2e (the check FIX5 and FIX6 could not carry).
 *
 * A self-made Markdown export (headings, 投稿者/いいね数, fenced code) with the spellings the round reads: chained
 * φ/-5/-9/+9/omit, `=`/`%`/`_` right before a chord, five- and seven-part bars, a leading `=`, a `# key` setting
 * followed by `=`, full-width `＝％＿`, and a `#` memo line. The list must read them all, the likes filter must decide
 * what the save takes, and the saved progression must open its practice screens in the Deck.
 */
const SAMPLE = [
  "# a collection",
  "- 取得元: https://example.invalid/scores",
  "",
  "## No.101 2020/01/01: 駆け上がりのループ",
  "",
  "- 投稿者: てすと",
  "- 閲覧数: 30 / いいね数: 7",
  "- 投稿日: 2020-01-01",
  "",
  "```",
  "# イントロ",
  "| C==F/C===Dm-5 |",
  "| E7+9E7-9 |",
  "| GDφ |",
  "| GBm7omit5 |",
  "```",
  "",
  "## No.102 2020/01/02: 五と七の割り",
  "",
  "- 投稿者: てすと",
  "- 閲覧数: 12 / いいね数: 5",
  "- 投稿日: 2020-01-02",
  "",
  "```",
  "| C D E F G |",
  "| C D E F G A B |",
  "```",
  "",
  "## No.103 2020/01/03: 頭の休符",
  "",
  "- 投稿者: てすと",
  "- 閲覧数: 4 / いいね数: 2",
  "- 投稿日: 2020-01-03",
  "",
  "```",
  "# key = Ab",
  "===A",
  "| ％＝＿C#φ |",
  "```",
  "",
  "## No.104 コードの無い件",
  "",
  "- 投稿者: てすと",
  "- 閲覧数: 1 / いいね数: 9",
  "",
].join("\n");

async function openTextCapture(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?p104=normal");
  await page.locator('[data-nav="capture"]').click();
  await page.getByTestId("capture-input-mode").getByRole("button", { name: "テキスト" }).click();
  await expect(page.getByTestId("text-progression-capture")).toBeVisible();
}

test("V433 FIX7: その行へ selects the block that could not be read, in the original text", async ({ page }) => {
  test.setTimeout(120_000);
  await openTextCapture(page);
  const input = [
    "## No.201 2020/02/01: 読める件",
    "",
    "- 投稿者: てすと",
    "- 閲覧数: 3 / いいね数: 1",
    "",
    "```",
    "| GDφ |",
    "```",
    "",
    "## No.202 2020/02/02: 読めない件",
    "",
    "- 投稿者: てすと",
    "- 閲覧数: 3 / いいね数: 1",
    "",
    "```",
    "| FM7-5 |",
    "```",
  ].join("\n");
  await page.getByTestId("text-progression-input").fill(input);
  await settlePaint(page);
  const rows = page.locator("[data-batch-row]");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(1)).toHaveAttribute("data-state", "error");

  // The second row's 「その行へ」 selects exactly its block of the original text (the alias retry does not move it).
  await rows.nth(1).getByTestId("text-batch-go-to").click();
  const selection = await page.evaluate(() => {
    const area = document.querySelector<HTMLTextAreaElement>("[data-testid='text-progression-input']")!;
    return { start: area.selectionStart, end: area.selectionEnd, text: area.value.slice(area.selectionStart, area.selectionEnd) };
  });
  expect(selection.text).toContain("FM7-5");
  expect(selection.text).not.toContain("GDφ");
});

test("V433 FIX7: a rechord export reads, filters and opens its practice screens", async ({ page }) => {
  test.setTimeout(180_000);
  await openTextCapture(page);
  await page.getByTestId("text-progression-input").fill(SAMPLE);
  await settlePaint(page);

  // The three entries with code are read; the fourth (no fence) is skipped and counted.
  const rows = page.locator("[data-batch-row]");
  await expect(rows).toHaveCount(3);
  await expect(page.getByTestId("text-batch-name")).toHaveText([
    "駆け上がりのループ", "五と七の割り", "頭の休符",
  ]);
  await expect(page.getByTestId("text-batch-skipped")).toContainText("1 件");
  await expect(rows.nth(0)).toHaveAttribute("data-state", "ready");
  await expect(rows.nth(1)).toHaveAttribute("data-state", "ready");
  await expect(rows.nth(2)).toHaveAttribute("data-state", "ready");

  // いいね 5 以上: the 7 and the 5 only.
  await page.getByTestId("text-batch-likes").selectOption("5");
  await expect(page.getByTestId("text-batch-filter-count")).toContainText("3 件中 2 件");
  await page.getByTestId("text-batch-save").click();
  await expect(page.getByText("未分類に 2 件を保存しました", { exact: false })).toBeVisible({ timeout: 30_000 });

  // The Deck: the saved rows are there.
  await page.locator('[data-nav="vault"]').click();
  const saved = page.locator('[data-row-id]:has-text("駆け上がりのループ")');
  await expect(saved).toHaveCount(1);
  await expect(page.locator('[data-row-id]:has-text("五と七の割り")')).toHaveCount(1);
  await expect(page.locator('[data-row-id]:has-text("頭の休符")')).toHaveCount(0);

  // ▶ plays the progression (the row's play button reports the state), then stops.
  await saved.click();
  await expect(saved).toHaveAttribute("data-selected", "true");
  const play = saved.locator(".lv-vault-play-button");
  await play.click();
  await expect(play).toHaveAttribute("aria-pressed", "true", { timeout: 20_000 });
  await expect(saved).toHaveAttribute("data-playing", "true", { timeout: 20_000 });
  await play.click();
  await expect(play).toHaveAttribute("aria-pressed", "false", { timeout: 20_000 });

  // The preview's practice buttons open the two screens.
  await saved.click();
  await page.getByRole("button", { name: /Voicing Loop/ }).first().click();
  await expect(page.locator('[data-nav="voicing-loop"][aria-current="page"]')).toHaveCount(1, { timeout: 15_000 });
  await page.locator('[data-nav="vault"]').click();
  await saved.click();
  await page.getByRole("button", { name: /Chord Dojo/ }).first().click();
  await expect(page.locator('[data-nav="chord-dojo"][aria-current="page"]')).toHaveCount(1, { timeout: 15_000 });
});
