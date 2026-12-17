import { expect, test, type Page } from "@playwright/test";
import { analyzeCurrentMidi, loadMidiForPreAnalysis } from "./helpers/app";
import { createMidiFixture } from "./helpers/midiFixture";

/**
 * V431o: the Vault editor's ▶ plays the whole progression and the line moves with the sound.
 *
 * The bug the author saw: pressing ▶ in the Vault editor jumped the vertical line (V431h counted the
 * audible clock's milliseconds as seconds) and the cards stopped lighting. The measurements here are the
 * line's frame-to-frame movement, the cards that light in order, and a peak at every card's head.
 */

interface Reading {
  readonly cards: number;
  readonly seen: Array<{ id: string; t: number; x: number }>;
  readonly peaks: number[];
  readonly maxJumpBeats: number;
  readonly jumpAt: number | null;
  readonly frames: number;
  readonly pxPerBeat: number;
  readonly stoppedAt: number | null;
}

async function openEditor(page: Page): Promise<void> {
  await page.goto("/?p104=normal");
  await page.locator('[data-nav="vault"]').click();
  const row = page.locator(".lv-vault-row").filter({ hasText: "P10.4 合成曲" }).first();
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: /開いて編集/ }).click();
  await expect(page.getByTestId("correction-piano-roll")).toBeVisible();
  await expect(page.getByTestId("correction-card")).toHaveCount(8);
}

async function playAndMeasure(page: Page, durationMs: number): Promise<Reading> {
  return page.evaluate((duration) => new Promise<Reading>((resolve) => {
    const tap = window.__lvAudioTap;
    if (!tap) throw new Error("no audio tap");
    tap.start(128);
    const playhead = () => document.querySelector<HTMLElement>('[data-testid="correction-playhead"]');
    const cards = Array.from(document.querySelectorAll<HTMLElement>(".lv-cw-card"));
    const pxPerBeat = (cards[0]?.offsetWidth ?? 88) / 4;
    const button = document.querySelector<HTMLElement>('[data-testid="correction-play-song"]');
    const started = performance.now();
    const frames: Array<{ t: number; x: number; level: number }> = [];
    const seen: Array<{ id: string; t: number; x: number }> = [];
    let lastCard: string | null = null;
    let stoppedAt: number | null = null;
    button?.click();
    // A frame loop that throws must not hold the test for its whole timeout: settle from a timer too.
    window.setTimeout(() => resolve(finish()), duration + 2_000);
    const tick = () => {
      const t = performance.now() - started;
      const level = tap.sample();
      const element = playhead();
      const x = element ? Number(/translateX\((-?[\d.]+)px\)/.exec(element.style.transform)?.[1]) : Number.NaN;
      const playing = cards.find((card) => card.hasAttribute("data-playing"))?.getAttribute("data-card-id") ?? null;
      if (playing && playing !== lastCard) {
        seen.push({ id: playing, t, x });
        lastCard = playing;
      }
      frames.push({ t, x, level });
      if (stoppedAt === null && button?.getAttribute("aria-pressed") === "false" && t > 300) stoppedAt = t;
      if (t < duration) requestAnimationFrame(tick);
      else resolve(finish());
    };
    const finish = (): Reading => {
      let maxJumpBeats = 0;
      let jumpAt: number | null = null;
      for (let index = 1; index < frames.length; index += 1) {
        const previous = frames[index - 1]!;
        const current = frames[index]!;
        if (!Number.isFinite(previous.x) || !Number.isFinite(current.x)) continue;
        const jump = Math.abs(current.x - previous.x) / Math.max(1, pxPerBeat);
        if (jump > maxJumpBeats) { maxJumpBeats = jump; jumpAt = current.t; }
      }
      const peaks: number[] = [];
      for (let index = 1; index < frames.length - 1; index += 1) {
        const { level, t } = frames[index]!;
        if (level > 0.004 && level >= frames[index - 1]!.level && level >= frames[index + 1]!.level
          && (peaks.length === 0 || t - peaks[peaks.length - 1]! > 300)) peaks.push(t);
      }
      return { cards: cards.length, seen, peaks, maxJumpBeats, jumpAt, frames: frames.length, pxPerBeat, stoppedAt };
    };
    requestAnimationFrame(tick);
  }), durationMs);
}

function expectWholeSpan(reading: Reading, expectedCards: number, stops: boolean): void {
  expect(reading.cards).toBe(expectedCards);
  expect(reading.seen.map((entry) => entry.id)).toHaveLength(expectedCards);
  expect(reading.seen.every((entry) => entry.x >= 0)).toBe(true);
  expect(reading.peaks.length, "a peak at every card's head").toBeGreaterThanOrEqual(expectedCards);
  expect(reading.maxJumpBeats, "the line moves less than one beat in a frame").toBeLessThan(1);
  if (stops) expect(reading.stoppedAt, "the span stops at the end").not.toBeNull();
}

test("V431o: the Vault editor plays every card and the line never jumps", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openEditor(page);
  const reading = await playAndMeasure(page, 9_500);
  console.log(`V431O song ${JSON.stringify(reading)}`);
  expectWholeSpan(reading, 8, true);
});

test("V431o: the same playthrough at a BPM typed into the 曲 field", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openEditor(page);
  // V434-RUN C: the one 曲 field replaces the old 共通 cell; 120 is the speed the playthrough uses.
  const tempo = page.getByTestId("correction-tempo");
  await tempo.fill("120");
  await tempo.press("Enter");
  await expect(tempo).toHaveValue("120");
  const reading = await playAndMeasure(page, 17_500);
  console.log(`V431O common ${JSON.stringify(reading)}`);
  expectWholeSpan(reading, 8, true);
});

test("V431o: the editor after a Home playback still starts and plays through", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?p104=normal");
  await expect(page.getByTestId("home-today-loop")).toBeVisible({ timeout: 30_000 });
  const homePlay = page.locator('[data-testid="home-today-loop"] button[aria-label="今日のループを再生"]');
  await homePlay.click();
  await page.waitForTimeout(1_000);
  await page.locator('[data-testid="home-today-loop"] button[aria-label="一時停止"]').first().click();
  await openEditor(page);
  const reading = await playAndMeasure(page, 9_500);
  console.log(`V431O after home ${JSON.stringify(reading)}`);
  expectWholeSpan(reading, 8, true);
});

test("V431o: the capture result plays every card and the line never jumps", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await loadMidiForPreAnalysis(page, createMidiFixture({ bars: 8, voiceCount: 3 }), "v431o.mid");
  await analyzeCurrentMidi(page);
  await expect(page.getByTestId("correction-piano-roll")).toBeVisible();
  const count = await page.getByTestId("correction-card").count();
  expect(count).toBeGreaterThanOrEqual(4);
  const reading = await playAndMeasure(page, 17_500);
  console.log(`V431O capture ${JSON.stringify(reading)}`);
  expectWholeSpan(reading, count, true);
});
