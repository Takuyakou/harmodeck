import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { assertNoHorizontalOverflow } from "./helpers/app";
import { openDojo, type MidiControl } from "./helpers/p12";
import { unit2StepsFor } from "../src/domain/harmonyLab/transpose";
import { getAllUnits, getDrillMeta, getDrillSpec } from "../src/domain/harmonyLab/curriculum/allUnits";
import type { HarmonyKey } from "../src/domain/harmonyLab/types";
import {
  cofStep1Guide, cofStep2Chords, cofStep3Cadence, startCofSession,
} from "../src/domain/harmonyLab/circleOfFifths";

// V432-R H (V431s E-2): the tests of this file run side by side; alone with --workers=6, three runs in a row were green.
test.describe.configure({ mode: "parallel" });


/**
 * P27-01 Phase 1a: the Harmony Lab. The practice stage fits 960×720/1024×720/1280×720 with and without a MIDI keyboard,
 * the 5度圏 warm-up fits 1280×720 with only its running step open, Recall hides every answer, and the Chord Dojo home
 * keeps ガイド練習 and 和声ラボ on one screen at 1440×900.
 * P27-02 Phase 1b: the compact home row, the 12 keys on their own line, the 5度圏 Step 1 row, and Track 1's four units
 * (map, small-task tabs, Unit 2's six forms, Unit 3's nine chords, Unit 4's A/B/C minors) at 1280×720 and 960×720.
 * P27-03: all four tracks (19 units, 64 small tasks) are open; the map is a four-column card grid; the stage carries the
 * grand-staff toggle, the folding principle, the per-card voice-move badges and the hand-coloured keyboard; the 5度圏
 * screen carries the ring SVG, the signature bar and the 1-2-3 step dots.
 */
const SHOTS = "p89-generated/P27-01";
mkdirSync(SHOTS, { recursive: true });
const SHOTS_1B = "p89-generated/P27-02";
mkdirSync(SHOTS_1B, { recursive: true });
const SHOTS_3 = "p89-generated/P27-03";
mkdirSync(SHOTS_3, { recursive: true });
/** P27-03-fix-2 F15〜F17: the map, the home and the three sticky heads. */
const SHOTS_FIX2 = "p89-generated/P27-03-fix-2";
mkdirSync(SHOTS_FIX2, { recursive: true });
/** P27-03-fix-3 G1〜G6: the map's heading and the home's rows. */
const SHOTS_FIX3 = "p89-generated/P27-03-fix-3";
mkdirSync(SHOTS_FIX3, { recursive: true });

// FLOW-01: these tests stay on the lap they play. 自動で次へ (on by default) has its own spec: flow-01-harmony-lab.spec.ts.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem("loop-vault:harmony-lab-flow:v1", JSON.stringify({ auto: false })));
});

const emit = (page: Page, notes: number[], on = true) =>
  page.evaluate(({ notes, on }) => (window as typeof window & { __p12Midi: MidiControl }).__p12Midi.emit(notes, on), { notes, on });

async function playNote(page: Page, note: number): Promise<void> {
  await emit(page, [note], true);
  await page.waitForTimeout(60);
  await emit(page, [note], false);
  await page.waitForTimeout(60);
}

async function playChord(page: Page, notes: readonly number[]): Promise<void> {
  await emit(page, [...notes], true);
  await page.waitForTimeout(140);
  await emit(page, [...notes], false);
  await page.waitForTimeout(110);
}

const boxOf = (page: Page, testId: string) => page.getByTestId(testId).evaluate((element) => {
  const rect = element.getBoundingClientRect();
  return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
});

const expectOnScreen = async (page: Page, testId: string, height: number) => {
  const box = await boxOf(page, testId);
  expect(box.y, `${testId} starts on screen`).toBeGreaterThanOrEqual(-0.5);
  expect(box.y + box.height, `${testId} ends on screen`).toBeLessThanOrEqual(height + 0.5);
};

/** The map (from the home card's title) and one of its units. */
async function openHarmonyMap(page: Page): Promise<void> {
  await page.getByTestId("home-harmony-lab").getByRole("button", { name: "和声ラボ", exact: true }).click();
  await expect(page.getByTestId("harmony-lab-map")).toBeVisible();
}

/** Wherever the test is (home, stage or 5度圏), land on the map. */
async function ensureMap(page: Page): Promise<void> {
  if (await page.getByTestId("harmony-lab-map").isVisible().catch(() => false)) return;
  if (await page.getByTestId("home-harmony-lab").isVisible().catch(() => false)) {
    await openHarmonyMap(page);
    return;
  }
  await page.getByTestId("dojo-back").click();
  await expect(page.getByTestId("harmony-lab-map")).toBeVisible();
}

/** The map's unit card opens the unit; its small tasks are the tabs inside the stage (P27-03 removed the map pills). */
async function openUnit(page: Page, unitId: string): Promise<void> {
  await ensureMap(page);
  await page.getByTestId(`harmony-lab-unit-${unitId}`).click();
  await expect(page.getByTestId("harmony-lab-view")).toBeVisible();
}

async function openDrill(page: Page, unitId: string, drillId: string): Promise<void> {
  await openUnit(page, unitId);
  await page.getByTestId(`harmony-lab-drill-${drillId}`).click();
  await expect(page.getByTestId("harmony-lab-view")).toBeVisible();
}

/** Every step of one Track 1 drill, played exactly as the guide draws it. */
async function playDrill(page: Page, unitId: string, drillId: string, key: HarmonyKey): Promise<void> {
  const spec = getDrillSpec(unitId, drillId, key);
  expect(spec, `${drillId} is in the curriculum`).toBeTruthy();
  for (const step of spec!.steps) await playChord(page, step.expectedVoicing);
  await expect(page.getByTestId("harmony-lab-clear")).toBeVisible();
}

const activeWheelKey = (page: Page) => page.evaluate(() => document.activeElement?.getAttribute("data-wheel-key") ?? null);

const recordOf = (page: Page) => page.evaluate(() => {
  const raw = localStorage.getItem("loop-vault:harmony-lab-v1:data");
  return raw === null ? null : JSON.parse(raw) as {
    fileVersion: number;
    units: Record<string, { drills: Record<string, {
      guidedDoneKeys: number[];
      recallDoneKeys: number[];
      passes?: { key: number; at: string; kind: "same-day" | "delay" | "review" | "check" }[];
      sameDayCompletedAt?: string;
      delayFrom?: string;
      delayKey?: number;
      masteredAt?: string;
      checkedAt?: string;
      review?: { key: number; since: string };
      freePracticedAt?: string;
    }> }>;
    circleOfFifthsKeys: Record<string, { count: number; lastSessionId?: string }>;
    lastResume?: { unitId: string; drillId: string; key: number; mode: string };
  };
});

test.describe("P27-01 §5-1: the stage at 960/1024/1280 × MIDI / no MIDI", () => {
  for (const size of [{ width: 960, height: 720 }, { width: 1024, height: 720 }, { width: 1280, height: 720 }]) {
    for (const mode of ["midi", "no-midi"] as const) {
      test(`${size.width}×${size.height} with ${mode} keeps the card, the feedback and the keyboard on screen`, async ({ page }) => {
        test.setTimeout(90_000);
        const pageErrors: string[] = [];
        page.on("pageerror", (error) => pageErrors.push(error.message));
        await page.setViewportSize(size);
        await openDojo(page, mode);
        await page.getByTestId("home-harmony-lab-resume").click();
        await expect(page.getByTestId("harmony-lab-view")).toBeVisible();
        await assertNoHorizontalOverflow(page);
        for (const id of ["harmony-lab-card-0", "harmony-lab-feedback", "harmony-lab-keyboard"]) {
          await expect(page.getByTestId(id), `${id} is visible`).toBeVisible();
          await expectOnScreen(page, id, 720);
        }
        if (mode === "no-midi") {
          await expect(page.getByTestId("midi-required-notice")).toBeVisible();
          await expect(page.getByTestId("midi-required-notice")).toContainText("MIDI");
          // A/B listening is not blocked by the missing keyboard.
          await page.getByTestId("harmony-lab-example-A").click();
          await page.waitForTimeout(250);
          await page.getByTestId("harmony-lab-example-B").click();
          await page.waitForTimeout(250);
          await expect(page.getByTestId("harmony-lab-view")).toBeVisible();
          if (size.width === 960) await page.screenshot({ path: `${SHOTS}/03-unit2-guided-960x720-nomidi.png` });
        } else {
          await expect(page.getByTestId("midi-required-notice")).toHaveCount(0);
          const first = unit2StepsFor(0, "major")[0]!;
          await playChord(page, first.expectedVoicing);
          await expect(page.getByTestId("harmony-lab-card-1")).toHaveAttribute("data-current", "true");
          if (size.width === 1280) await page.screenshot({ path: `${SHOTS}/02-unit2-guided-1280x720.png` });
        }
        expect(pageErrors, "no page error").toEqual([]);
      });
    }
  }
});

test("P27-01 §5-2: 続きから, the MIDI settings round trip and the fresh attempt after it", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await openDojo(page, "midi");

  // The card's title opens the map; the map's Unit 2 opens the drill.
  await page.getByTestId("home-harmony-lab").getByRole("button", { name: "和声ラボ", exact: true }).click();
  await expect(page.getByTestId("harmony-lab-map")).toBeVisible();
  await expect(page.getByTestId("harmony-lab-unit-dominant-seventh")).toContainText("UNIT 2");
  await expect(page.getByTestId("harmony-lab-unit-dominant-seventh")).toContainText("未着手");
  await page.getByTestId("harmony-lab-unit-dominant-seventh").click();
  await expect(page.getByTestId("harmony-lab-view")).toBeVisible();

  // The drill opens on the day's first guide key (C); 見本なしで弾く opens the same key without a model.
  await expect(page.getByTestId("harmony-lab-stage-1")).toHaveAttribute("data-state", "current");
  const steps = unit2StepsFor(0, "major");
  await page.getByTestId("harmony-lab-stage-2").click();
  await expect(page.getByTestId("harmony-lab-phase")).toHaveAttribute("data-phase", "same-day-recall");
  await expect(page.getByTestId("harmony-lab-phase")).toContainText("C");
  await playChord(page, steps[0]!.expectedVoicing);
  await playChord(page, steps[1]!.expectedVoicing);
  await expect(page.getByTestId("harmony-lab-card-2")).toHaveAttribute("data-current", "true");

  // Reveal, hide again: the assisted flag stays for this attempt.
  await page.getByTestId("harmony-lab-reveal-toggle").click();
  await expect(page.getByTestId("harmony-lab-assisted")).toContainText("今回のみ練習・記録対象外");
  await expect(page.getByTestId("harmony-lab-staff").locator("[data-score-midi]").first()).toBeVisible();
  await page.getByTestId("harmony-lab-reveal-toggle").click();
  await expect(page.getByTestId("harmony-lab-assisted")).toContainText("今回のみ練習・記録対象外");
  await expect(page.getByTestId("harmony-lab-staff").locator("[data-score-midi]")).toHaveCount(0);
  await expect(page.getByTestId("harmony-lab-card-2")).toHaveAttribute("data-current", "true");

  // MIDI settings and back: the position and the assisted flag are still there.
  await page.getByTestId("harmony-lab-view").getByRole("button", { name: "MIDI 設定" }).click();
  await expect(page.getByTestId("midi-panel")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("midi-panel")).toBeHidden();
  await expect(page.getByTestId("harmony-lab-card-2")).toHaveAttribute("data-current", "true");
  await expect(page.getByTestId("harmony-lab-assisted")).toBeVisible();

  // Home and map read the same resume target.
  await page.getByTestId("dojo-back").click();
  await expect(page.getByTestId("harmony-lab-map")).toBeVisible();
  await page.getByTestId("dojo-back").click();
  await expect(page.getByTestId("home-harmony-lab")).toBeVisible();
  await expect(page.getByTestId("home-harmony-lab-resume-text")).toContainText("Unit 2");
  await expect(page.getByTestId("home-harmony-lab-resume-text")).toContainText("キー C");
  await expect(page.getByTestId("home-harmony-lab-resume-text")).toContainText("記憶で弾く");
  await expect(page.getByTestId("home-harmony-lab-resume")).toHaveText("続きから");

  // 続きから starts a fresh attempt at the head, with no assisted flag; no lap is recorded yet, so it is the guide.
  await page.getByTestId("home-harmony-lab-resume").click();
  await expect(page.getByTestId("harmony-lab-card-0")).toHaveAttribute("data-current", "true");
  await expect(page.getByTestId("harmony-lab-assisted")).toHaveCount(0);
  await expect(page.getByTestId("harmony-lab-phase")).toHaveAttribute("data-phase", "same-day-guide");

  // A self-completed no-model lap of C records that same-day key.
  await page.getByTestId("harmony-lab-stage-2").click();
  await expect(page.getByTestId("harmony-lab-phase")).toHaveAttribute("data-phase", "same-day-recall");
  for (const step of steps) await playChord(page, step.expectedVoicing);
  await expect(page.getByTestId("harmony-lab-clear")).toBeVisible();
  const record = await recordOf(page);
  expect(record?.units["dominant-seventh"]?.drills["major-form1"]?.passes?.some((entry) => entry.kind === "same-day" && entry.key === 0)).toBe(true);

  // The home card says the same thing.
  await page.getByTestId("dojo-back").click();
  await expect(page.getByTestId("harmony-lab-map")).toBeVisible();
  await page.getByTestId("dojo-back").click();
  await expect(page.getByTestId("home-harmony-lab")).toContainText("Unit 2");
  await expect(page.getByTestId("home-harmony-resume-keys")).toHaveText("当日 1/2 キー");
});

