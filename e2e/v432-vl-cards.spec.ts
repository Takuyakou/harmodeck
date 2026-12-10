import { mkdirSync, writeFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import type { PcmMetrics, PcmTap } from "../src/testing/pcmTapProbe";

declare global {
  interface Window {
    __lvPcmTap?: PcmTap;
  }
}

/**
 * V432-VL2 2-2: the author's scene — every card of the progression, in plain playback and pressed one at a time,
 * recorded raw before the Voicing Loop's soft shoulder and at the destination. Each card is read on its own: the
 * change into it (50 ms either side) and the whole time it sounds. The table goes to `p89-generated/v432/`.
 */

const FIXTURE = process.env.LV_V432_FIXTURE ?? "v431m-video";
/** The Voicing Loop plays at the app-wide BPM (120 unless set), not the fixture's own 100: a two-beat card is 1.0 s. */
const BPM = 120;
const CARD_SECONDS = (2 * 60) / BPM;

interface CardRow {
  readonly card: number;
  readonly startMs: number;
  readonly change: { readonly preClicks: number; readonly preMaxD2: number; readonly prePeak: number; readonly postClicks: number; readonly postMaxD2: number; readonly postPeak: number; readonly dropouts: number };
  /** V432-VL3: runs of 3+ equal samples at |value| ≥ 0.99 after the soft clip (a flat top), over the whole card. */
  readonly postFlats: number;
  /** V432-VL3 4.: where a click is left after the soft clip, the wave 2 ms either side of it, before and after. */
  /** Where a card goes over 1.0 before the soft clip: the wave 2 ms either side of its loudest sample, same channel. */
  readonly peakWave?: { readonly atMs: number; readonly channel: "L" | "R"; readonly pre: readonly number[]; readonly post: readonly number[] };
  readonly clickWave?: { readonly atMs: number; readonly maxD2: number; readonly channel: "L" | "R"; readonly pre: readonly number[]; readonly post: readonly number[] };
  readonly body: { readonly preClicks: number; readonly preMaxD2: number; readonly preMaxD2AtMs: number; readonly prePeak: number; readonly postClicks: number; readonly postMaxD2: number; readonly postPeak: number; readonly dropouts: number; readonly spike: number };
}

async function openVoicing(page: Page): Promise<void> {
  await page.addInitScript((bpm) => localStorage.setItem("loop-vault:global-bpm:v1", JSON.stringify({ version: 1, bpm })), BPM);
  await page.goto(`/?p527Status=${FIXTURE}&vl14probe=1`);
  const nav = page.locator('[data-nav="voicing-loop"]');
  if (await nav.isVisible().catch(() => false)) await nav.click();
  else {
    await page.locator('[data-nav="chord-dojo"]').click();
    await page.getByRole("tab", { name: "Voicing Loop" }).click();
  }
  await expect(page.getByTestId("voicing-loop-event").first()).toBeVisible();
}

async function chooseSound(page: Page, sound: "electric-piano" | "piano"): Promise<void> {
  const label = sound === "electric-piano" ? "エレピ" : "ピアノ";
  await page.getByRole("radio", { name: label }).click();
  await expect(page.getByRole("radio", { name: label })).toHaveAttribute("aria-checked", "true");
}

/** The first sample above 0.001 in the pre-shoulder recording, in ms. */
async function firstSoundMs(page: Page): Promise<number> {
  for (let from = 0; from < 10_000; from += 1000) {
    const samples = await page.evaluate(({ start }) => window.__lvPcmTap!.rawPre(start, start + 1000), { start: from });
    const index = samples.findIndex((value) => Math.abs(value) > 0.001);
    if (index >= 0) return from + (index / Number(await page.evaluate(() => window.__lvPcmTap!.debug().sampleRate))) * 1000;
  }
  throw new Error("no sound in the first 10 s");
}

/** V432-VL3: a flat top is the same value 3 samples or more in a row at |value| ≥ 0.99. */
function flatRuns(samples: readonly number[]): number {
  let runs = 0;
  let length = 1;
  for (let index = 1; index < samples.length; index += 1) {
    const value = samples[index]!;
    if (Math.abs(value) >= 0.99 && value === samples[index - 1]) {
      length += 1;
      if (length === 3) runs += 1;
    } else {
      length = 1;
    }
  }
  return runs;
}

async function rows(page: Page, starts: readonly number[], cardMs: number, offsetPost: number): Promise<CardRow[]> {
  const out: CardRow[] = [];
  for (const [index, startMs] of starts.entries()) {
    const change = await page.evaluate(({ from, to, shift }) => ({
      pre: window.__lvPcmTap!.readWindowPre(from, to),
      post: window.__lvPcmTap!.readWindow(from + shift, to + shift),
    }), { from: Math.max(0, startMs - 50), to: startMs + 50, shift: offsetPost });
    const body = await page.evaluate(({ from, to, shift }) => ({
      pre: window.__lvPcmTap!.readWindowPre(from, to),
      post: window.__lvPcmTap!.readWindow(from + shift, to + shift),
    }), { from: startMs + 50, to: startMs + cardMs - 50, shift: offsetPost });
    const postRaw = await page.evaluate(({ from, to }) => window.__lvPcmTap!.rawWindow(from, to),
      { from: Math.max(0, startMs - 50 + offsetPost), to: startMs + cardMs - 50 + offsetPost });
    let clickWave: CardRow["clickWave"];
    const clicked = [{ metrics: change.post, from: Math.max(0, startMs - 50) }, { metrics: body.post, from: startMs + 50 }]
      .find((part) => part.metrics.clicks.t002 > 0);
    if (clicked) {
      // The pre and post waves of the same channel, 2 ms either side of the bend.
      const atMs = clicked.from + clicked.metrics.maxSecondDiffAtMs;
      clickWave = await page.evaluate(({ at, shift, maxD2 }) => {
        const tap = window.__lvPcmTap!;
        const peak = (values: readonly number[]) => Math.max(...values.map(Math.abs));
        const channel = peak(tap.rawChannel("post", "L", at - 2 + shift, at + 2 + shift)) >= peak(tap.rawChannel("post", "R", at - 2 + shift, at + 2 + shift)) ? "L" : "R";
        return {
          atMs: at, maxD2, channel,
          pre: tap.rawChannel("pre", channel, at - 2, at + 2),
          post: tap.rawChannel("post", channel, at - 2 + shift, at + 2 + shift),
        };
      }, { at: atMs, shift: offsetPost, maxD2: clicked.metrics.maxSecondDiff });
    }
    const peakWave = await page.evaluate(({ from, to, shift }) => {
      const tap = window.__lvPcmTap!;
      let best = { value: 0, index: -1, channel: "L" as "L" | "R" };
      for (const channel of ["L", "R"] as const) {
        tap.rawChannel("pre", channel, from, to).forEach((value, index) => {
          if (Math.abs(value) > best.value) best = { value: Math.abs(value), index, channel };
        });
      }
      if (best.value <= 1) return undefined;
      const at = from + (best.index / Number(tap.debug().sampleRate)) * 1000;
      return { atMs: at, channel: best.channel,
        pre: tap.rawChannel("pre", best.channel, at - 2, at + 2),
        post: tap.rawChannel("post", best.channel, at - 2 + shift, at + 2 + shift) };
    }, { from: Math.max(0, startMs - 50), to: startMs + cardMs - 50, shift: offsetPost });
    out.push({
      card: index,
      ...(peakWave ? { peakWave } : {}),
      startMs: Math.round(startMs),
      postFlats: flatRuns(postRaw),
      ...(clickWave ? { clickWave } : {}),
      change: {
        preClicks: change.pre.clicks.t002, preMaxD2: change.pre.maxSecondDiff, prePeak: change.pre.peak,
        postClicks: change.post.clicks.t002, postMaxD2: change.post.maxSecondDiff, postPeak: change.post.peak,
        dropouts: change.pre.dropouts,
      },
      body: {
        preClicks: body.pre.clicks.t002, preMaxD2: body.pre.maxSecondDiff, preMaxD2AtMs: body.pre.maxSecondDiffAtMs,
        prePeak: body.pre.peak, postClicks: body.post.clicks.t002, postMaxD2: body.post.maxSecondDiff,
        postPeak: body.post.peak, dropouts: body.pre.dropouts,
        spike: body.pre.p999SecondDiff > 0 ? body.pre.maxSecondDiff / body.pre.p999SecondDiff : 0,
      },
    });
  }
  return out;
}

async function startTaps(page: Page): Promise<void> {
  expect(await page.evaluate(() => window.__lvPcmTap!.startPre())).toBe(true);
  expect(await page.evaluate(() => window.__lvPcmTap!.start())).toBe(true);
}

async function stopTaps(page: Page): Promise<{ pre: PcmMetrics; post: PcmMetrics; offsetPost: number }> {
  const post = await page.evaluate(() => window.__lvPcmTap!.stop());
  const pre = await page.evaluate(() => window.__lvPcmTap!.stopPre());
  // The two recordings start a few quanta apart; a card's time in the post one is shifted by that.
  const offsetPost = ((pre.quanta.firstFrame - post.quanta.firstFrame) / pre.sampleRate) * 1000;
  return { pre, post, offsetPost };
}

for (const sound of ["electric-piano", "piano"] as const) {
  test(`V432-VL2 2-2 ${FIXTURE} ${sound}: every card in plain playback and pressed`, async ({ page }) => {
    test.setTimeout(300_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await openVoicing(page);
    await chooseSound(page, sound);
    const cards = await page.getByTestId("voicing-loop-event").count();
    const labels = await page.getByTestId("voicing-loop-event").allInnerTexts();

    // Pressed, one at a time, with the transport stopped.
    await startTaps(page);
    const before = (await page.evaluate(() => ((window as unknown as { __lvAuditionTrace?: Array<Record<string, unknown>> }).__lvAuditionTrace ?? []))).length;
    for (let index = 0; index < cards; index += 1) {
      await page.getByTestId("voicing-loop-event").nth(index).click();
      await page.waitForTimeout(1500);
    }
    const pressedTaps = await stopTaps(page);
    const trace = (await page.evaluate(() => ((window as unknown as { __lvAuditionTrace?: Array<Record<string, unknown>> }).__lvAuditionTrace ?? []))).slice(before);
    const placed = trace.filter((entry) => entry.at === "place-chord" && typeof entry.atTime === "number");
    const pressedNotes = trace.filter((entry) => entry.at === "pressed").map((entry) => entry.notes);
    const pressedStarts = placed.map((entry) => ((entry.atTime as number) - pressedTaps.pre.quanta.startedAt) * 1000);
    const pressed = await rows(page, pressedStarts, 1450, pressedTaps.offsetPost);

    // Plain playback, two loops, nothing touched.
    await startTaps(page);
    const primary = page.getByTestId("voicing-loop-transport-primary");
    await primary.getByRole("button", { name: /開始|再開/ }).click();
    await page.waitForTimeout(Math.min(28_000, cards * 2 * CARD_SECONDS * 1000 + 800));
    const playedTaps = await stopTaps(page);
    await primary.getByRole("button", { name: "停止", exact: true }).click();
    const first = await firstSoundMs(page);
    const loops = Math.floor((Math.min(28_000, cards * 2 * CARD_SECONDS * 1000) ) / (CARD_SECONDS * 1000));
    const playStarts = Array.from({ length: loops }, (_, index) => first + index * CARD_SECONDS * 1000);
    const played = await rows(page, playStarts, CARD_SECONDS * 1000, playedTaps.offsetPost);

    const table = { fixture: FIXTURE, sound, labels, pressedNotes, pressed, played,
      whole: { pressedPrePeak: pressedTaps.pre.peak, playedPrePeak: playedTaps.pre.peak, playedPostPeak: playedTaps.post.peak } };
    mkdirSync("p89-generated/v432", { recursive: true });
    writeFileSync(`p89-generated/v432/v432-vl-cards-${FIXTURE}-${sound}.json`, JSON.stringify(table));
    expect(pressed.length).toBe(cards);
    // V432-VL3 (lead's reading, V431v): clicks (0.02) are counted before the soft clip and must be 0; after it, no flat
    // top and nothing above 1.0. The rounded bend the shoulder makes above 0.9 is not a cut, so it is not counted there.
    const all = [...pressed, ...played];
    expect(all.map((row) => row.change.preClicks + row.body.preClicks).reduce((a, b) => a + b, 0)).toBe(0);
    expect(all.map((row) => row.postFlats).reduce((a, b) => a + b, 0)).toBe(0);
    expect(Math.max(...all.map((row) => Math.max(row.change.postPeak, row.body.postPeak)))).toBeLessThanOrEqual(1);
  });
}
