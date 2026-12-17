import { expect, test, type Locator, type Page } from "@playwright/test";
import { cofStep1Guide, cofStep2Chords, cofStep3Cadence, startCofSession } from "../src/domain/harmonyLab/circleOfFifths";
import { openDojo, type MidiControl } from "./helpers/p12";

const fileKey = "loop-vault:harmony-lab-v1:data";
const emit = (page: Page, notes: readonly number[], on: boolean) => page.evaluate(({ notes, on }) => {
  (window as typeof window & { __p12Midi: MidiControl }).__p12Midi.emit([...notes], on);
}, { notes, on });

const shownGuide = (keyboard: Locator) => keyboard
  .locator('svg g:is([data-guide-hand="left"], [data-guide-hand="right"])')
  .evaluateAll(keys => keys.map(key => {
    const digit = key.querySelector("[data-finger-label]");
    return {
      midi: Number(key.getAttribute("data-midi-note")),
      hand: key.getAttribute("data-guide-hand"),
      finger: digit?.textContent ?? null,
    };
  }).sort((a, b) => a.midi - b.midi));

for (const size of [{ width: 1440, height: 900 }, { width: 768, height: 640 }]) {
  test(`Paper Circle retains the real final I chord's fingers at ${size.width}×${size.height}`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.addInitScript(() => {
      localStorage.setItem("loop-vault:app-skin:v1", "paper");
      localStorage.setItem("loop-vault:harmony-lab-flow:v1", '{"auto":false}');
    });
    await openDojo(page);
    await page.getByTestId("home-harmony-lab").getByRole("button", { name: "和声ラボ", exact: true }).click();
    await page.getByTestId("harmony-lab-map-cof").click();
    const stage = page.getByTestId("harmony-lab-cof");
    const fKey = stage.getByTestId("cof-strip-key-5");
    if (await fKey.getAttribute("aria-pressed") !== "true") {
      if (await fKey.isVisible()) await fKey.click();
      else if (await stage.getByTestId("cof-wheel-key-5").isVisible()) await stage.getByTestId("cof-wheel-key-5").click();
      else {
        await stage.getByTestId("cof-wheel-trigger").click();
        await page.getByTestId("cof-wheel-modal-key-5").click();
      }
    }
    await expect(stage.getByRole("heading", { name: "F メジャー", exact: true })).toBeVisible();
    const practice = page.getByTestId("harmony-lab-cof-inputs");
    const keyboard = page.getByTestId("harmony-lab-cof-keyboard");
    const ink = keyboard.locator("svg [data-finger-label]");
    const fingering = stage.getByTestId("cof-chord-fingering-toggle");
    const [first, fourth, dominant, final] = cofStep3Cadence(5);
    const inputs = [
      ...cofStep1Guide(startCofSession(5, "circle-fingers-test")).map(note => [note]),
      ...cofStep2Chords(5).map(chord => chord.expectedVoicing),
      first!.expectedVoicing, fourth!.expectedVoicing, dominant!.expectedVoicing,
    ];
    for (const [index, notes] of inputs.entries()) {
      await emit(page, notes, true);
      await expect(practice).toHaveText(`入力 ${index + 1} / 19`);
      await emit(page, notes, false);
    }
    const restart = stage.getByTestId("cof-step1-restart");
    await restart.focus();
    await expect(fingering).toHaveAttribute("aria-pressed", "true");
    await expect(ink).toHaveCount(4);
    const active = await shownGuide(keyboard);
    expect(active.map(({ midi, hand }) => [midi, hand])).toEqual([
      [53, "left"], [65, "right"], [69, "right"], [72, "right"],
    ]);
    expect(active.map(({ finger }) => finger))
      .toEqual(["L5", expect.stringMatching(/^R[1-5]$/), expect.stringMatching(/^R[1-5]$/), expect.stringMatching(/^R[1-5]$/)]);

    await emit(page, final!.expectedVoicing, true);
    await expect(practice).toHaveText("入力 19 / 19");
    await emit(page, final!.expectedVoicing, false);
    await expect(stage.getByTestId("cof-clear-detail")).toHaveText(/F メジャー ・ 通算 1 回/);
    await expect(restart).toBeFocused();
    await expect(stage.getByRole("dialog")).toHaveCount(0);
    await expect(ink).toHaveCount(4);
    expect(await shownGuide(keyboard)).toEqual(active);
    for (const digit of await ink.all()) {
      // Chromium rounds the intersection ratio for scaled SVG text. Check its edges directly too.
      await expect(digit).toBeInViewport({ ratio: 0.99999 });
      const bounds = await digit.boundingBox();
      expect(bounds!.x).toBeGreaterThanOrEqual(0);
      expect(bounds!.y).toBeGreaterThanOrEqual(0);
      expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(size.width);
      expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(size.height);
    }
    const persisted = await page.evaluate(key => localStorage.getItem(key), fileKey);
    expect(JSON.parse(persisted ?? "{}").circleOfFifthsKeys["5"].count).toBe(1);

    await fingering.focus();
    await page.keyboard.press("Space");
    await expect(fingering).toHaveAttribute("aria-pressed", "false");
    await expect(fingering).toBeFocused();
    await expect(ink).toHaveCount(0);
    expect(await shownGuide(keyboard)).toEqual(active.map(item => ({ ...item, finger: null })));
    await page.keyboard.press("Space");
    await expect(fingering).toHaveAttribute("aria-pressed", "true");
    await expect(ink).toHaveCount(4);
    expect(await shownGuide(keyboard)).toEqual(active);
    await expect(practice).toHaveText("入力 19 / 19");
    expect(await page.evaluate(key => localStorage.getItem(key), fileKey)).toBe(persisted);
  });
}