test("P27-01 §5-3: Recall hides every answer", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await openDojo(page, "midi");
  await page.getByTestId("home-harmony-lab-resume").click();
  await expect(page.getByTestId("harmony-lab-view")).toBeVisible();
  const keyboard = page.getByTestId("harmony-lab-keyboard");

  // Guided: the production finger labels are on the keys (V420: 運指 is always on while the model is shown).
  await expect(keyboard.locator("[data-finger-label]").first()).toBeVisible();
  const guidedLabels = await keyboard.locator("[data-finger-label]").count();
  expect(guidedLabels).toBeGreaterThan(0);

  // Recall before the answer: cards, staff, note names and finger labels all stay hidden, even while sounding.
  await page.getByTestId("harmony-lab-stage-2").click();
  await expect(page.getByTestId("harmony-lab-phase")).toHaveAttribute("data-phase", "same-day-recall");
  await expect(page.getByTestId("harmony-lab-card-1")).not.toContainText("7");
  await expect(page.getByTestId("harmony-lab-staff").locator("[data-score-midi]")).toHaveCount(0);
  await expect(page.getByTestId("harmony-lab-resolve-note")).toHaveCount(0);
  await expect(keyboard.locator("[data-finger-label]")).toHaveCount(0);
  await expect(keyboard.locator("[data-answer-marker]")).toHaveCount(0);
  await expect(page.getByTestId("harmony-lab-hands")).not.toContainText("左手（最低音）");
  // V420 2-4: a no-model lap cannot be heard, so neither the model button nor a hidden card opens the answer.
  await expect(page.getByTestId("harmony-lab-play-model")).toBeDisabled();
  await expect(page.getByTestId("harmony-lab-card-1")).toBeDisabled();
  await page.waitForTimeout(300);
  await expect(page.getByTestId("harmony-lab-staff").locator("[data-score-midi]")).toHaveCount(0);
  await expect(page.getByTestId("harmony-lab-resolve-note")).toHaveCount(0);
  await expect(keyboard.locator("[data-finger-label]")).toHaveCount(0);
  await expect(keyboard.locator("[data-answer-marker]")).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}/04-unit2-recall-1280x720.png` });

  // 答えを見る reveals them all; 答えを隠す hides them again and keeps the assisted flag.
  await page.getByTestId("harmony-lab-reveal-toggle").click();
  await expect(page.getByTestId("harmony-lab-staff").locator("[data-score-midi]").first()).toBeVisible();
  await expect(page.getByTestId("harmony-lab-resolve-note")).toBeVisible();
  await expect(keyboard.locator("[data-finger-label]").first()).toBeVisible();
  await page.getByTestId("harmony-lab-reveal-toggle").click();
  await expect(page.getByTestId("harmony-lab-staff").locator("[data-score-midi]")).toHaveCount(0);
  await expect(page.getByTestId("harmony-lab-assisted")).toContainText("今回のみ練習・記録対象外");
});

test("P27-01 §5-4: the 5度圏 warm-up — wheel keys, fingerings, 19 inputs and the one recording", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await openDojo(page, "midi");
  await page.getByTestId("home-harmony-lab").getByRole("button", { name: "和声ラボ", exact: true }).click();
  await page.getByTestId("harmony-lab-map-cof").click();
  await expect(page.getByTestId("harmony-lab-cof")).toBeVisible();
  await assertNoHorizontalOverflow(page);
  await expect(page.getByTestId("harmony-lab-cof-keyboard")).toBeVisible();
  await expectOnScreen(page, "harmony-lab-cof-keyboard", 720);
  await expectOnScreen(page, "harmony-lab-cof-feedback", 720);
  // WARM-01: only the running step's cards are shown; the three steps are one line (the other two start a part practice).
  await expect(page.getByTestId("cof-step-dots").locator("li[data-current]")).toHaveCount(1);
  await expect(page.getByTestId("cof-cards").locator(".hl-card")).toHaveCount(8);
  await page.screenshot({ path: `${SHOTS}/05-cof-wheel-1280x720.png` });

  // Tab reaches the wheel, the arrow keys move the focus, Enter selects the key.
  await page.getByTestId("dojo-back").focus();
  let reachedWheel = false;
  // WARM-01: the wheel stands on the right, after the steps and the eight cards.
  for (let press = 0; press < 24; press += 1) {
    await page.keyboard.press("Tab");
    if ((await activeWheelKey(page)) !== null) { reachedWheel = true; break; }
  }
  expect(reachedWheel, "Tab reaches the wheel").toBe(true);
  expect(await activeWheelKey(page)).toBe("0");
  await page.keyboard.press("ArrowRight");
  expect(await activeWheelKey(page)).toBe("7");
  await expect(page.getByTestId("cof-wheel-key-0")).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("cof-wheel-key-7")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("cof-wheel-key-0")).toHaveAttribute("aria-pressed", "false");

  // Back to C; the Step 1 standard fingering starts on the right hand.
  await page.getByTestId("cof-wheel-key-0").click();
  await expect(page.getByTestId("cof-wheel-key-0")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("cof-fingering-hand-right")).toHaveAttribute("aria-pressed", "true");
  const fingersOf = async () => Promise.all([0, 1, 2, 3, 4, 5, 6, 7].map((index) => page.getByTestId(`cof-scale-finger-${index}`).innerText()));
  expect((await fingersOf()).join("-")).toBe("1-2-3-1-2-3-4-5");
  await expect(page.getByTestId("harmony-lab-cof-keyboard").locator("[data-finger-label]")).toHaveCount(8);
  await page.getByTestId("cof-fingering-hand-left").click();
  expect((await fingersOf()).join("-")).toBe("5-4-3-2-1-3-2-1");
  await expect(page.getByTestId("cof-fingering-hand-right")).toHaveAttribute("aria-pressed", "false");
  await page.getByTestId("cof-fingering-hand-right").click();

  // A partial session never records.
  await page.getByTestId("cof-partial-3").click();
  await expect(page.getByTestId("harmony-lab-cof").locator(".hl-assisted")).toContainText("今回のみ練習・記録対象外");
  for (const step of cofStep3Cadence(0)) await playChord(page, step.expectedVoicing);
  await expect(page.getByTestId("harmony-lab-cof-feedback")).toContainText("記録対象外");
  expect(await recordOf(page)).toBeNull();

  // A full pass: 8 + 7 + 4 = 19 inputs.
  await page.getByRole("button", { name: "最初から通し練習" }).first().click();
  await expect(page.getByTestId("harmony-lab-cof").locator(".hl-assisted")).toHaveCount(0);
  const scale = cofStep1Guide(startCofSession(0, "e2e"));
  for (const note of scale.slice(0, 4)) await playNote(page, note);
  await expect(page.getByTestId("harmony-lab-cof").locator(".lv-card-mark")).toHaveCount(4);
  for (const note of scale.slice(4)) await playNote(page, note);
  await expect(page.getByTestId("harmony-lab-cof")).toHaveAttribute("data-step", "2");
  await expect(page.getByTestId("harmony-lab-cof-inputs")).toHaveText("入力 8 / 19");

  // Step 2/3 chord fingering is on by default and can be switched off.
  await expect(page.getByTestId("cof-chord-fingering-toggle")).toBeVisible();
  await expect(page.getByTestId("harmony-lab-cof-keyboard").locator("[data-finger-label]").first()).toBeVisible();
  await page.getByTestId("cof-chord-fingering-toggle").click();
  await expect(page.getByTestId("harmony-lab-cof-keyboard").locator("[data-finger-label]")).toHaveCount(0);
  await page.getByTestId("cof-chord-fingering-toggle").click();
  await expect(page.getByTestId("harmony-lab-cof-keyboard").locator("[data-finger-label]").first()).toBeVisible();

  const triads = cofStep2Chords(0);
  for (const [index, chord] of triads.entries()) {
    await playChord(page, chord.expectedVoicing);
    if (index === 2) await expect(page.getByTestId("harmony-lab-cof").locator(".lv-card-mark")).toHaveCount(3);
  }
  await expect(page.getByTestId("harmony-lab-cof")).toHaveAttribute("data-step", "3");
  await expect(page.getByTestId("harmony-lab-cof-inputs")).toHaveText("入力 15 / 19");
  for (const step of cofStep3Cadence(0)) await playChord(page, step.expectedVoicing);
  await expect(page.getByTestId("harmony-lab-cof-inputs")).toHaveText("入力 19 / 19");
  await expect(page.getByTestId("harmony-lab-cof-feedback")).toContainText("19入力を完走");
  const record = await recordOf(page);
  expect(record?.circleOfFifthsKeys["0"]?.count).toBe(1);
  await expect(page.getByTestId("harmony-lab-cof")).toContainText("通算 1 回");
  await expect(page.getByTestId("cof-wheel-key-0")).toHaveAttribute("data-freshness", "fresh");
  await expect(page.getByTestId("harmony-lab-cof").locator(".lv-card-mark").first()).toBeVisible();
});

test("P27-01 §5-5: the home at 1440×900 keeps ガイド練習 and 和声ラボ on one screen, with no drill stage links", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openDojo(page, "no-midi");
  const home = page.getByTestId("dojo-home");
  await expect(home.getByTestId("home-harmony-lab")).toBeVisible();
  await expect(home.locator('[data-testid^="home-drill-stage-"]')).toHaveCount(0);
  await expect(home.getByTestId("home-ear-records")).toBeVisible();
  await expectOnScreen(page, "home-guide", 900);
  await expectOnScreen(page, "home-harmony-lab", 900);
  expect(await page.evaluate(() => document.getElementById("main-content")!.scrollTop)).toBe(0);
  await assertNoHorizontalOverflow(page);
  await page.screenshot({ path: `${SHOTS}/01-home-card-1440x900.png` });

  // The 1280×720 shot scrolls the two cards into view (the page itself may scroll at that size).
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.reload();
  await page.locator('[data-nav="chord-dojo"]').click();
  await expect(page.getByTestId("dojo-home")).toBeVisible();
  await page.getByTestId("home-harmony-lab").scrollIntoViewIfNeeded();
  await page.evaluate(() => document.getElementById("main-content")!.scrollTo({ top: document.getElementById("main-content")!.scrollHeight }));
  // V431s E-5: wait for the page to reach the bottom instead of a fixed 120ms before the shot.
  await expect.poll(() => page.evaluate(() => {
    const main = document.getElementById("main-content")!;
    return main.scrollTop + main.clientHeight >= main.scrollHeight - 1;
  })).toBe(true);
  await page.screenshot({ path: `${SHOTS}/01-home-card-1280.png` });
});

// ---------------------------------------------------------------------------------------------------------------------
// P27-02 Phase 1b: the compact home row, the 12-key line, the 5度圏 Step 1 row and Track 1's Units 1–4.
// ---------------------------------------------------------------------------------------------------------------------

test("P27-02 §5-2-1: the home at 1440×900 — equal compact rows, the mint CTA on the right, both wide cards on screen", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openDojo(page, "no-midi");
  await expect(page.getByTestId("home-midi-banner")).toBeVisible();

  // The first row is the same height as the second one, and the home card's next/range lines are gone.
  // P27-03-fix-3 G6: at 1440 and up the two rows stretch to the right column's height (187 at 1440×900).
  const standard = await boxOf(page, "home-standard");
  const master = await boxOf(page, "home-master");
  expect(Math.round(standard.height)).toBe(Math.round(master.height));
  expect(master.height).toBeLessThanOrEqual(188);
  await expect(page.getByTestId("home-master-next")).toHaveCount(0);
  await expect(page.getByTestId("home-master").getByTestId("master-range-label")).toHaveCount(0);
  await expect(page.getByTestId("home-master-count")).toHaveText("0 / 48");

  // 和声ラボ: four track tiles (all open now), the Track 1 progress, and the mint CTA at the card's right edge.
  const harmony = page.getByTestId("home-harmony-lab");
  await expect(harmony.locator(".dojo-home-harmony-tracks > li")).toHaveCount(4);
  await expect(harmony.locator('.dojo-home-harmony-tracks > li[data-state="open"]')).toHaveCount(4);
  await expect(page.getByTestId("home-harmony-mastery")).toContainText("小課題 0/16");
  await expect(page.getByTestId("home-harmony-lab-resume")).toHaveText("始める");
  const go = page.getByTestId("home-harmony-lab-resume");
  await expect(go).toHaveCSS("background-color", "rgb(66, 216, 198)");
  expect(await go.evaluate((element) => getComputedStyle(element).backgroundColor)).not.toBe("rgba(0, 0, 0, 0)");
  await expect(go).not.toHaveAttribute("data-primary");
  const card = await boxOf(page, "home-harmony-lab");
  const button = await boxOf(page, "home-harmony-lab-resume");
  expect(Math.abs(button.x + button.width - (card.x + card.width - 17)), "the CTA sits at the card's right edge").toBeLessThanOrEqual(2);
  await expect(page.getByTestId("home-harmony-lab-map")).toBeVisible();
  await expect(page.getByTestId("home-harmony-lab-cof")).toHaveCount(0);

  // No vertical scroll: ガイド練習 and 和声ラボ both end inside 900.
  expect(await page.evaluate(() => document.getElementById("main-content")!.scrollTop)).toBe(0);
  await expectOnScreen(page, "home-guide", 900);
  await expectOnScreen(page, "home-harmony-lab", 900);
  await assertNoHorizontalOverflow(page);
  await page.screenshot({ path: `${SHOTS_1B}/01-home-1440x900.png` });
});

for (const width of [1280, 960]) {
  test(`P27-02 §5-2-2: the 12 keys are all visible and pressable at ${width}×720`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width, height: 720 });
    await openDojo(page, "midi");
    await page.getByTestId("home-harmony-lab-resume").click();
    await expect(page.getByTestId("harmony-lab-view")).toBeVisible();
    // V420: the 12 keys live on the 自由練習 screen only.
    await page.getByTestId("harmony-lab-free").click();
    await expect(page.getByTestId("harmony-lab-key-note")).toContainText("自由練習（記録しません）");
    for (let index = 0; index < 12; index += 1) {
      const key = page.getByTestId(`harmony-lab-key-${index}`);
      await expect(key, `key ${index} is visible`).toBeVisible();
      const box = await boxOf(page, `harmony-lab-key-${index}`);
      expect(box.x, `key ${index} starts inside the window`).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, `key ${index} ends inside the window`).toBeLessThanOrEqual(width + 0.5);
      expect(box.y, `key ${index} is on screen`).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height, `key ${index} is on screen`).toBeLessThanOrEqual(720);
    }
    // the day's two keys carry the mark (never colour alone)
    let recommended = 0;
    for (let index = 0; index < 12; index += 1) {
      if (await page.getByTestId(`harmony-lab-key-${index}`).getAttribute("data-recommended") === "true") recommended += 1;
    }
    expect(recommended).toBe(2);
    // the keys at the back of the row still switch the practice key
    await page.getByTestId("harmony-lab-key-8").click();
    await expect(page.getByTestId("harmony-lab-key-8")).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("harmony-lab-key-note")).toContainText("A♭");
    await page.getByTestId("harmony-lab-key-11").click();
    await expect(page.getByTestId("harmony-lab-key-11")).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("harmony-lab-key-note")).toContainText("B");
    await expect(page.getByTestId("harmony-lab-key-8")).toHaveAttribute("aria-pressed", "false");
    await assertNoHorizontalOverflow(page);
  });
}

test("P27-02 §5-2-3: 5度圏 Step 1's eight note cards stand on one row at 1280×720", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await openDojo(page, "midi");
  await page.getByTestId("home-harmony-lab").getByRole("button", { name: "和声ラボ", exact: true }).click();
  await page.getByTestId("harmony-lab-map-cof").click();
  await expect(page.getByTestId("harmony-lab-cof")).toBeVisible();
  const cards = await page.locator('[data-testid="cof-cards"] .hl-card').evaluateAll((elements) => elements.map((element) => {
    const rect = element.getBoundingClientRect();
    return { y: Math.round(rect.y), right: rect.right };
  }));
  expect(cards).toHaveLength(8);
  expect(new Set(cards.map((card) => card.y)).size, "the 8 cards are one row").toBe(1);
  for (const card of cards) expect(card.right).toBeLessThanOrEqual(1280 + 0.5);
  await expectOnScreen(page, "harmony-lab-cof-feedback", 720);
  await expectOnScreen(page, "harmony-lab-cof-keyboard", 720);
  await page.screenshot({ path: `${SHOTS_1B}/07-cof-step1-1row-1280x720.png` });
});

test("P27-02 §5-2-4a: Track 1's map opens Units 1–4; Unit 1's 3 small tasks play through", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await openDojo(page, "midi");
  await openHarmonyMap(page);
  for (const unitId of ["triad-foundation", "dominant-seventh", "voice-leading-principles", "minor-scales-in-practice"]) {
    await expect(page.getByTestId(`harmony-lab-unit-${unitId}`), `${unitId} is on the map`).toBeVisible();
  }
  // P27-03: all four tracks are open — the old 「順次追加予定」 line and the closed Track 2〜4 cards are gone.
  await expect(page.getByTestId("harmony-lab-map").getByText("順次追加予定")).toHaveCount(0);
  await expect(page.getByTestId("harmony-lab-unit-triad-inversions")).toBeVisible();
  await expect(page.getByTestId("harmony-lab-unit-dominant-tensions")).toBeVisible();
  await page.screenshot({ path: `${SHOTS_1B}/02-map-track1-1280x720.png` });

  await page.getByTestId("harmony-lab-unit-triad-foundation").click();
  await expect(page.getByTestId("harmony-lab-view")).toBeVisible();
  await expect(page.locator(".hl-head-main h1")).toContainText("I – IV – I");
  await expect(page.getByTestId("harmony-lab-stage-1")).toHaveAttribute("data-state", "current");
  // A/B: the pedal bass vs the moving bass, both drawn from the same upper three notes.
  await expect(page.getByTestId("harmony-lab-example-A")).toContainText("ペダルベース");
  await expect(page.getByTestId("harmony-lab-example-B")).toContainText("バス移動");
  await page.getByTestId("harmony-lab-example-A").click();
  await page.waitForTimeout(250);
  await page.getByTestId("harmony-lab-example-B").click();
  await page.waitForTimeout(250);
  await expect(page.getByTestId("harmony-lab-card-0")).toHaveAttribute("data-current", "true");
  await page.screenshot({ path: `${SHOTS_1B}/03-unit1-triads-1280x720.png` });

  await playDrill(page, "triad-foundation", "i-iv-i", 0);
  const record = await recordOf(page);
  expect(record?.lastResume).toMatchObject({ unitId: "triad-foundation", drillId: "i-iv-i", key: 0, mode: "guided" });
  // The unit's other two small tasks are one tab away and stay in the same key.
  await page.getByTestId("harmony-lab-drill-i-v-i").click();
  await expect(page.locator(".hl-head-main h1")).toContainText("I – V – I");
  await expect(page.getByTestId("harmony-lab-phase")).toContainText("C");
});

test("P27-02 §5-2-4b: Unit 2's メジャー/マイナー × 形 1〜3 tabs", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await openDojo(page, "midi");
  await openHarmonyMap(page);
  await page.getByTestId("harmony-lab-unit-dominant-seventh").click();
  await expect(page.locator(".hl-head-main h1")).toContainText("メジャー 形 1");
  await expect(page.getByTestId("harmony-lab-drill-major-form1")).toHaveCount(0);

  await page.getByTestId("harmony-lab-form-2").click();
  await expect(page.locator(".hl-head-main h1")).toContainText("メジャー 形 2");
  await expect(page.getByTestId("harmony-lab-form-2")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("harmony-lab-tonality-major")).toHaveAttribute("aria-checked", "true");
  await page.screenshot({ path: `${SHOTS_1B}/04-unit2-form2-1280x720.png` });

  await playDrill(page, "dominant-seventh", "major-form2", 0);
  let record = await recordOf(page);
  expect(record?.lastResume).toMatchObject({ unitId: "dominant-seventh", drillId: "major-form2", key: 0, mode: "guided" });
  expect(record?.units["dominant-seventh"]?.drills["major-form1"]?.passes ?? []).toEqual([]);

  await page.getByTestId("harmony-lab-tonality-minor").click();
  await expect(page.locator(".hl-head-main h1")).toContainText("マイナー 形 2");
  await page.getByTestId("harmony-lab-form-1").click();
  await expect(page.locator(".hl-head-main h1")).toContainText("マイナー 形 1");
  const next = page.getByTestId("harmony-lab-form-2");
  await expect(next, "the form tabs are the way on to the next form").toHaveAttribute("aria-pressed", "false");
  await next.click();
  await expect(page.locator(".hl-head-main h1")).toContainText("マイナー 形 2");
  await expect(page.getByTestId("harmony-lab-tonality-minor")).toHaveAttribute("aria-checked", "true");
  record = await recordOf(page);
  expect(record?.lastResume).toMatchObject({ unitId: "dominant-seventh", drillId: "minor-form2", mode: "guided" });
});

test("P27-02 §5-2-4c: Unit 3's nine chords fit 1280×720 and play through, including the step 8 restrike", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await openDojo(page, "midi");
  await openDrill(page, "voice-leading-principles", "nine-chord-flow");
  await expect(page.locator(".hl-head-main h1")).toContainText("総合 9 コード進行");
  await expect(page.locator(".hl-cards > .hl-card")).toHaveCount(9);
  const rows = await page.locator(".hl-cards > .hl-card").evaluateAll((elements) => new Set(elements.map((element) => Math.round(element.getBoundingClientRect().y))).size);
  // CARD-01: one row that slides sideways (the page itself never scrolls sideways).
  expect(rows, "the nine cards are one row").toBe(1);
  await expectOnScreen(page, "harmony-lab-card-8", 720);
  await expectOnScreen(page, "harmony-lab-feedback", 720);
  await expectOnScreen(page, "harmony-lab-keyboard", 720);
  await assertNoHorizontalOverflow(page);
  await page.screenshot({ path: `${SHOTS_1B}/05-unit3-9chord-1280x720.png` });

  // Steps 7 → 8 keep the bass on G2 and still need a fresh strike; the whole line then closes on I.
  const spec = getDrillSpec("voice-leading-principles", "nine-chord-flow", 0)!;
  expect(spec.steps[7]!.requiresFreshStrike).toBe(true);
  expect(spec.steps[7]!.expectedVoicing[0]).toBe(spec.steps[6]!.expectedVoicing[0]);
  for (const step of spec.steps) await playChord(page, step.expectedVoicing);
  await expect(page.getByTestId("harmony-lab-clear")).toBeVisible();
  const record = await recordOf(page);
  expect(record?.lastResume).toMatchObject({ unitId: "voice-leading-principles", drillId: "nine-chord-flow", key: 0, mode: "guided" });
});

test("P27-02 §5-2-4d: Unit 4's A/B/C minors, the fixed tonality, and the Recall mask that hides C too", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await openDojo(page, "midi");
  await openDrill(page, "minor-scales-in-practice", "harmonic-minor");
  // The unit's tonality is fixed per drill: no contradictory メジャー/マイナー toggle.
  await expect(page.getByTestId("harmony-lab-tonality-major")).toHaveCount(0);
  await expect(page.getByTestId("harmony-lab-tonality-minor")).toHaveCount(0);
  // A / B / C are the unit's three minors, all three on the band.
  await expect(page.getByTestId("harmony-lab-example-A")).toContainText("自然的短音階");
  await expect(page.getByTestId("harmony-lab-example-B")).toContainText("和声的短音階");
  await expect(page.getByTestId("harmony-lab-example-C")).toContainText("旋律的短音階");
  const examples = await page.locator('[data-testid^="harmony-lab-example-"]').evaluateAll((elements) => elements
    .filter((element) => !/-chord-\d+$/.test(element.getAttribute("data-testid") ?? ""))
    .map((element) => Math.round(element.getBoundingClientRect().top)));
  expect(new Set(examples).size, "the three examples share one row").toBe(1);
  await page.screenshot({ path: `${SHOTS_1B}/06-unit4-minor-1280x720.png` });

  // P27-03-fix-2 F13: the unit recommends Cm first; V420 removed the key picker, so the stage plays that key.
  await playDrill(page, "minor-scales-in-practice", "harmonic-minor", 0);
  let record = await recordOf(page);
  expect(record?.lastResume).toMatchObject({ unitId: "minor-scales-in-practice", drillId: "harmonic-minor", key: 0, mode: "guided" });

  await page.getByTestId("harmony-lab-drill-mixed-minor-line").click();
  await expect(page.locator(".hl-head-main h1")).toContainText("実戦混用");
  await expect(page.getByTestId("harmony-lab-phase")).toContainText("C");
  await playDrill(page, "minor-scales-in-practice", "mixed-minor-line", 0);
  record = await recordOf(page);
  expect(record?.lastResume).toMatchObject({ unitId: "minor-scales-in-practice", drillId: "mixed-minor-line", key: 0, mode: "guided" });

  // Recall before the answer: all three examples (C included) hide their names, notes and the explanation.
  await page.getByTestId("harmony-lab-stage-2").click();
  await expect(page.getByTestId("harmony-lab-phase")).toHaveAttribute("data-phase", "same-day-recall");
  await expect(page.getByTestId("harmony-lab-example-A")).toContainText("例 A を聴く");
  await expect(page.getByTestId("harmony-lab-example-C")).toContainText("例 C を聴く");
  await expect(page.getByTestId("harmony-lab-compare")).not.toContainText("旋律的短音階");
  await expect(page.getByTestId("harmony-lab-compare")).not.toContainText("自然的短音階");
  await expect(page.getByTestId("harmony-lab-example-A-chord-0")).toContainText("?");
  await expect(page.getByTestId("harmony-lab-card-0")).toContainText("?");
  await expect(page.getByTestId("harmony-lab-compare").locator(".hl-compare-principle")).toHaveCount(0);
});

// ---------------------------------------------------------------------------------------------------------------------
// P27-03: all four tracks, the four-column map, the six mockup visual controls, and Track 2–4 practice.
// ---------------------------------------------------------------------------------------------------------------------

/** The dojo-appearance guidance circles' fill colours: orange for the left hand, cyan for the right (control ①). */
const markerFills = (page: Page, keyboard: string) => page.getByTestId(keyboard)
  .locator("[data-answer-marker]")
  .evaluateAll((elements) => [...new Set(elements.map((element) => element.getAttribute("fill")))].sort());

test("P27-03 §5-1: the home at 1440×900 opens all four tracks and the unit-list link", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openDojo(page, "no-midi");
  const harmony = page.getByTestId("home-harmony-lab");
  await expect(harmony).toBeVisible();
  await expect(harmony.locator(".dojo-home-harmony-tracks > li")).toHaveCount(4);
  await expect(harmony.locator('.dojo-home-harmony-tracks > li[data-state="open"]')).toHaveCount(4);
  await expect(page.getByTestId("dojo-home").getByText("順次追加予定")).toHaveCount(0);
  for (const track of ["T1", "T2", "T3", "T4"] as const) {
    await expect(page.getByTestId(`home-harmony-track-${track}`), `${track} has a real progress`).toContainText("ユニット 0/");
  }
  // Control ⑥: only 全ユニット一覧 remains on the home card.
  const map = await boxOf(page, "home-harmony-lab-map");
  await expect(page.getByTestId("home-harmony-lab-map")).toBeVisible();
  await expect(page.getByTestId("home-harmony-lab-map")).toHaveText("全ユニット一覧");
  expect(map.width).toBeGreaterThan(0);
  // The whole card still ends inside 900 with no scrolling.
  expect(await page.evaluate(() => document.getElementById("main-content")!.scrollTop)).toBe(0);
  await expectOnScreen(page, "home-guide", 900);
  await expectOnScreen(page, "home-harmony-lab", 900);
  await assertNoHorizontalOverflow(page);
  await page.screenshot({ path: `${SHOTS_3}/01-home-all-open-1440x900.png` });
  await page.getByTestId("home-harmony-lab-map").click();
  await expect(page.getByTestId("harmony-lab-map")).toBeVisible();
});

test("P27-03 §5-2: the map draws all 19 units in track grids", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await openDojo(page, "no-midi");
  await openHarmonyMap(page);

  const units = getAllUnits();
  for (const [index, unit] of units.entries()) {
    const card = page.getByTestId(`harmony-lab-unit-${unit.unitId}`);
    await expect(card, `${unit.unitId} is a card`).toHaveCount(1);
    await expect(card).toBeVisible();
    await expect(card).toContainText(`UNIT ${index + 1}`);
    await expect(card).toContainText(unit.title);
    await expect(card).toContainText("A/B");
    await expect(card).toContainText(`${unit.drills.length} 小課題`);
    await expect(card).toContainText("未着手");
  }
  await expect(page.getByTestId("harmony-lab-map").getByText("順次追加予定")).toHaveCount(0);
  // F15: at 1280 the cards are two columns, so Track 1's four cards sit on two rows of two; a row's cards share a height.
  const track1 = page.locator('[data-testid="harmony-lab-track-grid-T1"] > li');
  await expect(track1).toHaveCount(4);
  const boxes = await track1.evaluateAll((elements) => elements.map((element) => {
    const rect = element.getBoundingClientRect();
    return { x: Math.round(rect.x), y: Math.round(rect.y), height: Math.round(rect.height), width: Math.round(rect.width) };
  }));
  expect(new Set(boxes.map((box) => box.y)).size, "two rows of two").toBe(2);
  expect(new Set(boxes.map((box) => box.x)).size, "two columns").toBe(2);
  expect(new Set(boxes.map((box) => box.height)).size, "one height per row").toBe(1);
  expect(new Set(boxes.map((box) => box.width)).size, "one width").toBe(1);
  await expect(page.getByTestId("harmony-lab-unit-triad-foundation")).toContainText("ペダルベース vs バス移動");
  await assertNoHorizontalOverflow(page);
  await page.screenshot({ path: `${SHOTS_3}/02-map-all-17-1280x720.png` });

  // The lower tracks (scroll to them; the map itself is taller than one screen).
  await page.getByTestId("harmony-lab-unit-chromatic-tension-scales").scrollIntoViewIfNeeded();
  // V431s E-5: wait for the scrolled-to unit to reach the viewport instead of a fixed 150ms.
  await expect(page.getByTestId("harmony-lab-unit-chromatic-tension-scales")).toBeInViewport();
  await expect(page.getByTestId("harmony-lab-unit-modal-triads-and-blending")).toBeVisible();
  await expect(page.getByTestId("harmony-lab-unit-tritone-substitution")).toBeVisible();
  await expect(page.getByTestId("harmony-lab-unit-chromatic-tension-scales")).toBeVisible();
  await page.screenshot({ path: `${SHOTS_3}/03-map-track3-4-1280x720.png` });
});

// ---------------------------------------------------------------------------------------------------------------------
// P27-03-fix-2 F15: the map at a large window — the mock's card sizes, four columns, and the 340px rail.
// ---------------------------------------------------------------------------------------------------------------------

/** How many cards one row of a track's grid holds, read from the resolved `grid-template-columns`. */
const mapColumns = (page: Page) => page.locator('[data-testid="harmony-lab-track-grid-T1"]')
  .evaluate((element) => getComputedStyle(element).gridTemplateColumns.trim().split(/\s+/).length);

test("P27-03-fix-2 F15: 4 · 4 · 4 · 2 card columns and the 15.5px card title at 1920 / 1680 / 1440 / 1280", async ({ page }) => {
  test.setTimeout(240_000);
  const rows: { size: string; columns: number; title: string }[] = [];
  for (const size of [{ width: 1920, height: 1080 }, { width: 1680, height: 1050 }, { width: 1440, height: 900 }, { width: 1280, height: 720 }]) {
    await page.setViewportSize(size);
    await openDojo(page, "no-midi");
    await openHarmonyMap(page);
    const columns = await mapColumns(page);
    const title = await page.getByTestId("harmony-lab-unit-triad-foundation").locator(".hl-unit-card-title")
      .evaluate((element) => getComputedStyle(element).fontSize);
    expect(columns, `${size.width}×${size.height} card columns`).toBe(size.width >= 1440 ? 4 : 2);
    expect(title, `${size.width}×${size.height} card title`).toBe("15.5px");
    await assertNoHorizontalOverflow(page);
    const card = await page.getByTestId("harmony-lab-unit-triad-foundation").evaluate((element) => {
      const rect = element.getBoundingClientRect();
      return { height: rect.height, minHeight: getComputedStyle(element).minHeight };
    });
    expect(card.minHeight).toBe("184px");
    expect(card.height).toBeGreaterThanOrEqual(184);
    rows.push({ size: `${size.width}×${size.height}`, columns, title });
    await page.screenshot({ path: `${SHOTS_FIX2}/F15-map-${size.width}x${size.height}.png` });
  }
  console.log(`F15 map: ${JSON.stringify(rows)}`);
});

test("P27-03-fix-2 F15: the 340px rail from 1680px, the band above the tracks below it", async ({ page }) => {
  test.setTimeout(180_000);
  const read = () => page.evaluate(() => {
    const box = (selector: string) => {
      const rect = document.querySelector(selector)!.getBoundingClientRect();
      return { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height) };
    };
    const progress = document.querySelector(".hl-map-progress") as HTMLElement;
    const strip = document.querySelector(".hl-map-cof .hl-cof-strip") as HTMLElement;
    return {
      rail: box(".hl-map-rail"),
      tracks: box(".hl-map-tracks"),
      cof: box(".hl-map-cof"),
      progress: getComputedStyle(progress).display,
      stripColumns: getComputedStyle(strip).gridTemplateColumns.trim().split(/\s+/).length,
      horizontal: document.documentElement.scrollWidth - window.innerWidth,
    };
  });
  await page.setViewportSize({ width: 1680, height: 1050 });
  await openDojo(page, "no-midi");
  await openHarmonyMap(page);
  const wide = await read();
  expect(wide.progress, "the rail carries 進み具合").toBe("block");
  expect(wide.rail.width, "the rail is 340px").toBe(340);
  expect(wide.rail.x, "the rail is on the right").toBeGreaterThan(wide.tracks.x);
  expect(wide.stripColumns, "the rail's warm-up keys are six columns").toBe(6);
  expect(wide.horizontal).toBe(0);

  await page.setViewportSize({ width: 1679, height: 1050 });
  // V431s E-5: wait for the breakpoint's own layout instead of a fixed 150ms after the resize.
  await expect.poll(async () => (await read()).progress, { message: "1679px puts 進み具合 in the band" }).toBe("none");
  const band = await read();
  expect(band.progress, "進み具合 is not in the band").toBe("none");
  expect(band.rail.y, "the band is above the tracks").toBeLessThan(band.tracks.y);
  expect(band.rail.width).toBeGreaterThan(wide.rail.width);
  expect(band.stripColumns, "the band's warm-up keys are six columns of two").toBe(6);
  expect(band.horizontal).toBe(0);

  await page.setViewportSize({ width: 1440, height: 900 });
  await expect.poll(async () => {
    const value = await read();
    return value.rail.y < value.tracks.y;
  }, { message: "1440px keeps the band above the tracks" }).toBe(true);
  const band1440 = await read();
  expect(band1440.rail.y).toBeLessThan(band1440.tracks.y);
  expect(band1440.horizontal).toBe(0);

  await page.setViewportSize({ width: 1280, height: 720 });
  await expect.poll(async () => (await read()).stripColumns, { message: "1280px gives the band six columns of two" }).toBe(6);
  const narrow = await read();
  expect(narrow.rail.y).toBeLessThan(narrow.tracks.y);
  expect(narrow.stripColumns, "the narrow band's warm-up keys are six columns of two").toBe(6);
  expect(narrow.horizontal).toBe(0);
});

test("P27-03-fix-2 F15: the map's 続きから box and the warm-up's 12 keys open their targets", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.addInitScript(() => {
    localStorage.setItem("loop-vault:harmony-lab-v1:data", JSON.stringify({
      app: "loopvault-harmony-lab", fileVersion: 1, version: 1, contentVersion: 1, revision: 1,
      units: { "dominant-seventh": { drills: { "major-form1": { guidedDoneKeys: [0], recallDoneKeys: [7] } } } },
      circleOfFifthsKeys: { "7": { count: 2 } },
      lastResume: { unitId: "dominant-seventh", drillId: "major-form1", key: 7, mode: "recall", at: "2026-11-30T00:00:00.000Z" },
    }));
  });
  await openDojo(page, "no-midi");
  await openHarmonyMap(page);
  const resume = page.getByTestId("harmony-lab-map-resume");
  await expect(resume).toBeVisible();
  await expect(page.getByTestId("harmony-lab-map-resume-what")).toContainText("Unit 2 · 形 1（メジャー）");
  // V420: the old v1 keys are history only, so the drill is still 未着手.
  await expect(page.getByTestId("harmony-lab-map-resume-meta")).toHaveText("未着手");
  // The 12-key strip is pressable: exactly one key is the current warm-up key (the recommended one).
  const pressed = await page.locator('[data-testid^="map-cof-key-"]').evaluateAll((elements) => elements
    .filter((element) => element.getAttribute("aria-pressed") === "true").map((element) => element.getAttribute("data-testid")));
  expect(pressed).toHaveLength(1);
  await page.getByTestId("harmony-lab-map-resume-go").click();
  await expect(page.getByTestId("harmony-lab-view")).toBeVisible();
  await expect(page.getByTestId("harmony-lab-phase")).toHaveAttribute("data-phase", "same-day-guide");
  await expect(page.getByTestId("harmony-lab-phase")).toContainText("C");
  await page.getByTestId("dojo-back").click();
  await expect(page.getByTestId("harmony-lab-map")).toBeVisible();
  await page.getByTestId("map-cof-key-5").click();
  await expect(page.getByTestId("harmony-lab-cof")).toBeVisible();
  await expect(page.getByTestId("harmony-lab-cof")).toContainText("F メジャー");
});

// ---------------------------------------------------------------------------------------------------------------------
// P27-03-fix-2 F16: the home's two tiers.
// ---------------------------------------------------------------------------------------------------------------------

test("P27-03-fix-2 F16: the home at 1440×900 with the MIDI notice — one screen, and one line of head buttons", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openDojo(page, "no-midi");
  await expect(page.getByTestId("home-midi-banner")).toBeVisible();
  // V432-1 U11 (author's decision): the badge said nothing a player could use.
  await expect(page.locator('[data-testid="home-harmony-lab"] .dojo-home-harmony-badge')).toHaveCount(0);
  await expect(page.locator('[data-testid="home-harmony-lab"] .dojo-home-harmony-desc')).toHaveText("和声を、聴き比べて弾いて確かめる");
  const measured = await page.evaluate(() => {
    const main = document.getElementById("main-content")!;
    const learn = document.querySelector(".dojo-home-learn")!.getBoundingClientRect();
    const guide = document.querySelector('[data-testid="home-guide"]')!.getBoundingClientRect();
    const harmony = document.querySelector('[data-testid="home-harmony-lab"]')!.getBoundingClientRect();
    const head = document.querySelector('[data-testid="home-harmony-lab"] .dojo-home-guide-head') as HTMLElement;
    const headBox = head.getBoundingClientRect();
    const buttons = [...head.querySelectorAll(".dojo-home-harmony-actions button")].map((element) => {
      const rect = element.getBoundingClientRect();
      return { top: Math.round(rect.top), bottom: Math.round(rect.bottom), text: (element.textContent ?? "").trim() };
    });
    const line = document.querySelector('[data-testid="home-harmony-lab"] .dojo-home-harmony-line') as HTMLElement;
    const rail = document.querySelector('[data-testid="home-guide"] .dojo-home-guide-rail') as HTMLElement;
    const tracks = document.querySelector('[data-testid="home-harmony-lab"] .dojo-home-harmony-tracks') as HTMLElement;
    return {
      scrollHeight: main.scrollHeight, clientHeight: main.clientHeight, scrollTop: main.scrollTop,
      viewport: window.innerHeight, learnBottom: learn.bottom,
      sideBySide: Math.abs(guide.y - harmony.y) <= 1 && harmony.x > guide.x + 20,
      headHeight: Math.round(headBox.height), buttons,
      lineHeight: Math.round(line.getBoundingClientRect().height),
      railColumns: getComputedStyle(rail).gridTemplateColumns.trim().split(/\s+/).length,
      trackColumns: getComputedStyle(tracks).gridTemplateColumns.trim().split(/\s+/).length,
      horizontal: document.documentElement.scrollWidth - window.innerWidth,
    };
  });
  expect(measured.scrollHeight, "no vertical scroll").toBe(measured.clientHeight);
  expect(measured.scrollTop).toBe(0);
  expect(measured.viewport - measured.learnBottom, "24px or more below 順番に学ぶ").toBeGreaterThanOrEqual(24);
  expect(measured.sideBySide, "ガイド練習 and 和声ラボ side by side").toBe(true);
  expect(measured.railColumns, "the guide's stops are five by two").toBe(5);
  expect(measured.trackColumns, "the tracks are two by two").toBe(2);
  expect(measured.headHeight, "the harmony head is one row").toBeLessThanOrEqual(40);
  expect(measured.buttons.map((button) => button.text)).toEqual(["全ユニット一覧", "始める"]);
  expect(Math.max(...measured.buttons.map((button) => button.top)) - Math.min(...measured.buttons.map((button) => button.top))).toBeLessThanOrEqual(4);
  expect(measured.lineHeight, "the badge, the description and the resume are one line").toBeLessThanOrEqual(22);
  expect(measured.horizontal).toBe(0);
  await assertNoHorizontalOverflow(page);
  await page.screenshot({ path: `${SHOTS_FIX2}/F16-home-1440x900.png` });
});

for (const size of [{ width: 1280, height: 720 }, { width: 1024, height: 720 }]) {
  test(`P27-03-fix-2 F16: ガイド練習 and 和声ラボ stack at ${size.width}×${size.height}`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize(size);
    await openDojo(page, "no-midi");
    const measured = await page.evaluate(() => {
      const guide = document.querySelector('[data-testid="home-guide"]')!.getBoundingClientRect();
      const harmony = document.querySelector('[data-testid="home-harmony-lab"]')!.getBoundingClientRect();
      const rail = document.querySelector('[data-testid="home-guide"] .dojo-home-guide-rail') as HTMLElement;
      const tracks = document.querySelector('[data-testid="home-harmony-lab"] .dojo-home-harmony-tracks') as HTMLElement;
      return {
        guide: { x: Math.round(guide.x), y: Math.round(guide.y), width: Math.round(guide.width), bottom: Math.round(guide.bottom) },
        harmony: { x: Math.round(harmony.x), y: Math.round(harmony.y), width: Math.round(harmony.width) },
        railColumns: getComputedStyle(rail).gridTemplateColumns.trim().split(/\s+/).length,
        trackColumns: getComputedStyle(tracks).gridTemplateColumns.trim().split(/\s+/).length,
        horizontal: document.documentElement.scrollWidth - window.innerWidth,
      };
    });
    expect(measured.harmony.y, "和声ラボ is under ガイド練習").toBeGreaterThanOrEqual(measured.guide.bottom);
    expect(measured.harmony.x).toBe(measured.guide.x);
    expect(measured.harmony.width).toBe(measured.guide.width);
    expect(measured.railColumns, "nine stops on one row").toBe(9);
    expect(measured.trackColumns, "four tracks on one row").toBe(4);
    expect(measured.horizontal).toBe(0);
    await assertNoHorizontalOverflow(page);
    await page.screenshot({ path: `${SHOTS_FIX2}/F16-home-${size.width}x${size.height}.png` });
  });
}

test("P27-03-fix-2 F16: 1680×1050 gives the right column 380px and the cards 18px gaps", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1680, height: 1050 });
  await openDojo(page, "no-midi");
  const measured = await page.evaluate(() => {
    const sub = document.querySelector(".dojo-home-p20-sub")!.getBoundingClientRect();
    const standard = document.querySelector('[data-testid="home-standard"]')!.getBoundingClientRect();
    const master = document.querySelector('[data-testid="home-master"]')!.getBoundingClientRect();
    const ear = document.querySelector('[data-testid="home-ear"]')!.getBoundingClientRect();
    const learn = document.querySelector(".dojo-home-learn-pair")!.getBoundingClientRect();
    const guide = document.querySelector('[data-testid="home-guide"]')!.getBoundingClientRect();
    const harmony = document.querySelector('[data-testid="home-harmony-lab"]')!.getBoundingClientRect();
    const card = document.querySelector('[data-testid="home-standard"]') as HTMLElement;
    return {
      subWidth: Math.round(sub.width),
      cardGap: Math.round(master.x - (standard.x + standard.width)),
      rowGap: Math.round(ear.y - (standard.y + standard.height)),
      learnGap: Math.round(harmony.x - (guide.x + guide.width)),
      learnGapVertical: Math.round(learn.width),
      cardPadding: getComputedStyle(card).paddingTop,
      cardHeight: Math.round(card.getBoundingClientRect().height),
      minHeight: getComputedStyle(card).minHeight,
    };
  });
  expect(measured.subWidth, "the right column is 380px").toBe(380);
  expect(measured.cardGap, "18px between the cards").toBe(18);
  expect(measured.rowGap, "18px between the rows").toBe(18);
  expect(measured.learnGap, "18px between ガイド練習 and 和声ラボ").toBe(18);
  expect(measured.cardPadding).toBe("20px");
  expect(measured.cardHeight).toBeGreaterThanOrEqual(214);
  expect(measured.minHeight).toBe("214px");
  await page.screenshot({ path: `${SHOTS_FIX2}/F16-home-1680x1050.png` });
});

test("P27-03-fix-2 F16: a 3-digit count and the link cards' two lines never overlap", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openDojo(page, "no-midi");
  const measured = await page.evaluate(() => {
    const read = (id: string, countId: string, value: string) => {
      const count = document.querySelector(`[data-testid="${countId}"]`) as HTMLElement;
      count.textContent = value;
      const card = document.querySelector(`[data-testid="${id}"]`) as HTMLElement;
      const title = card.querySelector("h3")!;
      const what = card.querySelector(".dojo-home-link-what")!;
      const box = (element: Element) => {
        const rect = element.getBoundingClientRect();
        return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
      };
      return { card: box(card), count: box(count), title: box(title), what: box(what), countText: count.textContent, whatText: what.textContent };
    };
    return {
      saved: read("home-saved", "home-saved-count", "128"),
      wanted: read("home-wanted", "home-wanted-count", "12"),
    };
  });
  for (const [name, row] of Object.entries(measured)) {
    expect(row.countText, `${name} count`).toMatch(/^\d+$/);
    expect(row.whatText?.length, `${name} keeps its description`).toBeGreaterThan(1);
    // The count sits on the title's line, to its right, and inside the card; the description is on the line below.
    expect(row.count.left, `${name}: the count is right of the name`).toBeGreaterThanOrEqual(row.title.right - 0.5);
    expect(row.count.right, `${name}: the count is inside the card`).toBeLessThanOrEqual(row.card.right + 0.5);
    expect(row.count.top, `${name}: the count does not touch the description`).toBeLessThan(row.what.top + 0.5);
    expect(row.count.bottom, `${name}: the count stays on the first line`).toBeLessThanOrEqual(row.what.top + 0.5);
    expect(row.title.right, `${name}: the name does not run under the count`).toBeLessThanOrEqual(row.count.left + 0.5);
  }
  await page.screenshot({ path: `${SHOTS_FIX2}/F16-home-counts-1440x900.png` });
});

// ---------------------------------------------------------------------------------------------------------------------
// P27-03-fix-3 G1〜G6: the map's heading, the values `.dojo h2` / `.dojo button` used to win, and the home's row height.
// ---------------------------------------------------------------------------------------------------------------------

test("P27-03-fix-3 G1〜G5: the map's heading is 20px bold with two pills, and the type keeps its sizes", async ({ page }) => {
  test.setTimeout(300_000);
  for (const size of [{ width: 1920, height: 1080 }, { width: 1680, height: 1050 }, { width: 1440, height: 900 }, { width: 1280, height: 720 }, { width: 1024, height: 720 }]) {
    await page.setViewportSize(size);
    await openDojo(page, "no-midi");
    await openHarmonyMap(page);
    const measured = await page.evaluate(() => {
      const style = (selector: string) => {
        const element = document.querySelector(selector) as HTMLElement | null;
        return element ? getComputedStyle(element) : null;
      };
      const rail = document.querySelector(".hl-map-rail") as HTMLElement;
      const progress = document.querySelector(".hl-map-progress") as HTMLElement;
      const head = document.querySelector(".hl-map-head") as HTMLElement;
      return {
        titleSize: style(".hl-map-title h1")?.fontSize,
        titleWeight: style(".hl-map-title h1")?.fontWeight,
        trackSize: style(".hl-track-name")?.fontSize,
        cofSize: style(".hl-warmup-card h2")?.fontSize,
        stripBorder: style(".hl-map-cof .hl-cof-strip button")?.borderTopWidth,
        stripPadding: style(".hl-map-cof .hl-cof-strip button")?.padding,
        pills: [...document.querySelectorAll(".hl-map-pills .hl-pill")].map((pill) => (pill.textContent ?? "").trim()),
        headHeight: Math.round(head.getBoundingClientRect().height),
        railBoxes: [...rail.children].filter((child) => getComputedStyle(child).display !== "none")
          .map((child) => Math.round(child.getBoundingClientRect().width)),
        progressDisplay: getComputedStyle(progress).display,
        horizontal: document.documentElement.scrollWidth - window.innerWidth,
      };
    });
    expect(measured.titleSize, `${size.width}: the map title`).toBe("20px");
    expect(measured.titleWeight, `${size.width}: bold`).toBe("700");
    expect(measured.trackSize, `${size.width}: the track name`).toBe("17px");
    expect(measured.cofSize, `${size.width}: the warm-up title`).toBe("15px");
    expect(measured.stripBorder, `${size.width}: the cell line is the li's only`).toBe("0px");
    expect(measured.stripPadding, `${size.width}: no button padding in a cell`).toBe("0px");
    expect(measured.pills, `${size.width}: the four progress pills and the check button`).toEqual([
      expect.stringMatching(/^習得 \d+ \/ 19( ユニット)?$/),
      expect.stringMatching(/^5度圏 \d+ \/ 12( キー)?$/),
      expect.stringMatching(/^10トライアド \d+ \/ 12( キー)?$/),
      expect.stringMatching(/^24調 \d+ \/ 24$/),
      expect.stringMatching(/^腕試し/),
    ]);
    expect(measured.headHeight, `${size.width}: the heading band`).toBe(size.width <= 1024 ? 99 : 59);
    expect(measured.horizontal, `${size.width}: no sideways spill`).toBe(0);
    if (size.width >= 1680) {
      expect(measured.progressDisplay, `${size.width}: 進み具合 in the rail`).toBe("block");
      expect(measured.railBoxes, `${size.width}: the rail boxes are 340px`).toEqual([340, 340, 340, 340]);
    }
    if (size.width === 1920 || size.width === 1280) {
      await page.screenshot({ path: `${SHOTS_FIX3}/F3-map-${size.width}x${size.height}.png` });
    }
    if (size.width === 1920) {
      await page.evaluate(() => { document.getElementById("main-content")!.scrollTop = 900; });
      // V431s E-5: wait for the scroll offset to apply instead of a fixed 150ms before the shot.
      await expect.poll(() => page.evaluate(() => {
        const main = document.getElementById("main-content")!;
        return main.scrollTop === Math.min(900, main.scrollHeight - main.clientHeight);
      })).toBe(true);
      await page.screenshot({ path: `${SHOTS_FIX3}/F3-map-1920-scrolled.png` });
      await page.evaluate(() => { document.getElementById("main-content")!.scrollTop = 0; });
    }
  }
});

