import { expect, test, type Page } from "@playwright/test";

/** V420-CD: the Custom Drill flow (menu · list · create · calibration · the comping stages). */

const FAST = {
  schemaVersion: 1, kind: "comping", title: "テスト 8分", goal: "テスト", focus: "テスト", key: "C", timeSignature: "4/4",
  bpm: 200, slotsPerBeat: 2, chart: "| Dm7 | G7 |", voicing: { shape: "shell" },
  pattern: { rh: ["X.X.|X..X"], lh: ["B...|B..."] },
};
const STORAGE_PREFIX = "loop-vault:custom-drill-v1:";
/** V420-REL 1-2a: the stage numbers the band's buttons use. */
const CIRCLED = ["①", "②", "③", "④", "⑤"] as const;

type Midi = { connect(): Promise<void>; emitAt(notes: number[], receivedAtMs: number, on?: boolean): void };
type Probe = { kind: "calibration" | "lap"; firstLapEpochMs: number; lapMs: number; offsetMs: number; targets: { atMs: number; pitches: number[] }[] };

async function openApp(page: Page): Promise<void> {
  // The packs of earlier runs are cleared once per test (a reload in the same test keeps its own file).
  await page.addInitScript((prefix) => {
    if (sessionStorage.getItem("__cd_cleared")) return;
    sessionStorage.setItem("__cd_cleared", "1");
    for (const key of Object.keys(localStorage)) if (key.startsWith(prefix)) localStorage.removeItem(key);
  }, STORAGE_PREFIX);
  await page.goto("/?p12&cdprobe");
  await page.evaluate(async () => { await (window as unknown as { __p12Midi: Midi }).__p12Midi.connect(); });
  await page.locator('[data-nav="custom-drill"]').click();
  await expect(page.getByTestId("custom-drill")).toBeVisible();
}

async function probe(page: Page): Promise<Probe> {
  await page.waitForFunction(() => (window as unknown as { __cdProbe?: unknown }).__cdProbe !== undefined, undefined, { timeout: 20_000 });
  return page.evaluate(() => (window as unknown as { __cdProbe: Probe }).__cdProbe);
}

/** Each run publishes its own probe: the previous run's must go before the next start. */
async function clearProbe(page: Page): Promise<void> {
  await page.evaluate(() => { delete (window as unknown as { __cdProbe?: unknown }).__cdProbe; });
}

async function send(page: Page, pitches: number[], atEpochMs: number): Promise<void> {
  await page.evaluate(({ pitches, atEpochMs }) => (window as unknown as { __p12Midi: Midi }).__p12Midi.emitAt(pitches, atEpochMs), { pitches, atEpochMs });
}

/** 3 の手順: paste the FAST pack, hear it once, save. */
async function createFast(page: Page): Promise<void> {
  await page.getByTestId("cd-new").click();
  await expect(page.getByTestId("cd-create")).toBeVisible();
  await page.getByTestId("cd-paste").fill(JSON.stringify(FAST, null, 2));
  await expect(page.getByTestId("cd-read-ok")).toBeVisible();
  await page.getByTestId("cd-listen").click();
  await expect(page.getByTestId("cd-save")).toBeEnabled({ timeout: 20_000 });
  await page.getByTestId("cd-save").click();
  await expect(page.getByTestId("cd-stage")).toBeVisible({ timeout: 15_000 });
}

/** The calibration at +20ms of every click (the taps go in as soon as the probe names the lap). */
async function calibrate(page: Page, back: "stage" | "list" = "stage"): Promise<number> {
  await clearProbe(page);
  await page.getByTestId("cd-calibrate-start").click();
  const info = await probe(page);
  expect(info.kind).toBe("calibration");
  for (const target of info.targets) await send(page, [60], info.firstLapEpochMs + target.atMs + 20);
  const done = page.getByTestId("cd-calib-done");
  await expect(done).toBeVisible({ timeout: 25_000 });
  await expect(done).toContainText("タイミング合わせができました");
  await expect(done.locator("dl dd").first()).toContainText("20");
  // V420-FIX1: the measured value is saved by itself; the primary button only goes back.
  await expect(page.getByTestId("cd-calibrate-done")).toHaveText(back === "stage" ? "練習へ戻る" : "一覧へ戻る");
  await page.getByTestId("cd-calibrate-done").click();
  await expect(back === "stage" ? page.getByTestId("cd-stage") : page.getByTestId("cd-list")).toBeVisible();
  return 20;
}

