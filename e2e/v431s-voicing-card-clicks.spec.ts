import { expect, test, type Page } from "@playwright/test";
import { AUDITION_FADE_SECONDS } from "../src/audio/outputFade";
import { DROPOUT_SOUNDING_RMS } from "../src/testing/pcmAnalysis";
import type { PcmMetrics, PcmTap } from "../src/testing/pcmTapProbe";

declare global {
  interface Window {
    __lvPcmTap?: PcmTap;
    __lvAuditionTrace?: TraceEntry[];
  }
}

/**
 * V431s C: rapid card presses in the Voicing Loop, with the electric piano and the piano.
 * The tap is the same lossless PCM recorder as V431q A; a peak above 1.0 is clipping.
 *
 * V431y §2: a sound switch and the burst after it are read as two different things.
 *  - the switch: how the previous sound stops (no cut before the soft shoulder, and silence after it);
 *  - the burst: from the new sound's first chord, at the time `__lvAuditionTrace` says it was placed, to the
 *    end of the recording. The time of the silence in between is not counted as a dropout: the app stops what is
 *    sounding when the sound is switched, and that silence is the right motion.
 */

const INTERVALS = [50, 100, 200] as const;
const PRESSES = 20;
/** V431y: the presses on the old sound before the switch, and the burst on the new one after it. */
const SWITCH_PRESSES = 6;
/** V431y: how long the old chord sounds alone before the new one, and how long the recording runs on after it. */
const FFT_HOLD_MS = 1200;
const FFT_AFTER_MS = 1300;
/** V431y: the band is read after 30 ms from the new chord's head (V431u §4). A 1 s window keeps a note a
 * semitone or two away from leaking into the band. */
const FFT_AFTER_HEAD_MS = 30;
const FFT_WINDOW_MS = 1000;

/** Every time the audition took a turn, written by the fixture build (`ProgressionVoicingTransport`). */
interface TraceEntry {
  readonly at: string;
  readonly atTime?: number;
  readonly clock?: number;
  readonly sound?: "electric-piano" | "piano";
  readonly generation?: number;
  readonly spare?: boolean;
  readonly notes?: readonly number[];
}

async function openVoicing(page: Page): Promise<void> {
  await page.goto("/?p527Status=v431m-video&vl14probe=1");
  // The Voicing Loop has its own side-bar entry; the Chord Dojo tab is the way in when it does not (p23-20).
  const nav = page.locator('[data-nav="voicing-loop"]');
  if (await nav.isVisible().catch(() => false)) await nav.click();
  else {
    await page.locator('[data-nav="chord-dojo"]').click();
    await page.getByRole("tab", { name: "Voicing Loop" }).click();
  }
  await expect(page.getByTestId("voicing-loop-event")).toHaveCount(12);
}

async function chooseSound(page: Page, sound: "electric-piano" | "piano"): Promise<void> {
  const label = sound === "electric-piano" ? "エレピ" : "ピアノ";
  await page.getByRole("radio", { name: label }).click();
  await expect(page.getByRole("radio", { name: label })).toHaveAttribute("aria-checked", "true");
}

async function pressCards(page: Page, interval: number, presses = PRESSES): Promise<void> {
  const cards = page.getByTestId("voicing-loop-event");
  for (let index = 0; index < presses; index += 1) {
    await cards.nth(index % 12).click();
    await page.waitForTimeout(interval);
  }
}

async function readTrace(page: Page): Promise<TraceEntry[]> {
  return page.evaluate(() => window.__lvAuditionTrace ?? []);
}

function need<T>(value: T | undefined, message: string): T {
  if (value === undefined) throw new Error(message);
  return value;
}

/**
 * V431y §2: the audio time of the recording's first sample, on the clock `__lvAuditionTrace` writes.
 *
 * The trace's times are `rawContext.currentTime` as the app reads it. The worklet's frame count and that reading can
 * differ by a few render blocks (measured: 0 or 512 frames), so the start of the recording is taken from the same
 * clock as the trace instead of from the frame. That reading is exact when the two agree (the usual case) and it is
 * the trace's own clock when they do not, which is what the range has to follow.
 */
function originOf(metrics: PcmMetrics): number {
  if (!(metrics.quanta.startedAt > 0)) {
    throw new Error("the PCM tap did not report when its first sample was recorded");
  }
  return metrics.quanta.startedAt;
}

