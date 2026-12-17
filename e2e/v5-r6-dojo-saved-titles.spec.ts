import { expect, test, type Page } from "@playwright/test";

const savedList = (page: Page) => page.locator(".dojo-saved-list");
const cards = (page: Page) => savedList(page).locator(".dojo-saved-card");
async function openSaved(page: Page, fixture: string) {
  await page.goto(`/?p104=${fixture}&p12=midi`);
  await page.locator('[data-nav="chord-dojo"]').click();
  await page.getByRole("button", { name: "自分の進行", exact: true }).click();
  await expect(savedList(page)).toBeVisible();
}

for (const { skin, width, height } of [
  { skin: "moss", width: 1440, height: 900 },
  { skin: "moss", width: 768, height: 640 },
  { skin: "paper", width: 768, height: 640 },
]) {
  test(`R6 saved Dojo leads with the Deck song, not the memo section (${skin} ${width})`, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript(s => localStorage.setItem("loop-vault:app-skin:v1", s), skin);
    await openSaved(page, "vault");
    await expect(cards(page)).toHaveCount(7);
    await page.screenshot({ path: info.outputPath("saved-dojo.png"), animations: "disabled" });
    await expect(cards(page).getByRole("heading", { level: 2 })).toHaveText([
      "夜のスケッチ", "サビ前のメロディ", "Aメロのループ", "転調の練習", "ラスト 2 小節", "コード迷子", "朝のスケッチ",
    ]);
    const first = cards(page).first();
    await expect(first.locator(".dojo-saved-section")).toHaveText("区切り1");
    await expect(first.locator(".dojo-saved-size")).toContainText("全15小節");
    await expect(first.locator(".dojo-saved-size")).not.toContainText("1〜15小節");
    await expect(first.getByRole("button", { name: "全体を練習する", exact: true })).toBeInViewport({ ratio: 1 });
  });
}

test("same song keeps separate saved sections, audition, focus return, range and theme", async ({ page }) => {
  await openSaved(page, "renamed");
  const list = cards(page);
  await expect(list.getByRole("heading", { level: 2 })).toHaveText(["P10.4 改名した合成曲", "P10.4 改名した合成曲"]);
  await expect(list.locator(".dojo-saved-section")).toHaveText(["改名した進行（25〜32小節）", "区切り8（33〜40小節）"]);
  const whole = list.getByRole("button", { name: "全体を練習する", exact: true });
  const firstKey = await whole.nth(0).getAttribute("data-focus-key");
  const secondKey = await whole.nth(1).getAttribute("data-focus-key");
  expect(firstKey).toBeTruthy();
  expect(secondKey).toBeTruthy();
  expect(firstKey).not.toBe(secondKey);
  const preview = list.nth(1).getByRole("button", { name: /を試聴$/ });
  await preview.click();
  await expect(preview).toHaveAttribute("aria-pressed", "true");
  await preview.click();
  await expect(preview).toHaveAttribute("aria-pressed", "false");

  await whole.nth(1).press("Enter");
  await expect(page.locator("[data-dojo-screen=practice]")).toBeVisible();
  await page.getByTestId("dojo-back").click();
  await expect(whole.nth(1)).toBeFocused();
  await expect(whole.nth(1)).toHaveAttribute("data-focus-key", secondKey!);

  const firstRange = list.nth(0).getByRole("button", { name: "区間を選んで練習" });
  await firstRange.click();
  await list.nth(0).getByLabel("開始小節").fill("2");
  await list.nth(0).getByLabel("終了小節").fill("2");
  await list.nth(0).getByRole("button", { name: "2〜2小節を練習する", exact: true }).click();
  await expect(page.locator(".dojo-chord-cards>button")).toHaveCount(1);
  await page.getByTestId("dojo-back").click();
  await list.nth(1).getByRole("button", { name: "今日のテーマにする" }).click();
  await expect(page.getByTestId("dojo-home")).toBeVisible();
  const theme = page.getByTestId("home-today");
  await theme.getByTestId("home-today-details").click();
  await expect(theme.getByTestId("home-today-details-body")).toContainText("区切り8（33〜40小節）");
});
