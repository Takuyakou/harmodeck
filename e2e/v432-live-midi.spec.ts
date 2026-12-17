import { expect, test, type Page } from "@playwright/test";
import type { MidiControl } from "./helpers/p12";

/**
 * V432-1 U8: the save dialog that opens when the small Live MIDI window closes. × or Esc throw the played
 * chords away (as 履歴を破棄して終了); 続けて弾く keeps them. The browser preview stands for the small window.
 */
const preview = (page: Page) => page.getByTestId("live-midi-web-preview");
const dialog = (page: Page) => page.getByTestId("live-midi-import");
const count = (page: Page) => page.getByTestId("live-midi-mini-count");

async function openLiveMidi(page: Page) {
  await page.locator('[data-nav="live-midi"]').click();
  await expect(preview(page)).toBeVisible();
}

async function playChord(page: Page, notes: number[], expected: number) {
  await page.evaluate((notes) => (window as typeof window & { __p12Midi: MidiControl }).__p12Midi.emit(notes, true, 0), notes);
  await expect(count(page)).toContainText(`${expected} 個`);
  await page.evaluate((notes) => (window as typeof window & { __p12Midi: MidiControl }).__p12Midi.emit(notes, false), notes);
}

async function playThreeAndClose(page: Page) {
  await page.goto("/?p12=midi");
  await page.evaluate(async () => { await (window as typeof window & { __p12Midi: MidiControl }).__p12Midi.connect(); });
  await openLiveMidi(page);
  await playChord(page, [60, 64, 67], 1);
  await playChord(page, [62, 65, 69], 2);
  await playChord(page, [59, 62, 67], 3);
  await preview(page).getByTestId("live-midi-mini-save").click();
  await expect(dialog(page)).toBeVisible();
}

test("U8-1 closing the save dialog with × throws the played chords away", async ({ page }) => {
  await playThreeAndClose(page);
  await dialog(page).getByRole("button", { name: "履歴を破棄して閉じる", exact: true }).click();
  await expect(dialog(page)).toBeHidden();
  await expect(preview(page)).toBeHidden();
  await openLiveMidi(page);
  await expect(count(page)).toBeHidden();
  await expect(page.getByTestId("live-midi-mini-trail")).toHaveText("弾いたコードが、ここに並びます。");
});

test("U8-2 closing the save dialog with Esc throws the played chords away", async ({ page }) => {
  await playThreeAndClose(page);
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeHidden();
  await openLiveMidi(page);
  await expect(count(page)).toBeHidden();
  await expect(page.getByTestId("live-midi-mini-trail")).toHaveText("弾いたコードが、ここに並びます。");
});

test("U8-3 続けて弾く keeps the played chords", async ({ page }) => {
  await playThreeAndClose(page);
  await dialog(page).getByTestId("live-midi-import-continue").click();
  await expect(dialog(page)).toBeHidden();
  await expect(preview(page)).toBeVisible();
  await expect(count(page)).toContainText("3 個");
});

/**
 * V432-1 U9: the ▶ beside 保存 plays the played chords, one bar each in the order played; a second press stops.
 * The fixture build records every note the piano is asked to play (`__lvAttackTrace`); one chord is one booking time.
 */
type Trace = { __lvAttackTrace?: Array<{ at: number }>; __lvPreviewStartInfo?: unknown; __lvStartCount?: number };
const playButton = (page: Page) => preview(page).getByRole("button", { name: /^(弾いたコードを聴く|止める)$/ });
const resetTrace = (page: Page) => page.evaluate(() => {
  const scope = window as typeof window & Trace;
  scope.__lvAttackTrace = [];
  scope.__lvPreviewStartInfo = undefined;
  scope.__lvStartCount = 0;
});
const chordsAsked = (page: Page) => page.evaluate(() =>
  new Set(((window as typeof window & Trace).__lvAttackTrace ?? []).map((entry) => entry.at)).size);
const started = (page: Page) => page.evaluate(() => {
  const scope = window as typeof window & Trace;
  return { info: scope.__lvPreviewStartInfo !== undefined, count: scope.__lvStartCount ?? 0 };
});

async function playThree(page: Page) {
  await page.goto("/?p12=midi");
  await page.evaluate(async () => { await (window as typeof window & { __p12Midi: MidiControl }).__p12Midi.connect(); });
  await openLiveMidi(page);
  await playChord(page, [60, 64, 67], 1);
  await playChord(page, [62, 65, 69], 2);
  await playChord(page, [59, 62, 67], 3);
}

test("U9-1 ▶ plays the three played chords", async ({ page }) => {
  await playThree(page);
  await resetTrace(page);
  await expect(playButton(page)).toHaveAccessibleName("弾いたコードを聴く");
  await playButton(page).click();
  await expect(playButton(page)).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => started(page)).toEqual({ info: true, count: 1 });
  await expect.poll(() => chordsAsked(page), { timeout: 15_000 }).toBe(3);
});