function midiFrequency(note: number): number {
  return 440 * 2 ** ((note - 69) / 12);
}

/** The amplitude of one frequency in a window, as dBFS: a Hann-windowed single-bin DFT. */
function bandLevel(samples: readonly number[], frequency: number, sampleRate: number): number {
  if (samples.length < 16) return Number.NEGATIVE_INFINITY;
  const count = samples.length;
  let weightSum = 0;
  let real = 0;
  let imaginary = 0;
  for (let index = 0; index < count; index += 1) {
    const weight = 0.5 - 0.5 * Math.cos((2 * Math.PI * index) / (count - 1));
    const phase = (2 * Math.PI * frequency * index) / sampleRate;
    weightSum += weight;
    real += weight * samples[index]! * Math.cos(phase);
    imaginary += weight * samples[index]! * Math.sin(phase);
  }
  const amplitude = (2 * Math.sqrt(real * real + imaginary * imaginary)) / weightSum;
  return 20 * Math.log10(Math.max(amplitude, 1e-12));
}

/**
 * V431u §4: the note of the previous chord that the new chord does not have, and that is farthest (in relative
 * frequency) from every note of the new chord and its first eight harmonics — so the band carries the old chord
 * only, and not a harmonic of the new one.
 */
function previousOnlyNote(previous: readonly number[], next: readonly number[]): { note: number; distance: number } | undefined {
  let best: { note: number; distance: number } | undefined;
  for (const note of previous) {
    if (next.includes(note)) continue;
    const frequency = midiFrequency(note);
    let distance = Number.POSITIVE_INFINITY;
    for (const other of next) {
      for (let harmonic = 1; harmonic <= 8; harmonic += 1) {
        distance = Math.min(distance, Math.abs(frequency - midiFrequency(other) * harmonic) / frequency);
      }
    }
    if (!best || distance > best.distance) best = { note, distance };
  }
  return best;
}

interface Measured extends PcmMetrics {
  /**
   * V431y §2: the same counting from the new sound's first chord (the time `__lvAuditionTrace` gives) to the end of
   * the recording. The sound the screen had before this one is still going out when the recording starts — the
   * switch stops it, and that silence is the right motion, not a gap in the burst.
   */
  readonly burst: PcmMetrics;
  /** The loudest value after the Voicing Loop's soft shoulder (the destination tap), for the burst. */
  readonly postPeak: number;
  readonly burstStartMs: number;
  /** V432-R H: a break in either tap's numbered quanta ("" when both follow on); such a recording is taken again. */
  readonly gap: string;
}

async function measure(page: Page, interval: number, playing: boolean, sound: "electric-piano" | "piano"): Promise<Measured> {
  if (playing) {
    const primary = page.getByTestId("voicing-loop-transport-primary");
    if (!(await primary.textContent())?.includes("一時停止")) {
      await primary.getByRole("button", { name: /開始|再開/ }).click();
      await expect(primary).toContainText("一時停止");
    }
    // V431y §2: the recording starts once the accompaniment is going. During playback a card press seeks the
    // transport instead of auditioning (so the trace has no chord for it), and what lies before this point — the
    // switch's stop, then the play — is not part of the burst.
    await page.waitForTimeout(250);
  }
  // V431v §1: clicks and dropouts are read before the soft shoulder, the loudest value after it.
  expect(await page.evaluate(() => window.__lvPcmTap!.startPre()), "the pre-shoulder tap started").toBe(true);
  expect(await page.evaluate(() => window.__lvPcmTap!.start()), "the destination tap started").toBe(true);
  const traceBefore = (await readTrace(page)).length;
  await pressCards(page, interval);
  await page.waitForTimeout(350);
  const destination = await page.evaluate(() => window.__lvPcmTap!.stop());
  const metrics = await page.evaluate(() => window.__lvPcmTap!.stopPre());
  if (playing) {
    const primary = page.getByTestId("voicing-loop-transport-primary");
    await primary.getByRole("button", { name: "停止", exact: true }).click();
    await expect(primary).toContainText("開始");
    await page.waitForTimeout(200);
    // Nothing auditions while the transport runs, so the whole recording is the burst.
    return { ...metrics, burst: metrics, postPeak: destination.peak, burstStartMs: 0, gap: metrics.quanta.gap || destination.quanta.gap };
  }
  const chords = (await readTrace(page)).slice(traceBefore)
    .filter((entry) => entry.at === "place-chord" && entry.sound === sound && typeof entry.atTime === "number");
  const chordAt = need(chords.length > 0 ? chords[0]!.atTime : undefined, `${sound} ${interval}ms: the first chord of the burst is on the trace`);
  const burstStartMs = (chordAt - originOf(metrics)) * 1000;
  const destinationStartMs = (chordAt - originOf(destination)) * 1000;
  const burst = await page.evaluate(({ from }) => window.__lvPcmTap!.readWindowPre(from), { from: burstStartMs });
  const burstOut = await page.evaluate(({ from }) => window.__lvPcmTap!.readWindow(from), { from: destinationStartMs });
  return { ...metrics, burst, postPeak: burstOut.peak, burstStartMs, gap: metrics.quanta.gap || destination.quanta.gap };
}

