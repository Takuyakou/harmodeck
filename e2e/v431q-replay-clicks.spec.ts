import { expect, test, type Page } from "@playwright/test";
import type { PcmMetrics, PcmTap } from "../src/testing/pcmTapProbe";

declare global {
  interface Window {
    __lvPcmTap?: PcmTap;
  }
}

/**
 * V431q A: the electric piano must not click when ▶ is pressed again quickly.
 *
 * The tap records the real destination (lossless PCM WebM) and counts second-difference spikes and zero runs.
 * The threshold is fixed by the piano: its worst second difference in these operations is 0.0084, so 0.02 is
 * the first whole number above it. The measured cause was the fast-start booking of the e-piano's first note
 * (15ms ahead): its left channel stepped 0.099; at `Tone.now()` it is 0.006, as in v4.3.0.
 */

const INTERVALS = [100, 250, 500, 1_000] as const;
/** V431-B: the first 1,024 samples of a home take must stay under the analysis's own "no sound" level. */
const SILENT_HEAD = 0.001;
const TRIALS = 10;

interface Trial {
  readonly sound: string;
  readonly operation: string;
  readonly interval: number;
  readonly trial: number;
  readonly clicks: number;
  readonly maxD: number;
  readonly maxAt: number;
  readonly around: readonly number[];
  readonly channel: string;
  readonly dropouts: number;
  readonly peak: number;
  readonly samples: number;
  /** V431t: the raw-PCM tap's own check — a recording with a gap in its quanta is a failed measurement. */
  readonly quanta: string;
  readonly error: string;
}

async function openEditor(page: Page): Promise<void> {
  await page.goto("/?p104=normal");
  await page.locator('[data-nav="vault"]').click();
  const row = page.locator(".lv-vault-row").filter({ hasText: "P10.4 合成曲" }).first();
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: /開いて編集/ }).click();
  await expect(page.getByTestId("correction-piano-roll")).toBeVisible();
  await expect(page.getByTestId("correction-card")).toHaveCount(8);
  const metronome = page.getByTestId("global-metronome");
  if (await metronome.getAttribute("aria-pressed") === "true") await metronome.click();
}

async function chooseSound(page: Page, sound: "electric-piano" | "piano"): Promise<void> {
  const label = sound === "electric-piano" ? "エレピ" : "ピアノ";
  await page.getByRole("radio", { name: label }).click();
  await expect(page.getByRole("radio", { name: label })).toHaveAttribute("aria-checked", "true");
}

async function measure(page: Page, action: () => Promise<void>): Promise<PcmMetrics> {
  const started = await page.evaluate(() => window.__lvPcmTap!.start());
  expect(started, "the PCM tap started").toBe(true);
  await action();
  await page.waitForTimeout(500);
  return page.evaluate(() => window.__lvPcmTap!.stop());
}

async function stopBeforeRestart(page: Page, interval: number): Promise<void> {
  const play = page.getByTestId("correction-play-song");
  await play.click();
  await page.waitForTimeout(300);
  await play.click();
  await page.waitForTimeout(interval);
}

let trials: Array<{ trial: Trial; dropouts: boolean }> = [];
/** V432-R H: recordings taken again because their quanta did not follow each other (per test). */
let invalid = 0;

/**
 * V432-R H (V431z3 §1): a recording whose numbered quanta have a break (a missing quantum, an overlap, a swap) is
 * not measured: it is neither "no clicks" nor a failure. The whole trial is taken again; three breaks in a row mean
 * the tap itself needs fixing.
 */
async function validTake(label: string, take: () => Promise<PcmMetrics>): Promise<PcmMetrics> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const metrics = await take();
    if (metrics.quanta.gap === "") return metrics;
    invalid += 1;
    console.log(`V432H INVALID ${label}: ${metrics.quanta.gap}`);
  }
  throw new Error(`${label}: three recordings in a row had a break in their quanta; the tap itself needs fixing`);
}