test("P27-03-fix-3 G6: at 1440 the cards' second row ends with the right column", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openDojo(page, "no-midi");
  const measured = await page.evaluate(() => {
    const bottom = (selector: string) => Math.round(document.querySelector(selector)!.getBoundingClientRect().bottom);
    const main = document.getElementById("main-content")!;
    return {
      ear: bottom('[data-testid="home-ear"]'),
      drill: bottom('[data-testid="home-drill"]'),
      sub: bottom(".dojo-home-p20-sub"),
      learn: Math.round(document.querySelector(".dojo-home-learn")!.getBoundingClientRect().bottom),
      scrollHeight: main.scrollHeight,
      clientHeight: main.clientHeight,
      viewport: window.innerHeight,
    };
  });
  expect(Math.abs(measured.ear - measured.sub), `left row 2 ${measured.ear} vs right ${measured.sub}`).toBeLessThanOrEqual(1);
  expect(Math.abs(measured.drill - measured.sub)).toBeLessThanOrEqual(1);
  expect(measured.scrollHeight, "no vertical scroll").toBe(measured.clientHeight);
  expect(measured.viewport - measured.learn, "24px or more below 順番に学ぶ").toBeGreaterThanOrEqual(24);
  await page.screenshot({ path: `${SHOTS_FIX3}/F3-home-1440x900.png` });
});

