import { expect, test, type Page } from "@playwright/test";
import { settlePaint } from "./helpers/settle";

/**
 * V430-FIX2 §1: the MIDI keyboard monitor must really make a sound. A real AnalyserNode after Tone's destination
 * (installed by `src/testing/audioTapProbe.ts`, fixture builds only) measures the RMS of what the app plays while
 * a key is held; a key is "sounding" when its loudest frame is more than ten times the silence before it.
 *
 * Five ways to arrive at a sound are checked on each of the three screens that carry the monitor: 取り込む (its
 * text keyboard), 和声ラボ and the Custom Drill practice screen.
 */

const PREFS = "loop-vault:live-midi-preferences:v1";
const CONNECTION = "loop-vault:live-midi-connection:v1";
const SOUND = "loop-vault:preview-sound:v1";
const DRILL = "loop-vault:custom-drill-v1:data";

type Sound = "piano" | "electric-piano";

const DRILL_PACK = {
  schemaVersion: 1, kind: "comping", title: "鍵盤の音",
  goal: "8 枚の進行を、段が変わっても同じ高さで弾く", focus: "左手は 1 拍目と 3 拍目で動かない",
  tags: ["test"], key: "C", timeSignature: "4/4", bpm: 200, slotsPerBeat: 2,
  chart: "| Cmaj7 | Am7 | Dm7 | G7 | Fmaj7 | Bm7b5 | Em7 | A7 |",
  voicing: { shape: "shell" },
  pattern: { rh: ["X.X.|X.X."], lh: ["B...|B..."] },
};

const drillFile = () => JSON.stringify({
  app: "loopvault-custom-drill", fileVersion: 1, version: 1, contentVersion: 1, revision: 1,
  entries: { eight: { id: "eight", pack: DRILL_PACK, createdAt: "2026-12-05T00:00:00.000Z", progress: { passedStage: 2, streak: 0 } } },
  seededSamples: ["sample-anticipation", "sample-shuffle", "sample-thirds"],
  calibration: { offsetMs: 0, sdMs: 12, kept: 16, at: "2026-12-01T00:00:00.000Z" },
});

async function seed(page: Page, sound: Sound): Promise<void> {
  await page.addInitScript(({ prefs, connection, soundKey, drillKey, drill, value }) => {
    localStorage.setItem(prefs, JSON.stringify({ alwaysOnTop: true, showHistory: true, preferredInput: { backendId: "p12-synthetic", name: "synthetic", previousIndex: 0 } }));
    localStorage.setItem(connection, JSON.stringify({ autoConnect: true }));
    localStorage.setItem(soundKey, JSON.stringify({ version: 1, sound: value }));
    localStorage.setItem(drillKey, drill);
  }, { prefs: PREFS, connection: CONNECTION, soundKey: SOUND, drillKey: DRILL, drill: drillFile(), value: sound });
}

async function boot(page: Page, sound: Sound): Promise<void> {
  await seed(page, sound);
  await page.goto("/?p12=midi");
  await page.evaluate(async () => (window as unknown as { __p12Midi: { connect(): Promise<void> } }).__p12Midi.connect());
  await expect(page.locator('[data-midi-kind="connected"]').first()).toBeVisible({ timeout: 15_000 });
  await page.evaluate(() => document.fonts.ready);
}

async function openScreen(page: Page, screen: "取り込む" | "和声ラボ" | "Custom Drill"): Promise<void> {
  if (screen === "取り込む") {
    await page.locator('[data-nav="capture"]').click();
    await page.getByTestId("capture-input-mode").getByRole("button", { name: /テキスト/ }).click();
    await expect(page.getByTestId("text-progression-capture")).toBeVisible();
    await page.getByTestId("text-keyboard-toggle").click();
    await expect(page.getByTestId("text-keyboard-toggle")).toHaveAttribute("aria-pressed", "true");
    return;
  }
  if (screen === "和声ラボ") {
    await page.locator('[data-nav="chord-dojo"]').click();
    await expect(page.getByTestId("home-harmony-lab")).toBeVisible({ timeout: 15_000 });
    await page.getByTestId("home-harmony-lab").getByRole("button", { name: "和声ラボ", exact: true }).click();
    await expect(page.getByTestId("harmony-lab-map")).toBeVisible({ timeout: 15_000 });
    return;
  }
  await page.locator('[data-nav="custom-drill"]').click();
  await expect(page.getByTestId("cd-list")).toBeVisible({ timeout: 15_000 });
  await page.getByTestId("cd-card-eight").click();
  await expect(page.getByTestId("cd-stage")).toBeVisible();
  await settlePaint(page);
}

