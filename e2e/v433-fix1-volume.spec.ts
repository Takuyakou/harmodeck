import { expect, test, type Page } from "@playwright/test";
import { openApp } from "./helpers/app";

/**
 * V433 FIX1 §4: the header's volume is two groups — 「アプリの音」 (with the level meter) and 「MIDI 鍵盤の音」 — and
 * the two icons are their mute buttons. This spec checks the groups, the mutes, the knob-clears-mute rule, the hover
 * tips and the stored values; the second test checks that the two volumes really are independent while sound plays
 * (the home loop for the app's bus, the synthetic MIDI keyboard for the keyboard's bus).
 */

const APP_VOLUME_KEY = "loop-vault:master-volume:v1";
const MIDI_VOLUME_KEY = "loop-vault:midi-monitor-volume:v1";
const APP_MUTE_KEY = "loop-vault:app-muted:v1";
const MIDI_MUTE_KEY = "loop-vault:midi-monitor-muted:v2";
const LEGACY_MIDI_MUTE_KEY = "loop-vault:midi-monitor-muted:v1";

const appGroup = (page: Page) => page.locator('[role="group"][aria-label="アプリの音"]');
const midiGroup = (page: Page) => page.locator('[role="group"][aria-label="MIDI 鍵盤の音"]');
const appKnob = (page: Page) => page.getByRole("slider", { name: "アプリの音の音量" });
const midiKnob = (page: Page) => page.getByRole("slider", { name: "MIDI 鍵盤の音の音量" });
const appMute = (page: Page) => page.getByTestId("app-volume-mute");
const midiMute = (page: Page) => page.getByTestId("global-midi-mute");

const stored = (page: Page, key: string) => page.evaluate((storageKey) => localStorage.getItem(storageKey), key);

const tap = {
  start: (page: Page) => page.evaluate(() => (window as unknown as { __lvAudioTap: { start(): boolean } }).__lvAudioTap.start()),
  rms: (page: Page, ms = 300) => page.evaluate((duration) => (window as unknown as { __lvAudioTap: { rms(ms: number): Promise<number> } }).__lvAudioTap.rms(duration), ms),
};

async function emit(page: Page, on: boolean, pitch = 60): Promise<void> {
  await page.evaluate(({ nextOn, note }) => {
    (window as unknown as { __p12Midi: { emit(notes: number[], on: boolean): void } }).__p12Midi.emit([note], nextOn);
  }, { nextOn: on, note: pitch });
}

/** Waits for the previous note's tail so "silence" is really quiet. */
async function settleQuiet(page: Page): Promise<void> {
  const end = Date.now() + 4000;
  while (Date.now() < end) {
    if (await tap.rms(page, 150) < 0.002) return;
    await page.waitForTimeout(80);
  }
}

/** Plays the home loop for a moment and returns its loudest frame (the app bus sounding). */
async function homeLoopLevel(page: Page): Promise<number> {
  const play = page.locator('[data-testid="home-today-loop"] button[aria-label="今日のループを再生"]');
  await play.click();
  let loud = 0;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    loud = Math.max(loud, await tap.rms(page, 300));
    await page.waitForTimeout(100);
  }
  return loud;
}

async function stopHomeLoop(page: Page): Promise<void> {
  const stop = page.locator("[data-playback-level-meter]");
  if (await stop.isEnabled()) await stop.click();
  await settleQuiet(page);
}

/** Holds a MIDI key until the monitor has finished loading; returns its loudest frame. */
async function keyboardLevel(page: Page): Promise<number> {
  await settleQuiet(page);
  let loud = 0;
  for (let attempt = 0; attempt < 30; attempt += 1) {
    await emit(page, true);
    loud = Math.max(loud, await tap.rms(page, 300));
    await emit(page, false);
    if (loud > 0.002) return loud;
    await page.waitForTimeout(150);
  }
  return loud;
}

