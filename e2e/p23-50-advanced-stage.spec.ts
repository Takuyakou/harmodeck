import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { assertNoHorizontalOverflow } from "./helpers/app";
import { openDojo, type MidiControl } from "./helpers/p12";
import { captureReportShot } from "./helpers/reportShots";

/**
 * P23-50: the P23-49 stage on the advanced course (Lv4–8, 総合確認) and on free practice. The values are the
 * lead's (spec P23-50 §2). The basic Lv1–3 store is seeded as passed so the guide opens on Lv4.
 */
const BANK = JSON.parse(readFileSync("docs/contracts/p23-39/bank-lv1-3-v3.json", "utf8")) as {
  version: string; policyVersion: string; pairId: string;
  items: { id: string; level: number; quality: string; root: number; referenceNotes: number[] }[];
  sets: Record<string, { name: { sameDay: string[]; delay: string[] }; ear?: { items: string[] } }>;
};
const OLD = new Date(Date.now() - 40 * 60 * 60 * 1000).toISOString();
const AT = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();

function completedBasicStore() {
  const trials = [];
  for (const level of [1, 2, 3]) {
    const sets = BANK.sets[String(level)]!;
    for (const [ids, block, at] of [[[...sets.name.sameDay, ...(sets.ear?.items ?? [])], "sameDay", OLD], [sets.name.delay, "delay", AT]] as const) {
      const attemptId = `basic-${level}-${block}`;
      for (const id of ids) {
        const item = BANK.items.find((entry) => entry.id === id)!;
        trials.push({
          trialId: `${attemptId}:${id}`, attemptId, block, itemId: id, level,
          quality: item.quality, root: item.root, result: "correct", sealedNotes: item.referenceNotes,
          speedMs: 1000, hintUsed: false, selfConfirmed: false, midiConfirmed: true, startedAt: at, sealedAt: at,
        });
      }
    }
  }
  return {
    app: "loopvault-guided-course", fileVersion: 1, schema: "loopvault-guided-course", version: 1,
    bankVersion: BANK.version, policyVersion: BANK.policyVersion, pairId: BANK.pairId, trials,
  };
}

function sightAttemptStore() {
  return {
    app: "loopvault-guided-course-advanced", fileVersion: 1, schema: "loopvault-guided-course-advanced", version: 1,
    bankVersion: "p23-45.advanced.v1",
    attempts: [{
      level: "capstone", block: "sameDay", setId: "sameDay", attemptId: "sight-seed", startedAt: OLD,
      mode: "midi", practice: false, itemIds: ["cap-sight-01", "cap-sight-02", "cap-sight-03"],
    }],
    active: "sight-seed",
    trials: [],
  };
}

async function openGuide(page: Page, advanced?: unknown, enter = true): Promise<void> {
  await page.addInitScript((payload) => {
    localStorage.setItem("loop-vault:guided-course-v1:data", JSON.stringify(payload.basic));
    if (payload.advanced === null) localStorage.removeItem("loop-vault:guided-course-advanced-v1:data");
    else localStorage.setItem("loop-vault:guided-course-advanced-v1:data", JSON.stringify(payload.advanced));
  }, { basic: completedBasicStore(), advanced: advanced ?? null });
  await openDojo(page, "midi");
  await page.locator('[data-focus-key="home:guide:open"]').click();
  await expect(page.getByTestId("course-map")).toBeVisible();
  if (enter) await page.getByTestId("course-map-go").click();
  await expect(page.getByTestId("guided-course")).toBeVisible();
}

async function play(page: Page, notes: number[]): Promise<void> {
  await page.evaluate((notes) => (window as typeof window & { __p12Midi: MidiControl }).__p12Midi.emit(notes, true), notes);
  await page.waitForTimeout(300);
  await page.evaluate((notes) => (window as typeof window & { __p12Midi: MidiControl }).__p12Midi.emit(notes, false), notes);
}

/** The shell's narrow layout and the stage keyboard settle a moment after the viewport change. */
async function settle(page: Page): Promise<void> {
  await page.waitForTimeout(300);
}

const top = (page: Page, selector: string) => page.locator(selector).first().evaluate((element) => element.getBoundingClientRect().top);

