import { expect, test, type Page } from "@playwright/test";
import { analyzeCurrentMidi, chooseTextSetting, loadMidiForPreAnalysis, openApp } from "./helpers/app";
import { createMidiFixture } from "./helpers/midiFixture";

/**
 * V431b §2: the wait between ▶ and the first note, the shape of the notes, the playhead's frames and the
 * button's answer — on the capture result and the Vault editor, with the piano and the e-piano. The same
 * spec runs on the v4.2.0 tree (with the audio tap ported there for the comparison).
 */
const PLAY = '[data-testid="correction-play-song"]';

declare global {
  interface Window {
    __lvAudioTap?: {
      start(fftSize?: number): boolean;
      rms(ms: number): Promise<number>;
      sample(): number;
      info(): { currentTime: number; baseLatency: number; outputLatency: number; stampContextTime: number; nativeContext: boolean };
    };
  }
}

interface Timing {
  readonly onset: number | null;
  readonly labelAt: number | null;
  readonly frameMax: number;
  readonly frameOver: number;
  readonly peaks: number;
  readonly gapMax: number;
  readonly gapAvg: number;
}

async function measure(page: Page, selector: string): Promise<Timing> {
  return page.evaluate(async (playSelector) => {
    const tap = window.__lvAudioTap;
    if (!tap) throw new Error("no audio tap");
    tap.start();
    const button = document.querySelector<HTMLButtonElement>(playSelector);
    if (!button) throw new Error("no play button");
    const frames: number[] = [];
    let last = performance.now();
    let sampling = true;
    const raf = () => {
      const now = performance.now();
      frames.push(now - last);
      last = now;
      if (sampling) requestAnimationFrame(raf);
    };
    requestAnimationFrame(raf);
    const clickedAt = performance.now();
    button.click();
    let onset: number | null = null;
    let labelAt: number | null = null;
    const samples: Array<{ t: number; level: number }> = [];
    while (performance.now() - clickedAt < 4200) {
      const level = await tap.rms(16);
      const t = performance.now() - clickedAt;
      samples.push({ t, level });
      if (onset === null && level > 0.004) onset = t;
      if (labelAt === null && button.getAttribute("aria-pressed") === "true") labelAt = t;
    }
    sampling = false;
    const peaks: number[] = [];
    for (let index = 1; index < samples.length - 1; index += 1) {
      const { level, t } = samples[index];
      if (level > 0.004 && level >= samples[index - 1].level && level >= samples[index + 1].level
        && (peaks.length === 0 || t - peaks[peaks.length - 1] > 300)) peaks.push(t);
    }
    const gaps = peaks.slice(1).map((value, index) => value - peaks[index]);
    return {
      onset,
      labelAt,
      frameMax: Math.max(0, ...frames.slice(1)),
      frameOver: frames.slice(1).filter((gap) => gap > 16.7).length,
      peaks: peaks.length,
      gapMax: gaps.length ? Math.max(...gaps) : 0,
      gapAvg: gaps.length ? gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length : 0,
    };
  }, selector);
}

async function measureTwoPlays(page: Page, sound: "ピアノ" | "エレピ"): Promise<{ first: Timing; second: Timing }> {
  await page.getByRole("radio", { name: sound, exact: true }).click();
  const first = await measure(page, PLAY);
  await page.locator(PLAY).click();
  await page.waitForTimeout(700);
  const second = await measure(page, PLAY);
  console.log(`${sound} ${JSON.stringify({ first, second })}`);
  return { first, second };
}

test("V431b §2: the capture result's playback timing, piano and e-piano", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp(page);
  await loadMidiForPreAnalysis(page, createMidiFixture({ voiceCount: 3 }), "timing.mid");
  await analyzeCurrentMidi(page);
  const piano = await measureTwoPlays(page, "ピアノ");
  const epiano = await measureTwoPlays(page, "エレピ");
  const all = [piano.first, piano.second, epiano.first, epiano.second];
  for (const timing of all) {
    expect(timing.onset, "a note is heard").not.toBeNull();
    expect(timing.labelAt, "the button answers").not.toBeNull();
  }
  // The fix's goal: the second start is within 60 ms, the frames stay under the v4.2.0 count, the notes keep
  // their spacing. These are the numbers the fix must hold; the report carries the three tables.
  expect(piano.second.onset!, "piano second start <= 60ms").toBeLessThanOrEqual(60);
  expect(epiano.second.onset!, "e-piano second start <= 60ms").toBeLessThanOrEqual(60);
});