test("V433 FIX1 §4: two header groups, the icons mute, a moved knob unmutes, and the values are kept", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  // An older profile: the app's volume is stored, the MIDI keyboard's has no value yet, and the old MIDI mute is on.
  await page.addInitScript(({ appKey, appVolume, legacyKey }) => {
    localStorage.setItem(appKey, JSON.stringify({ version: 1, volume: appVolume }));
    localStorage.setItem(legacyKey, JSON.stringify({ version: 1, muted: true }));
  }, { appKey: APP_VOLUME_KEY, appVolume: 75, legacyKey: LEGACY_MIDI_MUTE_KEY });
  await openApp(page);
  await expect(appGroup(page)).toBeVisible();
  await expect(midiGroup(page)).toBeVisible();

  // Order left to right: the app's group, the MIDI keyboard's group, then the save mark.
  expect(await page.locator("[data-global-actions] [data-bus]").evaluateAll(
    (nodes) => nodes.map((node) => node.getAttribute("data-bus")),
  )).toEqual(["app", "midi"]);
  expect(await page.locator("[data-global-actions] > :last-child").getAttribute("data-save-status")).toBe("saved");
  const appBox = (await appGroup(page).boundingBox())!;
  const midiBox = (await midiGroup(page).boundingBox())!;
  expect(appBox.x, "app group is left of the MIDI group").toBeLessThan(midiBox.x);
  expect(appBox.height, "same frame height as before").toBe(midiBox.height);
  expect(appBox.height).toBeLessThanOrEqual(31);
  // The level meter stays in the app's group only.
  await expect(appGroup(page).locator("[data-playback-level-meter]")).toBeVisible();
  await expect(midiGroup(page).locator("[data-playback-level-meter]")).toHaveCount(0);

  // The app's volume keeps the old key; the MIDI keyboard's first value is the app's volume (75).
  await expect(appKnob(page)).toHaveAttribute("aria-valuenow", "75");
  await expect(midiKnob(page)).toHaveAttribute("aria-valuenow", "75");
  await expect(page.locator('[data-bus="app"] [data-volume-tooltip]')).toHaveAttribute("data-tip", "アプリの音 75%");
  await expect(page.locator('[data-bus="midi"] [data-volume-tooltip]')).toHaveAttribute("data-tip", "MIDI 鍵盤の音 75%");
  // The old MIDI mute was carried over and keeps the knob's value.
  await expect(midiMute(page)).toHaveAttribute("aria-pressed", "true");
  await expect(midiMute(page)).toHaveAttribute("data-muted", "true");
  await expect(midiMute(page).locator("svg.lucide-piano")).toBeVisible();
  await expect(midiMute(page).locator(".lv-volume-mute-slash")).toBeVisible();
  await expect(midiKnob(page)).toHaveAttribute("aria-valuenow", "75");
  await expect(appMute(page)).toHaveAttribute("aria-pressed", "false");
  await expect(appMute(page).locator("svg.lucide-volume-2")).toBeVisible();
  await expect(midiMute(page)).toHaveAttribute("aria-label", "MIDI 鍵盤の音を消す");
  await expect(appMute(page)).toHaveAttribute("aria-label", "アプリの音を消す");

  // The icons toggle only their own bus, and the stored values follow.
  await appMute(page).click();
  await expect(appMute(page)).toHaveAttribute("aria-pressed", "true");
  await expect(appGroup(page)).toHaveAttribute("data-muted", "true");
  await expect(appMute(page).locator("svg.lucide-volume-x")).toBeVisible();
  await expect(midiMute(page)).toHaveAttribute("aria-pressed", "true");
  expect(await stored(page, APP_MUTE_KEY)).toBe('{"version":1,"muted":true}');
  await appMute(page).click();
  await expect(appMute(page)).toHaveAttribute("aria-pressed", "false");
  await expect(appGroup(page)).not.toHaveAttribute("data-muted", /.*/);
  expect(await stored(page, APP_MUTE_KEY)).toBe('{"version":1,"muted":false}');

  await midiMute(page).click();
  await expect(midiMute(page)).toHaveAttribute("aria-pressed", "false");
  await expect(midiMute(page).locator(".lv-volume-mute-slash")).toHaveCount(0);
  expect(await stored(page, MIDI_MUTE_KEY)).toBe('{"version":1,"muted":false}');
  expect(await stored(page, LEGACY_MIDI_MUTE_KEY)).toBe('{"version":1,"muted":false}');
  await midiMute(page).click();
  await expect(midiMute(page)).toHaveAttribute("aria-pressed", "true");

  // Moving a knob while its bus is muted clears the mute to the value the player chose.
  await appMute(page).click();
  await expect(appMute(page)).toHaveAttribute("aria-pressed", "true");
  await appKnob(page).focus();
  await page.keyboard.press("ArrowUp");
  await expect(appKnob(page)).toHaveAttribute("aria-valuenow", "77");
  await expect(appMute(page)).toHaveAttribute("aria-pressed", "false");
  expect(await stored(page, APP_VOLUME_KEY)).toBe('{"version":1,"volume":77}');
  expect(await stored(page, APP_MUTE_KEY)).toBe('{"version":1,"muted":false}');

  await midiKnob(page).focus();
  await page.keyboard.press("ArrowDown");
  await expect(midiKnob(page)).toHaveAttribute("aria-valuenow", "73");
  await expect(midiMute(page)).toHaveAttribute("aria-pressed", "false");
  expect(await stored(page, MIDI_VOLUME_KEY)).toBe('{"version":1,"volume":73}');
  expect(await stored(page, APP_VOLUME_KEY)).toBe('{"version":1,"volume":77}');

  // Double-click returns a knob to 100 and writes it to its own key only.
  await midiKnob(page).dblclick();
  await expect(midiKnob(page)).toHaveAttribute("aria-valuenow", "100");
  expect(await stored(page, MIDI_VOLUME_KEY)).toBe('{"version":1,"volume":100}');
  expect(await stored(page, APP_VOLUME_KEY)).toBe('{"version":1,"volume":77}');
});