test("P27-03 §5-3: the stage's mockup controls — staff, principle, example labels and motion badges", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await openDojo(page, "midi");

  // Unit 4's three A/B/C labels are drawn whole (never cut with `…`).
  await openDrill(page, "minor-scales-in-practice", "harmonic-minor");
  for (const id of ["A", "B", "C"] as const) {
    const label = page.getByTestId(`harmony-lab-example-${id}`);
    await expect(label).toBeVisible();
    const size = await label.evaluate((element) => ({ scrollWidth: element.scrollWidth, clientWidth: element.clientWidth }));
    expect(size.scrollWidth, `example ${id} has no horizontal clipping`).toBeLessThanOrEqual(size.clientWidth + 1);
    await expect(label).toContainText("短音階");
  }
  // Control ①: the left-hand guide is orange and the right-hand guide cyan.
  expect(await markerFills(page, "harmony-lab-keyboard")).toEqual(["#22d3ee", "#f59e0b"]);

  // V420: the grand staff is always drawn (the stage keeps its two columns); there is no ON/OFF switch any more.
  await expect(page.getByTestId("harmony-lab-staff")).toBeVisible();
  const twoColumns = await page.locator(".hl-stage").evaluate((element) => getComputedStyle(element).gridTemplateColumns);
  expect(twoColumns.trim().split(/\s+/)).toHaveLength(2);

  // Control ④-b (UI-01): the explanation is always shown; there is no switch to fold it away.
  await expect(page.getByTestId("harmony-lab-principle")).toBeVisible();
  await expect(page.getByTestId("harmony-lab-compare-toggle")).toHaveCount(0);

  // Control ⑤: Unit 2's Guided cards advertise the voice moves and the staff shows the current one.
  await openUnit(page, "dominant-seventh");
  await expect(page.locator('[data-testid^="harmony-lab-card-motion-"]').first()).toBeVisible();
  await playChord(page, getDrillSpec("dominant-seventh", "major-form1", 0)!.steps[0]!.expectedVoicing);
  await expect(page.getByTestId("harmony-lab-resolve-pill")).toBeVisible();
  await expect(page.getByTestId("harmony-lab-resolve-pill")).toHaveAttribute("data-motion-kind", "resolve");
  // Recall before the answer: the badges, the staff pill and the principle are all gone.
  await page.getByTestId("harmony-lab-stage-2").click();
  await expect(page.getByTestId("harmony-lab-phase")).toHaveAttribute("data-phase", "same-day-recall");
  await expect(page.locator('[data-testid^="harmony-lab-card-motion-"]')).toHaveCount(0);
  await expect(page.getByTestId("harmony-lab-resolve-pill")).toHaveCount(0);
  await expect(page.getByTestId("harmony-lab-principle")).toHaveCount(0);
  await assertNoHorizontalOverflow(page);
});