const emit = (page: Page, on: boolean, pitch = 60) => page.evaluate(({ on, pitch }) => {
  (window as unknown as { __p12Midi: { emit(notes: number[], on: boolean): void } }).__p12Midi.emit([pitch], on);
}, { on, pitch });

const tap = {
  start: (page: Page) => page.evaluate(() => (window as unknown as { __lvAudioTap: { start(): boolean } }).__lvAudioTap.start()),
  rms: (page: Page, ms = 300) => page.evaluate((duration) => (window as unknown as { __lvAudioTap: { rms(ms: number): Promise<number> } }).__lvAudioTap.rms(duration), ms),
};

const switchSound = async (page: Page, to: Sound) => {
  await page.getByRole("radio", { name: to === "piano" ? "ピアノ" : "エレピ" }).click();
};

/** A threshold above the room: the doc asks for more than ten times the silence. */
const thresholdFor = (silent: number) => Math.max(silent * 10, 1e-5);

/** Waits for the previous note's tail (the electric piano's release is long) so "silence" is really quiet. */
async function settleQuiet(page: Page): Promise<void> {
  const end = Date.now() + 4000;
  while (Date.now() < end) {
    if (await tap.rms(page, 150) < 0.002) return;
    await page.waitForTimeout(80);
  }
}

/** Presses a key until the monitor has finished loading; fails with the RMS when it never sounds. */
async function expectSounding(page: Page, label: string): Promise<void> {
  await tap.start(page);
  await settleQuiet(page);
  const silent = await tap.rms(page);
  const threshold = thresholdFor(silent);
  let loud = 0;
  for (let attempt = 0; attempt < 30; attempt += 1) {
    await emit(page, true);
    loud = await tap.rms(page);
    await emit(page, false);
    if (loud > threshold) return;
    await page.waitForTimeout(150);
  }
  expect(loud, `${label}: the loudest frame while a key was held (silence ${silent})`).toBeGreaterThan(threshold);
}

/** Holds a key, switches the sound while it is held, and keeps measuring until the held key sounds again. */
async function expectHeldSoundingAfterSwitch(page: Page, label: string, to: Sound): Promise<void> {
  await tap.start(page);
  await settleQuiet(page);
  const silent = await tap.rms(page);
  const threshold = thresholdFor(silent);
  await emit(page, true);
  await page.waitForTimeout(200);
  await switchSound(page, to);
  let loud = 0;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    loud = await tap.rms(page, 200);
    if (loud > threshold) break;
    await page.waitForTimeout(150);
  }
  await emit(page, false);
  expect(loud, `${label}: the held key while the sound switched (silence ${silent})`).toBeGreaterThan(threshold);
}

const SCREENS = ["取り込む", "和声ラボ", "Custom Drill"] as const;

for (const screen of SCREENS) {
  test(`${screen}: the keyboard sounds at startup with the piano`, async ({ page }) => {
    test.setTimeout(120_000);
    await boot(page, "piano");
    await openScreen(page, screen);
    await expectSounding(page, `${screen} / ピアノで起動`);
  });

  test(`${screen}: the keyboard sounds at startup with the saved electric piano`, async ({ page }) => {
    test.setTimeout(150_000);
    await boot(page, "electric-piano");
    await openScreen(page, screen);
    await expectSounding(page, `${screen} / エレピで起動`);
  });

  test(`${screen}: the keyboard sounds after the piano to electric piano switch`, async ({ page }) => {
    test.setTimeout(150_000);
    await boot(page, "piano");
    await openScreen(page, screen);
    await expectSounding(page, `${screen} / ピアノ`);
    await switchSound(page, "electric-piano");
    await expectSounding(page, `${screen} / ピアノ → エレピ`);
  });

  test(`${screen}: the keyboard sounds after the electric piano to piano switch`, async ({ page }) => {
    test.setTimeout(150_000);
    await boot(page, "electric-piano");
    await openScreen(page, screen);
    await expectSounding(page, `${screen} / エレピ`);
    await switchSound(page, "piano");
    await expectSounding(page, `${screen} / エレピ → ピアノ`);
  });

  test(`${screen}: a key held through the switch sounds again`, async ({ page }) => {
    test.setTimeout(150_000);
    await boot(page, "piano");
    await openScreen(page, screen);
    await expectSounding(page, `${screen} / 切り替える前`);
    await expectHeldSoundingAfterSwitch(page, `${screen} / 押したまま エレピへ`, "electric-piano");
  });
}

