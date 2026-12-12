import { expect, test } from "@playwright/test";
import { analyzeCurrentMidi, chooseFirstCandidate, loadMidiForPreAnalysis, openApp } from "./helpers/app";
import { createMidiFixture } from "./helpers/midiFixture";

/**
 * V420-UI-3: the parts step's cancel, the fixed song BPM, the folded 詳しい設定 and the folded おすすめの範囲.
 * The tooltip timing is checked in `src/styleGuard.title.test.tsx`; here only what the screen shows.
 */

test("V420-UI-3 1: キャンセル on the parts step goes back to ①, and a new MIDI opens ② again", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp(page);
  await loadMidiForPreAnalysis(page, createMidiFixture({ bars: 12, voiceCount: 3 }), "ui3-cancel.mid");

  const cancel = page.getByTestId("pre-analysis-cancel");
  await expect(cancel).toBeVisible();
  await cancel.click();
  // ① is the capture screen's drop zone again, and the parts step is gone.
  await expect(page.locator("[data-capture-midi-drop-zone]")).toBeVisible();
  await expect(page.locator('[data-capture-stage="pre-analysis"]')).toHaveCount(0);
  await expect(cancel).toHaveCount(0);

  // The same MIDI opens the parts step once more.
  await loadMidiForPreAnalysis(page, createMidiFixture({ bars: 12, voiceCount: 3 }), "ui3-cancel-again.mid");
  await expect(page.getByTestId("pre-analysis-cancel")).toBeVisible();
});

test("V420-UI-3 2 / V434-RUN C: the song's BPM is one editable field in the header's look, and a press opens no list", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp(page);
  await loadMidiForPreAnalysis(page, createMidiFixture({ bars: 12, voiceCount: 3 }), "ui3-bpm.mid");
  await analyzeCurrentMidi(page);

  const tempo = page.getByTestId("correction-tempo");
  await expect(tempo).toBeVisible();
  await expect(tempo).toHaveValue(/^\d+$/);
  const field = page.locator(".lv-cw-tempo[data-look='header']");
  await expect(field.locator(".lv-cw-tempo-label")).toHaveText("曲");
  await expect(field.locator(".lv-cw-tempo-arrows svg")).toHaveCount(1);
  // The old 曲/共通 cells are gone.
  await expect(page.getByTestId("correction-bpm-global")).toHaveCount(0);
  await expect(page.getByTestId("correction-bpm-song")).toHaveCount(0);
  // Pressing the field opens no preset list.
  await field.click();
  await expect(page.getByTestId("global-bpm-popover")).toHaveCount(0);
  // The import screen's number is editable now (the V420-UI-3 fixed number was dropped by the author's decision).
  const before = await tempo.inputValue();
  await tempo.fill(before === "100" ? "101" : "100");
  await tempo.press("Enter");
  await expect(tempo).toHaveValue(before === "100" ? "101" : "100");
});

test("V420-UI-3 3: 詳しい設定 folds, keeps the switch, and says ベースラインも保存 while closed", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp(page);
  await loadMidiForPreAnalysis(page, createMidiFixture({ bars: 12, voiceCount: 3 }), "ui3-advanced.mid");
  await analyzeCurrentMidi(page);
  await chooseFirstCandidate(page);

  const form = page.getByTestId("correction-save-form");
  const toggle = form.getByTestId("correction-save-advanced-toggle");
  await expect(toggle).toBeVisible();
  // Closed at first: the bassline switch is not on screen.
  await expect(form.getByTestId("source-bassline-switch")).toHaveCount(0);
  await toggle.click();
  const switched = form.getByTestId("source-bassline-switch");
  await expect(switched).toBeVisible();
  await switched.click();
  // Fold it again: the switch goes away and the closed row says the bassline is kept too.
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(form.getByTestId("source-bassline-switch")).toHaveCount(0);
  await expect(form.getByTestId("correction-save-advanced-pill")).toHaveText("ベースラインも保存");
});

