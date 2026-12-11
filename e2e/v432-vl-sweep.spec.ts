import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import type { PcmMetrics, PcmTap } from "../src/testing/pcmTapProbe";

declare global {
  interface Window {
    __lvPcmTap?: PcmTap;
  }
}

/**
 * V432-VL 2.: the Voicing Loop played with ▶ and not touched, four times round, in both sounds, at 80, 120 and 160
 * BPM, on a progression with many common tones (the author's `v431m-video`) and one with none (the default fixture's
 * Cmaj7 → Dm7). It is recorded before the soft clip and at the destination. At every card change (50 ms either side):
 * the largest value before the soft clip (either channel), the largest pre − post difference on the same channel, the clicks (second
 * difference over 0.02) before and after, flat tops (the same value 3 samples or more in a row at |value| ≥ 0.99) after, and the `__lvFadeTrace` bookings in that window.
 *
 * LV_V432_LABEL=v430 runs the same scenes on v4.3.0 (no soft clip, so only the destination is recorded); its table is
 * kept in `e2e/baselines/v432-vl-v430.json` and printed beside this one. The checks (the lead's reading of V431v):
 * no click before the soft clip, no flat top and nothing over 1.0 after it, and up to 0.9 the soft clip passes the
 * wave through (difference ≤ 0.001).
 *
 * V433 B1: each card is now read over its whole length (from 50 ms before its head to 50 ms before the next), and
 * the recording after the soft clip is held to the same line as before it: no click (second difference over 0.02),
 * no flat top and nothing over 0.95. The Voicing Loop lowers a card whose chord would pass 0.9, so the shoulder that
 * used to round a chord over 1.0 (and was left out of the count) has nothing to round.
 */

const LABEL = process.env.LV_V432_LABEL ?? "current";
const SOUND_KEY = "loop-vault:preview-sound:v1";
const BPM_KEY = "loop-vault:global-bpm:v1";
const LOOPS = 4;
const SCENES = [
  { name: "many-common", query: "/?p527Status=v431m-video&vl14probe=1" },
  { name: "few-common", query: "/?vl14probe=1" },
] as const;
const BASELINE = "e2e/baselines/v432-vl-v430.json";

interface ChangeRow {
  readonly loop: number;
  readonly card: number;
  readonly atMs: number;
  readonly prePeak: number;
  readonly maxDiff: number;
  readonly preClicks: number;
  readonly postClicks: number;
  readonly postPeak: number;
  readonly postFlats: number;
  readonly fades: number;
}

async function openVoicing(page: Page, query: string): Promise<void> {
  await page.goto(query);
  const nav = page.locator('[data-nav="voicing-loop"]');
  if (await nav.isVisible().catch(() => false)) await nav.click();
  else {
    await page.locator('[data-nav="chord-dojo"]').click();
    await page.getByRole("tab", { name: "Voicing Loop" }).click();
  }
  await expect(page.getByTestId("voicing-loop-event").first()).toBeVisible();
  const metronome = page.getByTestId("global-metronome");
  if (await metronome.count() > 0 && await metronome.first().getAttribute("aria-pressed") === "true") await metronome.first().click();
  const reference = page.getByRole("button", { name: "お手本の音" });
  if (await reference.getAttribute("aria-pressed") !== "true") await reference.click();
  await page.locator("#voicing-loop-count-in").selectOption("0");
}

