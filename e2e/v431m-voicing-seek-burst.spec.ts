import { expect, test, type Page } from "@playwright/test";

/**
 * V431m: the author's video. In the Voicing Loop, pressing a card while the transport runs used to leave the
 * reference output at zero: the screen moved, the button still said playing, and nothing was heard until pause.
 *
 * The spec measures the three gains the transport owns (the reference gate, the audition voices, the body after
 * the instrument) at press, +50 ms and +500 ms, and the real sound of the pressed chord after the old chord's
 * fade (the window +170…+320 ms, still inside the pressed card). The same numbers are the before/after record
 * for the report; the assertions are the fixed behaviour.
 */

declare global {
  interface Window {
    __lvVoicingOutputGains?: () => {
      reference: number;
      auditions: readonly number[];
      body: number;
      activeNotes: number;
    };
    __vl14Probe?: {
      syncs: Array<{ at: number; beat: number; time: number; dropped?: string }>;
    };
  }
}

interface Gains {
  reference: number;
  auditions: number[];
  body: number;
  activeNotes: number;
}

interface PressReading {
  readonly index: number;
  readonly clickedAt: number;
  readonly before: Gains;
  readonly at50: Gains;
  /** RMS of the pressed chord after the old chord's fade, before the next card. */
  readonly pressedChord: number;
}

const BPM = 120;
const BEAT_MS = 60_000 / BPM;
const AUDIBLE = 0.004;

async function openVideo(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?p527Status=v431m-video&vl14probe=1");
  await page.evaluate(() => document.fonts.ready);
  const nav = page.locator('[data-nav="voicing-loop"]');
  if (await nav.isVisible()) await nav.click();
  else {
    await page.locator('[data-nav="chord-dojo"]').click();
    await page.getByRole("tab", { name: "Voicing Loop" }).click();
  }
  await expect(page.getByTestId("voicing-loop-event")).toHaveCount(12);
  const metronome = page.getByTestId("global-metronome");
  if (await metronome.getAttribute("aria-pressed") === "true") await metronome.click();
  const reference = page.getByRole("button", { name: "お手本の音" });
  if (await reference.getAttribute("aria-pressed") !== "true") await reference.click();
  await page.locator("#voicing-loop-count-in").selectOption("0");
  await page.getByTestId("voicing-loop-timeline-viewport").focus();
}

async function setRange(page: Page, first: number, last: number): Promise<void> {
  const cards = page.getByTestId("voicing-loop-event");
  await cards.nth(first - 1).click({ button: "right" });
  await cards.nth(last - 1).click({ button: "right" });
  await expect(page.getByTestId("voicing-loop-range-chip")).toContainText(`${first}〜${last}`);
}

async function start(page: Page): Promise<void> {
  await page.getByTestId("voicing-loop-transport-primary").getByRole("button", { name: /開始|再開/ }).click();
  await expect(page.getByTestId("voicing-loop-transport-primary")).toContainText("一時停止");
}

async function stop(page: Page): Promise<void> {
  await page.getByTestId("voicing-loop-transport-primary").getByRole("button", { name: "停止", exact: true }).click();
  await expect(page.getByTestId("voicing-loop-transport-primary")).toContainText("開始");
}

async function gains(page: Page): Promise<Gains> {
  const value = await page.evaluate(() => window.__lvVoicingOutputGains?.() ?? null);
  if (!value) throw new Error("no voicing output probe");
  return { ...value, auditions: [...value.auditions] };
}

async function sound(page: Page, ms = 300): Promise<number> {
  return page.evaluate((duration) => {
    const tap = window.__lvAudioTap;
    if (!tap) throw new Error("no audio tap");
    tap.start(128);
    return tap.rms(duration);
  }, ms);
}

async function clickCard(page: Page, index: number): Promise<void> {
  await page.evaluate((wanted) => {
    const card = document.querySelectorAll<HTMLButtonElement>('[data-testid="voicing-loop-event"]')[wanted];
    if (!card) throw new Error(`no card ${wanted}`);
    card.click();
  }, index);
}

/** A click, the gain 50 ms later, and the pressed chord's own sound after the old fade. */
async function pressQuick(page: Page, index: number): Promise<PressReading> {
  const before = await gains(page);
  const clickedAt = Date.now();
  await clickCard(page, index);
  await page.waitForTimeout(50);
  const at50 = await gains(page);
  // The old output's fade ends 30 ms after the press (in Tone's clock); by +170 ms only the pressed chord
  // could be heard, and the next card is at least 1.2 s away.
  await page.waitForTimeout(120);
  const pressedChord = await sound(page, 150);
  return { index, clickedAt, before, at50, pressedChord };
}

