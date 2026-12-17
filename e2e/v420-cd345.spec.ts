import { expect, test, type Page } from "@playwright/test";
import { createSavedProgression } from "./helpers/app";
import { installDojoPianoProbe, pianoNotes } from "./helpers/dojoPianoProbe";

/**
 * V420-CD-3: the lap's result screen, the weak-spot loop, the copy, the Vault progression swap and the
 * next-day check. The MIDI and the probe are the ones `e2e/v420-cd.spec.ts` uses.
 */

const ANTICIPATION = {
  schemaVersion: 1, kind: "comping", title: "見本：4拍目裏の先取り",
  goal: "4拍目裏で次のコードを先に弾き、次の小節の頭は伸ばしたまま待つ",
  focus: "左手は1拍目と3拍目で動かない。右手の先取りは短く軽く",
  tags: ["pop", "anticipation"], key: "C", timeSignature: "4/4", bpm: 96, slotsPerBeat: 2,
  chart: "| Cmaj7 | Am7 | Dm7 | G7 |", voicing: { shape: "shell" },
  pattern: { rh: ["~.X.|X..P"], lh: ["B...|B..."] },
};
const PROGRESSION_JSON = {
  schemaVersion: 1, kind: "progression", title: "テスト進行 3拍子", key: "Eb", timeSignature: "3/4", bpm: 132,
  chart: "| Ebmaj7{Eb2 Bb2 G3 D4} | Cm7{C2 Bb2 Eb3 G3} | Fm7{F2 C3 Ab3 Eb4} | Bb7{Bb2 D3 Ab3 F4} |",
  memo: "Fm7 から Bb7 へ; 3 拍子のワルツ",
};

const SEQUENCE_PACK = {
  schemaVersion: 1, kind: "sequence", title: "見本：メジャースケールの3度",
  goal: "スケールを3度ずつ上がり下がりする運指を、止まらずに弾く",
  focus: "1拍に2音。指くぐりは小節の頭の前で準備する",
  tags: ["scale", "thirds"], key: "C", timeSignature: "4/4", bpm: 88, slotsPerBeat: 2,
  chart: "| Cmaj7 | Fmaj7 | G7 | Cmaj7 |", hand: "rh",
  lines: ["C4 E4 D4 F4 E4 G4 F4 A4", "G4 B4 A4 C5 B4 D5 C5 E5", "D5 B4 C5 A4 B4 G4 A4 F4", "G4 E4 F4 D4 C4 ~ ~ ."],
};
const STORAGE_PREFIX = "loop-vault:custom-drill-v1:";

/** The single-line sample with one note changed (the warning reads `lines[0] の 2 個目`). */
const SEQUENCE_JSON = {
  schemaVersion: 1, kind: "sequence", title: "テスト：3度のライン",
  goal: "スケールを3度ずつ上がり下がりする", focus: "1拍に2音",
  tags: ["scale"], key: "C", timeSignature: "4/4", bpm: 88, slotsPerBeat: 2,
  chart: "| Cmaj7 | Fmaj7 | G7 | Cmaj7 |", hand: "rh",
  lines: ["C4 F#4 D4 F4 E4 G4 F4 A4", "G4 B4 A4 C5 B4 D5 C5 E5", "D5 B4 C5 A4 B4 G4 A4 F4", "G4 E4 F4 D4 C4 ~ ~ ."],
};