for (const playing of [false, true] as const) {
  test(`V431s C: card presses while ${playing ? "playing" : "stopped"}`, async ({ page }) => {
    test.setTimeout(600_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await openVoicing(page);
    // Every scene is measured and printed before any of them is judged (V431t): a failing run still carries the
    // whole table it was asked for.
    const rows: Array<{ sound: string; interval: number; metrics: Measured }> = [];
    let invalid = 0;
    for (const sound of ["electric-piano", "piano"] as const) {
      await chooseSound(page, sound);
      for (const interval of INTERVALS) {
        // V432-R H (V431z3 §1): a recording with a break in its numbered quanta is not measured; it is taken again,
        // and three in a row mean the tap itself needs fixing.
        let metrics = await measure(page, interval, playing, sound);
        for (let attempt = 1; metrics.gap !== "" && attempt < 3; attempt += 1) {
          invalid += 1;
          console.log(`V432H INVALID ${sound} ${playing ? "playing" : "stopped"} ${interval}: ${metrics.gap}`);
          metrics = await measure(page, interval, playing, sound);
        }
        expect(metrics.gap, `${sound} ${interval}ms: three recordings in a row had a break in their quanta`).toBe("");
        rows.push({ sound, interval, metrics });
        console.log(`V431S C ${sound} ${playing ? "playing" : "stopped"} ${interval} ${JSON.stringify({
          burstStartMs: Number(metrics.burstStartMs.toFixed(1)),
          recordingMs: Number(metrics.ms.toFixed(1)),
          clicks: metrics.burst.clicks.t002,
          maxD: metrics.burst.maxSecondDiff,
          at: Number(metrics.burst.maxSecondDiffAtMs.toFixed(1)),
          channel: metrics.burst.maxChannel,
          dropouts: metrics.burst.dropouts,
          dropoutRuns: metrics.burst.dropoutRuns,
          peak: metrics.burst.peak,
          postPeak: metrics.postPeak,
          wholeClicks: metrics.clicks.t002,
          wholeFirstClicks: metrics.firstClicks,
          wholeDropouts: metrics.dropouts,
          samples: metrics.burst.samples,
          quanta: { received: metrics.quanta.received, rendered: metrics.quanta.rendered, expected: metrics.quanta.expected, skipped: metrics.quanta.skipped },
          error: metrics.error ?? "",
        })}`);
      }
    }
    console.log(`V432H C ${playing ? "playing" : "stopped"} invalid recordings taken again: ${invalid}`);
    for (const { sound, interval, metrics } of rows) {
      expect(metrics.error, `${sound} ${interval}ms the recording`).toBeUndefined();
      expect(Math.abs(metrics.quanta.received - metrics.quanta.rendered), `${sound} ${interval}ms quanta`).toBeLessThanOrEqual(1);
      // V431v §2 + V431y §2: from the new sound's first chord, there is no step and no gap; after the shoulder the
      // sum does not clip.
      expect(metrics.burst.clicks.t002, `${sound} ${interval}ms clicks before the shoulder`).toBe(0);
      expect(metrics.burst.dropouts, `${sound} ${interval}ms dropouts before the shoulder`).toBe(0);
      expect(metrics.postPeak, `${sound} ${interval}ms peak after the shoulder`).toBeLessThanOrEqual(1);
      // Below the knee the shoulder is the identity: the two taps must read the same loudest value.
      if (metrics.burst.peak <= 0.9) {
        expect(Math.abs(metrics.postPeak - metrics.burst.peak), `${sound} ${interval}ms passes the shoulder unchanged`).toBeLessThanOrEqual(0.02);
      }
    }
  });
}

// V431z §1: the Web Audio behaviour the fade fix rests on, drawn by the real engine. A fade that is replaced while
// it is running must keep the value it has reached; cancelling the ramp puts the value back to where it started,
// which is the step heard as a click.
test("V431z: a fade replaced mid-ramp holds its value (OfflineAudioContext)", async ({ page }) => {
  test.setTimeout(120_000);
  const rendered = await page.evaluate(async () => {
    const render = async (hold: boolean): Promise<number[]> => {
      const context = new OfflineAudioContext(1, 44_100, 44_100);
      const source = context.createConstantSource();
      const gain = context.createGain();
      source.connect(gain);
      gain.connect(context.destination);
      source.start(0);
      // 1 -> 0 over one second; at 0.5 s the fade is replaced by one that goes back to 1 over 5 ms.
      gain.gain.setValueAtTime(1, 0);
      gain.gain.linearRampToValueAtTime(0, 1);
      if (hold) gain.gain.cancelAndHoldAtTime(0.5);
      else gain.gain.cancelScheduledValues(0.5);
      gain.gain.linearRampToValueAtTime(1, 0.505);
      const buffer = await context.startRendering();
      const data = buffer.getChannelData(0);
      return [data[22_049]!, data[22_050]!, data[22_060]!, data[22_270]!];
    };
    return { held: await render(true), cancelled: await render(false) };
  });
  console.log(`V431Z fade render ${JSON.stringify(rendered)}`);
  // 0.5 s into a 1 s fade is 0.5. Held: the value stays there and the ramp goes on to 1.
  expect(Math.abs(rendered.held[1]! - 0.5), "the held value").toBeLessThan(0.02);
  expect(Math.abs(rendered.held[1]! - rendered.held[0]!), "no step in the held fade").toBeLessThan(0.01);
  expect(rendered.held[3]!, "the ramp goes on to 1").toBeGreaterThan(0.95);
  // Cancelled: the value at that moment is where the ramp started (1), not where it had got to (0.5). An offline
  // render schedules everything before it draws, so the whole ramp goes; in a running context only its future goes,
  // and the value drops from 0.5 to 1 in one sample — the step a click is made of.
  expect(rendered.cancelled[1]!, "a cancelled fade is back where its ramp started").toBeGreaterThan(0.95);
  expect(rendered.cancelled[1]! - rendered.held[1]!, "the step a cancel makes").toBeGreaterThan(0.2);
});

for (const [from, to] of [["electric-piano", "piano"], ["piano", "electric-piano"]] as const) {
  test(`V431y: ${from} -> ${to}, the stop at the switch and the burst after it`, async ({ page }) => {
    test.setTimeout(300_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await openVoicing(page);
    await chooseSound(page, from);
    // The old sound is still sounding when the recording starts, so the way it stops is inside the recording.
    await pressCards(page, 50, SWITCH_PRESSES);
    expect(await page.evaluate(() => window.__lvPcmTap!.startPre()), "the pre-shoulder tap started").toBe(true);
    expect(await page.evaluate(() => window.__lvPcmTap!.start()), "the destination tap started").toBe(true);
    const before = (await readTrace(page)).length;
    await chooseSound(page, to);
    await pressCards(page, 50);
    await page.waitForTimeout(350);
    const destination = await page.evaluate(() => window.__lvPcmTap!.stop());
    const pre = await page.evaluate(() => window.__lvPcmTap!.stopPre());
    const trace = (await readTrace(page)).slice(before);

    const stops = trace.filter((entry) => entry.at === "stop-audition" && typeof entry.atTime === "number");
    const stopAt = need(stops.length > 0 ? stops[stops.length - 1]!.atTime : undefined,
      "the switch stopped the previous sound (the trace has no stop-audition)");
    const chords = trace.filter((entry) => entry.at === "place-chord" && entry.sound === to && typeof entry.atTime === "number");
    const chordAt = need(chords.length > 0 ? chords[0]!.atTime : undefined,
      `the new sound placed its first chord (the trace has no place-chord for ${to})`);

    const preOrigin = originOf(pre);
    const origin = originOf(destination);
    // 1. The switch: from the end of the stop's fade to the new sound's first chord, the previous sound must be gone.
    const silenceFromMs = (stopAt + AUDITION_FADE_SECONDS + 0.001 - preOrigin) * 1000;
    const burstFromMs = (chordAt - preOrigin) * 1000;
    const destinationBurstFromMs = (chordAt - origin) * 1000;
    expect(silenceFromMs, "the stop's fade started inside the recording").toBeGreaterThan(0);
    expect(burstFromMs - silenceFromMs, "the burst starts after the stop's fade has run").toBeGreaterThanOrEqual(10);
    expect(burstFromMs, "the new chord landed inside the recording").toBeLessThanOrEqual(pre.ms);

    const silence = await page.evaluate(({ from, to: until }) => window.__lvPcmTap!.readWindowPre(from, until),
      { from: silenceFromMs, to: burstFromMs });
    // 2. The burst: from the new sound's first chord to the end of the recording, counted with the same thresholds.
    const burst = await page.evaluate(({ from }) => window.__lvPcmTap!.readWindowPre(from), { from: burstFromMs });
    const burstOut = await page.evaluate(({ from }) => window.__lvPcmTap!.readWindow(from), { from: destinationBurstFromMs });
    const head = await page.evaluate(({ from, to: until }) => window.__lvPcmTap!.readWindowPre(from, until),
      { from: burstFromMs, to: burstFromMs + FFT_AFTER_HEAD_MS });
    const postSilence = pre.dropoutRuns.filter((run) => run.atMs + (run.samples / pre.sampleRate) * 1000 <= burstFromMs + 1);

    console.log(`V431Y switch ${from}->${to} ${JSON.stringify({
      stopAtMs: Number((stopAt * 1000).toFixed(1)),
      chordAtMs: Number((chordAt * 1000).toFixed(1)),
      recordingMs: Number(pre.ms.toFixed(1)),
      silenceFromMs: Number(silenceFromMs.toFixed(1)),
      silentMs: Number((burstFromMs - silenceFromMs).toFixed(1)),
      burstFromMs: Number(burstFromMs.toFixed(1)),
      burstMs: Number((pre.ms - burstFromMs).toFixed(1)),
      silencePeak: silence.peak,
      clicksBeforeShoulder: pre.clicks.t002,
      firstClicks: pre.firstClicks,
      clickThresholds: { t005: pre.clicks.t005, t01: pre.clicks.t01 },
      maxSecondDiff: pre.maxSecondDiff,
      maxSecondDiffAtMs: Number(pre.maxSecondDiffAtMs.toFixed(1)),
      trimmedMs: Number(pre.ms.toFixed(1)),
      wholeRunDropouts: pre.dropouts,
      runsBeforeTheBurst: postSilence,
      burstClicks: burst.clicks.t002,
      burstDropouts: burst.dropouts,
      burstMaxSecondDiff: burst.maxSecondDiff,
      headPeak: head.peak,
      burstPeak: burst.peak,
      burstPostPeak: burstOut.peak,
      firstFrame: { pre: pre.quanta.firstFrame, destination: destination.quanta.firstFrame },
      clockLeadMs: Number(((pre.quanta.startedAt - pre.quanta.firstFrame / pre.sampleRate) * 1000).toFixed(1)),
      quanta: { received: pre.quanta.received, expected: pre.quanta.expected, rendered: pre.quanta.rendered, skipped: pre.quanta.skipped },
      error: pre.error ?? "",
      sampleRate: pre.sampleRate,
    })}`);

    expect(pre.error, "the pre-shoulder recording").toBeUndefined();
    // The same count as the scenes above: what the worklet rendered and what arrived. (The clock-based estimate in
    // `expected` is left out on purpose: the app's clock and the worklet's frame count are re-primed in whole
    // 128-frame blocks — 0 to 7 of them were measured — so only the worklet's own counter can say nothing was lost.)
    expect(Math.abs(pre.quanta.received - pre.quanta.rendered), "the pre-shoulder quanta").toBeLessThanOrEqual(1);
    // 1. The switch: no cut in the stop, and the previous sound does not stay.
    expect(pre.clicks.t002, "no click before the soft shoulder, the switch's stop included").toBe(0);
    expect(silence.samples, "a silence between the stop and the new chord").toBeGreaterThan(0);
    expect(silence.peak, "the previous sound is gone once the stop has run").toBeLessThanOrEqual(DROPOUT_SOUNDING_RMS);
    // 2. The burst after the switch, read from the trace's chord time (the range is not picked from the wave).
    expect(head.peak, "the new chord is sounding at the trace's chord time").toBeGreaterThan(0.01);
    expect(burst.clicks.t002, "no click in the burst after the switch").toBe(0);
    expect(burst.dropouts, "no dropout in the burst after the switch").toBe(0);
    expect(burstOut.peak, "the burst after the switch does not clip").toBeLessThanOrEqual(1);
  });
}

// V431u §4: the chord that was replaced must not come back under the new one. Two cards far apart, the old one
// struck on its own first; after the new chord's head + 30 ms, the band of a note only the old chord has is read.
// The window is 1 s so that the note next to the old one (a semitone or two away) cannot leak into the band.
test("V431u §4: the replaced chord does not come back (FFT, electric piano and piano)", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openVoicing(page);
  const cards = page.getByTestId("voicing-loop-event");
  for (const sound of ["electric-piano", "piano"] as const) {
    await chooseSound(page, sound);
    expect(await page.evaluate(() => window.__lvPcmTap!.startPre()), `${sound} the pre-shoulder tap started`).toBe(true);
    const before = (await readTrace(page)).length;
    await cards.nth(0).click();
    await page.waitForTimeout(FFT_HOLD_MS);
    await cards.nth(8).click();
    await page.waitForTimeout(FFT_AFTER_MS);
    const pre = await page.evaluate(() => window.__lvPcmTap!.stopPre());
    const trace = (await readTrace(page)).slice(before);
    const presses = trace.filter((entry) => entry.at === "pressed" && entry.sound === sound && entry.notes);
    const chords = trace.filter((entry) => entry.at === "place-chord" && entry.sound === sound && typeof entry.atTime === "number");
    const oldNotes = need(presses.length > 0 ? presses[0]!.notes : undefined, `${sound}: the first card's notes (trace)`);
    const newNotes = need(presses.length > 1 ? presses[1]!.notes : undefined, `${sound}: the second card's notes (trace)`);
    const oldAt = need(chords.length > 0 ? chords[0]!.atTime : undefined, `${sound}: the first chord's time (trace)`);
    const newAt = need(chords.length > 1 ? chords[1]!.atTime : undefined, `${sound}: the second chord's time (trace)`);
    const band = need(previousOnlyNote(oldNotes, newNotes), `${sound}: a note only the replaced chord has`);
    const frequency = midiFrequency(band.note);
    const origin = originOf(pre);
    const read = async (fromMs: number) => page.evaluate(({ from, to }) => window.__lvPcmTap!.rawPre(from, to),
      { from: fromMs, to: fromMs + FFT_WINDOW_MS });
    const after = await read((newAt - origin) * 1000 + FFT_AFTER_HEAD_MS);
    const beforeWindow = await read((oldAt - origin) * 1000 + FFT_AFTER_HEAD_MS);
    const levelAfter = bandLevel(after, frequency, pre.sampleRate);
    const levelBefore = bandLevel(beforeWindow, frequency, pre.sampleRate);
    console.log(`V431U FFT ${sound} ${JSON.stringify({
      note: band.note, frequency: Number(frequency.toFixed(1)),
      distancePercent: Number((band.distance * 100).toFixed(2)),
      levelBefore: Number(levelBefore.toFixed(1)), levelAfter: Number(levelAfter.toFixed(1)),
      oldNotes: oldNotes.join(","), newNotes: newNotes.join(","),
      samples: after.length, sampleRate: pre.sampleRate, error: pre.error ?? "",
    })}`);
    expect(pre.error, `${sound} the pre-shoulder recording`).toBeUndefined();
    expect(band.distance, `${sound} the band is clear of every note of the new chord`).toBeGreaterThanOrEqual(0.015);
    expect(beforeWindow.length, `${sound} the recording has the old chord's own window`).toBeGreaterThan(FFT_WINDOW_MS * 0.5);
    expect(after.length, `${sound} the recording has the window after the new head`).toBeGreaterThan(FFT_WINDOW_MS * 0.5);
    expect(levelBefore, `${sound} the replaced chord was sounding at that note`).toBeGreaterThan(-40);
    expect(levelAfter, `${sound} the replaced chord's note is gone after the new head`).toBeLessThanOrEqual(-40);
  }
});