/**
 * V431h: the home screen's small piano roll. The line used to count from the press, while the first note is
 * booked 15 ms plus the device's delay later; the two are measured against the same audio tap.
 */
test("V431h §1: the home today-loop line starts with the sound", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp(page);
  await page.locator('[data-nav="capture"]').click();
  await page.getByTestId("capture-input-mode").getByRole("button", { name: /テキスト/ }).click();
  const capture = page.getByTestId("text-progression-capture");
  await capture.getByTestId("text-progression-input").fill("| Dm7 | G7 | Cmaj7 | Am7 |");
  await chooseTextSetting(capture, "text-progression-key", "C major");
  await capture.getByTestId("text-progression-name").fill("V431h の線");
  await capture.getByTestId("text-progression-save").click();
  await page.locator('[data-nav="home"]').click();
  await expect(page.getByTestId("home-today-loop")).toBeVisible();
  // Warm the audio context first: a cold context starts its clock only when the device's first buffer runs,
  // which would be read as the note being late. The second start is the one the author presses.
  const play = page.locator('[data-testid="home-today-loop"] button[aria-label="今日のループを再生"]');
  const stop = page.locator('[data-testid="home-today-loop"] button[aria-label="停止"]').first();
  await play.click();
  await page.waitForTimeout(900);
  await stop.click();
  await page.waitForTimeout(700);

  const measured = await page.evaluate(() => {
    const tap = window.__lvAudioTap;
    if (!tap) throw new Error("no audio tap");
    // A short window, so the tap's own ramp does not read as a late note.
    tap.start(128);
    const roll = document.querySelector<HTMLElement>('[data-testid="home-loop-roll"]');
    const firstCell = roll?.querySelector<HTMLElement>('[data-roll-chord="0"]');
    if (!roll || !firstCell) throw new Error("no home loop roll");
    const startX = firstCell.offsetLeft;
    const button = document.querySelector<HTMLButtonElement>(
      '[data-testid="home-today-loop"] button[aria-label="今日のループを再生"]',
    );
    if (!button) throw new Error("no home play button");
    const clickedAt = performance.now();
    button.click();
    // The picture and the sound are read in the same frame, so neither timestamp carries an await.
    return new Promise<{
      lineAt: number | null;
      heardAt: number | null;
      offset: number | null;
      clock: ReturnType<typeof tap.info>;
      previewStart: { audioStartTime?: number; audibleDelaySeconds?: number } | undefined;
    }>((resolve) => {
      let lineAt: number | null = null;
      let heardAt: number | null = null;
      // Our frame callback runs before the screen's (registered earlier), so a head that has moved at frame N
      // moved during frame N-1. The sound is sampled now, so its crossing is between the two frames.
      let lastAt = 0;
      const tick = () => {
        const at = performance.now() - clickedAt;
        const level = tap.sample();
        if (heardAt === null && level > 0.0005) heardAt = (lastAt + at) / 2;
        if (lineAt === null) {
          const head = document.querySelector<HTMLElement>('[data-testid="home-loop-roll-head"]');
          if (head && !head.hidden) {
            const x = Number(/translateX\((-?[\d.]+)px\)/.exec(head.style.transform)?.[1]);
            if (Number.isFinite(x) && x > startX + 0.2) lineAt = lastAt;
          }
        }
        if (at < 2_500 && (lineAt === null || heardAt === null)) { lastAt = at; requestAnimationFrame(tick); return; }
        resolve({
          lineAt,
          heardAt,
          offset: lineAt !== null && heardAt !== null ? lineAt - heardAt : null,
          clock: tap.info(),
          previewStart: (window as typeof window & {
            __lvPreviewStartInfo?: { audioStartTime?: number; audibleDelaySeconds?: number };
          }).__lvPreviewStartInfo,
        });
      };
      requestAnimationFrame(tick);
    });
  });
  console.log(`HOME LINE ${JSON.stringify(measured)}`);
  await page.locator('[data-testid="home-today-loop"] button[aria-label="停止"]').first().click();
  expect(measured.heardAt, "a note is heard").not.toBeNull();
  expect(measured.lineAt, "the line moves").not.toBeNull();
  // The same ±15 ms target as the progression editor; the measurement ticks at 16 ms, so one tick is allowed.
  expect(Math.abs(measured.offset!), "the line starts with the sound (±16ms)").toBeLessThanOrEqual(16);
});