for (const sound of ["electric-piano", "piano"] as const) {
  for (const scene of SCENES) {
    for (const bpm of [80, 120, 160]) {
      test(`V432-VL 2. ${sound} ${scene.name} ${bpm} BPM: plain playback, four times round`, async ({ page }) => {
        test.setTimeout(240_000);
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.addInitScript(({ soundKey, soundValue, bpmKey, bpmValue }) => {
          localStorage.setItem(soundKey, JSON.stringify({ version: 1, sound: soundValue }));
          localStorage.setItem(bpmKey, JSON.stringify({ version: 1, bpm: bpmValue }));
        }, { soundKey: SOUND_KEY, soundValue: sound, bpmKey: BPM_KEY, bpmValue: bpm });
        await openVoicing(page, scene.query);
        const labels = await page.getByTestId("voicing-loop-event").allInnerTexts();
        const beats = labels.map((label) => Number(/(\d+)拍/.exec(label)?.[1] ?? "4"));
        const beatMs = 60_000 / bpm;
        const loopMs = beats.reduce((sum, value) => sum + value, 0) * beatMs;

        // Wake the context and the taps' worklets on a short play first, as the V431-C run-throughs do.
        const primary = page.getByTestId("voicing-loop-transport-primary");
        const startButton = primary.getByRole("button", { name: /開始|再開/ });
        const stopButton = primary.getByRole("button", { name: "停止", exact: true });
        await startButton.click(); await page.waitForTimeout(600); await stopButton.click(); await page.waitForTimeout(800);

        await page.evaluate(() => { (window as unknown as { __lvFadeTrace?: unknown[] }).__lvFadeTrace = []; });
        const hasPre = await page.evaluate(() => window.__lvPcmTap!.startPre());
        expect(await page.evaluate(() => window.__lvPcmTap!.start())).toBe(true);
        await startButton.click();
        await page.waitForTimeout(LOOPS * loopMs + 700);
        const post: PcmMetrics = await page.evaluate(() => window.__lvPcmTap!.stop());
        const pre: PcmMetrics | undefined = hasPre ? await page.evaluate(() => window.__lvPcmTap!.stopPre()) : undefined;
        await stopButton.click();
        const offsetPost = pre ? ((pre.quanta.firstFrame - post.quanta.firstFrame) / pre.sampleRate) * 1000 : 0;
        const startedAt = (pre ?? post).quanta.startedAt;

        const table = await page.evaluate(({ hasPre, offsetPost, startedAt, beats, beatMs, loops }) => {
          const tap = window.__lvPcmTap!;
          const preRaw = (channel: "L" | "R", from: number, to: number) => tap.rawChannel(hasPre ? "pre" : "post", channel, from, to);
          // The first sample over 0.001 is the first card's head.
          let first = -1;
          for (let from = 0; first < 0 && from < 5_000; from += 500) {
            const left = preRaw("L", from, from + 500);
            const right = preRaw("R", from, from + 500);
            const index = left.findIndex((value, i) => Math.abs(value) > 0.001 || Math.abs(right[i] ?? 0) > 0.001);
            if (index >= 0) first = from + (index / Number(tap.debug().sampleRate)) * 1000;
          }
          const fades = ((window as unknown as { __lvFadeTrace?: Array<{ at: number }> }).__lvFadeTrace ?? [])
            .map((entry) => (entry.at - startedAt) * 1000);
          const rows = [];
          let at = first;
          for (let loop = 0; loop < loops; loop += 1) {
            for (let card = 0; card < beats.length; card += 1) {
              const from = Math.max(0, at - 50);
              const to = at + beats[card]! * beatMs - 50;
              const preWindow = hasPre ? tap.readWindowPre(from, to) : tap.readWindow(from, to);
              const postWindow = tap.readWindow(from + offsetPost, to + offsetPost);
              let maxDiff = 0;
              let postFlats = 0;
              let postPeak = 0;
              let prePeak = 0;
              for (const channel of ["L", "R"] as const) {
                const before = preRaw(channel, from, to);
                const after = tap.rawChannel("post", channel, from + offsetPost, to + offsetPost);
                for (let index = 0; index < Math.min(before.length, after.length); index += 1) {
                  maxDiff = Math.max(maxDiff, Math.abs(before[index]! - after[index]!));
                  postPeak = Math.max(postPeak, Math.abs(after[index]!));
                }
                for (const value of before) prePeak = Math.max(prePeak, Math.abs(value));
                let length = 1;
                for (let index = 1; index < after.length; index += 1) {
                  if (Math.abs(after[index]!) >= 0.99 && after[index] === after[index - 1]) { length += 1; if (length === 3) postFlats += 1; }
                  else length = 1;
                }
              }
              rows.push({
                loop, card, atMs: Math.round(at), prePeak, maxDiff,
                preClicks: preWindow.clicks.t002, postClicks: postWindow.clicks.t002, postPeak, postFlats,
                fades: fades.filter((time) => time >= from && time <= to).length,
              });
              at += beats[card]! * beatMs;
            }
          }
          return { first, rows };
        }, { hasPre, offsetPost, startedAt, beats, beatMs, loops: LOOPS });

        const rows: ChangeRow[] = table.rows;
        const key = `${sound}/${scene.name}/${bpm}`;
        const result = { label: LABEL, key, labels, hasPre, first: table.first, wholePrePeak: (pre ?? post).peak, wholePostPeak: post.peak, rows };
        mkdirSync("p89-generated/v432/sweep", { recursive: true });
        writeFileSync(`p89-generated/v432/sweep/${LABEL}-${sound}-${scene.name}-${bpm}.json`, JSON.stringify(result));
        const baseline = existsSync(BASELINE) ? (JSON.parse(readFileSync(BASELINE, "utf8")) as { scenes: Record<string, { rows: ChangeRow[] }> }).scenes[key] : undefined;
        const sum = (list: readonly ChangeRow[], pick: (row: ChangeRow) => number) => list.reduce((total, row) => total + pick(row), 0);
        console.log(`V432 SWEEP ${JSON.stringify({
          label: LABEL, key, changes: rows.length,
          prePeak: Math.max(...rows.map((row) => row.prePeak)), maxDiff: Math.max(...rows.map((row) => row.maxDiff)),
          preClicks: sum(rows, (row) => row.preClicks), postClicks: sum(rows, (row) => row.postClicks),
          postFlats: sum(rows, (row) => row.postFlats), postPeak: Math.max(...rows.map((row) => row.postPeak)),
          fades: sum(rows, (row) => row.fades),
          ...(baseline ? { v430: { postPeak: Math.max(...baseline.rows.map((row) => row.postPeak)), postClicks: sum(baseline.rows, (row) => row.postClicks), postFlats: sum(baseline.rows, (row) => row.postFlats) } } : {}),
        })}`);

        expect(table.first, "the first card was heard").toBeGreaterThanOrEqual(0);
        expect(rows.length).toBe(LOOPS * beats.length);
        if (LABEL !== "current") return;
        expect(hasPre).toBe(true);
        expect(sum(rows, (row) => row.preClicks), "clicks before the soft clip").toBe(0);
        expect(sum(rows, (row) => row.postClicks), "clicks after the soft clip").toBe(0);
        expect(sum(rows, (row) => row.postFlats), "flat tops after the soft clip").toBe(0);
        expect(Math.max(...rows.map((row) => row.postPeak)), "the output stays at or under 0.95").toBeLessThanOrEqual(0.95);
        for (const row of rows.filter((entry) => entry.prePeak <= 0.9)) {
          expect(row.maxDiff, `loop ${row.loop} card ${row.card}: up to 0.9 the soft clip passes the wave through`).toBeLessThanOrEqual(0.001);
        }
      });
    }
  }
}