const showPress = (label: string, reading: PressReading) => {
  console.log(`V431M ${label} ${JSON.stringify(reading)}`);
  expect.soft(reading.before.reference, `${label}: reference was sounding before the press`).toBeGreaterThan(0.99);
  expect.soft(reading.at50.reference, `${label}: the reference gate is 1 50ms after the press`).toBeGreaterThan(0.99);
  expect.soft(reading.at50.body, `${label}: the body after the instrument is 1`).toBeGreaterThan(0.99);
  expect.soft(reading.at50.auditions.every((value) => value === 0), `${label}: no audition voice is left open`).toBe(true);
  expect.soft(reading.at50.activeNotes, `${label}: the pressed chord is held`).toBeGreaterThan(0);
  expect.soft(reading.pressedChord, `${label}: the pressed chord is heard at its head`).toBeGreaterThan(AUDIBLE);
};

test("V431m video: one press and six presses keep the output at 1 and the chord sounding for 4 beats", async ({ page }) => {
  test.setTimeout(240_000);
  await openVideo(page);
  await setRange(page, 3, 4);

  await start(page);
  await page.waitForTimeout(1_200);
  console.log(`V431M start ${JSON.stringify(await gains(page))}`);
  expect(await sound(page, 300), "sound is heard before the first press").toBeGreaterThan(AUDIBLE);

  // 1. one press on card 3, then four beats without touching anything.
  const single = await pressQuick(page, 2);
  showPress("single card 3", single);
  await page.waitForTimeout(180);
  const single500 = await gains(page);
  console.log(`V431M single at 500ms ${JSON.stringify(single500)}`);
  expect.soft(single500.reference, "the gate is 1 500ms after one press").toBeGreaterThan(0.99);
  expect.soft(single500.activeNotes, "the pressed chord is held 500ms later").toBeGreaterThan(0);
  await expect(page.getByTestId("voicing-loop-position-metric"), "the next card follows two beats later")
    .toContainText("4 / 12", { timeout: 2_500 });
  const toNextCard = Date.now() - single.clickedAt;
  console.log(`V431M next card after ${toNextCard}ms (one card = ${2 * BEAT_MS}ms)`);
  expect.soft(toNextCard, "the pressed card's head is followed at the tempo").toBeGreaterThan(800);
  expect.soft(toNextCard, "the pressed card's head is followed at the tempo").toBeLessThan(1_700);
  // Even without the fix the next chord's own gate reopens the output; the pressed chord itself was silent.
  const recovered = await gains(page);
  console.log(`V431M recovered at the next card ${JSON.stringify(recovered)}`);
  expect.soft(recovered.reference, "the next chord reopens the gate").toBeGreaterThan(0.99);
  // Card 4 ends the one-bar range, so the transport has to wrap back to card 3 and keep sounding.
  await expect(page.getByTestId("voicing-loop-position-metric"), "the range wraps to its first card")
    .toContainText("3 / 12", { timeout: 3_000 });
  expect.soft(await sound(page, 400), "the chord sounds after the range wraps").toBeGreaterThan(AUDIBLE);
  const afterLoop = await gains(page);
  console.log(`V431M after loop ${JSON.stringify(afterLoop)}`);
  expect.soft(afterLoop.reference, "the gate is still 1 after the wrap").toBeGreaterThan(0.99);

  await stop(page);
  await page.waitForTimeout(400);
  expect.soft(await sound(page, 250), "nothing is left sounding after stop").toBeLessThan(0.001);
  expect.soft((await gains(page)).activeNotes, "no note is held after stop").toBe(0);

  // 2. the video's six presses: cards 3 and 4, about 0.4 s apart, then four beats.
  await start(page);
  await page.waitForTimeout(900);
  const burst: PressReading[] = [];
  for (let index = 0; index < 6; index += 1) {
    const reading = await pressQuick(page, index % 2 === 0 ? 2 : 3);
    burst.push(reading);
    showPress(`burst ${index + 1}`, reading);
    await page.waitForTimeout(60);
  }
  const last = burst[burst.length - 1]!;
  await page.waitForTimeout(300);
  const burst500 = await gains(page);
  console.log(`V431M burst ${JSON.stringify({ readings: burst, at500: burst500 })}`);
  expect.soft(burst500.reference, "the gate is 1 500ms after the last press").toBeGreaterThan(0.99);
  expect.soft(last.pressedChord, "the last pressed chord sounds").toBeGreaterThan(AUDIBLE);
  await page.waitForTimeout(4 * BEAT_MS);
  const afterFourBeats = await gains(page);
  const tail = await sound(page, 500);
  console.log(`V431M four beats after the burst ${JSON.stringify({ ...afterFourBeats, tail })}`);
  expect.soft(afterFourBeats.reference, "the gate is 1 four beats after the last press").toBeGreaterThan(0.99);
  expect.soft(tail, "the sound continues four beats after the last press").toBeGreaterThan(AUDIBLE);
  await stop(page);
  await page.waitForTimeout(300);
});