test("V420-UI-3 4: おすすめの範囲 folds in and out, and the list leaves the DOM when closed", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp(page);
  await loadMidiForPreAnalysis(page, createMidiFixture({ bars: 12, voiceCount: 3 }), "ui3-reco.mid");
  await analyzeCurrentMidi(page);

  const workspace = page.getByTestId("correction-workspace");
  const toggle = workspace.getByTestId("correction-recommended-toggle");
  if (await toggle.getAttribute("aria-expanded") !== "true") await toggle.click();
  await expect(workspace.getByTestId("correction-recommended")).toBeVisible();
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await page.waitForTimeout(250);
  await expect(workspace.getByTestId("correction-recommended")).toHaveCount(0);
});

type Midi = { connect(): Promise<void>; emitAt(notes: number[], receivedAtMs: number, on?: boolean): void };

interface SongRequest { type: string; fromBeat: number; bpm: number; notes: { pitch: number; startBeat: number; velocity: number }[] }
/** The last song request (the E2E build keeps it on window; P10.2 §2). */
const songRequest = (page: import("@playwright/test").Page) => page.evaluate(() => (window as unknown as { __lvWorkspaceSong?: SongRequest }).__lvWorkspaceSong!);

/** V420-REL 1-5 / V434-RUN C: the one 曲 field decides the speed the song is played at. */
test("V420-REL 1-5: the 曲 field decides the playing speed", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp(page);
  // The file's own tempo is 96; the app's 共通 tempo is 120 (the shipped default).
  await loadMidiForPreAnalysis(page, createMidiFixture({ bars: 12, voiceCount: 3, bpm: 96 }), "rel-tempo.mid");
  await analyzeCurrentMidi(page);

  const play = page.getByTestId("correction-play-song");
  const tempo = page.getByTestId("correction-tempo");
  // The song's own tempo.
  await expect(tempo).toHaveValue("96");
  await play.click();
  await expect.poll(async () => (await songRequest(page)).bpm).toBe(96);
  await play.click();
  // A typed number: the same song plays at it (the old 共通 cell is gone).
  await tempo.fill("120");
  await tempo.press("Enter");
  await expect(tempo).toHaveValue("120");
  await play.click();
  await expect.poll(async () => (await songRequest(page)).bpm).toBe(120);
  await play.click();
});

/** V420-UI-3 8: the chips keep their timing — the first waits, the warm ones do not, a hidden one is out of the layout. */
test("V420-UI-3 5: the chips wait 0.5 s first, come at once within a second, and stay off while playing", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp(page);
  await loadMidiForPreAnalysis(page, createMidiFixture({ bars: 12, voiceCount: 3 }), "ui3-tips.mid");
  await analyzeCurrentMidi(page);

  const cssOf = (testId: string, property: string) =>
    page.evaluate(({ id, prop }) => {
      const host = document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
      const tip = host?.querySelector<HTMLElement>(".lv-tip");
      return tip ? getComputedStyle(tip)[prop as never] : "missing";
    }, { id: testId, prop: property });
  const pointAt = async (testId: string) => {
    const box = await page.evaluate((id) => {
      const element = document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
      if (!element) return undefined;
      const rect = element.getBoundingClientRect();
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
    }, testId);
    if (!box) throw new Error(`nothing to point at: ${testId}`);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  };

  // The first chip waits half a second.
  await pointAt("correction-keys-more");
  expect(await cssOf("correction-keys-more", "transitionDelay")).toBe("0.5s");
  await page.waitForTimeout(700);
  expect(await cssOf("correction-keys-more", "opacity")).toBe("1");

  // Within a second the next chip comes at once.
  await pointAt("correction-undo");
  expect(await cssOf("correction-undo", "transitionDelay")).toBe("0s");

  // No chip at all on the title bar's buttons.
  expect(await page.evaluate(() => document.querySelectorAll(".lv-titlebar-button .lv-tip").length)).toBe(0);

  // A MIDI note keeps every chip off for two seconds (playing) — where the E2E fixture provides the keyboard.
  const hasMidi = await page.evaluate(() => Boolean((window as unknown as { __p12Midi?: Midi }).__p12Midi));
  if (hasMidi) {
    await page.evaluate(() => { (window as unknown as { __p12Midi: Midi }).__p12Midi.emitAt([60], performance.now()); });
    await page.waitForTimeout(120);
    expect(await page.evaluate(() => getComputedStyle(document.querySelector<HTMLElement>(".lv-tip")!).display)).toBe("none");
  }
});
