import { expect, test, type Page } from "@playwright/test";
import { openTextCapture } from "./helpers/app";

/**
 * V433 B3: on the text intake and the progression editor, the very first chord after ▶ had its line and its sound
 * apart (the chords after it were right). Measured like `v431-playhead-audit` E: the raw PCM onset against
 * - head: the frame the line first leaves where it stood (the first chord's head), and
 * - steady: the line's fit over 250..900 ms extrapolated back to its start (the chords after it).
 * Ten plays per screen: the first on a fresh page (the context cold), then nine more. The instrument's samples are
 * served 1.5 s late, as a first play on a slow disk: the first press waits for them before its first note.
 */

const SLOW_SAMPLES_MS = 1_500;

interface Run {
  readonly heardAt: number | null;
  readonly headOffset: number | null;
  readonly steadyOffset: number | null;
  readonly gap: string;
  readonly head: ReadonlyArray<{ t: number; v: number }>;
}

/** `origin`: the line's value at musical zero; "min" for a line that already stands there before the press. */
type Origin = number | "min";

async function measureRun(page: Page, button: string, selector: string, reading: "leftPx" | "transformX", origin: Origin): Promise<Run> {
  expect(await page.evaluate(() => (window as typeof window & { __lvPcmTap?: { start(): Promise<boolean> } }).__lvPcmTap!.start()), "the raw PCM tap starts").toBe(true);
  const line = await page.evaluate(({ button, selector, reading }) => {
    const tap = (window as typeof window & { __lvAudioTap?: { start(fft?: number): boolean } }).__lvAudioTap;
    tap?.start(128);
    const read = (): number | null => {
      const element = document.querySelector<HTMLElement>(selector);
      if (!element) return null;
      const value = reading === "leftPx"
        ? Number.parseFloat(element.style.left)
        : Number(/translateX\((-?[\d.]+)px\)/.exec(element.style.transform)?.[1]);
      return Number.isFinite(value) ? value : null;
    };
    const trigger = document.querySelector<HTMLElement>(button);
    if (!trigger) throw new Error(`no trigger: ${button}`);
    const clickedAt = performance.now();
    trigger.click();
    const samples: Array<{ t: number; v: number }> = [];
    return new Promise<{ clickedAt: number; samples: typeof samples }>((resolve) => {
      // The line is read after every frame callback has run (the screen's own loop may run after this one), and
      // stamped with the frame's time.
      const tick = (frameTime: number) => {
        const at = frameTime - clickedAt;
        setTimeout(() => {
          const value = read();
          if (value !== null) samples.push({ t: at, v: value });
          if (at < 3_000) { requestAnimationFrame(tick); return; }
          resolve({ clickedAt, samples });
        }, 0);
      };
      requestAnimationFrame(tick);
    });
  }, { button, selector, reading });
  const pcm = await page.evaluate(async (clicked) => {
    const scope = window as unknown as { __lvPcmTap?: { stop(): Promise<{ ms: number; quanta: { startedAt: number; firstFrame: number; startFrame: number; sampleRate: number; gap: string } }>; rawWindow(from?: number, to?: number): readonly number[] }; __lvAudioTap?: { info(): unknown } };
    const recorded = await scope.__lvPcmTap!.stop();
    const clock = scope.__lvAudioTap!.info() as { audibleTime: number; performanceNow: number };
    const { startedAt, firstFrame, startFrame, sampleRate: rate, gap } = recorded.quanta;
    // `rawWindow` hands back at most one second at a time.
    const samples: number[] = [];
    for (let from = 0; from < recorded.ms; from += 1_000) samples.push(...scope.__lvPcmTap!.rawWindow(from, Math.min(recorded.ms, from + 1_000)));
    const backSamples = Math.round(rate * 0.005);
    let recent: number[] = [];
    for (let index = 2; index < samples.length; index += 1) {
      const value = Math.abs(samples[index]! - 2 * samples[index - 1]! + samples[index - 2]!);
      recent.push(value);
      if (recent.length > backSamples) recent = recent.slice(1);
      if (value <= 0.003) continue;
      let at = recent.length - 1;
      for (let back = recent.length - 2; back >= 0 && recent[back]! > 0.0002; back -= 1) at = back;
      const ms = ((index - (recent.length - 1 - at)) / rate) * 1000;
      const recordedFrom = startedAt + (firstFrame - startFrame) / rate;
      return { heardAt: clock.performanceNow + (recordedFrom + ms / 1000 - clock.audibleTime) * 1000 - clicked, gap };
    }
    return { heardAt: null, gap };
  }, line.clickedAt);
  const base = origin === "min" ? Math.min(...line.samples.map((sample) => sample.v)) : origin;
  // The steady stretch is read after the sound has started, wherever the line was before it.
  const from = pcm.heardAt ?? line.samples[0]?.t ?? 0;
  const fit = line.samples.filter((sample) => sample.t >= from + 250 && sample.t <= from + 900);
  let t0: number | null = null;
  if (fit.length >= 3) {
    const meanT = fit.reduce((sum, sample) => sum + sample.t, 0) / fit.length;
    const meanV = fit.reduce((sum, sample) => sum + sample.v, 0) / fit.length;
    const covariance = fit.reduce((sum, sample) => sum + (sample.t - meanT) * (sample.v - meanV), 0);
    const variance = fit.reduce((sum, sample) => sum + (sample.t - meanT) ** 2, 0);
    const slope = variance > 0 ? covariance / variance : 0;
    t0 = slope !== 0 ? (base - (meanV - slope * meanT)) / slope : null;
  }
  // The head: the first ~100 ms of frames after the line leaves its start, fitted and extended back to the start
  // (one frame's step is not read as the head being late or early).
  const moving = line.samples.findIndex((sample) => Math.abs(sample.v - base) > 0.2);
  let headAt: number | null = null;
  const early = moving >= 0 ? line.samples.slice(moving, moving + 7) : [];
  if (early.length >= 3) {
    const meanT = early.reduce((sum, sample) => sum + sample.t, 0) / early.length;
    const meanV = early.reduce((sum, sample) => sum + sample.v, 0) / early.length;
    const covariance = early.reduce((sum, sample) => sum + (sample.t - meanT) * (sample.v - meanV), 0);
    const variance = early.reduce((sum, sample) => sum + (sample.t - meanT) ** 2, 0);
    const earlySlope = variance > 0 ? covariance / variance : 0;
    headAt = earlySlope > 0 ? meanT - (meanV - base) / earlySlope : early[0]!.t;
  }
  return {
    heardAt: pcm.heardAt,
    headOffset: headAt !== null && pcm.heardAt !== null ? headAt - pcm.heardAt : null,
    steadyOffset: t0 !== null && pcm.heardAt !== null ? t0 - pcm.heardAt : null,
    gap: pcm.gap,
    head: line.samples.slice(0, 12),
  };
}