/**
 * Records one measurement and prints it. Every scene is measured before any of them is judged (V431t), so a failing
 * run still carries the whole table it was asked for.
 */
function check(trial: Trial, checkDropouts = true): void {
  trials.push({ trial, dropouts: checkDropouts });
  console.log(`V431Q ${JSON.stringify(trial)}`);
}

function judgeAll(): void {
  for (const { trial, dropouts } of trials) {
    expect(trial.error, `${trial.sound} ${trial.operation} ${trial.interval}ms #${trial.trial}: the recording`).toBe("");
    expect(trial.quanta, `${trial.sound} ${trial.operation} ${trial.interval}ms #${trial.trial}: the render quanta`).toBe("");
    expect(trial.clicks, `${trial.sound} ${trial.operation} ${trial.interval}ms #${trial.trial}: clicks (max ${trial.maxD.toFixed(4)} at ${trial.maxAt.toFixed(1)}ms on ${trial.channel}; around ${JSON.stringify(trial.around)})`).toBe(0);
    expect(trial.maxD, `${trial.sound} ${trial.operation} ${trial.interval}ms #${trial.trial}: second difference (${trial.channel})`).toBeLessThan(0.02);
    if (dropouts) expect(trial.dropouts, `${trial.sound} ${trial.operation} ${trial.interval}ms #${trial.trial}: dropouts`).toBe(0);
    expect(trial.samples, `${trial.sound} ${trial.operation} ${trial.interval}ms #${trial.trial}: recorded`).toBeGreaterThan(5_000);
    expect(trial.peak, `${trial.sound} ${trial.operation} ${trial.interval}ms #${trial.trial}: heard`).toBeGreaterThan(0.01);
  }
}

function asTrial(sound: string, operation: string, interval: number, trial: number, metrics: PcmMetrics): Trial {
  return {
    sound,
    operation,
    interval,
    trial,
    clicks: metrics.clicks.t002,
    maxD: metrics.maxSecondDiff,
    maxAt: metrics.maxSecondDiffAtMs,
    around: metrics.aroundMax.map((value) => Number(value.toFixed(4))),
    channel: metrics.maxChannel,
    dropouts: metrics.dropouts,
    peak: metrics.peak,
    samples: metrics.samples,
    // The tap's own render count: every quantum the worklet rendered has to have arrived. (`quanta.delta` compares
    // against the audio clock, which this bench's null device steps now and then; it is printed, not judged.)
    quanta: Math.abs(metrics.quanta.received - metrics.quanta.rendered) <= 1
      ? ""
      : `${metrics.quanta.received} arrived, ${metrics.quanta.rendered} rendered`,
    error: metrics.error ?? "",
  };
}

test("V431q A: ▶/■/▶ clicks nothing, editor", async ({ page }) => {
  test.setTimeout(600_000);
  trials = [];
  invalid = 0;
  await page.setViewportSize({ width: 1440, height: 900 });
  await openEditor(page);
  for (const sound of ["electric-piano", "piano"] as const) {
    await chooseSound(page, sound);
    for (const interval of INTERVALS) {
      for (let trial = 0; trial < TRIALS; trial += 1) {
        const metrics = await validTake(`${sound} stop-play ${interval}ms #${trial}`, async () => {
          await stopBeforeRestart(page, interval);
          const taken = await measure(page, () => page.getByTestId("correction-play-song").click());
          await page.getByTestId("correction-play-song").click();
          return taken;
        });
        check(asTrial(sound, "stop-play", interval, trial, metrics));
      }
    }
  }
  console.log(`V431Q A editor done ${trials.length} (invalid recordings taken again: ${invalid})`);
  judgeAll();
});