test("V433 FIX1 §3: turning the app's knob while the electric piano plays leaves no step in the raw PCM", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  // The reported case is the electric piano; the sound is a stored preference the header reads at start.
  await page.addInitScript(() => {
    localStorage.setItem("loop-vault:preview-sound:v1", JSON.stringify({ version: 1, sound: "electric-piano" }));
  });
  await page.goto("/?p104=normal&p12=midi");
  await expect(page.getByTestId("home-today-loop")).toBeVisible({ timeout: 30_000 });
  const metronome = page.getByTestId("global-metronome");
  if (await metronome.count() > 0 && await metronome.first().getAttribute("aria-pressed") === "true") await metronome.first().click();
  await page.evaluate(() => document.fonts.ready);
  await page.locator('[data-testid="home-today-loop"] button[aria-label="今日のループを再生"]').click();
  await page.waitForTimeout(900);
  await page.evaluate(() => (window as unknown as { __lvPcmTap: { start(): Promise<boolean> } }).__lvPcmTap.start());
  const knob = appKnob(page);
  await knob.focus();
  // 100 -> 20 -> 100 over about two seconds, like a hand turning it.
  for (let step = 0; step < 40; step += 1) {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(25);
  }
  for (let step = 0; step < 40; step += 1) {
    await page.keyboard.press("ArrowUp");
    await page.waitForTimeout(25);
  }
  await page.waitForTimeout(200);
  const metrics = await page.evaluate(async () => {
    const tap = (window as unknown as {
      __lvPcmTap: { stop(): Promise<{ ms: number }>; rawWindow(from?: number, to?: number): readonly number[] };
    }).__lvPcmTap;
    const recorded = await tap.stop();
    const samples: number[] = [];
    for (let from = 0; from < recorded.ms; from += 1_000) {
      samples.push(...tap.rawWindow(from, Math.min(recorded.ms, from + 1_000)));
    }
    let worst = 0;
    for (let index = 2; index < samples.length; index += 1) {
      worst = Math.max(worst, Math.abs(samples[index]! - 2 * samples[index - 1]! + samples[index - 2]!));
    }
    return { ms: recorded.ms, worst };
  });
  expect(metrics.ms, "the recording covers the knob's turn").toBeGreaterThan(1_500);
  // A step in the gain shows as a one-frame jump here; the smooth ramp keeps it under the same bound the
  // chord-change measurements use.
  expect(metrics.worst, "no step in the raw PCM while the knob turns").toBeLessThanOrEqual(0.02);
});

test("V433 FIX1 §4: the two volumes are independent while sound plays", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?p104=normal&p12=midi");
  await page.evaluate(async () => (window as unknown as { __p12Midi: { connect(): Promise<void> } }).__p12Midi.connect());
  await expect(page.locator('[data-midi-kind="connected"]').first()).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("home-today-loop")).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => document.fonts.ready);
  await tap.start(page);

  // MIDI keyboard muted by its knob: the app's loop still sounds, a key is silent.
  await midiKnob(page).focus();
  await page.keyboard.press("Home");
  await expect(midiKnob(page)).toHaveAttribute("aria-valuenow", "0");
  const appLoudWithMidiOff = await homeLoopLevel(page);
  expect(appLoudWithMidiOff, "the app's loop sounds while the MIDI knob is 0").toBeGreaterThan(0.004);
  await stopHomeLoop(page);
  await settleQuiet(page);
  await emit(page, true);
  const keyboardQuiet = await tap.rms(page, 300);
  await emit(page, false);
  expect(keyboardQuiet, "the MIDI keyboard is silent at 0").toBeLessThan(0.002);

  // App muted by its knob: the keyboard still sounds, the app's loop is silent.
  await midiKnob(page).focus();
  await page.keyboard.press("End");
  await expect(midiKnob(page)).toHaveAttribute("aria-valuenow", "100");
  await appKnob(page).focus();
  await page.keyboard.press("Home");
  await expect(appKnob(page)).toHaveAttribute("aria-valuenow", "0");
  await settleQuiet(page);
  const appLoudWithAppOff = await homeLoopLevel(page);
  expect(appLoudWithAppOff, "the app's loop is silent at 0").toBeLessThan(0.002);
  await stopHomeLoop(page);
  const keyboardLoudWithAppOff = await keyboardLevel(page);
  expect(keyboardLoudWithAppOff, "the MIDI keyboard still sounds while the app's knob is 0").toBeGreaterThan(0.002);

  // And the two stored values are the two knobs' own values.
  expect(await stored(page, APP_VOLUME_KEY)).toBe('{"version":1,"volume":0}');
  expect(await stored(page, MIDI_VOLUME_KEY)).toBe('{"version":1,"volume":100}');
});