test("U9-2 a second press stops the play", async ({ page }) => {
  await playThree(page);
  await resetTrace(page);
  await playButton(page).click();
  await expect.poll(() => started(page)).toEqual({ info: true, count: 1 });
  await expect(playButton(page)).toHaveAccessibleName("止める");
  await playButton(page).click();
  await expect(playButton(page)).toHaveAttribute("aria-pressed", "false");
  await expect(playButton(page)).toHaveAccessibleName("弾いたコードを聴く");
  // 120 BPM: three bars take 6 s; after the stop no later chord is asked for.
  await page.waitForTimeout(5000);
  expect(await chordsAsked(page)).toBeLessThan(3);
});

test("U9-3 with no chords the ▶ is pressable and sounds nothing", async ({ page }) => {
  await page.goto("/?p12=midi");
  await page.evaluate(async () => { await (window as typeof window & { __p12Midi: MidiControl }).__p12Midi.connect(); });
  await openLiveMidi(page);
  await resetTrace(page);
  await expect(playButton(page)).toBeEnabled();
  await expect(preview(page).getByTestId("live-midi-mini-save")).toBeDisabled();
  await playButton(page).click();
  await expect(playButton(page)).toHaveAttribute("aria-pressed", "false");
  expect(await started(page)).toEqual({ info: false, count: 0 });
  expect(await chordsAsked(page)).toBe(0);
});

test("U9-4 a new chord or the reset stops the play", async ({ page }) => {
  await playThree(page);
  await playButton(page).click();
  await expect(playButton(page)).toHaveAttribute("aria-pressed", "true");
  await playChord(page, [57, 60, 64], 4);
  await expect(playButton(page)).toHaveAttribute("aria-pressed", "false");
  await playButton(page).click();
  await expect(playButton(page)).toHaveAttribute("aria-pressed", "true");
  await preview(page).getByTestId("live-midi-mini-reset").click();
  await expect(playButton(page)).toHaveAttribute("aria-pressed", "false");
});

test("the 320×200, 420×260 and 720×420 mini panels keep history controls and keys usable", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await playThree(page);

  const panel = preview(page);
  const mini = panel.locator(".lv-live-mini");
  const keys = panel.getByTestId("live-midi-mini-keys");
  const trail = panel.getByTestId("live-midi-mini-trail");
  const latestDelete = panel.getByTestId("live-midi-mini-delete-last");
  for (const { width, height, large } of [
    { width: 320, height: 200, large: false },
    { width: 420, height: 260, large: false },
    { width: 719, height: 420, large: false },
    { width: 720, height: 420, large: true },
  ]) {
    // The desktop controller owns the real window bounds. Resize the actual in-browser preview box here
    // rather than a mock; the large-size rule measures the window before inner padding.
    await panel.evaluate((element, dimensions) => {
      element.style.width = `${dimensions.width}px`;
      element.style.height = `${dimensions.height}px`;
    }, { width, height });
    const bounds = (await mini.boundingBox())!;
    for (const item of [keys, trail, panel.getByTestId("live-midi-mini-reset"), panel.getByTestId("live-midi-mini-save")]) {
      const inside = (await item.boundingBox())!;
      expect(inside.x).toBeGreaterThanOrEqual(bounds.x - 1);
      expect(inside.x + inside.width).toBeLessThanOrEqual(bounds.x + bounds.width + 1);
      expect(inside.y).toBeGreaterThanOrEqual(bounds.y - 1);
      expect(inside.y + inside.height).toBeLessThanOrEqual(bounds.y + bounds.height + 1);
    }
    expect((await keys.boundingBox())!.height >= 72).toBe(large);
    if (width < 520) await expect(latestDelete).toBeHidden();
    else await expect(latestDelete).toBeVisible();
  }
  await latestDelete.click();
  await expect(panel.getByTestId("live-midi-mini-card")).toHaveCount(2);
});

test("the live chord uses a smaller tension without changing the heard chord or keys", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?p12=midi");
  await page.evaluate(async () => { await (window as typeof window & { __p12Midi: MidiControl }).__p12Midi.connect(); });
  await openLiveMidi(page);
  const held = [60, 64, 67, 71];
  // The live label intentionally returns to waiting after release. Sample the
  // root/suffix and piano while the same notes are still physically held.
  await page.evaluate((notes) => (window as typeof window & { __p12Midi: MidiControl }).__p12Midi.emit(notes, true, 0), held);
  await expect(count(page)).toContainText("1 個");
  const label = preview(page).locator(".lv-live-mini-label");
  await expect(label).toHaveText("Cmaj7");
  await expect(label.locator(".lv-chordname-root")).toHaveText("C");
  const relativeSize = await label.locator(".lv-chordname-kind").evaluate((element) =>
    parseFloat(getComputedStyle(element).fontSize) / parseFloat(getComputedStyle(element.parentElement!).fontSize));
  expect(relativeSize).toBeLessThan(0.8);
  await expect(preview(page).getByTestId("live-midi-mini-keys").locator("[data-midi]")).toHaveCount(88);
  await page.evaluate((notes) => (window as typeof window & { __p12Midi: MidiControl }).__p12Midi.emit(notes, false), held);
  await expect(preview(page).getByRole("button", { name: "Cmaj7 を鳴らす" })).toBeVisible();
});
