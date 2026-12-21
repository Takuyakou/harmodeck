import { expect, test } from "@playwright/test";
import { openDojo, openRegistered, selectDojoCategory } from "./helpers/p12";

test("Dojo guide opens the level menu before the real model", async ({ page }) => {
  await openDojo(page, "no-midi");
  const guide = page.getByTestId("home-guide");
  await expect(guide.getByRole("button")).toHaveCount(1);
  await guide.getByTestId("home-guide-levels").press("Enter");
  await expect(page.getByTestId("course-map")).toBeVisible();
  await expect(page.getByTestId("course-demo-card")).toHaveCount(0);
  await page.getByTestId("course-map-go").click();
  await expect(page.getByTestId("course-demo-card")).toBeVisible();
  await expect(page.getByTestId("course-demo-name")).toHaveText("C");
});

test("the shape category takes effect and drill album starts the selected chapter's first set", async ({ page }) => {
  await openDojo(page, "no-midi");
  await page.getByRole("button", { name: "コードの型の一覧", exact: true }).click();
  const shapes = page.getByRole("radiogroup", { name: "形", exact: true });
  await expect(shapes.getByRole("radio", { name: "基本", exact: true })).toHaveAttribute("aria-checked", "true");
  await shapes.getByRole("radio", { name: "骨組み", exact: true }).click();
  const filtered = page.getByTestId("dojo-shape-results");
  await expect(filtered.locator("article")).toHaveCount(3);
  await expect(filtered.getByRole("heading").first()).toContainText("骨組み");
  const startShape = filtered.getByRole("button", { name: "これを練習する", exact: true }).first();
  await startShape.click();
  await expect(page.getByTestId("practice-layout")).toHaveAttribute("data-dojo-screen", "practice");
  await page.getByTestId("dojo-back").click();
  await expect(shapes.getByRole("radio", { name: "骨組み", exact: true })).toHaveAttribute("aria-checked", "true");
  await expect(filtered).not.toHaveAttribute("data-animate");
  await expect(startShape).toBeFocused();
  await openDojo(page, "no-midi");
  await page.getByRole("button", { name: "ボイシングドリル", exact: true }).click();
  const chooser = page.getByTestId("drill-list");
  await chooser.getByRole("radio", { name: /テンション/ }).click();
  const set = await chooser.locator("[data-drill-set]").first().getAttribute("data-drill-set");
  await chooser.getByRole("button", { name: "表示中の章のドリルを始める" }).click();
  await expect(page.getByTestId("dojo-drill")).toHaveAttribute("data-drill-set", set!);
});

test("random-key result toggles the reserved metadata without moving its primary action", async ({ page }) => {
  await openDojo(page, "no-midi");
  await page.getByRole("button", { name: "定番の進行", exact: true }).click();
  await page.getByTestId("dojo-random-toggle").click();
  await selectDojoCategory(page, "jpop");
  await page.getByRole("button", { name: "王道進行 を練習する", exact: true }).click();
  await page.getByRole("button", { name: "このキーをとばす", exact: true }).click();
  await page.getByRole("button", { name: /結果を見て終わる/ }).click();
  const summary = page.getByText("今回の練習の詳しい記録", { exact: true });
  const again = page.getByRole("button", { name: "もう一度（新しい順番）", exact: true });
  const before = await again.boundingBox();
  await summary.click();
  await expect(page.getByRole("region", { name: "ランダムキーの練習記録" })).toBeVisible();
  expect(await again.boundingBox()).toEqual(before);
  await summary.click();
  expect(await again.boundingBox()).toEqual(before);
  await page.getByRole("button", { name: "定番の進行を選ぶ", exact: true }).click();
  await expect(page.getByRole("heading", { name: "定番の進行", exact: true })).toBeVisible();
});

test("registered real voicings page six at a time and keeps its page after practice", async ({ page }) => {
  await page.goto("/?p104=judge&p12=no-midi");
  await expect(page.getByTestId("nav-vault-count")).toHaveText("1");
  await page.locator('[data-nav="chord-dojo"]').click();
  await openRegistered(page); // v5.1: 登録した音 opens from 自分の進行
  const registered = page.getByRole("region", { name: "保存したボイシング" });
  await expect(registered).toHaveCount(1);
  const cards = registered.getByTestId("registered-results").locator("article");
  const search = registered.getByRole("searchbox", { name: "絞り込み" });
  const submit = registered.getByRole("button", { name: "検索", exact: true });
  const status = registered.getByRole("status");
  await expect(cards).toHaveCount(6);
  await search.fill("this pitch is absent");
  await submit.click();
  await expect(cards).toHaveCount(0);
  await search.fill("C3");
  await submit.click();
  await expect(cards.first()).toContainText("C3");
  await registered.getByRole("button", { name: "クリア", exact: true }).click();
  await registered.getByRole("button", { name: "次のページ", exact: true }).click();
  await expect(status).toContainText("2 / 3");
  const first = await cards.first().getByRole("heading").textContent();
  await cards.first().getByRole("button", { name: "これを練習する", exact: true }).click();
  await expect(page.getByTestId("practice-layout")).toHaveAttribute("data-dojo-screen", "practice");
  await page.getByTestId("dojo-back").click();
  await expect(status).toContainText("2 / 3");
  await expect(cards.first().getByRole("heading")).toHaveText(first!);
});