test("P27-03 §5-4: the 5度圏 wheel rings, the signature bar and the 1-2-3 step dots", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await openDojo(page, "midi");
  await page.getByTestId("home-harmony-lab").getByRole("button", { name: "和声ラボ", exact: true }).click();
  await page.getByTestId("harmony-lab-map-cof").click();
  await expect(page.getByTestId("harmony-lab-cof")).toBeVisible();

  // Control ②-a: the dashed outer ring and the central disc.
  const rings = page.getByTestId("cof-wheel-rings");
  await expect(rings).toBeVisible();
  expect(await rings.locator("circle").count()).toBeGreaterThanOrEqual(2);
  const circles = await rings.locator("circle").evaluateAll((elements) => elements.map((element) => ({
    r: element.getAttribute("r"), dash: element.getAttribute("stroke-dasharray"),
  })));
  expect(circles.map((circle) => circle.r)).toEqual(["104", "54"]);
  expect(circles[0]!.dash).toBe("4 4");

  // Control ②-b: the signature badge, the one-line rule and the three step dots.
  await expect(page.getByTestId("cof-sig-badge")).toBeVisible();
  await expect(page.getByTestId("cof-sig-rule")).toBeVisible();
  await expect(page.getByTestId("cof-step-dots").locator("li")).toHaveCount(3);
  await expect(page.getByTestId("cof-step-dots").locator("li").first()).toHaveAttribute("data-current");

  // Step 1's eight note cards stand on one row and both bars stay inside 0..720.
  const notes = await page.locator('[data-testid="cof-cards"] .hl-card').evaluateAll((elements) => elements.map((element) => Math.round(element.getBoundingClientRect().y)));
  expect(notes).toHaveLength(8);
  expect(new Set(notes).size, "the eight notes stand on one row").toBe(1);
  await expectOnScreen(page, "harmony-lab-cof-feedback", 720);
  await expectOnScreen(page, "harmony-lab-cof-keyboard", 720);
  await assertNoHorizontalOverflow(page);
  // Control ①: Step 1 is one colour; Step 2's chords colour the two hands.
  expect(await markerFills(page, "harmony-lab-cof-keyboard")).toEqual(["#42d8c6"]);
  await page.screenshot({ path: `${SHOTS_3}/09-cof-wheel-rings-1280x720.png` });

  // Selecting D updates the badge/rule to ♯2 and marks Step 1 as the running step.
  await page.getByTestId("cof-wheel-key-2").click();
  await expect(page.getByTestId("cof-sig-badge")).toHaveText("♯2（F♯, C♯）");
  await expect(page.getByTestId("cof-sig-rule")).toContainText("Gから5度上へ");
  await page.getByTestId("cof-partial-2").click();
  await expect(page.getByTestId("harmony-lab-cof")).toHaveAttribute("data-step", "2");
  await expect(page.getByTestId("cof-step-dots").locator("li").first()).toHaveAttribute("data-done");
  expect(await markerFills(page, "harmony-lab-cof-keyboard")).toEqual(["#22d3ee", "#f59e0b"]);
});

