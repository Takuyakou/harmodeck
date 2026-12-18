import { test, expect, type Page } from "@playwright/test";
import { openDojo } from "./helpers/p12";
import { drillSetById, drillSetRevision } from "../src/domain/chordDojo/voicingDrill";

/** P20: the home as a reader of the existing records, and the small resume setting it owns. */
const KEYS = {
  jazz: "loop-vault:jazz-progressions-v1:data",
  original: "loop-vault:original-practice-v1:data",
  drill: "loop-vault:voicing-drill-v1:data",
  ear: "loop-vault:ear-practice-v1:data",
  recent: "loop-vault:dojo-recent:v1",
};
const at = "2026-11-08T00:00:00.000Z";
const seed = (page: Page, key: string, value: unknown) => page.addInitScript(({ key, value }) => localStorage.setItem(key, JSON.stringify(value)), { key, value });
const drillFile = () => {
  const set = drillSetById("cycle-a")!;
  const cards = set.cards.map((card) => ({ id: card.id, label: card.label, degree: card.degree, form: card.form, left: [...card.left], right: [...card.right] }));
  const cardMs = [3100, 3100, 3100, 3100];
  return { app: "loopvault-voicing-drill", fileVersion: 1, version: 1, revision: 1, operations: [], sets: { "cycle-a": { [drillSetRevision("cycle-a")]: { cards, keys: { 0: { see: { laps: 1, best: { totalMs: 12400, cardMs, at }, last: { totalMs: 12400, cardMs, marks: [], at } } } } } } } };
};
const jazzFile = () => ({ app: "loopvault-jazz-progressions", fileVersion: 1, version: 1, revision: 1, operations: [], laps: { "jazz-progressions-001": { 0: { count: 1, lastAt: at } } } });
const originalFile = () => ({ app: "loopvault-original-practice", fileVersion: 1, version: 1, revision: 1, operations: [], laps: { ["op-traditional-passing"]: { 0: { count: 1, lastAt: at } } } });
const earRecord = { at, play: "p1", questionId: "q1", source: "bank", level: 1, length: 4, chordLevel: 1, kind: "三和音", index: 0, given: false, manual: false, wrongs: 0, hint: 0, replays: 0, judge: "core" };
const earFile = () => ({ app: "loopvault-ear-practice", fileVersion: 1, version: 1, revision: 1, records: [earRecord] });
const recent = () => ({
  version: 1,
  entries: [
    { kind: "standard", id: "ii-v-i-major", key: 0, random: false, at },
    { kind: "jazz", id: "jazz-progressions-001", stage: "recall", key: 3, random: false, at: "2026-11-07T00:00:00.000Z" },
    { kind: "drill", id: "cycle-a", stage: "see", key: 0, random: false, at: "2026-11-06T00:00:00.000Z" },
  ],
});

test("the home shows the last standard progression, the drill best and the ear score, and writes none of the record files", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await seed(page, KEYS.jazz, jazzFile());
  await seed(page, KEYS.original, originalFile());
  await seed(page, KEYS.drill, drillFile());
  await seed(page, KEYS.ear, earFile());
  await seed(page, KEYS.recent, recent());
  await openDojo(page, "no-midi", "theme");
  const before = await page.evaluate((keys) => Object.fromEntries(Object.values(keys).map((key) => [key, localStorage.getItem(key)])), KEYS);
  // The 定番の進行 card no longer counts Jazz Progressions / Original Practice laps; it names the last one played from its list.
  const last = page.getByTestId("home-standard-last");
  await expect(last.locator("b")).toHaveText("ii–V–I"); // the built-in ii-v-i-major
  await expect(last.locator("span")).toHaveText(/^前回 ・ (今日|昨日|\d+日前)$/);
  await expect(page.getByTestId("home-drill-best")).toContainText("12.4 秒");
  await expect(page.getByTestId("home-drill")).toContainText("基本の循環");
  await expect(page.getByTestId("home-ear-last")).toHaveText("100");
  await expect(page.getByTestId("home-resume")).toHaveCount(0);
  await page.locator('[data-nav="home"]').click();
  await expect(page.getByTestId("home-continue")).toContainText("定番の進行");
  await expect(page.getByTestId("home-continue")).toContainText("C");
  // V432-1 U12 (author's decision): the other recent items said nothing a player could use.
  await expect(page.getByTestId("home-recent-0")).toHaveCount(0);
  await expect(page.getByTestId("home-continue")).not.toContainText("ほかの最近");
  const after = await page.evaluate((keys) => Object.fromEntries(Object.values(keys).map((key) => [key, localStorage.getItem(key)])), KEYS);
  expect(after).toEqual(before); // the home reads the records; only its own recent setting may change, and it does not here
  // The resume opens the saved condition at its start (nothing is timed yet).
  await page.getByTestId("home-continue").locator("[data-home-resume]").click();
  await expect(page.locator("[data-dojo-screen=practice]")).toBeVisible();
  await expect(page.locator(".dojo-result")).not.toContainText("合いました");
});