test.describe("Custom Drill", () => {
  test.beforeEach(async ({ context }) => { await context.grantPermissions(["clipboard-read", "clipboard-write"]); });

  test("1 menu: Custom Drill with DR, the list and the two sample cards", async ({ page }) => {
    await openApp(page);
    const nav = page.locator('[data-nav="custom-drill"]');
    await expect(nav).toContainText("Custom Drill");
    await expect(nav.locator('[data-mark="DR"]')).toHaveCount(1);
    await expect(page.getByTestId("cd-list").getByRole("heading", { level: 1 })).toContainText("ドリルの一覧");
    await expect(page.getByTestId("cd-card-sample-anticipation")).toBeVisible();
    await expect(page.getByTestId("cd-card-sample-shuffle")).toBeVisible();
  });

  test("2 delete and restore a sample; a reload keeps it", async ({ page }) => {
    await openApp(page);
    await page.getByTestId("cd-more-sample-shuffle").click();
    await page.getByTestId("cd-delete-sample-shuffle").click();
    await page.getByRole("button", { name: "消す", exact: true }).click();
    await expect(page.getByTestId("cd-card-sample-shuffle")).toHaveCount(0);
    await expect(page.getByTestId("cd-restore-samples")).toContainText("消した見本 1");
    await page.getByTestId("cd-restore-samples").click();
    await expect(page.getByTestId("cd-card-sample-shuffle")).toBeVisible();
    await expect(page.getByTestId("cd-restore-samples")).toHaveCount(0);
    await page.reload();
    await page.locator('[data-nav="custom-drill"]').click();
    await expect(page.getByTestId("cd-card-sample-shuffle")).toBeVisible();
  });

  test("3 create: prompt, a broken reply, the repair request, the heard pack and save", async ({ page }) => {
    test.setTimeout(120_000);
    await openApp(page);
    await page.getByTestId("cd-new").click();
    await page.getByTestId("cd-copy-prompt").click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("# テーマ");
    // V420-UI-1: the length chosen on the screen goes into the prompt, and a reply of another length says so.
    await page.getByTestId("cd-bars").getByRole("radio", { name: "8", exact: true }).click();
    await page.getByTestId("cd-copy-prompt").click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("chart は 8 小節にしてください。");
    const broken = { ...FAST, pattern: { ...FAST.pattern, rh: ["X.X.|X.."] } };
    await page.getByTestId("cd-paste").fill(JSON.stringify(broken, null, 2));
    await expect(page.getByTestId("cd-read-errors")).toContainText("pattern.rh[0]: 4/4・8分では 8 マス必要ですが、7 マスです");
    await page.getByTestId("cd-copy-repair").click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("# 直す所");
    await page.getByTestId("cd-paste").fill(JSON.stringify(FAST, null, 2));
    await expect(page.getByTestId("cd-read-ok")).toBeVisible();
    await expect(page.getByTestId("cd-bars-warn")).toHaveText("頼んだのは 8 小節ですが、返事は 2 小節です。このままでも練習できます。");
    // V420-UI-2: a pack with its own right hands shows them on the cards, and the shape chip gives way.
    const withHands = { ...FAST, voicings: ["F4 A4 C5 E5", "F4 B4 D5"] };
    await page.getByTestId("cd-paste").fill(JSON.stringify(withHands, null, 2));
    await expect(page.getByTestId("cd-read-ok")).toBeVisible();
    await expect(page.locator(".cd-chips")).toContainText("押さえ方：コードごとに指定");
    await expect(page.locator(".cd-chart .cd-chart-card").first()).toContainText("F4 A4 C5 E5");
    // The count has to be the chart's: one for two chords is refused with the path and the count.
    await page.getByTestId("cd-paste").fill(JSON.stringify({ ...FAST, voicings: ["F4 A4 C5"] }, null, 2));
    await expect(page.getByTestId("cd-read-errors")).toContainText("voicings: chart のコードは 2 個");
    await page.getByTestId("cd-paste").fill(JSON.stringify(FAST, null, 2));
    await expect(page.getByTestId("cd-read-ok")).toBeVisible();
    await expect(page.getByTestId("cd-save")).toBeDisabled();
    await page.getByTestId("cd-listen").click();
    await expect(page.getByTestId("cd-save")).toBeEnabled({ timeout: 20_000 });
    await page.getByTestId("cd-save").click();
    await expect(page.getByTestId("cd-stage")).toBeVisible();
    await expect(page.getByTestId("cd-stage-2")).toHaveAttribute("aria-checked", "true");
    // The lane names count the beats (4/4, 8分): 1 & 2 & 3 & 4 &.
    await expect(page.locator(".cd-lane-bar").first().locator(".cd-lane-names span")).toHaveText(["1", "&", "2", "&", "3", "&", "4", "&"]);
    // Stage 2 plays the chart's first chord only: one card, and both "now" and "next" name it.
    await expect(page.locator(".cd-chart .cd-chart-card")).toHaveCount(1);
    await expect(page.locator(".cd-now-chord b")).toHaveText(["Dm7", "Dm7"]);
    await page.getByTestId("cd-stage-1").click();
    await expect(page.locator(".cd-chart .cd-chart-card")).toHaveCount(2);
    await expect(page.locator(".cd-now-chord b")).toHaveText(["Dm7", "G7"]);
    await page.getByTestId("cd-stage-2").click();
  });

  test("4 calibration: +20ms, saved, shown on the list's pill", async ({ page }) => {
    test.setTimeout(180_000);
    await openApp(page);
    await createFast(page);
    // V420-FIX1: the calibration is optional; a drill starts without it (offset 0).
    await expect(page.getByTestId("cd-start")).toHaveText("▶ 始める");
    await page.getByTestId("cd-start").click();
    await expect(page.getByTestId("cd-stop")).toBeVisible();
    await page.getByTestId("cd-stop").click();
    await page.locator(".cd-back").click();
    await expect(page.getByTestId("cd-list")).toBeVisible();
    // Opened from the list: the done button says 一覧へ戻る; the measured value is saved without pressing it.
    await page.getByTestId("cd-calibration-pill").click();
    await expect(page.getByTestId("cd-calibrate")).toBeVisible();
    await calibrate(page, "list");
    await expect(page.getByTestId("cd-calibration-pill")).toContainText("+20ms");
  });

  test("5 stages 2-5: two laps each, the band, the next stage, clear", async ({ page }) => {
    test.setTimeout(240_000);
    await openApp(page);
    await createFast(page);
    // V420-FIX1: no calibration needed; the judge uses offset 0 until one is measured.
    for (const stage of [2, 3, 4, 5]) {
      await expect(page.getByTestId(`cd-stage-${stage}`)).toHaveAttribute("aria-checked", "true");
      await clearProbe(page);
      await page.getByTestId("cd-start").click();
      const info = await probe(page);
      expect(info.kind).toBe("lap");
      for (const lap of [0, 1]) for (const target of info.targets) await send(page, target.pitches, info.firstLapEpochMs + lap * info.lapMs + target.atMs + info.offsetMs + 5);
      // V420-CD-3: a finished run shows its lap's result screen, and the band lives in it.
      await expect(page.getByTestId("cd-result")).toBeVisible({ timeout: 30_000 });
      const band = page.getByTestId("cd-result-band");
      await expect(band).toBeVisible({ timeout: 30_000 });
      // V420-REL 1-2b: the band names the two passes and the next stage by its circled number.
      await expect(band).toContainText(stage === 5 ? "クリア" : "2 周続けて合格しました");
      if (stage < 5) await band.getByRole("button", { name: `${CIRCLED[stage]} へ進む` }).click();
    }
    await page.getByTestId("cd-stage").locator(".cd-back").click();
    await expect(page.getByTestId("cd-list")).toBeVisible();
    const card = page.locator('[data-testid^="cd-card-"]').filter({ hasText: "テスト 8分" });
    await expect(card).toContainText("クリア");
  });

  test("6 a failed lap: no taps, the band says why", async ({ page }) => {
    test.setTimeout(180_000);
    await openApp(page);
    await createFast(page);
    // V420-FIX1: no calibration on start; an unmeasured drill judges with offset 0.
    await clearProbe(page);
    await page.getByTestId("cd-start").click();
    const info = await probe(page);
    expect(info.lapMs).toBeGreaterThan(0);
    const band = page.getByTestId("cd-lap-band");
    await expect(band).toBeVisible({ timeout: 30_000 });
    await expect(band).toContainText("今回は不合格");
    await expect(band).toContainText("打点が 0%（85% 以上で合格）");
    await page.getByTestId("cd-stop").click();
  });

  test("7 100 packs: the count reads 100 / 100 and 新しく作る is disabled", async ({ page }) => {
    const entries: Record<string, unknown> = {};
    // 97 packs + the 3 samples = 100 (V420-CD-4 added the third sample).
    for (let index = 0; index < 97; index += 1) entries[`pk-${index}`] = { id: `pk-${index}`, pack: FAST, createdAt: "2026-12-01T00:00:00.000Z", progress: { passedStage: 0, streak: 0 } };
    for (const id of ["sample-anticipation", "sample-shuffle"]) entries[id] = { id, pack: FAST, sampleId: id, createdAt: "2026-12-01T00:00:00.000Z", progress: { passedStage: 0, streak: 0 } };
    const file = { app: "loopvault-custom-drill", fileVersion: 1, version: 1, contentVersion: 1, revision: 1, entries, seededSamples: ["sample-anticipation", "sample-shuffle"] };
    await page.addInitScript((data) => { for (const key of Object.keys(localStorage)) if (key.startsWith("loop-vault:custom-drill-v1:")) localStorage.removeItem(key); localStorage.setItem("loop-vault:custom-drill-v1:data", data); }, JSON.stringify(file));
    await page.goto("/?p12&cdprobe");
    await page.locator('[data-nav="custom-drill"]').click();
    await expect(page.getByTestId("cd-count")).toHaveText("100 / 100");
    await expect(page.getByTestId("cd-new")).toBeDisabled();
  });

  // V420-REL 1-2c: the two filters and the order.
  test("8 the list's two filters: 未着手 shows the three samples, 単音ライン one", async ({ page }) => {
    await openApp(page);
    const cards = page.locator('[data-testid^="cd-card-"]');
    await expect(cards).toHaveCount(3);
    await page.getByTestId("cd-filter-open").click();
    await expect(page.getByTestId("cd-filter-open")).toHaveAttribute("aria-checked", "true");
    await expect(page.getByTestId("cd-filter-open")).toContainText("3");
    await expect(cards).toHaveCount(3);
    await page.getByTestId("cd-kind-sequence").click();
    await expect(cards).toHaveCount(1);
    await expect(page.getByTestId("cd-card-sample-thirds")).toBeVisible();
    await expect(page.getByTestId("cd-kind-sequence")).toContainText("1");
    await expect(page.getByTestId("cd-kind-comping")).toContainText("2");
    await page.getByTestId("cd-kind-all").click();
    await expect(cards).toHaveCount(3);
  });

  test("9 the order is 名前順 and the chosen order is still there when the list opens again", async ({ page }) => {
    // 3 packs whose titles sort in another order than their ids (the default order is the id's).
    const named = (title: string) => ({ ...FAST, title });
    const entries = {
      "sample-anticipation": { id: "sample-anticipation", pack: named("かきくけこ"), sampleId: "sample-anticipation", createdAt: "2026-12-01T00:00:00.000Z", progress: { passedStage: 0, streak: 0 } },
      "sample-shuffle": { id: "sample-shuffle", pack: named("あいうえお"), sampleId: "sample-shuffle", createdAt: "2026-12-01T00:00:00.000Z", progress: { passedStage: 0, streak: 0 } },
      "sample-thirds": { id: "sample-thirds", pack: named("さしすせそ"), sampleId: "sample-thirds", createdAt: "2026-12-01T00:00:00.000Z", progress: { passedStage: 0, streak: 0 } },
    };
    const file = { app: "loopvault-custom-drill", fileVersion: 1, version: 1, contentVersion: 1, revision: 1, entries, seededSamples: ["sample-anticipation", "sample-shuffle", "sample-thirds"] };
    await page.addInitScript((data) => {
      for (const key of Object.keys(localStorage)) if (key.startsWith("loop-vault:custom-drill-v1:")) localStorage.removeItem(key);
      localStorage.removeItem("loop-vault:custom-drill-sort:v1");
      localStorage.setItem("loop-vault:custom-drill-v1:data", data);
    }, JSON.stringify(file));
    await page.goto("/?p12&cdprobe");
    await page.locator('[data-nav="custom-drill"]').click();
    const cards = page.locator('[data-testid^="cd-card-"]');
    await expect(cards.locator(".cd-card-title")).toHaveText(["かきくけこ", "あいうえお", "さしすせそ"]);
    await page.getByTestId("cd-sort").selectOption("name");
    await expect(cards.locator(".cd-card-title")).toHaveText(["あいうえお", "かきくけこ", "さしすせそ"]);
    await page.locator('[data-nav="home"]').click();
    await page.locator('[data-nav="custom-drill"]').click();
    await expect(page.getByTestId("cd-sort")).toHaveValue("name");
    await expect(cards.locator(".cd-card-title")).toHaveText(["あいうえお", "かきくけこ", "さしすせそ"]);
  });
});
