import { expect, test } from "@playwright/test";
import { openApp, openBassPractice } from "./helpers/app";
import { openSyntheticBass } from "./helpers/bass-ui";

test("bass-home: a rejected instrument write stays visible on the index and leaves the choice unchanged", async ({ page }) => {
  await openApp(page);
  await page.locator('[data-nav="bass-practice"]').click();
  const home = page.getByTestId("bass-practice-home");
  await expect(home.getByTestId("bass-home-card")).toHaveCount(5);
  const four = home.getByRole("radio", { name: "4 弦" });
  const five = home.getByRole("radio", { name: "5 弦" });
  await expect(four).toBeChecked();
  await page.evaluate(() => {
    const previous = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "loop-vault:practice-v1:data") throw new DOMException("Fixture denied", "QuotaExceededError");
      previous.call(this, key, value);
    };
  });
  await five.click();
  await expect(home.getByRole("alert")).toHaveText("設定を保存できませんでした。元の設定を保持しています。");
  await expect(four).toBeChecked();
});

test("bass-home/bass-midi: the record slides out from behind each sleeve without moving the button", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openSyntheticBass(page);
  await page.getByRole("button", { name: "‹ 曲一覧", exact: true }).click();
  const song = page.getByTestId("midi-bass-song").first();
  const motif = song.locator(".bass-art");
  const title = song.getByRole("button", { name: "合成ベース A", exact: true });
  const first = await title.boundingBox();
  await title.hover();
  await expect.poll(() => motif.evaluate((el) => getComputedStyle(el, "::before").transform)).not.toBe("none");
  await expect(motif.locator("img")).toHaveCSS("transform", "none");
  expect(await title.boundingBox()).toEqual(first);
  await page.getByRole("button", { name: "‹ Bass Practice", exact: true }).click();
  const homeCard = page.getByTestId("bass-home-card").first();
  const homeArt = homeCard.locator(".bass-art");
  await homeCard.hover();
  await expect.poll(() => homeArt.evaluate((el) => getComputedStyle(el, "::before").transform)).not.toBe("none");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(() => homeArt.evaluate((el) => getComputedStyle(el, "::before").transform)).toBe("none");
});

test("bass-config: the sound fold is keyboard-operable, keeps its live values, and closes with its body inert", async ({ page }) => {
  await openApp(page);
  await page.locator('[data-nav="bass-practice"]').click();
  await openBassPractice(page, "コード進行のベース");
  await page.getByTestId("bassline-conditions").click();
  const fold = page.getByTestId("bassline-sound-fold");
  const tempo = page.getByTestId("chord-context-effective-bpm");
  const panel = fold.locator("..").locator(".bass-condition-fold-panel");
  await expect(panel).toHaveAttribute("inert", "");
  await fold.press("Enter");
  await expect(fold).toHaveAttribute("aria-expanded", "true");
  const previous = await tempo.inputValue();
  await page.getByTestId("chord-context-bpm-plus-four").click();
  await expect(tempo).toHaveValue(String(Number(previous) + 4));
  await fold.press("Space");
  await expect(panel).toHaveAttribute("inert", "");
  await expect(tempo).toBeHidden();
  await fold.press("Enter");
  await expect(tempo).toHaveValue(String(Number(previous) + 4));
  await expect(panel).not.toHaveAttribute("inert", "");
});

test("bass-midi: an unavailable library explains the failure and leaves the file untouched", async ({ page }) => {
  const key = "loop-vault:bass-midi-library-v1:data";
  const future = JSON.stringify({ app: "loopvault-bass-midi-library", fileVersion: 99, revision: 1 });
  await page.addInitScript(({ key, future }) => localStorage.setItem(key, future), { key, future });
  await openApp(page);
  await page.locator('[data-nav="bass-practice"]').click();
  await openBassPractice(page, "MIDI のベースライン");
  const library = page.getByTestId("midi-bass-library");
  await expect(library.getByRole("alert")).toContainText("ライブラリを読み込めません");
  await expect(library.getByText("ライブラリを読み込んでいます")).toHaveCount(0);
  await expect(library.getByRole("button", { name: "＋ MIDI を読み込む" })).toBeDisabled();
  expect(await page.evaluate((key) => localStorage.getItem(key), key)).toBe(future);
});

test("bass-midi: the existing 200 song limit is visible and only import is blocked", async ({ page }) => {
  await openSyntheticBass(page, false, 200);
  await page.getByRole("button", { name: "‹ 曲一覧", exact: true }).click();
  const library = page.getByTestId("midi-bass-library");
  await expect(library.getByRole("status")).toContainText("200 / 200");
  await expect(library.getByRole("button", { name: "＋ MIDI を読み込む" })).toBeDisabled();
  await expect(library.getByRole("button", { name: "合成ベース A", exact: true })).toBeEnabled();
});

test("bass-midi-stage: moving to the final range reveals its selected cue inside the overview", async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 720 });
  await openSyntheticBass(page, false, 1, 256);
  const stage = page.getByTestId("midi-bass-practice");
  await stage.getByTestId("midi-bass-window-summary").click();
  const select = page.getByLabel("開始小節", { exact: true });
  await select.focus();
  await select.selectOption("256");
  await expect(stage.getByTestId("midi-bass-window-summary")).toHaveText("256〜256 小節");
  const visible = () => stage.getByRole("button", { name: "255小節から練習", exact: true }).evaluate((cell) => {
    const scroller = cell.closest(".bs-map")!;
    const box = cell.getBoundingClientRect(), viewport = scroller.getBoundingClientRect();
    return scroller.scrollLeft > 0 && Math.abs(box.left - viewport.left) < viewport.width
      && box.right <= viewport.right + 1;
  });
  await expect.poll(visible).toBe(true);
  await expect(select).toBeFocused();
});

test("bass-recovery: a newer practice file keeps its bytes and shows only reload, with no replace or empty action", async ({ page }) => {
  const key = "loop-vault:practice-v1:data";
  const data = JSON.stringify({ app: "loopvault-practice", fileVersion: 99, revision: 1 });
  await page.addInitScript(({ key, data }) => localStorage.setItem(key, data), { key, data });
  await openApp(page);
  await page.locator('[data-nav="bass-practice"]').click();
  await expect(page.getByText("読み取り専用です。記録を書き換える前に HarmoDeck を更新してください。")).toBeVisible();
  await expect(page.getByRole("button", { name: "もう一度読み込む" })).toBeVisible();
  await expect(page.getByRole("button", { name: /記録を空に/ })).toHaveCount(0);
  expect(await page.evaluate((key) => localStorage.getItem(key), key)).toBe(data);
});