// ---------------------------------------------------------------------------------------------------------
// V430-FIX3 §1: the app-wide keyboard sound on the screens that keep no monitor of their own, and the screens
// that do (where it must step aside).

type PlainScreen = "ホーム" | "Vault の一覧" | "ボイシングループ" | "取り込むの MIDI" | "設定";

const PLAIN: ReadonlyArray<{ readonly label: PlainScreen; readonly nav: string; readonly title: string }> = [
  { label: "ホーム", nav: "home", title: "ホーム" },
  { label: "Vault の一覧", nav: "vault", title: "Deck" }, // V432-2 U16: the screen word is Deck now (was Vault)
  { label: "ボイシングループ", nav: "voicing-loop", title: "Voicing Loop" },
  { label: "取り込むの MIDI", nav: "capture", title: "取り込む" },
  { label: "設定", nav: "settings", title: "設定" },
];

async function openPlain(page: Page, screen: PlainScreen): Promise<void> {
  const entry = PLAIN.find((item) => item.label === screen)!;
  await page.locator(`[data-nav="${entry.nav}"]`).click();
  await expect(page.locator("#main-content")).toHaveAttribute("aria-label", entry.title);
  await settlePaint(page);
}

/** Fixture builds only: every piano monitor alive (the app-wide one and the screens' own). */
const monitors = (page: Page) => page.evaluate(() => (window as unknown as { __midiMonitorCount?: number }).__midiMonitorCount ?? -1);

/** Fixture builds only: every attack actually booked (V431j M3 keeps the app-wide instrument alive in Standby). */
const attacks = (page: Page) => page.evaluate(() => (window as unknown as { __midiMonitorAttacks?: number }).__midiMonitorAttacks ?? -1);
const resetAttacks = (page: Page) => page.evaluate(() => { (window as unknown as { __midiMonitorAttacks?: number }).__midiMonitorAttacks = 0; });

/** Presses a key and expects no sound at all (the room's floor, well under the piano's 0.027). */
async function expectSilent(page: Page, label: string): Promise<void> {
  await tap.start(page);
  await settleQuiet(page);
  const silent = await tap.rms(page);
  let loud = 0;
  for (let attempt = 0; attempt < 12; attempt += 1) {
    await emit(page, true);
    loud = Math.max(loud, await tap.rms(page, 250));
    await emit(page, false);
    await page.waitForTimeout(80);
  }
  expect(loud, `${label}: RMS while a key was held (silence ${silent})`).toBeLessThanOrEqual(0.002);
}

for (const { label } of PLAIN) {
  test(`${label}: the app-wide keyboard sounds with the piano and the electric piano`, async ({ page }) => {
    test.setTimeout(150_000);
    await boot(page, "piano");
    await openPlain(page, label);
    await expectSounding(page, `${label} / ピアノ`);
    await switchSound(page, "electric-piano");
    await expectSounding(page, `${label} / エレピ`);
    // V431j M3: the app-wide instrument is kept in Standby on the screens that keep one of their own
    // (the Voicing Loop), so the count is at least one; the attacks are what must stay single.
    await expect.poll(() => monitors(page), { timeout: 15_000 }).toBeGreaterThanOrEqual(1);
  });
}

test("the header switch turns the keyboard off on every screen, and back on", async ({ page }) => {
  test.setTimeout(240_000);
  await boot(page, "piano");
  await page.getByTestId("global-midi-mute").click();
  await expect(page.getByTestId("global-midi-mute")).toHaveAttribute("data-muted", "true");
  for (const { label } of PLAIN) {
    await openPlain(page, label);
    await expectSilent(page, `${label} / ミュート中`);
  }
  await page.getByTestId("global-midi-mute").click();
  await expect(page.getByTestId("global-midi-mute")).not.toHaveAttribute("data-muted", "true");
  await openPlain(page, "ホーム");
  await expectSounding(page, "ホーム / ミュートを戻した後");
});

