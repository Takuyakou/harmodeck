import { openHarmonyWarmupProgress } from "./helpers/harmonyLabProgress";
import { expect, test, type Page } from "@playwright/test";
import { openDojo, type MidiControl } from "./helpers/p12";
import { emptyHarmonyLabFile } from "../src/domain/harmonyLab/types";
import { LOOP24_POSITIONS } from "../src/domain/harmonyLab/loop24";

async function map(page: Page, slow = false) {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.addInitScript(({ file, slow }) => {
    if (slow) history.replaceState(null, "", location.href + "&slowHarmonyLab");
    const at = new Date().toISOString();
    const record = { count: 3, lastPracticedAt: at };
    localStorage.setItem("loop-vault:harmony-lab-v1:data", JSON.stringify({
      ...file, circleOfFifthsKeys: { 0: record }, tenTriadKeys: { 0: record }, loop24Keys: { "0:major": record },
      lastResume: { unitId: "dominant-seventh", drillId: "major-form1", key: 7, mode: "recall", at },
    }));
  }, { file: emptyHarmonyLabFile(), slow });
  await openDojo(page);
  await page.getByTestId("home-harmony-lab").getByRole("button", { name: "和声ラボ", exact: true }).click();
  await expect(page.locator(".hl-warmup-card")).toHaveCount(3);
}

test("slow records never paint placeholder counts or change the selected key", async ({ page }) => {
  await page.addInitScript(() => {
    const frames: Record<string, string[]> = {};
    Object.assign(window, { framesHL: frames });
    setInterval(() => {
      for (const selector of [".hl-map-rail", ".tt-warmup", ".lp-warmup", ".hl-cof"]) {
        const root = document.querySelector(selector);
        if (!root) continue;
        const counts = selector === ".hl-map-rail" ? [...root.querySelectorAll(".hl-warmup-clear")].map(el => el.textContent).join("/")
          : selector === ".tt-warmup" ? root.querySelectorAll(".tt-keys [data-c]").length
          : selector === ".lp-warmup" ? root.querySelector('[data-testid="lp-today-count"]')?.textContent
          : root.querySelectorAll(".hl-today-check").length;
        const key = root.getAttribute("data-key") ?? root.getAttribute("data-key-index") ?? root.querySelector("h1")?.textContent
          ?? [...root.querySelectorAll(".hl-warmup-today b")].map(el => el.textContent).join("/");
        (frames[selector] ??= []).push(counts + "|" + key);
      }
    }, 16);
  });
  await map(page, true);
  for (const id of ["ten-triads", "loop24", "cof"]) {
    await page.getByTestId("harmony-lab-map-" + id).click({ position: { x: 12, y: 12 } });
    await page.waitForTimeout(420);
    if (id !== "cof") {
      await page.getByTestId("dojo-back").click();
      await page.waitForTimeout(420);
    }
  }
  const frames = await page.evaluate(() => (window as typeof window & { framesHL: Record<string, string[]> }).framesHL);
  for (const selector of [".hl-map-rail", ".tt-warmup", ".lp-warmup", ".hl-cof"]) {
    const values = frames[selector]!;
    expect(values.length).toBeGreaterThan(5);
    expect([...new Set(values)]).toHaveLength(1);
    expect(values[0]!.split("|")[0]).toBe(selector === ".hl-map-rail" ? Array(3).fill("クリア 3 回").join("/") : "1");
  }
});

test("resume, aligned strips and keyboard focus", async ({ page }) => {
  await map(page);
  const resume = page.getByTestId("harmony-lab-map-resume");
  expect((await resume.boundingBox())!.height).toBe(56);
  await expect(resume.getByRole("button")).toHaveText(/続ける\s*Enter/);
  for (const kind of ["cof", "tt", "lp"] as const) await openHarmonyWarmupProgress(page, kind);
  for (const width of [1280, 1920]) {
    await page.setViewportSize({ width, height: width === 1280 ? 800 : 1080 });
    for (const selector of [".hl-warmup-card .hl-cof-strip", ".hl-warmup-card .hl-legend"]) {
      const rows = await page.locator(selector).evaluateAll(items => items.map(item => item.getBoundingClientRect()));
      if (width === 1280) for (const row of rows) {
        expect(Math.abs(row.bottom - rows[0]!.bottom)).toBeLessThanOrEqual(1);
        expect(Math.abs(row.top - rows[0]!.top)).toBeLessThanOrEqual(1);
      }
    }
    await expect(page.locator(".hl-warmup-card li")).toHaveCount(36);
    for (const cell of await page.locator(".hl-warmup-card li").all()) {
      expect((await cell.boundingBox())!.height).toBe(52);
      const centers = await cell.locator("button > span").evaluateAll(items => items.map(item => {
        const range = document.createRange();
        range.selectNodeContents(item.firstChild!);
        const box = range.getBoundingClientRect();
        return { x: box.x + box.width / 2, font: getComputedStyle(item).fontSize };
      }));
      for (const center of centers) {
        expect(center.font).toBe("13px");
        expect(Math.abs(center.x - centers[0]!.x)).toBeLessThanOrEqual(1);
      }
    }
  }
  await openHarmonyWarmupProgress(page, "tt");
  await page.getByTestId("map-tt-key-0").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".tt-warmup")).toBeVisible();
  await page.getByTestId("dojo-back").click();
  await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("harmony-lab-view")).toBeVisible();
});

for (const kind of ["tt", "lp"]) test(kind + " keyboard and card entrance", async ({ page }) => {
  await map(page);
  await openHarmonyWarmupProgress(page, kind === "tt" ? "tt" : "lp");
  await page.getByTestId(kind === "tt" ? "map-tt-key-2" : "map-lp-pair-1").click();
  const cards = page.locator("." + kind + "-cards");
  const keys = page.locator("." + kind + "-keyboard [role=region] svg").last();
  for (const [width, height] of [[1920, 1080], [1280, 760], [1280, 800]] as const) {
    await page.setViewportSize({ width, height });
    await expect.poll(async () => {
      const h = (await keys.boundingBox())!.height;
      return height <= 760 ? h === 132 : h >= 150 && h <= 210;
    }).toBe(true);
  }
  await page.waitForTimeout(320);
  const before = await cards.boundingBox();
  await page.getByTestId(kind + "-key-0").click();
  await expect(cards).toHaveCSS("animation-name", "hl-cof-enter");
  await page.waitForTimeout(320);
  expect(await cards.boundingBox()).toEqual(before);
  if (kind === "lp") {
    for (const [note, finger] of [[LOOP24_POSITIONS[0]!.leftMidi, "5"], [LOOP24_POSITIONS[0]!.rightMidi, "1"]]) {
      await expect(keys.locator(`[data-midi-note="${note}"] [data-finger-label]`)).toHaveText(String(finger));
    }
  }
  const row = await cards.elementHandle();
  const notes = kind === "tt" ? [48, 60] : [LOOP24_POSITIONS[0]!.lowMidi, LOOP24_POSITIONS[0]!.highMidi];
  await page.evaluate(notes => (window as typeof window & { __p12Midi: MidiControl }).__p12Midi.emit(notes, true), notes);
  await page.waitForTimeout(100);
  expect(await cards.evaluate((el, old) => el === old && el.getAnimations().length === 0, row)).toBe(true);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByTestId(kind + "-key-2").click();
  await expect(cards).toHaveCSS("animation-name", "none");
});
