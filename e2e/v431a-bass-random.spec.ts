import { expect, test, type Page } from "@playwright/test";
import { BASSLINE_PROGRESSION_PRESETS, buildBasslinePresetSnapshot, type BasslineProgressionPresetId } from "../src/features/bass-practice/domain/progressionPresets";
import { openApp, openBassPractice } from "./helpers/app";

/**
 * V431-A §3: コード進行のベース opened without a progression asks random questions — a preset in one of twelve keys
 * (the preset's own mode) — and 記録して次へ draws a new pair, never the one before. `?bassSeed=` fixes the order.
 */
interface Question { readonly presetId: BasslineProgressionPresetId; readonly key: string }

const view = (page: Page) => page.getByTestId("bassline-echo-view");
const panel = (page: Page) => page.getByRole("dialog", { name: "コード進行のベースの条件" });

async function openBassline(page: Page, query: string): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp(page, query);
  await page.locator('[data-nav="bass-practice"]').click();
  await expect(page.getByTestId("bass-practice-home")).toBeVisible();
  await openBassPractice(page, "コード進行のベース");
  await expect(view(page)).toBeVisible();
}

/** Reads the progression select, the preset (from the 条件 chip) and the key; closes the panel again. */
async function readQuestion(page: Page): Promise<{ readonly source: string; readonly question: Question }> {
  await page.getByTestId("bassline-conditions").click();
  await expect(panel(page)).toBeVisible();
  const source = await page.getByTestId("bassline-progression-select").inputValue();
  const key = await page.getByTestId("bassline-preset-key-select").inputValue();
  const chip = await page.getByTestId("bassline-conditions").textContent() ?? "";
  const preset = BASSLINE_PROGRESSION_PRESETS.find((candidate) => chip.startsWith(`${candidate.name} · `));
  expect(preset, chip).toBeDefined();
  await page.getByTestId("bassline-conditions").click();
  await expect(panel(page)).toBeHidden();
  return { source, question: { presetId: preset!.id, key } };
}

/** The lane shows the question's own chords, in its key. */
async function expectLaneChords(page: Page, question: Question): Promise<void> {
  const built = buildBasslinePresetSnapshot(question);
  if (!built.ok) throw new Error(built.error.message);
  const lane = view(page).locator("[aria-label='コードの段']");
  for (const chord of built.snapshot.section.chords) await expect(lane).toContainText(chord.label);
}

/** 1 聴く (started and stopped), 録らずに弾く, 弾けた・答えを見る, 記録して次へ. */
async function answerAndNext(page: Page): Promise<void> {
  const listen = view(page).getByTestId("bassline-listen");
  await listen.click();
  await expect(listen).toHaveAttribute("aria-label", "止める", { timeout: 10_000 });
  await listen.click();
  await expect(listen).toHaveAttribute("aria-label", "お手本を聴く");
  await view(page).getByTestId("bassline-play-without-take").click();
  await view(page).getByTestId("bassline-show-answer").click();
  await view(page).getByTestId("bassline-next").click();
  await expect(view(page)).toHaveAttribute("data-stage-step", "0");
}

test("V431-A §3: opened without a progression, the questions are random; 記録して次へ 20 times never repeats the pair before", async ({ page }) => {
  test.setTimeout(180_000);
  await openBassline(page, "?bassSeed=v431a-e2e");
  const seen: Question[] = [];
  for (let round = 0; round <= 20; round += 1) {
    const { source, question } = await readQuestion(page);
    expect(source).toBe("random");
    const previous = seen[seen.length - 1];
    if (previous) expect(question.presetId === previous.presetId && question.key === previous.key, JSON.stringify([previous, question])).toBe(false);
    seen.push(question);
    if (round === 0 || round === 20) await expectLaneChords(page, question);
    if (round < 20) await answerAndNext(page);
  }
  console.log(`V431A BASS ${JSON.stringify(seen)}`);
  expect(new Set(seen.map((question) => question.presetId)).size).toBeGreaterThanOrEqual(2);
  expect(new Set(seen.map((question) => question.key)).size).toBeGreaterThanOrEqual(2);
});

test("V431-A §3: a chosen preset stays the same on 記録して次へ", async ({ page }) => {
  test.setTimeout(90_000);
  await openBassline(page, "?bassSeed=v431a-fixed");
  await page.getByTestId("bassline-conditions").click();
  await page.getByTestId("bassline-progression-select").selectOption("pop-four-chords");
  await page.getByTestId("bassline-preset-key-select").selectOption("D major");
  await page.getByTestId("bassline-conditions").click();
  for (let round = 0; round < 3; round += 1) {
    await answerAndNext(page);
    const { source, question } = await readQuestion(page);
    expect(source).toBe("pop-four-chords");
    expect(question).toEqual({ presetId: "pop-four-chords", key: "D major" });
    await expectLaneChords(page, question);
  }
});