test("opening a practice and coming back without playing records nothing", async ({ page }) => {
  await openDojo(page, "no-midi");
  await page.getByRole("button", { name: "定番の進行", exact: true }).click();
  await page.locator(".dojo-builtin-card").first().getByRole("button", { name: / を練習する$/ }).click();
  await expect(page.locator("[data-dojo-screen=practice]")).toBeVisible();
  await page.getByRole("button", { name: "定番の進行へ戻る" }).click();
  await page.getByRole("button", { name: "Chord Dojoへ戻る" }).click();
  await expect(page.getByTestId("dojo-home")).toBeVisible();
  expect(await page.evaluate((key) => localStorage.getItem(key), KEYS.recent)).toBeNull();
  await expect(page.getByTestId("home-standard-last")).toHaveAttribute("data-none", "true");
  await expect(page.getByTestId("home-standard-last")).toHaveText("まだ記録がありません");
});

test("the first card of a practice records it, and Enter resumes it when nothing is focused", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openDojo(page, "no-midi", "theme");
  await expect(page.getByTestId("home-standard-last")).toHaveText("まだ記録がありません");
  await page.getByRole("button", { name: "定番の進行", exact: true }).click();
  const practise = page.locator(".dojo-builtin-card").first().getByRole("button", { name: / を練習する$/ });
  const name = /^(.+) を練習する$/.exec((await practise.getAttribute("aria-label")) ?? (await practise.innerText()))?.[1];
  await practise.click();
  await page.getByRole("button", { name: /弾けた/ }).click();
  await expect(page.locator(".dojo-result")).toContainText("合いました");
  await page.getByRole("button", { name: "定番の進行へ戻る" }).click();
  await page.getByRole("button", { name: "Chord Dojoへ戻る" }).click();
  await expect(page.getByTestId("home-resume")).toHaveCount(0);
  // The 定番の進行 card names that practice as 前回 ・ 今日.
  const last = page.getByTestId("home-standard-last");
  await expect(last).not.toHaveAttribute("data-none", "true");
  await expect(last.locator("b")).toHaveText(name!);
  await expect(last.locator("span")).toHaveText("前回 ・ 今日");
  await page.locator('[data-nav="home"]').click();
  await expect(page.getByTestId("home-continue")).toContainText("定番の進行");
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("Enter");
  await expect(page.locator("[data-dojo-screen=practice]")).toBeVisible();
});

test("focus returns to the drill card that opened its list", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openDojo(page, "no-midi");
  // P27-01: the four stage links left the home card; the card itself opens the list now.
  const drillCard = page.getByTestId("home-drill").getByRole("button", { name: "ボイシングドリル", exact: true });
  await drillCard.click();
  await expect(page.getByTestId("drill-list")).toBeVisible();
  await page.getByRole("button", { name: "Chord Dojoへ戻る" }).click();
  await expect(drillCard).toBeFocused();
});

test("a broken recent entry is dropped and the valid one is shown, also with a broken jazz record file", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seed(page, KEYS.recent, { version: 1, entries: [
    { kind: "standard", id: "ii-v-i-major", key: 99, at },
    { kind: "jazz", id: "jazz-progressions-001", stage: "see", key: 3, at },
  ] });
  await seed(page, KEYS.jazz, { app: "loopvault-jazz-progressions", fileVersion: 1, version: 1, revision: 1, operations: [], laps: { broken: true } });
  await openDojo(page, "no-midi", "theme");
  // The jazz lap count (「—」 and 記録を読めませんでした on a broken file) left the 定番の進行 card; it names the valid entry.
  await expect(page.getByTestId("home-standard-last").locator("b")).toHaveText("ii–V–I と 6/9 への解決"); // jazz-progressions-001
  await page.locator('[data-nav="home"]').click();
  await expect(page.getByTestId("home-continue")).toContainText("Jazz Progressions");
});