test("V431q A: a restart from another card clicks nothing, editor", async ({ page }) => {
  test.setTimeout(600_000);
  trials = [];
  invalid = 0;
  await page.setViewportSize({ width: 1440, height: 900 });
  await openEditor(page);
  for (const sound of ["electric-piano", "piano"] as const) {
    await chooseSound(page, sound);
    for (const interval of INTERVALS) {
      for (let trial = 0; trial < TRIALS; trial += 1) {
        const play = page.getByTestId("correction-play-song");
        const metrics = await validTake(`${sound} restart ${interval}ms #${trial}`, async () => {
          await play.click();
          await page.waitForTimeout(interval);
          const taken = await measure(page, async () => {
            await page.locator(".lv-cw-card[data-card-id='p104-3']").click();
            await play.click();
          });
          await play.click();
          return taken;
        });
        check(asTrial(sound, "restart", interval, trial, metrics), false);
      }
    }
  }
  console.log(`V431Q A restart done ${trials.length} (invalid recordings taken again: ${invalid})`);
  judgeAll();
});

test("V431q A: ▶/■/▶ clicks nothing, home today loop", async ({ page }) => {
  test.setTimeout(600_000);
  trials = [];
  invalid = 0;
  await page.setViewportSize({ width: 1440, height: 900 });
  const runSound = async (sound: "electric-piano" | "piano"): Promise<void> => {
    // Seed the saved sound so the Home screen never switches it while the loop is measured; the switch can
    // remount the today-loop transport and was the source of the "play button not found" flakiness.
    await page.addInitScript((value) => {
      localStorage.setItem("loop-vault:preview-sound:v1", JSON.stringify({ version: 1, sound: value }));
    }, sound);
    await page.goto("/?p104=normal");
    await expect(page.getByTestId("home-today-loop")).toBeVisible({ timeout: 30_000 });
    const metronome = page.getByTestId("global-metronome");
    if (await metronome.getAttribute("aria-pressed") === "true") await metronome.click();
    const play = page.locator('[data-testid="home-today-loop"] button.lv-home-loop-record[aria-pressed="false"]');
    const stop = page.locator('[data-testid="home-today-loop"] button[aria-label="一時停止"]').first();
    for (const interval of INTERVALS) {
      for (let trial = 0; trial < TRIALS; trial += 1) {
        // V431-B: record from the silence before the first ▶, through ■ and the next ▶, in one take. A recording
        // that began part-way through the stopped sound's tail turned its own first frames into a step. A take whose
        // first samples are not silent is not a valid recording: it is taken again, not counted (at most 3 times).
        let metrics: PcmMetrics | undefined;
        for (let attempt = 0; attempt < 3 && !metrics; attempt += 1) {
          await page.waitForTimeout(1_000);
          const taken = await measure(page, async () => {
            await play.click();
            await expect(stop).toBeVisible({ timeout: 5_000 });
            await stop.press("Escape");
            await page.waitForTimeout(interval);
            await play.click();
          });
          await expect(stop).toBeVisible({ timeout: 5_000 });
          await stop.press("Escape");
          const head = await page.evaluate(() => window.__lvPcmTap!.raw().slice(0, 1_024).reduce((max, value) => Math.max(max, Math.abs(value)), 0));
          if (taken.quanta.gap !== "") {
            invalid += 1;
            console.log(`V432H INVALID ${sound} home-stop-play ${interval}ms #${trial}: ${taken.quanta.gap}`);
          } else if (head <= SILENT_HEAD) metrics = taken;
          else console.log(`V431B INVALID ${sound} ${interval}ms #${trial}: the recording began at ${head.toFixed(4)}, not in silence`);
        }
        expect(metrics, `${sound} ${interval}ms #${trial}: a recording that begins in silence and whose quanta follow each other`).toBeDefined();
        check(asTrial(sound, "home-stop-play", interval, trial, metrics!));
      }
    }
  };
  await runSound("electric-piano");
  await runSound("piano");
  console.log(`V431Q A home done ${trials.length} (invalid recordings taken again: ${invalid})`);
  judgeAll();
});
