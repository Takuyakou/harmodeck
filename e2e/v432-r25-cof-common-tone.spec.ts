import { expect, test, type Page } from "@playwright/test";
import { openDojo, type MidiControl } from "./helpers/p12";
import { cofStep3Cadence } from "../src/domain/harmonyLab/circleOfFifths";

/**
 * V432-R G-1 (review #25 の 3): 5度圏の Step 3 は、和声ラボと同じく、共通音を押さえたまま次の和音へ移れる。
 * 前の和音の残りは 0.22 秒（SETTLE_MS）まで間違いにしない。Step 1・2 は今までどおり全部離してから次。
 */
const emit = (page: Page, notes: readonly number[], on = true) =>
  page.evaluate(({ notes, on }) => (window as typeof window & { __p12Midi: MidiControl }).__p12Midi.emit(notes, on), { notes: [...notes], on });
const feedback = (page: Page) => page.getByTestId("harmony-lab-cof-feedback");
const inputs = (page: Page) => page.getByTestId("harmony-lab-cof-inputs");
// C: I = C3 C4 E4 G4, IV = F3 C4 F4 A4 (共通音 C4)。
const [I, IV] = cofStep3Cadence(0).map((step) => step.expectedVoicing);

async function openStep3(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openDojo(page, "midi");
  await page.getByTestId("home-harmony-lab").getByRole("button", { name: "和声ラボ", exact: true }).click();
  await page.getByTestId("harmony-lab-map-cof").click();
  await expect(page.getByTestId("harmony-lab-cof")).toBeVisible();
  await page.getByTestId("cof-partial-3").click();
  await expect(page.getByTestId("harmony-lab-cof")).toHaveAttribute("data-step", "3");
  await expect(inputs(page)).toHaveText("入力 15 / 19");
}
const without = (notes: readonly number[], keep: readonly number[]) => notes.filter((note) => !keep.includes(note));

test("G-1 1: holding the common tone and changing the other keys passes the next chord", async ({ page }) => {
  await openStep3(page);
  await emit(page, I!, true);
  await expect(inputs(page)).toHaveText("入力 16 / 19");
  // C4 stays down; the rest of I comes up and IV's other keys go down.
  await emit(page, without(I!, [60]), false);
  await page.waitForTimeout(60);
  await emit(page, without(IV!, [60]), true);
  await expect(inputs(page)).toHaveText("入力 17 / 19");
  await expect(feedback(page)).toHaveAttribute("data-status", "pass");
});

test("G-1 2: the previous chord's keys up 0.1 s late are forgiven; held 0.3 s they are 余剰音", async ({ page }) => {
  await openStep3(page);
  await emit(page, I!, true);
  await expect(inputs(page)).toHaveText("入力 16 / 19");
  // IV goes down while all of I is still held; E4 and G4 come up 0.1 s later.
  await emit(page, without(IV!, [60]), true);
  await page.waitForTimeout(100);
  await expect(feedback(page)).not.toHaveAttribute("data-status", "wrong");
  await emit(page, without(I!, [60]), false);
  await expect(inputs(page)).toHaveText("入力 17 / 19");
  await expect(feedback(page)).toHaveAttribute("data-status", "pass");

  // V7 goes down while IV is held on: after 0.3 s the leftover is named.
  const V7 = cofStep3Cadence(0)[2]!.expectedVoicing;
  await emit(page, without(V7, IV!), true);
  await page.waitForTimeout(300);
  await expect(feedback(page)).toHaveAttribute("data-status", "wrong");
  await expect(feedback(page)).toContainText("余剰音");
  await expect(feedback(page)).toContainText("を離してください");
  await expect(inputs(page)).toHaveText("入力 17 / 19");
});

test("G-1 3: lifting every key and striking the next chord again still passes", async ({ page }) => {
  await openStep3(page);
  for (const [index, chord] of cofStep3Cadence(0).entries()) {
    await emit(page, chord.expectedVoicing, true);
    await page.waitForTimeout(140);
    await emit(page, chord.expectedVoicing, false);
    await page.waitForTimeout(110);
    if (index < 3) await expect(inputs(page)).toHaveText(`入力 ${16 + index} / 19`);
  }
  await expect(page.getByTestId("cof-clear-detail")).toBeVisible();
});