test("Lv4: the demo and the question are a stage; the verdict and its reason sit under the chord", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openGuide(page);
  await expect(page.getByTestId("advanced-demo")).toBeVisible();
  await expect(page.getByTestId("guided-course")).toHaveAttribute("data-stage", "demo");
  // Rule 4: the MIDI state is only in the app's top bar.
  await expect(page.locator(".gc-head .gc-midi")).toHaveCount(0);
  await expect(page.locator(".gc-head").getByRole("button", { name: "MIDI 設定" })).toHaveCount(0);
  await captureReportShot(page, "p23-50-assets/lv4-demo-1440.png");

  await page.getByTestId("advanced-demo-skip").click();
  await page.getByTestId("advanced-start").click();
  await expect(page.getByTestId("advanced-prompt-name")).toBeVisible();
  await expect(page.getByTestId("guided-course")).toHaveAttribute("data-stage", "question");
  await expect(page.locator(".gc-card-top").getByTestId("advanced-feedback-text")).toBeVisible();
  await expect(page.locator(".gc-keyboard-body")).toHaveAttribute("data-stage-height", "176");
  const keysBefore = await top(page, ".gc-keyboard-body");
  await captureReportShot(page, "p23-50-assets/lv4-question-1440.png");

  // C♯·D·E♭ together is no Lv4 chord.
  await play(page, [61, 62, 63]);
  await expect(page.getByTestId("advanced-feedback-text")).toHaveAttribute("data-result", "wrong");
  const reason = page.locator(".gc-card-top").getByTestId("advanced-review-reason");
  await expect(reason).toBeVisible();
  await expect(reason).not.toContainText("枚目");
  expect(Math.abs((await top(page, ".gc-keyboard-body")) - keysBefore)).toBeLessThanOrEqual(1);
  await captureReportShot(page, "p23-50-assets/lv4-wrong-1440.png");

  await page.setViewportSize({ width: 768, height: 640 });
  await settle(page);
  await assertNoHorizontalOverflow(page);
  await captureReportShot(page, "p23-50-assets/lv4-wrong-768.png");
});

test("Lv6: the progression cards share one height, with or without a flat", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openGuide(page, undefined, false);
  await page.getByTestId("course-station-6").click();
  await page.getByTestId("course-map-practice").click();
  await expect(page.getByTestId("advanced-level")).toHaveText("Lv6");
  // P23-50 §2: the values were measured on the Lv6 stage, and choosing a level opens its practice panel
  // first, so start the practice to get to the stage that carries the progression cards.
  await page.getByTestId("advanced-start").click();
  await expect(page.getByTestId("guided-course")).toHaveAttribute("data-stage", "question");
  const cards = page.locator(".gc-card-top .ac-card");
  await expect(cards.first()).toBeVisible();
  const heights = await cards.evaluateAll((elements) => elements.map((element) => Math.round(element.getBoundingClientRect().height)));
  expect(new Set(heights).size).toBe(1);
  const nameTops = await page.locator(".gc-card-top .ac-card b").evaluateAll((elements) => elements.map((element) => Math.round(element.getBoundingClientRect().top)));
  expect(Math.max(...nameTops) - Math.min(...nameTops)).toBeLessThanOrEqual(1);
  await captureReportShot(page, "p23-50-assets/lv6-demo-1440.png");
});