test("P27-03 §5-5a: Track 2 — inversions, borrowed chords and the 4度 cycle", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await openDojo(page, "midi");

  // Unit 5: the slash bass is part of the drill.
  await openDrill(page, "triad-inversions", "first-inversion");
  await expect(page.locator(".hl-head-main h1")).toContainText("第1転回形");
  await expect(page.getByTestId("harmony-lab-card-1")).toContainText("C/E");
  await playDrill(page, "triad-inversions", "first-inversion", 0);
  expect((await recordOf(page))?.lastResume).toMatchObject({ unitId: "triad-inversions", drillId: "first-inversion", key: 0, mode: "guided" });

  // Unit 7: mint (共通音) and purple (解決) voice-move pills, hand-coloured keyboard.
  await openDrill(page, "borrowed-chords", "borrowed-bvi-bvii");
  await expect(page.locator(".hl-head-main h1")).toContainText("借用終止");
  const kinds = await page.locator('[data-testid^="harmony-lab-card-motion-"]').evaluateAll((elements) => [...new Set(elements.map((element) => element.getAttribute("data-motion-kind")))].sort());
  expect(kinds).toEqual(["common", "contrary", "resolve"]);
  expect(await markerFills(page, "harmony-lab-keyboard")).toEqual(["#22d3ee", "#f59e0b"]);
  await playChord(page, getDrillSpec("borrowed-chords", "borrowed-bvi-bvii", 0)!.steps[0]!.expectedVoicing);
  await expect(page.getByTestId("harmony-lab-resolve-pill")).toBeVisible();
  await page.screenshot({ path: `${SHOTS_3}/04-unit7-borrowed-1280x720.png` });
  await page.getByTestId("harmony-lab-restart-attempt").click();
  await playDrill(page, "borrowed-chords", "borrowed-bvi-bvii", 0);

  // Unit 8: the eight-chord cycle.
  await openDrill(page, "diatonic-7th-cycle", "cycle-8chords");
  await expect(page.locator(".hl-cards > .hl-card")).toHaveCount(8);
  await page.screenshot({ path: `${SHOTS_3}/05-unit8-cycle-1280x720.png` });
  await playDrill(page, "diatonic-7th-cycle", "cycle-8chords", 0);
  expect((await recordOf(page))?.lastResume).toMatchObject({ unitId: "diatonic-7th-cycle", drillId: "cycle-8chords", key: 0, mode: "guided" });
});