test("V431m §1: ten different cards at 8/s and the same card ten times leave no silence, no stuck note and no doubled chord", async ({ page }) => {
  test.setTimeout(240_000);
  await openVideo(page);
  await start(page);
  await page.waitForTimeout(900);

  // 8 presses a second: click, read the gain 50 ms later, wait 75 ms — 125 ms between the clicks.
  const different: PressReading[] = [];
  for (let index = 0; index < 10; index += 1) {
    const before = await gains(page);
    const clickedAt = Date.now();
    await clickCard(page, 2 + index);
    await page.waitForTimeout(50);
    const at50 = await gains(page);
    different.push({ index: 2 + index, clickedAt, before, at50, pressedChord: 0 });
    await page.waitForTimeout(75);
  }

  const same: PressReading[] = [];
  for (let index = 0; index < 10; index += 1) {
    const before = await gains(page);
    const clickedAt = Date.now();
    await clickCard(page, 6);
    await page.waitForTimeout(50);
    const at50 = await gains(page);
    same.push({ index: 6, clickedAt, before, at50, pressedChord: 0 });
    await page.waitForTimeout(75);
  }
  // The last press's chord: the next card is at least one card away, so this window belongs to it.
  await page.waitForTimeout(120);
  const afterBurstSound = await sound(page, 200);
  const readings = [...different, ...same];
  const busiest = Math.max(...readings.map((reading) => reading.at50.activeNotes));
  await page.waitForTimeout(100);
  const afterBurst = await gains(page);
  console.log(`V431M burst ${JSON.stringify({ different, same, busiest, afterBurst, afterBurstSound })}`);
  expect.soft(afterBurst.reference, "the gate is 1 after both bursts").toBeGreaterThan(0.99);
  expect.soft(busiest, "one chord is held at a time, not two").toBeLessThanOrEqual(8);
  expect.soft(afterBurstSound, "the last pressed chord is heard after the burst").toBeGreaterThan(AUDIBLE);

  // Four bars without a press: every window must carry a chord, and the beat must still run at the tempo.
  const levels: number[] = [];
  for (let index = 0; index < 12; index += 1) {
    levels.push(await sound(page, 500));
    await page.waitForTimeout(300);
  }
  const syncs = await page.evaluate(() => (window.__vl14Probe?.syncs ?? [])
    .filter((sync) => !sync.dropped));
  const tail = syncs.slice(-40);
  const first = tail[0];
  const last = tail[tail.length - 1];
  const beatsPerSecond = first && last && last.time > first.time
    ? (last.beat - first.beat) / (last.time - first.time)
    : 0;
  const median = [...levels].sort((left, right) => left - right)[Math.floor(levels.length / 2)] ?? 0;
  console.log(`V431M four bars ${JSON.stringify({ levels, min: Math.min(...levels), max: Math.max(...levels), median, beatsPerSecond })}`);

  expect.soft(Math.min(...levels), "no window is silent after the burst").toBeGreaterThan(0.003);
  expect.soft(beatsPerSecond, "the beat still runs at 120 BPM after the burst").toBeGreaterThan(1.8);
  expect.soft(beatsPerSecond, "the beat still runs at 120 BPM after the burst").toBeLessThan(2.2);
  expect.soft(Math.max(...levels), "one chord is not laid over another").toBeLessThan(Math.max(0.002, median * 3));

  await stop(page);
  await page.waitForTimeout(500);
  const stopped = await gains(page);
  const silence = await sound(page, 300);
  console.log(`V431M stopped ${JSON.stringify({ ...stopped, silence })}`);
  expect.soft(stopped.activeNotes, "no note is left held after stop").toBe(0);
  expect.soft(silence, "nothing keeps sounding after stop").toBeLessThan(0.001);
});