async function tenRuns(page: Page, label: string, open: () => Promise<void>, play: string, stop: () => Promise<void>, selector: string, reading: "leftPx" | "transformX", origin: Origin) {
  await page.route("**/*.mp3", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, SLOW_SAMPLES_MS));
    await route.continue();
  });
  const runs: Run[] = [];
  for (let index = 0; index < 10; index += 1) {
    // The first play and every fifth one start on a fresh page, the context cold, as the author's first press.
    if (index % 5 === 0) await open();
    let run = await measureRun(page, play, selector, reading, origin);
    await stop();
    for (let retry = 0; run.gap !== "" && retry < 2; retry += 1) {
      console.log(`V433B3 INVALID ${label} ${index}: ${run.gap}`);
      // A cold play is taken again on a fresh page, so the retry is cold too.
      if (index % 5 === 0) await open();
      else await page.waitForTimeout(800);
      run = await measureRun(page, play, selector, reading, origin);
      await stop();
    }
    console.log(`V433B3 ${label} ${index} ${JSON.stringify(run)}`);
    runs.push(run);
    await page.waitForTimeout(900);
  }
  for (const [index, run] of runs.entries()) {
    expect(run.gap, `${label} ${index}: the recording has no break`).toBe("");
    expect(run.heardAt, `${label} ${index}: the first chord is heard`).not.toBeNull();
    expect(Math.abs(run.headOffset ?? Infinity), `${label} ${index}: the first chord's line meets its sound (±20 ms)`).toBeLessThanOrEqual(20);
    expect(Math.abs(run.steadyOffset ?? Infinity), `${label} ${index}: the line after the first chord meets the sound (±20 ms)`).toBeLessThanOrEqual(20);
  }
}

test("V433 B3: the text intake's first chord, line and sound together", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const play = '[data-testid="text-transport-primary"]';
  await tenRuns(page, "text", async () => {
    const capture = await openTextCapture(page);
    await capture.getByTestId("text-progression-input").fill("| Dm7 | G7 | Cmaj7 | Am7 |");
    await expect(capture.getByTestId("text-transport-primary")).toBeEnabled();
  }, play, async () => {
    await page.getByTestId("text-transport-stop").click();
  }, '[data-testid="extended-text-bar"][data-bar="1"] [data-testid="text-smooth-playhead"]', "leftPx", "min");
});

test("V433 B3: the progression editor's first chord, line and sound together", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const play = '[data-testid="correction-play-song"]';
  await tenRuns(page, "editor", async () => {
    await page.goto("/?p104=text");
    await page.locator('[data-nav="vault"]').click();
    const row = page.locator(".lv-vault-row").filter({ hasText: "P10.4 合成曲" }).first();
    await expect(row).toBeVisible();
    await row.getByRole("button", { name: /開いて編集/ }).click();
    await expect(page.getByTestId("correction-piano-roll")).toBeVisible();
  }, play, async () => {
    await page.locator(play).click();
  }, '[data-testid="correction-playhead"]', "transformX", 0);
});