test("P27-03 §5-5b: Track 3 — the 減7 four-way branch and the 2-triad blend", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await openDojo(page, "midi");

  // Unit 10: one dim7 branches through two dominants to both minor keys.
  await openDrill(page, "modulation-techniques", "dim7-branch-1");
  await expect(page.locator(".hl-cards > .hl-card")).toHaveCount(7);
  await expect(page.getByTestId("harmony-lab-card-4")).toContainText("G♯dim7");
  await playDrill(page, "modulation-techniques", "dim7-branch-1", 0);
  expect((await recordOf(page))?.lastResume).toMatchObject({ unitId: "modulation-techniques", drillId: "dim7-branch-1", key: 0, mode: "guided" });

  // Unit 12: the pedal two-triad drill (C – B♭/C – C – D/C).
  await openUnit(page, "modal-triads-and-blending");
  await expect(page.locator(".hl-head-main h1")).toContainText("2トライアド");
  await expect(page.getByTestId("harmony-lab-card-1")).toContainText("B♭/C");
  await page.screenshot({ path: `${SHOTS_3}/06-unit12-modal-blend-1280x720.png` });
  await playDrill(page, "modal-triads-and-blending", "two-triad-pedal", 0);
  expect((await recordOf(page))?.lastResume).toMatchObject({ unitId: "modal-triads-and-blending", drillId: "two-triad-pedal", key: 0, mode: "guided" });
});

test("P27-03 §5-5c: Track 4 — C6/9, the tritone substitution and the 960×720 altered stage", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await openDojo(page, "midi");

  // Unit 13: the 6/9 ending is drawn on the cards and the staff, and the drill completes by MIDI.
  await openDrill(page, "jazz-tonic-voicings", "quartal-six-nine");
  await expect(page.getByTestId("harmony-lab-card-2")).toContainText("C6/9");
  await playDrill(page, "jazz-tonic-voicings", "quartal-six-nine", 0);
  expect((await recordOf(page))?.lastResume).toMatchObject({ unitId: "jazz-tonic-voicings", drillId: "quartal-six-nine", key: 0, mode: "guided" });
  await expect(page.getByTestId("harmony-lab-staff").locator("[data-score-midi]")).toHaveCount(4);

  // Unit 16: the upper voices stay while the bass moves to ♭II.
  await openDrill(page, "tritone-substitution", "tritone-tension-pairs");
  await expect(page.getByTestId("harmony-lab-card-1")).toContainText("D♭7♯9");
  await page.screenshot({ path: `${SHOTS_3}/07-unit16-tritone-1280x720.png` });
  await playDrill(page, "tritone-substitution", "tritone-tension-pairs", 0);
  expect((await recordOf(page))?.lastResume).toMatchObject({ unitId: "tritone-substitution", drillId: "tritone-tension-pairs", key: 0, mode: "guided" });

  // Unit 17 at 960×720: the altered stage still fits without a scroll or a sideways overflow.
  await page.setViewportSize({ width: 960, height: 720 });
  await openUnit(page, "chromatic-tension-scales");
  await expect(page.getByTestId("harmony-lab-card-0")).toBeVisible();
  await expectOnScreen(page, "harmony-lab-feedback", 720);
  await expectOnScreen(page, "harmony-lab-keyboard", 720);
  await assertNoHorizontalOverflow(page);
  await page.screenshot({ path: `${SHOTS_3}/08-unit17-altered-960x720.png` });
});

test("P27-03-fix-1: chord spellings, equal card heights, the passed mark, the wheel keys and the 960 staff toggle", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await openDojo(page, "midi");

  // 1. Cards spell each chord from its own root: A♭/B♭ stay flat, a Bmaj7 is sharp, D♭7♯9 writes C♭5.
  await openDrill(page, "borrowed-chords", "borrowed-bvi-bvii");
  const flatSix = page.getByTestId("harmony-lab-card-1");
  const flatSeven = page.getByTestId("harmony-lab-card-2");
  await expect(flatSix).toContainText("A♭4 C5 E♭5");
  await expect(flatSix).not.toContainText("D♯");
  await expect(flatSeven).toContainText("F4 B♭4 D5");
  await openDrill(page, "dominant-tensions", "chromatic-loop-ii-v");
  await expect(page.getByTestId("harmony-lab-card-5")).toContainText("D♯4 F♯4 A♯4");
  await openDrill(page, "tritone-substitution", "tritone-tension-pairs");
  await expect(page.getByTestId("harmony-lab-card-1")).toContainText("F4 C♭5 E5");

  // 2. All four cards share one height.
  await openDrill(page, "borrowed-chords", "borrowed-bvi-bvii");
  const heights: number[] = [];
  for (const index of [0, 1, 2, 3]) {
    const box = await page.getByTestId(`harmony-lab-card-${index}`).boundingBox();
    heights.push(Math.round(box!.height));
  }
  expect(new Set(heights).size, `card heights ${heights.join(",")}`).toBe(1);

  // 3. The passed ✓ sits in the shared card's top-left corner (no overlap with the degree / chord); CARD-01.
  await openDrill(page, "borrowed-chords", "borrowed-bvi-bvii");
  await playChord(page, getDrillSpec("borrowed-chords", "borrowed-bvi-bvii", 0)!.steps[0]!.expectedVoicing);
  const card0 = page.getByTestId("harmony-lab-card-0");
  const mark = card0.locator(".lv-card-mark");
  await expect(mark).toBeVisible();
  const [markBox, degreeBox, chordBox] = await Promise.all([
    mark.boundingBox(),
    card0.locator(".dojo-endless-degree").boundingBox(),
    card0.locator(".dojo-endless-chord").boundingBox(),
  ]);
  const overlaps = (a: typeof markBox, b: typeof markBox) => Boolean(a && b && !(
    a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y
  ));
  expect(overlaps(markBox, degreeBox), "the mark does not overlap the degree").toBe(false);
  expect(overlaps(markBox, chordBox), "the mark does not overlap the chord").toBe(false);

  // 4. The wheel's keys are opaque circles in front of the dashed rings.
  await openDojo(page, "midi");
  await page.getByTestId("home-harmony-lab").getByRole("button", { name: "和声ラボ", exact: true }).click();
  await page.getByTestId("harmony-lab-map-cof").click();
  await expect(page.getByTestId("harmony-lab-cof")).toBeVisible();
  const keyStyle = await page.getByTestId("cof-wheel-key-0").evaluate((element) => {
    const style = getComputedStyle(element);
    return { radius: style.borderRadius, background: style.backgroundColor, zIndex: style.zIndex };
  });
  const ringsZ = await page.getByTestId("cof-wheel-rings").evaluate((element) => getComputedStyle(element).zIndex);
  expect(keyStyle.radius === "50%" || Number.parseFloat(keyStyle.radius) >= 22, `radius ${keyStyle.radius}`).toBe(true);
  expect(keyStyle.background).not.toBe("rgba(0, 0, 0, 0)");
  expect(Number(keyStyle.zIndex)).toBeGreaterThan(Number(ringsZ));

  // 5. V420: the staff toggle is gone; the stage keeps its staff at every width.
  await page.setViewportSize({ width: 960, height: 720 });
  await openDojo(page, "midi");
  await openUnit(page, "triad-foundation");
  await expect(page.getByTestId("harmony-lab-staff-toggle")).toHaveCount(0);
  await expect(page.getByTestId("harmony-lab-view")).toHaveAttribute("data-staff", "on");
});

// ---------------------------------------------------------------------------------------------------------------------
// P27-03-fix-2: the remaining items F5–F13, one test group each.
// ---------------------------------------------------------------------------------------------------------------------

test("P27-03-fix-2 F5: Unit 14's borrowed half keeps the destination key's letters", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await openDojo(page, "midi");
  await openDrill(page, "dominant-tensions", "chromatic-loop-ii-v");
  await expect(page.getByTestId("harmony-lab-card-3")).toContainText("C♯m9");
  await expect(page.getByTestId("harmony-lab-card-3")).toContainText("D♯4 E4 B4");
  await expect(page.getByTestId("harmony-lab-card-4")).toContainText("F♯13");
  await expect(page.getByTestId("harmony-lab-card-4")).toContainText("E4 A♯4 D♯5");
  await expect(page.getByTestId("harmony-lab-card-5")).toContainText("Bmaj7");
  await expect(page.getByTestId("harmony-lab-card-5")).toContainText("D♯4 F♯4 A♯4");
  await expect(page.getByTestId("harmony-lab-card-3")).toContainText("下の ii9");
  await expect(page.getByTestId("harmony-lab-card-4")).toContainText("下の V13");
  await expect(page.getByTestId("harmony-lab-card-5")).toContainText("下の Imaj7");
  // F: the borrowed half is F♯m9 – B13 – Emaj7 (V420: a key is chosen in 自由練習 now).
  await page.getByTestId("harmony-lab-free").click();
  await expect(page.getByTestId("harmony-lab-key-note")).toContainText("自由練習（記録しません）");
  await page.getByTestId("harmony-lab-key-5").click();
  await expect(page.getByTestId("harmony-lab-key-5")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("harmony-lab-card-3")).toContainText("F♯m9");
  await expect(page.getByTestId("harmony-lab-card-4")).toContainText("B13");
  await expect(page.getByTestId("harmony-lab-card-5")).toContainText("Emaj7");
});