test("R6 総合確認: eight measures, four reading cards, a concealed score and C2–C7 fit without scrolling", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => localStorage.setItem("loop-vault:app-skin:v1", "paper"));
  await openGuide(page, sightAttemptStore());
  await expect(page.getByTestId("guided-course")).toHaveAttribute("data-stage", "sight");
  await expect(page.getByTestId("advanced-sight-tempo")).toHaveCSS("appearance", "none");
  await expect(page.locator('[data-testid="advanced-sight-chart"] li')).toHaveCount(8);
  await expect(page.locator('[data-testid="advanced-sight-reading-cards"] li')).toHaveCount(4);
  await expect(page.locator('[data-testid="advanced-sight-score"] [data-score-staff]')).toHaveCount(2);
  await expect(page.locator('[data-testid="advanced-sight-score"] [data-score-midi], .gc-keyboard [data-studio-guide], [data-testid="advanced-sight-reading-cards"] [data-testid="keys-mini-roll"]')).toHaveCount(0);
  await expect(page.locator(".gc-keyboard [data-midi-note]")).toHaveCount(61);

  for (const [width, height, name] of [[1440, 900, "sight-1440"], [1280, 720, "sight-1280"], [768, 640, "sight-768"]] as const) {
    await page.setViewportSize({ width, height });
    await settle(page);
    await assertNoHorizontalOverflow(page);
    const view = await page.evaluate(() => {
      const main = document.getElementById("main-content")!;
      const r = (s: string) => document.querySelector(s)!.getBoundingClientRect();
      const bars = [...document.querySelectorAll('[data-testid="advanced-sight-chart"] li')].map((el) => Math.round(el.getBoundingClientRect().top));
      const cards = [...document.querySelectorAll('[data-testid="advanced-sight-reading-cards"] li')].map((el) => el.getBoundingClientRect());
      const score = r('[data-testid="advanced-sight-score"]');
      const keyboard = r(".gc-keyboard svg");
      const keyEnd = r('.gc-keyboard [data-midi-note="96"]');
      const action = document.querySelector('[data-testid="advanced-sight-start"]')!;
      const button = action.getBoundingClientRect();
      return {
        scrollTop: main.scrollTop, overflowY: main.scrollHeight - main.clientHeight,
        oneRow: new Set(bars).size === 1, tall: cards.every((box) => box.height >= 106),
        scoreRight: cards.at(-1)!.right < score.left,
        scoreAboveKeys: score.bottom <= keyboard.top,
        fullKeys: keyEnd.left >= 0 && keyEnd.right <= innerWidth + 0.25 && keyboard.bottom <= innerHeight,
        startHit: action.contains(document.elementFromPoint((button.left + button.right) / 2, button.bottom - 4))
          && button.bottom < cards[0]!.top,
      };
    });
    expect(view).toMatchObject({ scrollTop: 0, oneRow: true, tall: true, scoreRight: true, scoreAboveKeys: true, fullKeys: true, startHit: true });
    expect(view.overflowY).toBeLessThanOrEqual(1);
    await captureReportShot(page, `p23-50-assets/${name}.png`);
  }

  await page.getByTestId("advanced-sight-start").click();
  await expect(page.getByTestId("advanced-beat")).toContainText("カウント");
  await expect(page.locator('[data-testid="advanced-sight-score"] [data-score-midi], .gc-keyboard [data-studio-guide]')).toHaveCount(0);
  await page.getByTestId("advanced-sight-stop").click();
  await expect(page.getByTestId("advanced-sight-start")).toBeVisible();
  await expect(page.getByTestId("advanced-review")).toHaveCount(0);
});

test("free practice is the same stage: the verdict under the chord, no MIDI box in the header", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openGuide(page, undefined, false);
  await page.getByTestId("course-station-2").click();
  await page.getByTestId("course-map-practice").click();
  await expect(page.getByTestId("course-practice")).toBeVisible();
  await expect(page.getByTestId("guided-course")).toHaveAttribute("data-stage", "question");
  await expect(page.locator(".gc-head .gc-midi")).toHaveCount(0);
  await expect(page.locator(".gc-head").getByRole("button", { name: "MIDI 設定" })).toHaveCount(0);
  await expect(page.locator(".gc-card-top").getByTestId("course-feedback-text")).toBeVisible();
  await expect(page.locator(".gc-keyboard-body")).toHaveAttribute("data-stage-height", "176");
  await captureReportShot(page, "p23-50-assets/free-lv2-1440.png");
  await page.setViewportSize({ width: 768, height: 640 });
  await settle(page);
  await assertNoHorizontalOverflow(page);
  await captureReportShot(page, "p23-50-assets/free-lv2-768.png");
});

// ---- P24-04 advanced break: moved here from p24-04-advanced-break (P26 B3). ----

/**
 * P24-04: the advanced course's break screen now says what the first wrong answer was and offers the
 * same compare panel as Lv1–3. The words come from the stored evidence only; nothing here changes a result.
 */
const P2404_AT = "2026-11-22T00:00:00.000Z";
const P2404_ATTEMPT = "p24-04-advanced";
const P2404_ITEMS = [
  "lv4-sd-C-a", "lv4-sd-C-b", "lv4-sd-Cm-a", "lv4-sd-Cm-b", "lv4-sd-Fmaj7-a",
  "lv4-sd-Fmaj7-b", "lv4-sd-G7-a", "lv4-sd-G7-b", "lv4-sd-Am7-a", "lv4-sd-Am7-b",
  "lv4-sd-Bm7b5-a", "lv4-sd-Bm7b5-b", "lv4-sd-Cmaj7-a", "lv4-sd-Cmaj7-b", "lv4-sd-Ebm7-a",
  "lv4-sd-Ebm7-b", "lv4-sd-F-a", "lv4-sd-F-b", "lv4-sd-Bb7-a", "lv4-sd-Bb7-b",
] as const;