test("the MIDI banner is the only warning on the home", async ({ page }) => {
  await openDojo(page, "no-midi");
  await expect(page.getByTestId("home-midi-banner")).toHaveCount(1);
  await expect(page.getByTestId("dojo-home")).not.toContainText("MIDI 鍵盤がつながっていません。答えを見て「弾けた/まだ」を押す形で進みます。MIDI 鍵盤がつながっていません。");
});

test("the drill card waits for the record before showing a best time", async ({ page }) => {
  await seed(page, KEYS.drill, drillFile());
  await page.addInitScript(() => sessionStorage.setItem("p20-home-read-delay", "1500"));
  await openDojo(page, "no-midi");
  await expect(page.getByTestId("home-drill-best")).toHaveText("まだ");
  await expect(page.getByTestId("home-drill-best")).toContainText("12.4 秒");
});

test("a broken drill record reads as an error and is not deleted", async ({ page }) => {
  await seed(page, KEYS.drill, { app: "loopvault-voicing-drill", fileVersion: 1, version: 1, revision: 1, operations: [], sets: { broken: true } });
  await seed(page, KEYS.recent, { version: 1, entries: [{ kind: "drill", id: "cycle-a", stage: "see", key: 0, random: false, at }] });
  await openDojo(page, "no-midi");
  await expect(page.getByTestId("home-drill")).toContainText("記録を読めませんでした");
  await expect(page.getByTestId("home-drill-best")).toHaveText("—");
  expect(await page.evaluate((key) => localStorage.getItem(key), KEYS.drill)).toContain("broken");
});

test("a failed save of the recent setting still leaves the home usable", async ({ page }) => {
  await page.addInitScript(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key === "loop-vault:dojo-recent:v1") throw new Error("quota");
      return original.call(this, key, value);
    };
  });
  await openDojo(page, "no-midi");
  await page.getByRole("button", { name: "定番の進行", exact: true }).click();
  await page.locator(".dojo-builtin-card").first().getByRole("button", { name: / を練習する$/ }).click();
  await page.getByRole("button", { name: /弾けた/ }).click();
  await page.getByRole("button", { name: "定番の進行へ戻る" }).click();
  await page.getByRole("button", { name: "Chord Dojoへ戻る" }).click();
  await expect(page.getByTestId("dojo-home")).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("loop-vault:dojo-recent:v1"))).toBeNull();
});

test("1440x900 keeps the daily start outlined and every practice card is reachable", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seed(page, KEYS.recent, { version: 1, entries: [{ kind: "standard", id: "ii-v-i-major", key: 0, random: false, at }] });
  await openDojo(page, "no-midi");
  await expect(page.getByTestId("home-resume")).toHaveCount(0);
  const scroll = await page.evaluate(() => { const main = document.getElementById("main-content")!; return main.scrollHeight - main.clientHeight; });
  // P23-38: the fifth card (the guide) makes the home one short row taller; the page may scroll a little at 1440.
  expect(scroll).toBeLessThanOrEqual(80);
  const primary = page.getByTestId("practice-start");
  await expect(primary).toHaveCSS("background-color","rgba(0, 0, 0, 0)");
  await expect(primary).toHaveCSS("border-top-style","solid");
  // v5.1: クイック練習 (home-quick) replaced the 登録した音 box (home-wanted).
  for (const testId of ["home-standard", "home-ear", "home-drill", "home-saved", "home-quick", "home-shape", "home-today"]) await expect(page.getByTestId(testId)).toBeVisible();
  // P22-01 §2: the six operations the old filled-button test looked at are all still on the home, visible and pressable.
  const operations = [
    page.getByTestId("home-guide-levels"),
    page.getByTestId("home-standard").getByRole("button", { name: "定番の進行", exact: true }),
    page.getByRole("button", { name: "2-5-1 Master" }),
    page.getByTestId("ear-open"),
    page.getByTestId("home-drill").getByRole("button", { name: "ボイシングドリル", exact: true }),
    page.getByTestId("practice-start"),
  ];
  for (const operation of operations) {
    const name = (await operation.getAttribute("aria-label")) ?? (await operation.innerText());
    await expect(operation, `${name} is visible`).toBeVisible();
    await expect(operation, `${name} is enabled`).toBeEnabled();
    const pressable = await operation.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      return hit === element || element.contains(hit);
    });
    expect(pressable, `${name} is not covered by another control`).toBe(true);
  }
  await page.screenshot({ path: "p89-generated/p20/home-1440x900-resume.png", fullPage: true });
});