test("P27-03-fix-2 F6: Unit 17's rebuilt dim7 colour and altered two triads", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await openDojo(page, "midi");
  await openDrill(page, "chromatic-tension-scales", "diminished-scale-v7");
  await expect(page.locator(".hl-head-main h1")).toContainText("V13♭9");
  await expect(page.getByTestId("harmony-lab-card-1")).toContainText("G13♭9");
  await expect(page.getByTestId("harmony-lab-card-1")).toContainText("F4 A♭4 B4 E5");
  await expect(page.getByTestId("harmony-lab-card-1")).toContainText("G4 ↑ A♭4");
  await expect(page.getByTestId("harmony-lab-card-2")).toContainText("A♭4 ↓ G4");
  await page.getByTestId("harmony-lab-drill-altered-two-triads").click();
  await expect(page.getByTestId("harmony-lab-card-0")).toContainText("G7♯9♭13");
  await expect(page.getByTestId("harmony-lab-card-0")).toContainText("B3 E♭4 F4 G4 B♭4");
  await expect(page.getByTestId("harmony-lab-card-1")).toContainText("E♭4 ↓ D♭4");
  await expect(page.getByTestId("harmony-lab-card-2")).toContainText("A3 D4 E4 G4");
  // F♯: the upper triad is written A-C♯-E (V420: a key is chosen in 自由練習 now).
  await page.getByTestId("harmony-lab-free").click();
  await expect(page.getByTestId("harmony-lab-key-note")).toContainText("自由練習（記録しません）");
  await page.getByTestId("harmony-lab-key-6").click();
  await expect(page.getByTestId("harmony-lab-card-0")).toContainText("E♯3 A3 B3 C♯4 E4");
});

test("P27-03-fix-2 F7: the map and the stage show the words in Japanese", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await openDojo(page, "no-midi");
  await openHarmonyMap(page);
  await expect(page.getByTestId("harmony-lab-unit-minor-scales-in-practice")).toContainText("自然的 vs 和声的・旋律的");
  await expect(page.getByTestId("harmony-lab-unit-diatonic-7th-cycle")).toContainText("完全形⇄省略形");
  await expect(page.getByTestId("harmony-lab-unit-seven-modes")).toContainText("イオニアン");
  await page.getByTestId("harmony-lab-unit-minor-scales-in-practice").click();
  await expect(page.getByTestId("harmony-lab-view")).toBeVisible();
  await expect(page.locator(".hl-head-main h1")).toContainText("1. 自然的短音階");
  for (const [id, word] of [["A", "自然的短音階"], ["B", "和声的短音階"], ["C", "旋律的短音階"]] as const) {
    await expect(page.getByTestId(`harmony-lab-example-${id}`)).toContainText(word);
  }
  const body = await page.getByTestId("harmony-lab-view").innerText();
  for (const word of ["Major", "Minor", "Natural", "Harmonic", "Melodic", "Complete", "Incomplete", "Phase"]) {
    expect(body, `${word} is gone`).not.toContain(word);
  }
});

/**
 * Walk all 64 small tasks of the 19 units, calling `visit` once per task. Unit 2 has no drill tabs (it is the
 * メジャー/マイナー × 形 1〜3 selector), so it is opened through its own two groups.
 */
async function forEveryDrill(page: Page, visit: (unitId: string, drillId: string) => Promise<void>): Promise<void> {
  await ensureMap(page);
  for (const unit of getAllUnits()) {
    await page.getByTestId(`harmony-lab-unit-${unit.unitId}`).click();
    await expect(page.getByTestId("harmony-lab-view")).toBeVisible();
    for (const [index, drill] of unit.drills.entries()) {
      if (unit.unitId === "dominant-seventh") {
        const tonality = drill.drillId.startsWith("major") ? "major" : "minor";
        await page.getByTestId(`harmony-lab-tonality-${tonality}`).click();
        await page.getByTestId(`harmony-lab-form-${drill.drillId.slice(-1)}`).click();
        await expect(page.getByTestId(`harmony-lab-form-${drill.drillId.slice(-1)}`)).toHaveAttribute("aria-pressed", "true");
        await expect(page.getByTestId(`harmony-lab-tonality-${tonality}`)).toHaveAttribute("aria-checked", "true");
      } else if (index > 0) {
        await page.getByTestId(`harmony-lab-drill-${drill.drillId}`).click();
        await expect(page.getByTestId(`harmony-lab-drill-${drill.drillId}`)).toHaveAttribute("aria-pressed", "true");
      }
      await visit(unit.unitId, drill.drillId);
    }
    await page.getByTestId("dojo-back").click();
    await expect(page.getByTestId("harmony-lab-map")).toBeVisible();
  }
}

for (const width of [1440, 1280, 1024]) {
  test(`P27-03-fix-2 F8: the staff's SVG and every note stay inside the panel at ${width}`, async ({ page }) => {
    test.setTimeout(600_000);
    await page.setViewportSize({ width, height: width === 1440 ? 900 : 720 });
    await openDojo(page, "midi");
    const staff = page.getByTestId("harmony-lab-staff");
    const outside: string[] = [];
    await forEveryDrill(page, async (unitId, drillId) => {
      const panel = await staff.boundingBox();
      const svg = await staff.locator("svg").first().boundingBox();
      const notes = await staff.locator("[data-score-midi]").evaluateAll((elements) => elements.map((element) => {
        const rect = element.getBoundingClientRect();
        return { left: rect.left, right: rect.right };
      }));
      if (!panel || !svg) { outside.push(`${unitId}/${drillId}: no staff`); return; }
      const panelRight = panel.x + panel.width;
      const panelLeft = panel.x;
      if (svg.x + svg.width > panelRight + 0.5) outside.push(`${unitId}/${drillId}: svg right ${svg.x + svg.width} > ${panelRight}`);
      if (notes.length === 0) outside.push(`${unitId}/${drillId}: no notes`);
      for (const [index, note] of notes.entries()) {
        if (note.right > panelRight + 0.5) outside.push(`${unitId}/${drillId} note ${index}: right ${note.right} > ${panelRight}`);
        if (note.left < panelLeft - 0.5) outside.push(`${unitId}/${drillId} note ${index}: left ${note.left} < ${panelLeft}`);
      }
    });
    expect(outside, outside.join("\n")).toEqual([]);
  });
}

// UI-01: 821 high is the smallest window that gets the larger stage type, so it is checked at the narrow widths too.
for (const size of [{ width: 1440, height: 900 }, { width: 1280, height: 720 }, { width: 1024, height: 720 }, { width: 960, height: 720 }, { width: 1280, height: 821 }, { width: 1024, height: 821 }, { width: 960, height: 821 }]) {
  test(`P27-03-fix-2 F9: no drill scrolls the page vertically at ${size.width}×${size.height}`, async ({ page }) => {
    test.setTimeout(600_000);
    await page.setViewportSize(size);
    await openDojo(page, "midi");
    const scrollers: string[] = [];
    await forEveryDrill(page, async (unitId, drillId) => {
      const measured = await page.evaluate(() => {
        const main = document.getElementById("main-content")!;
        return { scrollHeight: main.scrollHeight, clientHeight: main.clientHeight };
      });
      if (measured.scrollHeight !== measured.clientHeight) {
        scrollers.push(`${unitId}/${drillId}: ${measured.scrollHeight} > ${measured.clientHeight}`);
      }
    });
    expect(scrollers, scrollers.join("\n")).toEqual([]);
  });
}

for (const size of [{ width: 1440, height: 900 }, { width: 1280, height: 720 }, { width: 1024, height: 720 }, { width: 960, height: 720 }]) {
  test(`P27-03-fix-2 F10: the 5度圏 fills its panel without scrolling at ${size.width}×${size.height}`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize(size);
    await openDojo(page, "midi");
    await page.getByTestId("home-harmony-lab").getByRole("button", { name: "和声ラボ", exact: true }).click();
  await page.getByTestId("harmony-lab-map-cof").click();
    await expect(page.getByTestId("harmony-lab-cof")).toBeVisible();
    const measured = await page.evaluate(() => {
      const main = document.getElementById("main-content")!;
      const keyboard = document.querySelector('[data-testid="harmony-lab-cof-keyboard"]') as HTMLElement;
      const region = keyboard.querySelector('[role="region"]') as HTMLElement;
      const style = getComputedStyle(region);
      const rect = region.getBoundingClientRect();
      const innerRight = rect.right - Number.parseFloat(style.paddingRight) - Number.parseFloat(style.borderRightWidth);
      const svg = keyboard.querySelector("svg")!.getBoundingClientRect();
      return {
        scrollHeight: main.scrollHeight, clientHeight: main.clientHeight, innerRight, svgRight: svg.right,
      };
    });
    expect(measured.scrollHeight, "no vertical scroll").toBe(measured.clientHeight);
    expect(Math.abs(measured.innerRight - measured.svgRight), `keyboard right ${measured.svgRight} vs panel ${measured.innerRight}`).toBeLessThanOrEqual(2);
  });
}

test("P27-03-fix-2 F10: at 960 the 12-key strip replaces the wheel and starts G", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 960, height: 720 });
  await openDojo(page, "midi");
  await page.getByTestId("home-harmony-lab").getByRole("button", { name: "和声ラボ", exact: true }).click();
  await page.getByTestId("harmony-lab-map-cof").click();
  await expect(page.getByTestId("harmony-lab-cof")).toBeVisible();
  await expect(page.locator(".hl-cof-wheel-panel")).toBeHidden();
  await expect(page.getByTestId("cof-strip")).toBeVisible();
  await expect(page.getByTestId("cof-strip-key-0")).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("cof-strip-key-7").click();
  await expect(page.getByTestId("cof-strip-key-7")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("harmony-lab-cof")).toContainText("G メジャー");
  await expect(page.getByTestId("cof-wheel-key-7")).toHaveAttribute("aria-pressed", "true");
});

for (const size of [{ width: 1440, height: 900 }, { width: 1280, height: 720 }, { width: 1024, height: 720 }, { width: 960, height: 720 }]) {
  test(`P27-03-fix-2 F12: every head button stays inside the stage at ${size.width}×${size.height}`, async ({ page }) => {
    test.setTimeout(600_000);
    await page.setViewportSize(size);
    await openDojo(page, "midi");
    const outside: string[] = [];
    await forEveryDrill(page, async (unitId, drillId) => {
      const offenders = await page.evaluate(() => {
        const view = document.querySelector('[data-testid="harmony-lab-view"]')!;
        const rect = view.getBoundingClientRect();
        return [...view.querySelectorAll(".hl-head button")].map((element) => {
          const box = element.getBoundingClientRect();
          return { label: element.textContent?.trim() ?? "", left: box.left, right: box.right, viewLeft: rect.left, viewRight: rect.right };
        }).filter((button) => button.right > button.viewRight + 0.5 || button.left < button.viewLeft - 0.5);
      });
      for (const button of offenders) outside.push(`${unitId}/${drillId}: ${button.label} ${button.left}..${button.right} vs ${button.viewLeft}..${button.viewRight}`);
    });
    expect(outside, outside.join("\n")).toEqual([]);
  });
}

test("P27-03-fix-2 F12: the heading shortens at 1024", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1024, height: 720 });
  await openDojo(page, "midi");
  await openUnit(page, "dominant-seventh");
  const title = page.locator(".hl-head-main h1");
  await expect(title).toHaveText("ドミナントセブンスの解決（メジャー 形 1）");
  await expect(page.getByTestId("harmony-lab-view").getByRole("button", { name: "MIDI 設定" })).toBeVisible();
});

test("P27-03-fix-2 F13: every minor small task recommends Cm / Am / Dm", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await openDojo(page, "midi");
  await openUnit(page, "dominant-seventh");
  await page.getByTestId("harmony-lab-tonality-minor").click();
  await page.getByTestId("harmony-lab-form-1").click();
  // V420 removed the おすすめ line from the stage; the curriculum's own recommendation is unchanged.
  expect(getDrillMeta("dominant-seventh", "minor-form1")!.defaultKeys).toEqual([0, 9, 2]);
  // Unit 4 opens on Cm too, and its curriculum says the same three keys.
  await openDrill(page, "minor-scales-in-practice", "mixed-minor-line");
  expect(getDrillMeta("minor-scales-in-practice", "mixed-minor-line")!.defaultKeys).toEqual([0, 9, 2]);
  await expect(page.getByTestId("harmony-lab-phase")).toContainText("C");
});