test("Bass practice keeps the keyboard piano quiet (its own bass, harmony and click are playing)", async ({ page }) => {
  test.setTimeout(120_000);
  await boot(page, "piano");
  await page.locator('[data-nav="bass-practice"]').click();
  await expect(page.getByTestId("bass-practice-home")).toBeVisible({ timeout: 15_000 });
  await expectSilent(page, "Bass practice のホーム");
  // V431j M3: the app-wide instrument is kept warm in Standby, but it never attacks here.
  await expect.poll(() => monitors(page), { timeout: 10_000 }).toBe(1);
  expect(await attacks(page), "Bass practice: no attack on the kept instrument").toBe(0);
});

for (const screen of SCREENS) {
  test(`${screen}: only one monitor sounds when a key is pressed`, async ({ page }) => {
    test.setTimeout(120_000);
    await boot(page, "piano");
    await openScreen(page, screen);
    // The screen's own monitor and the app-wide one kept in Standby (V431j M3): two alive, one attacking.
    await expect.poll(() => monitors(page), { timeout: 15_000 }).toBe(2);
    await resetAttacks(page);
    await emit(page, true);
    await expect.poll(() => attacks(page), { timeout: 5_000 }).toBe(1);
    await page.waitForTimeout(400);
    expect(await attacks(page), `${screen}: still one attack after the sound settles`).toBe(1);
    await emit(page, false);
  });
}

test("a key held while moving to 和声ラボ stops there, and the home sounds again on the way back", async ({ page }) => {
  test.setTimeout(120_000);
  await boot(page, "piano");
  await expectSounding(page, "ホーム / 移る前");
  await emit(page, true);
  await page.waitForTimeout(150);
  await openScreen(page, "和声ラボ");
  await page.waitForTimeout(300);
  const held = await tap.rms(page, 600);
  expect(held, `和声ラボ: the held key's RMS (silence 0.0)`).toBeLessThanOrEqual(0.002);
  await emit(page, false);
  await page.locator('[data-nav="home"]').click();
  await expect(page.locator("#main-content")).toHaveAttribute("aria-label", "ホーム");
  await expectSounding(page, "ホーム / 戻った後");
});

// ---------------------------------------------------------------------------------------------------------
// V431j: the real latency of the keyboard sound — emit a note and time the tap's rise, then the fast run and
// the first note after a screen switch (Standby). The numbers go to the report.