const SEMITONES: Readonly<Record<string, number>> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const pitchOf = (token: string): number => {
  const match = /^([A-G])(#|b)?(-?\d)$/.exec(token);
  if (!match) return -1;
  return (Number(match[3]) + 1) * 12 + SEMITONES[match[1]!]! + (match[2] === "#" ? 1 : match[2] === "b" ? -1 : 0);
};
const SEQUENCE_LINE_NOTES: readonly number[] = SEQUENCE_PACK.lines
  .flatMap((line) => line.split(/\s+/))
  .filter((token) => token !== "~" && token !== ".")
  .map(pitchOf);

type Midi = { connect(): Promise<void>; emitAt(notes: number[], receivedAtMs: number, on?: boolean): void };
type Probe = { kind: "calibration" | "lap"; firstLapEpochMs: number; lapMs: number; offsetMs: number; targets: { atMs: number; pitches: number[] }[] };

interface Progress { passedStage: number; streak: number; clearedAt?: string; checkedAt?: string }

const yesterday = () => new Date(Date.now() - 86_400_000).toISOString();

const file = (progress: Progress, pack = SEQUENCE_PACK) => ({
  app: "loopvault-custom-drill", fileVersion: 1, version: 1, contentVersion: 1, revision: 1,
  entries: {
    "sample-anticipation": { id: "sample-anticipation", pack: ANTICIPATION, sampleId: "sample-anticipation", createdAt: "2026-12-01T00:00:00.000Z", progress },
    "sample-thirds": { id: "sample-thirds", pack, sampleId: "sample-thirds", createdAt: "2026-12-01T00:00:00.000Z", progress },
  },
  seededSamples: ["sample-anticipation", "sample-shuffle", "sample-thirds"],
  calibration: { offsetMs: 0, sdMs: 12, kept: 16, at: "2026-12-01T00:00:00.000Z" },
});

/** Sets the sample's record on the next navigation (once; a reload keeps it). */
async function seedDrill(page: Page, progress: Progress = { passedStage: 2, streak: 0 }, pack = SEQUENCE_PACK): Promise<void> {
  await page.addInitScript(({ data, prefix }) => {
    if (sessionStorage.getItem("__cd345_ready")) return;
    sessionStorage.setItem("__cd345_ready", "1");
    for (const key of Object.keys(localStorage)) if (key.startsWith(prefix)) localStorage.removeItem(key);
    localStorage.setItem(`${prefix}data`, data);
  }, { data: JSON.stringify(file(progress, pack)), prefix: STORAGE_PREFIX });
}

/** Opens the Custom Drill list with the sample's record set to `progress`. */
async function openDrill(page: Page, progress: Progress = { passedStage: 2, streak: 0 }, pack = SEQUENCE_PACK): Promise<void> {
  await seedDrill(page, progress, pack);
  await page.goto("/?p12&cdprobe");
  await page.evaluate(async () => { await (window as unknown as { __p12Midi: Midi }).__p12Midi.connect(); });
  await page.locator('[data-nav="custom-drill"]').click();
  await expect(page.getByTestId("cd-list")).toBeVisible();
}

async function openSample(page: Page): Promise<void> {
  await page.getByTestId("cd-card-sample-anticipation").click();
  await expect(page.getByTestId("cd-stage")).toBeVisible();
}

async function probe(page: Page): Promise<Probe> {
  await page.waitForFunction(() => (window as unknown as { __cdProbe?: unknown }).__cdProbe !== undefined, undefined, { timeout: 20_000 });
  return page.evaluate(() => (window as unknown as { __cdProbe: Probe }).__cdProbe);
}

async function clearProbe(page: Page): Promise<void> {
  await page.evaluate(() => { delete (window as unknown as { __cdProbe?: unknown }).__cdProbe; });
}

async function send(page: Page, pitches: number[], atEpochMs: number): Promise<void> {
  await page.evaluate(({ pitches: notes, atEpochMs: at }) => (window as unknown as { __p12Midi: Midi }).__p12Midi.emitAt(notes, at), { pitches, atEpochMs });
}

/** Stage 2 of a single line: the notes in order, one wrong note before `wrongAt`. */
async function sendSequence(page: Page, notes: readonly number[], wrongAt: number): Promise<void> {
  for (let index = 0; index < notes.length; index += 1) {
    if (index === wrongAt) {
      await send(page, [notes[index]! + 6], Date.now());
      await page.waitForTimeout(60);
    }
    await send(page, [notes[index]!], Date.now());
    await page.waitForTimeout(60);
  }
}

/** One lap of the sample, every target hit; the targets of `lateBar` (0-based) go `lateMs` late. */
async function playLap(page: Page, lateBar?: number, lateMs = 0, laps = 1): Promise<Probe> {
  await clearProbe(page);
  const info = await probe(page);
  const barMs = info.lapMs / 4;
  for (let lap = 0; lap < laps; lap += 1) {
    for (const target of info.targets) {
      const late = lateBar !== undefined && target.atMs >= lateBar * barMs && target.atMs < (lateBar + 1) * barMs;
      await send(page, target.pitches, info.firstLapEpochMs + lap * info.lapMs + target.atMs + info.offsetMs + (late ? lateMs : 0));
    }
  }
  return info;
}

const storedProgress = (page: Page) => page.evaluate((prefix) => {
  const raw = localStorage.getItem(`${prefix}data`);
  return raw ? (JSON.parse(raw) as { entries: Record<string, { progress: unknown }> }).entries["sample-anticipation"]?.progress : undefined;
}, STORAGE_PREFIX);

test.describe("Custom Drill CD-3", () => {
  test.beforeEach(async ({ context }) => { await context.grantPermissions(["clipboard-read", "clipboard-write"]); });

  test("v5 R6: backing keeps real notes through ③ and the ② counter describes one playable bar", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openDrill(page, { passedStage: 3, streak: 0 });
    await openSample(page);
    const stage = page.getByTestId("cd-stage");
    const notes = stage.locator(".cd-chart-card .dojo-original-notes");
    await stage.getByTestId("cd-stage-1").click();
    await expect(notes).toHaveCount(4);
    const model = await notes.allTextContents();
    await stage.getByTestId("cd-stage-2").click();
    await expect(stage.locator(".cd-now-bar")).toHaveText("1 / 1 小節");
    await expect(notes).toHaveCount(1);
    await stage.getByTestId("cd-stage-3").click();
    await expect(stage.locator(".cd-now-bar")).toHaveText("1 / 4 小節");
    await expect(notes).toHaveCount(4);
    expect(await notes.allTextContents()).toEqual(model);
    await stage.getByTestId("cd-stage-4").click();
    await expect(notes).toHaveCount(0);
    await expect(stage.getByTestId("cd-start")).toBeEnabled();
  });

  test("1 a failed lap: the result screen, its tiles, the bias and the weak loop's words", async ({ page }) => {
    test.setTimeout(180_000);
    await openDrill(page);
    await openSample(page);
    await expect(page.getByTestId("cd-stage-3")).toHaveAttribute("aria-checked", "true");
    await page.getByTestId("cd-start").click();
    // Every strike on time but the second bar's, all 120ms late: 15 of 20 (75%).
    await page.waitForFunction(() => (window as unknown as { __cdProbe?: unknown }).__cdProbe !== undefined, undefined, { timeout: 20_000 });
    const info = await page.evaluate(() => (window as unknown as { __cdProbe: Probe }).__cdProbe);
    const barMs = info.lapMs / 4;
    for (const target of info.targets) {
      const late = target.atMs >= barMs && target.atMs < 2 * barMs;
      await send(page, target.pitches, info.firstLapEpochMs + target.atMs + info.offsetMs + (late ? 120 : 0));
    }
    await expect(page.getByTestId("cd-lap-band")).toContainText("今回は不合格", { timeout: 30_000 });
    await page.getByTestId("cd-stop").click();
    await expect(page.getByTestId("cd-result")).toBeVisible();
    await expect(page.getByTestId("cd-result-band")).toContainText("今回は不合格");
    const tiles = page.locator(".cd-stats > div");
    await expect(tiles).toHaveCount(7);
    await expect(tiles.getByText("左右の差", { exact: true })).toBeVisible();
    await expect(tiles.filter({ has: page.getByText("ぴったり", { exact: true }) })).toContainText("15 回");
    expect(await page.getByTestId("cd-bias-col").count()).toBeGreaterThan(0);
    await expect(page.getByTestId("cd-bias")).toContainText("まず 2 小節目だけを遅いテンポで。");
    await expect(page.getByTestId("cd-weak")).toHaveText("弱点ループ：2 小節目を 67 BPM で");
    await page.evaluate(async () => { await (window as unknown as { __p12Midi: { disconnect(): Promise<void> } }).__p12Midi.disconnect(); });
    await expect(page.getByTestId("cd-again")).toBeDisabled();
    await expect(page.getByTestId("cd-weak")).toBeDisabled();
    await expect(page.getByTestId("cd-result")).toBeVisible();
    await expect(page.getByTestId("cd-copy-result")).toBeEnabled();
    await expect(page.getByTestId("cd-result").getByRole("status")).toContainText("MIDI 鍵盤");
  });

  test("2 結果をコピー writes the result text", async ({ page }) => {
    test.setTimeout(180_000);
    await openDrill(page);
    await openSample(page);
    await page.getByTestId("cd-start").click();
    await playLap(page, 1, 120);
    await expect(page.getByTestId("cd-lap-band")).toContainText("今回は不合格", { timeout: 30_000 });
    await page.getByTestId("cd-stop").click();
    await expect(page.getByTestId("cd-result")).toBeVisible();
    await page.getByTestId("cd-copy-result").click();
    const text = await page.evaluate(() => navigator.clipboard.readText());
    expect(text.startsWith("# 練習の結果（HarmoDeck の Custom Drill）")).toBe(true);
    expect(text).toContain("一番崩れた小節: 2 小節目");
  });

  test("3 the weak loop takes one bar, and records nothing", async ({ page }) => {
    test.setTimeout(240_000);
    await openDrill(page);
    await openSample(page);
    await page.getByTestId("cd-start").click();
    await playLap(page, 1, 120);
    await expect(page.getByTestId("cd-lap-band")).toContainText("今回は不合格", { timeout: 30_000 });
    await page.getByTestId("cd-stop").click();
    await expect(page.getByTestId("cd-result")).toBeVisible();
    const before = await storedProgress(page);
    await page.getByTestId("cd-weak").click();
    await expect(page.getByTestId("cd-phase")).toContainText("弱点ループ・2 小節目");
    await playLap(page, undefined, 0, 2);
    await expect(page.getByTestId("cd-lap-band")).toContainText("弱点ループを抜けました", { timeout: 40_000 });
    expect(await page.getByTestId("cd-result").count()).toBe(0);
    expect(await storedProgress(page)).toEqual(before);
  });

  test("4 a Vault progression is swapped in and records nothing", async ({ page }) => {
    test.setTimeout(240_000);
    await seedDrill(page);
    await page.goto("/?p12&cdprobe");
    await page.evaluate(async () => { await (window as unknown as { __p12Midi: Midi }).__p12Midi.connect(); });
    // The Vault is memory-only in the browser: save, then open the drill without a reload.
    await createSavedProgression(page, "CD-3 の進行");
    await page.locator('[data-nav="custom-drill"]').click();
    await openSample(page);
    await expect(page.getByTestId("cd-stage-3")).toHaveAttribute("aria-checked", "true");
    await page.getByTestId("cd-swap").click();
    await expect(page.getByTestId("cd-vault-menu")).toBeVisible();
    await page.getByTestId("cd-vault-item").first().click();
    await expect(page.getByTestId("cd-swapped")).toContainText("差し替え中・記録しません");
    const before = await storedProgress(page);
    await page.getByTestId("cd-start").click();
    await playLap(page);
    await expect(page.getByTestId("cd-lap-band")).toBeVisible({ timeout: 30_000 });
    expect(await storedProgress(page)).toEqual(before);
    await page.getByTestId("cd-swap-off").click();
    await expect(page.getByTestId("cd-swapped")).toHaveCount(0);
  });

  test("5 the cleared pack asks for the next-day check, and passes it on stage 5", async ({ page }) => {
    test.setTimeout(180_000);
    await openDrill(page, { passedStage: 5, streak: 0, clearedAt: yesterday() });
    await expect(page.getByTestId("cd-card-sample-anticipation")).toContainText("翌日に確かめる");
    await openSample(page);
    await expect(page.getByTestId("cd-stage-5")).toHaveAttribute("data-state", "done");
    await expect(page.getByTestId("cd-phase")).toContainText("翌日に確かめる：1 周合格で確かめ終わり");
    await page.getByTestId("cd-start").click();
    await playLap(page);
    // The passed lap ends the run: the words are in the result screen's band.
    await expect(page.getByTestId("cd-result-band")).toContainText("確かめました", { timeout: 30_000 });
    await page.getByTestId("cd-stage").locator(".cd-back").click();
    await expect(page.getByTestId("cd-card-sample-anticipation")).toContainText("クリア");
  });

  test("6 a swapped stage-5 lap writes the next-day check", async ({ page }) => {
    test.setTimeout(240_000);
    await seedDrill(page, { passedStage: 5, streak: 0, clearedAt: yesterday() });
    await page.goto("/?p12&cdprobe");
    await page.evaluate(async () => { await (window as unknown as { __p12Midi: Midi }).__p12Midi.connect(); });
    await createSavedProgression(page, "CD-3 の夜の進行");
    await page.locator('[data-nav="custom-drill"]').click();
    await openSample(page);
    await page.getByTestId("cd-swap").click();
    await page.getByTestId("cd-vault-item").first().click();
    await expect(page.getByTestId("cd-swapped")).toBeVisible();
    await page.getByTestId("cd-start").click();
    await playLap(page);
    await expect(page.getByTestId("cd-result")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("cd-result-band")).toContainText("確かめました");
    const progress = await storedProgress(page) as { checkedAt?: string };
    expect(progress.checkedAt).toBeTruthy();
  });

  test("7 the create screen borrows a Vault progression's chart", async ({ page }) => {
    test.setTimeout(240_000);
    await page.goto("/?p12&cdprobe");
    await page.evaluate(async () => { await (window as unknown as { __p12Midi: Midi }).__p12Midi.connect(); });
    await createSavedProgression(page, "CD-3 の作る進行");
    await page.locator('[data-nav="custom-drill"]').click();
    await page.getByTestId("cd-new").click();
    await expect(page.getByTestId("cd-create")).toBeVisible();
    await page.getByTestId("cd-use-vault").click();
    await expect(page.getByTestId("cd-vault-menu")).toBeVisible();
    await page.getByTestId("cd-vault-item").first().click();
    await expect(page.getByTestId("cd-vault-chip")).toContainText("進行:");
    await expect(page.getByTestId("cd-bars").getByRole("radio", { name: "8", exact: true })).toBeDisabled();
    await page.getByTestId("cd-copy-prompt").click();
    const prompt = await page.evaluate(() => navigator.clipboard.readText());
    expect(prompt).toContain("# 使う進行");
    expect(prompt).toContain("- chart: |");
  });

  test("8 the list holds three samples, and the single line has its own miniature", async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto("/?p12&cdprobe");
    await page.locator('[data-nav="custom-drill"]').click();
    await expect(page.getByTestId("cd-list")).toBeVisible();
    await expect(page.locator('[data-testid^="cd-card-sample-"]')).toHaveCount(3);
    const thirds = page.getByTestId("cd-card-sample-thirds");
    await expect(thirds).toContainText("見本：メジャースケールの3度");
    // V433 U21: the small staff shows the first four bars, drawn twice (a grey bed and the gold copy the hover clips).
    await expect(thirds.locator(".cd-mini-base .cd-mini-line")).toHaveCount(1);
    await expect(thirds.locator(".cd-mini-base .cd-mini-line i")).toHaveCount(32);
    await expect(thirds.locator(".cd-mini-lit .cd-mini-line")).toHaveCount(1);
  });

  test("9 a single line reads, warns, listens, saves and opens", async ({ page }) => {
    test.setTimeout(240_000);
    await page.goto("/?p12&cdprobe");
    await page.evaluate(async () => { await (window as unknown as { __p12Midi: Midi }).__p12Midi.connect(); });
    await page.locator('[data-nav="custom-drill"]').click();
    await page.getByTestId("cd-new").click();
    await page.getByTestId("cd-kind-sequence").click();
    await page.getByTestId("cd-paste").fill(JSON.stringify(SEQUENCE_JSON));
    await expect(page.getByTestId("cd-read-ok")).toBeVisible();
    await expect(page.getByTestId("cd-read-warnings")).toContainText("lines[0] の 2 個目");
    await page.getByTestId("cd-listen").click();
    await expect(page.getByTestId("cd-save")).toBeEnabled({ timeout: 60_000 });
    await page.getByTestId("cd-save").click();
    await expect(page.getByTestId("cd-stage")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("cd-stage").locator(".hl-kicker")).toContainText("単音ライン");
  });

  test("10 the single line's stage 2 walks at the player's pace", async ({ page }) => {
    test.setTimeout(240_000);
    await openDrill(page);
    await page.getByTestId("cd-card-sample-thirds").click();
    await expect(page.getByTestId("cd-stage")).toBeVisible();
    await page.getByTestId("cd-stage-2").click();
    await expect(page.getByTestId("cd-phase")).toContainText("自分のペース");
    // Stage 2 needs no timing calibration, only the keyboard.
    await page.getByTestId("cd-start").click();
    const notes = SEQUENCE_LINE_NOTES;
    // Every note in order, with one wrong note in the middle: one lap, one mistake (still a pass).
    await sendSequence(page, notes, 10);
    await expect(page.getByTestId("cd-lap-band")).toContainText("合格", { timeout: 40_000 });
    // Another lap, clean: the second pass in a row opens the next stage.
    await page.waitForTimeout(1400);
    await sendSequence(page, notes, -1);
    await expect(page.getByTestId("cd-lap-band")).toContainText("2 周続けて合格しました", { timeout: 40_000 });
  });

  for (const hand of [
    { code: "rh", label: "右手", data: "right", color: "rgb(34, 211, 238)", width: 1440 },
    { code: "lh", label: "左手", data: "left", color: "rgb(245, 158, 11)", width: 1024 },
  ] as const) {
    test(`v5 R6: the ${hand.label} sequence lane, next note and keyboard use the same outline cue`, async ({ page }) => {
      await page.setViewportSize({ width: hand.width, height: 768 });
      await openDrill(page, { passedStage: 3, streak: 0 }, {
        ...SEQUENCE_PACK, key: "Eb", hand: hand.code,
        chart: "| Ebmaj7 | Abmaj7 | Bb7 | Ebmaj7 |",
        lines: ["Eb4 G4 F4 Eb4 D4 F4 G4 Bb4", "Ab4 C5 Bb4 Eb5 D5 F5 Eb5 G5",
          "F5 D5 Eb5 C5 D5 Bb4 C5 Ab4", "Bb4 G4 Ab4 F4 Eb4 ~ ~ ."],
      });
      await page.getByTestId("cd-card-sample-thirds").click();
      const stage = page.getByTestId("cd-stage");
      await page.getByTestId("cd-stage-1").click();
      // An idle bar at 72% opacity changes the visible hue even with the right CSS token.
      const bars = stage.locator(".cd-lane[data-big] .cd-lane-bar");
      await expect(bars).toHaveCount(2);
      for (const bar of await bars.all()) {
        await expect(bar).toHaveCSS("opacity", "1");
        expect(await bar.locator(".cd-lane-hand").evaluate((el) => getComputedStyle(el, "::before").backgroundColor)).toBe(hand.color);
        expect(await bar.locator("i[data-on]").first().evaluate((el) => getComputedStyle(el, "::after").borderBottomColor)).toBe(hand.color);
      }
      await page.getByTestId("cd-stage-2").click();
      const firstCell = stage.locator(".cd-lane-cells > i[data-on]").first();
      const cellLine = await firstCell.evaluate((el) => getComputedStyle(el, "::after").borderBottomColor);
      expect(cellLine).toBe(hand.color);
      const start = page.getByTestId("cd-start");
      await expect(stage.locator(".hl-head").getByTestId("cd-start")).toBeVisible();
      await start.click();
      await expect(stage.locator(".hl-head").getByTestId("cd-stop")).toBeVisible();

      for (const [pitch, name, fill] of [[63, "Eb4", "#1a2230"], [67, "G4", "#d5dce5"]] as const) {
        const key = stage.locator(`[data-midi-note="${pitch}"]`);
        await expect(key).toHaveAttribute("data-guide-hand", hand.data);
        await expect(key.locator("rect").first()).toHaveAttribute("fill", fill);
        await expect(key.locator("[data-next-guide]")).toHaveCSS("fill", "none");
        await expect(key.locator("[data-next-guide]")).toHaveCSS("stroke", hand.color);
        await expect(key.locator("[data-answer-marker]")).toHaveCSS("fill", hand.color);
        await expect(stage.getByTestId("cd-sequence-next")).toContainText(name);
        await expect(stage.locator(".cd-lane [data-active]")).toHaveText(name);
        await expect(stage.locator(".cd-keyboard .cd-seq-hand-mark")).toHaveText(hand.label);
        await send(page, [pitch], Date.now());
      }
      await page.getByTestId("cd-stop").click();
      await page.getByTestId("cd-stage-4").click();
      await expect(stage.locator(".cd-keyboard [data-next-guide]")).toHaveCount(0);
      await expect(stage.locator(".cd-keyboard [data-answer-marker]")).toHaveCount(0);
      await expect(stage.locator(".cd-keyboard")).toContainText("見本なし");
      await expect(stage.locator(".cd-seq-name").first()).toBeVisible();
    });
  }

  test("11 the single line's stage 5 moves the key and hides the names", async ({ page }) => {
    test.setTimeout(240_000);
    await openDrill(page, { passedStage: 4, streak: 0 });
    await page.getByTestId("cd-card-sample-thirds").click();
    await expect(page.getByTestId("cd-stage-5")).toHaveAttribute("aria-checked", "true");
    await expect(page.getByTestId("cd-phase")).toContainText("C メジャー → F メジャー");
    await expect(page.locator(".cd-seq-name")).toHaveCount(0);
    await page.getByTestId("cd-start").click();
    await clearProbe(page);
    const info = await probe(page);
    for (const target of info.targets) await send(page, target.pitches, info.firstLapEpochMs + target.atMs + info.offsetMs);
    // One lap a fourth up: a passed lap (the stage needs two in a row, so the band is the practice one).
    await expect(page.getByTestId("cd-lap-band")).toContainText("合格", { timeout: 40_000 });
    await expect(page.getByTestId("cd-lap-band")).toContainText("あと 1 周続けて合格するとクリアです");
  });

  test("12 the create screen reads a chord progression and shows its chart", async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto("/?p12&cdprobe");
    await page.locator('[data-nav="custom-drill"]').click();
    await page.getByTestId("cd-new").click();
    await page.getByTestId("cd-kind-progression").click();
    await page.getByTestId("cd-paste").fill(JSON.stringify(PROGRESSION_JSON));
    await expect(page.getByTestId("cd-read-ok")).toBeVisible();
    await expect(page.locator(".cd-prog-chart")).toHaveText("| Ebmaj7 | Cm7 | Fm7 | Bb7 |");
    await expect(page.getByTestId("cd-read-ok")).toContainText("コード進行 · 4 小節");
  });

  test("13 テキスト取り込みで開く seeds the intake and the memo lands on the block", async ({ page }) => {
    test.setTimeout(180_000);
    await page.goto("/?p12&cdprobe");
    await page.locator('[data-nav="custom-drill"]').click();
    await expect(page.getByTestId("cd-count")).toHaveText("3");
    await page.getByTestId("cd-new").click();
    await page.getByTestId("cd-kind-progression").click();
    await page.getByTestId("cd-paste").fill(JSON.stringify(PROGRESSION_JSON));
    await page.getByTestId("cd-open-intake").click();
    await expect(page.locator("[data-capture-stage='text']")).toBeVisible();
    const capture = page.getByTestId("text-progression-capture");
    await expect(capture.getByTestId("text-progression-input")).toHaveValue(/Key: Eb/);
    // V420-REL 1-2 f: the intake gets the chart with the AI's `{ }` voicings as they were written.
    await expect(capture.getByTestId("text-progression-input"))
      .toHaveValue(/\| Ebmaj7\{Eb2 Bb2 G3 D4\} \| Cm7\{C2 Bb2 Eb3 G3\} \| Fm7\{F2 C3 Ab3 Eb4\} \| Bb7\{Bb2 D3 Ab3 F4\} \|/);
    await expect(capture.getByTestId("text-progression-name")).toHaveValue("テスト進行 3拍子");
    await expect(capture.getByTestId("text-progression-bpm")).toHaveValue("132");
    await expect(capture.getByTestId("text-progression-meter-value")).toHaveText("3/4");
    await capture.getByTestId("text-progression-save").click();
    // The Vault shows the saved block; its memo is the progression's own.
    await expect(page.locator('[data-nav="vault"]')).toBeVisible({ timeout: 30_000 });
    await page.getByRole("button", { name: /テスト進行 3拍子/ }).first().click();
    await expect(page.locator("[data-progression-detail-view]")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByLabel("メモ", { exact: true })).toHaveValue("Fm7 から Bb7 へ、 3 拍子のワルツ", { timeout: 20_000 });
    // The Custom Drill list does not grow.
    await page.locator('[data-nav="custom-drill"]').click();
    await expect(page.getByTestId("cd-count")).toHaveText("3");
  });

  test("14 the chosen kind decides what the reply must be", async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto("/?p12&cdprobe");
    await page.locator('[data-nav="custom-drill"]').click();
    await page.getByTestId("cd-new").click();
    await page.getByTestId("cd-paste").fill(JSON.stringify(PROGRESSION_JSON));
    await expect(page.getByTestId("cd-read-errors")).toContainText(
      "\"comping\" にしてください（選んだ種類はバッキング、返事は 「コード進行」（progression））",
    );
  });

  test("15 the progression's { } voicings are the notes the first card plays", async ({ page }) => {
    test.setTimeout(180_000);
    await installDojoPianoProbe(page);
    await page.addInitScript(() => localStorage.setItem("loop-vault:preview-sound:v1", JSON.stringify({ version: 1, sound: "piano" })));
    await page.goto("/?p12&cdprobe");
    await page.locator('[data-nav="custom-drill"]').click();
    await page.getByTestId("cd-new").click();
    await page.getByTestId("cd-kind-progression").click();
    await page.getByTestId("cd-paste").fill(JSON.stringify(PROGRESSION_JSON));
    await expect(page.getByTestId("cd-read-ok")).toContainText("押さえ方：コードごとに指定");
    await page.getByTestId("cd-open-intake").click();
    const capture = page.getByTestId("text-progression-capture");
    const cards = capture.getByTestId("text-preview-band");
    await expect(cards.first()).toBeVisible({ timeout: 30_000 });
    const before = (await pianoNotes(page)).length;
    await cards.first().click();
    // Ebmaj7{Eb2 Bb2 G3 D4}: the first card sounds the notes the AI wrote, not a voicing the app built.
    await expect.poll(async () => (await pianoNotes(page)).slice(before).sort((a, b) => a - b)).toEqual([39, 46, 55, 62]);
  });
});
