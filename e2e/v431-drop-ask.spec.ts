import { expect, test } from "@playwright/test";
import { analyzeCurrentMidi, dropMidi, loadMidiForPreAnalysis, openApp, openCapture } from "./helpers/app";
import { createMidiFixture } from "./helpers/midiFixture";

/**
 * V431b §1: a MIDI drop onto something already loaded asks 追加する / 入れ替える / やめる; with nothing
 * loaded it reads at once. Both inlets (the Tauri drag event and the browser drop) go through one function.
 */
const actions = ".lv-confirm-actions";

test("V431b §1: with nothing loaded a drop reads at once, with no window", async ({ page }) => {
  test.setTimeout(120_000);
  await openApp(page);
  await openCapture(page);
  await dropMidi(page, createMidiFixture({ voiceCount: 2 }), "first.mid");
  await expect(page.locator('[data-capture-stage="pre-analysis"]')).toBeVisible();
  await expect(page.locator(actions)).toHaveCount(0);
});

test("V431b §1: a drop onto the parts asks, and 追加する keeps both", async ({ page }) => {
  test.setTimeout(120_000);
  await openApp(page);
  await loadMidiForPreAnalysis(page, createMidiFixture({ voiceCount: 2 }), "first.mid");
  const zone = page.locator("[data-capture-midi-drop-zone]:visible").first();
  await dropMidi(page, createMidiFixture({ voiceCount: 1 }), "second.mid");
  await expect(page.locator(actions)).toBeVisible();
  await expect(page.getByText("MIDI を読み込みます", { exact: true })).toBeVisible();
  await expect(page.getByText(/今読み込んでいる first\.mid に、ドロップした second\.mid をどうしますか。/)).toBeVisible();
  await page.getByRole("button", { name: /追加する/ }).click();
  await expect(page.locator(actions)).toHaveCount(0);
  await expect(zone).toContainText("first.mid");
  await expect(zone).toContainText("second.mid");
});

test("V431b §1: 入れ替える keeps only the dropped file, and やめる / Esc change nothing", async ({ page }) => {
  test.setTimeout(180_000);
  await openApp(page);
  await loadMidiForPreAnalysis(page, createMidiFixture({ voiceCount: 2 }), "first.mid");
  const zone = page.locator("[data-capture-midi-drop-zone]:visible").first();
  await dropMidi(page, createMidiFixture({ voiceCount: 1 }), "second.mid");
  await expect(page.locator(actions)).toBeVisible();
  await page.getByRole("button", { name: /入れ替える/ }).click();
  await expect(zone).not.toContainText("first.mid");
  await expect(zone).toContainText("second.mid");

  // やめる by Esc: the session stays as it is.
  await dropMidi(page, createMidiFixture({ voiceCount: 1 }), "third.mid");
  await expect(page.locator(actions)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(actions)).toHaveCount(0);
  await expect(zone).not.toContainText("third.mid");
  await expect(zone).toContainText("second.mid");

  // やめる by its own button: the same.
  await dropMidi(page, createMidiFixture({ voiceCount: 1 }), "fourth.mid");
  await expect(page.locator(actions)).toBeVisible();
  await page.getByRole("button", { name: /やめる/ }).click();
  await expect(page.locator(actions)).toHaveCount(0);
  await expect(zone).toContainText("second.mid");
});

test("V431b §1: replacing an analysis result says what goes and takes it back to the parts", async ({ page }) => {
  test.setTimeout(180_000);
  await openApp(page);
  await loadMidiForPreAnalysis(page, createMidiFixture({ voiceCount: 2 }), "first.mid");
  const zone = page.locator("[data-capture-midi-drop-zone]:visible").first();
  await analyzeCurrentMidi(page);
  await expect(page.getByTestId("correction-workspace")).toBeVisible();
  await dropMidi(page, createMidiFixture({ voiceCount: 1 }), "second.mid");
  await expect(page.locator(actions)).toBeVisible();
  await expect(page.getByText(/入れ替えると、解析の結果と直した所は消えます/)).toBeVisible();
  await page.getByRole("button", { name: /入れ替える/ }).click();
  await expect(page.locator('[data-capture-stage="pre-analysis"]')).toBeVisible();
  await expect(page.getByTestId("correction-workspace")).toHaveCount(0);
  await expect(zone).toContainText("second.mid");
});