/** One key press, timed with the same frame that reads the sound; releases the keys on the first sound. */
async function onsetMs(page: Page, notes: readonly number[], velocity = 90): Promise<number | null> {
  return page.evaluate(({ notes, velocity }) => {
    const tap = window.__lvAudioTap;
    if (!tap) throw new Error("no audio tap");
    tap.start(128);
    const midi = (window as unknown as {
      __p12Midi: { emit(notes: number[], on: boolean, spread?: number, velocity?: number): void };
    }).__p12Midi;
    const startedAt = performance.now();
    midi.emit([...notes], true, 0, velocity);
    return new Promise<number | null>((resolve) => {
      const tick = () => {
        const at = performance.now() - startedAt;
        if (tap.sample() > 0.0005) {
          midi.emit([...notes], false, 0, velocity);
          resolve(at);
          return;
        }
        if (at > 2_000) { resolve(null); return; }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  }, { notes: [...notes], velocity });
}

async function onsetSamples(page: Page, notes: readonly number[], rounds = 5): Promise<number[]> {
  const values: number[] = [];
  for (let round = 0; round < rounds; round += 1) {
    await settleQuiet(page);
    const value = await onsetMs(page, notes);
    if (value !== null) values.push(value);
    await page.waitForTimeout(120);
  }
  return values;
}

const percentile = (values: readonly number[], quantile: number): number | null => {
  if (!values.length) return null;
  const sorted = [...values].sort((left, right) => left - right);
  return sorted[Math.max(0, Math.ceil(sorted.length * quantile) - 1)]!;
};

async function sixteenths(page: Page): Promise<{ onsets: number[]; first: number | null; covered: number }> {
  return page.evaluate(async () => {
    const tap = window.__lvAudioTap;
    if (!tap) throw new Error("no audio tap");
    tap.start(128);
    const midi = (window as unknown as {
      __p12Midi: { emit(notes: number[], on: boolean, spread?: number, velocity?: number): void };
    }).__p12Midi;
    const interval = 60_000 / 160 / 4;
    const onsets: number[] = [];
    const startedAt = performance.now();
    let last = -1_000;
    let sent = 0;
    const timer = { id: undefined as ReturnType<typeof globalThis.setInterval> | undefined };
    const sendOne = () => {
      midi.emit([60], true);
      globalThis.setTimeout(() => midi.emit([60], false), 40);
      sent += 1;
      if (sent >= 16 && timer.id !== undefined) globalThis.clearInterval(timer.id);
    };
    sendOne();
    timer.id = globalThis.setInterval(sendOne, interval);
    await new Promise<void>((resolve) => {
      const tick = () => {
        const at = performance.now() - startedAt;
        const level = tap.sample();
        if (level > 0.004 && at - last > 50) { onsets.push(at); last = at; }
        if (at < 16 * interval + 900) { requestAnimationFrame(tick); return; }
        resolve();
      };
      requestAnimationFrame(tick);
    });
    // One rise per written sixteenth: a rise inside that note's slot (the release tail can add a second one).
    let covered = 0;
    for (let index = 0; index < 16; index += 1) {
      const expected = index * interval;
      if (onsets.some((at) => at >= expected - 20 && at <= expected + 70)) covered += 1;
    }
    return { onsets, first: onsets[0] ?? null, covered };
  });
}

/** Moves to a screen and presses a key at once: the first note after the switch (V431j Standby). */
async function openScreenAndTime(page: Page, screen: "ホーム" | "和声ラボ", notes: readonly number[]): Promise<number | null> {
  if (screen === "ホーム") {
    await page.locator('[data-nav="home"]').click();
    await expect(page.locator("#main-content")).toHaveAttribute("aria-label", "ホーム");
  } else {
    await openScreen(page, screen);
  }
  return onsetMs(page, notes);
}

test("V431j: the keyboard sound's latency, single / four-note / sixteen 16ths, and after a screen switch", async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await boot(page, "piano");
  await openPlain(page, "ホーム");
  await expectSounding(page, "ウォームアップ");

  const single = await onsetSamples(page, [60]);
  const chord = await onsetSamples(page, [60, 64, 67, 72]);
  await settleQuiet(page);
  const fast = await sixteenths(page);
  const afterSwitchAway = await openScreenAndTime(page, "和声ラボ", [60]);
  const afterSwitchBack = await openScreenAndTime(page, "ホーム", [62]);

  // The electric piano, the other sound the switch offers.
  await page.getByRole("radio", { name: "エレピ", exact: true }).click();
  await expectSounding(page, "エレピ / ウォームアップ");
  const electricSingle = await onsetSamples(page, [60]);
  const electricChord = await onsetSamples(page, [60, 64, 67, 72]);

  console.log("V431J LATENCY " + JSON.stringify({
    single, chord, fast, afterSwitchAway, afterSwitchBack, electricSingle, electricChord,
    singleP50: percentile(single, 0.5), singleP95: percentile(single, 0.95),
    chordP50: percentile(chord, 0.5), chordP95: percentile(chord, 0.95),
    electricSingleP50: percentile(electricSingle, 0.5), electricSingleP95: percentile(electricSingle, 0.95),
    electricChordP50: percentile(electricChord, 0.5), electricChordP95: percentile(electricChord, 0.95),
  }));

  expect(single.length, "single-note presses measured").toBe(5);
  expect(chord.length, "four-note presses measured").toBe(5);
  expect(electricSingle.length, "e-piano single-note presses measured").toBe(5);
  expect(fast.first, "the fast run's first note").not.toBeNull();
  expect(afterSwitchAway, "the first note in 和声ラボ").not.toBeNull();
  expect(afterSwitchBack, "the first note back on ホーム").not.toBeNull();
  expect(single.every((value) => value < 250), "each single-note onset under 250ms").toBe(true);
  expect(fast.covered, "all sixteen sixteenths sound").toBe(16);
});