const p2404Emit = (page: Page, notes: number[], on = true) =>
  page.evaluate(({ notes, on }) => (window as typeof window & { __p12Midi: MidiControl }).__p12Midi.emit(notes, on), { notes, on });

function p2404BasicStore() {
  const trials: unknown[] = [];
  for (const level of [1, 2, 3]) {
    for (const [ids, block, at] of [
      [[...BANK.sets[String(level)]!.name.sameDay, ...(BANK.sets[String(level)]!.ear?.items ?? [])], "sameDay", "2026-11-01T00:00:00.000Z"],
      [BANK.sets[String(level)]!.name.delay, "delay", P2404_AT],
    ] as const) {
      const attemptId = `p24-04-basic-${level}-${block}`;
      for (const id of ids) {
        const item = BANK.items.find((entry) => entry.id === id)!;
        trials.push({
          trialId: `${attemptId}:${id}`, attemptId, block, itemId: id, level,
          quality: item.quality, root: item.root, result: "correct", sealedNotes: item.referenceNotes,
          speedMs: 1000, hintUsed: false, selfConfirmed: false, midiConfirmed: true, startedAt: at, sealedAt: at,
        });
      }
    }
  }
  return {
    app: "loopvault-guided-course", fileVersion: 1, schema: "loopvault-guided-course", version: 1,
    bankVersion: BANK.version, policyVersion: BANK.policyVersion, pairId: BANK.pairId, trials,
  };
}

function p2404AdvancedStore() {
  // Four questions of the first round are already answered; the second one missed the written bass of G/B.
  const trials = P2404_ITEMS.slice(0, 4).map((id, index) => ({
    trialId: `${P2404_ATTEMPT}:${id}`, attemptId: P2404_ATTEMPT, block: "sameDay", setId: "sameDay", itemId: id, level: 4,
    result: index === 1 ? "wrong" : "correct", steps: [],
    sealedNotes: index === 1 ? [48, 62, 67] : [],
    speedMs: 1200, hintUsed: false, selfConfirmed: false, midiConfirmed: true, practice: false,
    startedAt: P2404_AT, sealedAt: P2404_AT,
  }));
  return {
    schema: "loopvault-guided-course-advanced", version: 1, bankVersion: "p23-45.advanced.v1",
    attempts: [{ level: 4, block: "sameDay", setId: "sameDay", attemptId: P2404_ATTEMPT, startedAt: P2404_AT, mode: "midi", practice: false, itemIds: [...P2404_ITEMS] }],
    active: P2404_ATTEMPT,
    trials,
  };
}

test("P24-04: the Lv4 break names the written bass and offers the compare", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(({ basic, advanced }) => {
    localStorage.setItem("loop-vault:guided-course-v1:data", JSON.stringify(basic));
    localStorage.setItem("loop-vault:guided-course-advanced-v1:data", JSON.stringify(advanced));
  }, { basic: p2404BasicStore(), advanced: p2404AdvancedStore() });
  await openDojo(page, "midi");
  await page.locator('[data-focus-key="home:guide:open"]').click();
  await expect(page.getByTestId("course-map")).toBeVisible();
  await page.getByTestId("course-map-go").click();
  await expect(page.getByTestId("advanced-prompt")).toBeVisible();
  // Answer the fifth question (any notes) and stop at the round break.
  await p2404Emit(page, [60, 63, 67]);
  await page.waitForTimeout(300);
  await p2404Emit(page, [60, 63, 67], false);
  await page.waitForTimeout(400);
  await page.getByTestId("advanced-next").click();
  await expect(page.getByTestId("course-break")).toBeVisible();
  await expect(page.getByTestId("course-break-tip")).toContainText("B");
  await expect(page.getByTestId("course-break-play-answer")).toBeVisible();
  await expect(page.getByTestId("course-break-play-played")).toBeVisible();
  await page.screenshot({ path: "p89-generated/P24-04/F-lv4-slash-bass-break.png" });
});
