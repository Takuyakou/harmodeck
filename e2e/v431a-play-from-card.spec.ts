import { expect, test, type Page } from "@playwright/test";
import { buildScenarioMidi, p10Scenario } from "../src/testing/p10SyntheticSongs";
import { dropMidi, openApp, openCapture } from "./helpers/app";

/**
 * V431-A §2: where ▶ starts — a range's head, then the chosen card, then the head of the finished playback,
 * then the default. Checked in the Vault editor and in the capture's editor (the same workspace).
 */
interface PlayFrame { readonly beat: number; readonly playStartBeat: number; readonly sounding: boolean; readonly card: string | null }

async function keepStarts(page: Page): Promise<void> {
  await page.evaluate(() => {
    const target = window as unknown as { __lvWorkspaceSong?: { fromBeat: number }; __lvV431aStarts?: number[] };
    const starts: number[] = [];
    target.__lvV431aStarts = starts;
    let current = target.__lvWorkspaceSong;
    Object.defineProperty(target, "__lvWorkspaceSong", {
      configurable: true,
      get: () => current,
      set: (value: { fromBeat: number }) => { starts.push(value.fromBeat); current = value; },
    });
  });
}

const starts = (page: Page) => page.evaluate(() => (window as unknown as { __lvV431aStarts?: number[] }).__lvV431aStarts ?? []);
const playhead = (page: Page) => page.getByTestId("correction-playhead");
const cards = (page: Page) => page.getByTestId("correction-workspace").getByTestId("correction-card");

/** Presses ▶, checks the request's start, waits for the line to sound and returns the first sounding frame. */
async function play(page: Page): Promise<{ fromBeat: number; first: PlayFrame }> {
  const before = (await starts(page)).length;
  await page.evaluate(() => { (window as unknown as { __lvPlayheadFrames?: unknown[] }).__lvPlayheadFrames = []; });
  await page.getByTestId("correction-play-song").click();
  await expect.poll(async () => (await starts(page)).length).toBe(before + 1);
  const fromBeat = (await starts(page))[before]!;
  await expect.poll(() => page.evaluate(() => ((window as unknown as { __lvPlayheadFrames?: PlayFrame[] }).__lvPlayheadFrames ?? []).some((frame) => frame.sounding)), { timeout: 10_000 }).toBe(true);
  const first = await page.evaluate(() => ((window as unknown as { __lvPlayheadFrames?: PlayFrame[] }).__lvPlayheadFrames ?? []).find((frame) => frame.sounding)!);
  return { fromBeat, first };
}

async function waitForEnd(page: Page, capture: boolean): Promise<void> {
  if (capture) await expect(playhead(page)).toHaveCount(0, { timeout: 40_000 });
  else await expect(playhead(page)).toHaveAttribute("data-completed-beat", /^\d+(?:\.\d+)?$/, { timeout: 40_000 });
}

/** The line starts at the request's start and the first sounding card is the expected one. */
async function expectStartsAt(page: Page, run: { fromBeat: number; first: PlayFrame }, cardIndex: number): Promise<void> {
  const id = await cards(page).nth(cardIndex).getAttribute("data-card-id");
  expect(run.first.playStartBeat).toBe(run.fromBeat);
  expect(run.first.beat - run.fromBeat).toBeLessThan(0.5);
  expect(run.first.card).toBe(id);
}

async function checkOrder(page: Page, capture = false): Promise<void> {
  await keepStarts(page);
  // 2. Nothing chosen: play to the end, then ▶ starts where the finished playback started.
  const fresh = await play(page);
  await waitForEnd(page, capture);
  const again = await play(page);
  expect(again.fromBeat).toBe(fresh.fromBeat);
  await expectStartsAt(page, again, 0);
  // 4. ▶ while it sounds stops it.
  await page.getByTestId("correction-play-song").click();
  await expect(playhead(page)).toHaveCount(0);
  // 1. Play to the end, then choose the third card: ▶ starts at the third card, the line too.
  const toEnd = await play(page);
  expect(toEnd.fromBeat).toBe(fresh.fromBeat);
  await waitForEnd(page, capture);
  await cards(page).nth(2).click();
  const third = await play(page);
  expect(third.fromBeat).toBeGreaterThan(fresh.fromBeat);
  await expectStartsAt(page, third, 2);
  await page.getByTestId("correction-play-song").click();
  await expect(playhead(page)).toHaveCount(0);
  // Capture keeps the chosen card. A saved progression replays from its head.
  await cards(page).nth(1).click();
  const second = await play(page);
  await expectStartsAt(page, second, 1);
  await waitForEnd(page, capture);
  const secondAgain = await play(page);
  expect(secondAgain.fromBeat).toBe(capture ? second.fromBeat : fresh.fromBeat);
  await expectStartsAt(page, secondAgain, capture ? 1 : 0);
  await page.getByTestId("correction-play-song").click();
  await expect(playhead(page)).toHaveCount(0);
}

test("V431-A §2: the Vault editor's ▶ starts at the chosen card, even after playing to the end", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/?p104=lengths");
  await page.locator('[data-nav="vault"]').click();
  const row = page.locator(".lv-vault-row").filter({ hasText: "長さ 4 小節" }).first();
  await row.getByRole("button", { name: /開いて編集/ }).click();
  await expect(page.getByTestId("correction-piano-roll")).toBeVisible();
  await checkOrder(page);
  // The four one-bar cards start at beats 0, 4, 8, 12.
  expect((await starts(page)).slice(-2)).toEqual([4, 0]);
  expect(await starts(page)).toContain(8);
});

test("V431-A §2: the capture's ▶ starts at the chosen card, even after playing to the end", async ({ page }) => {
  test.setTimeout(150_000);
  await openApp(page);
  await openCapture(page);
  await dropMidi(page, buildScenarioMidi(p10Scenario("plain-8")), "plain-8.mid");
  await page.getByTestId("pre-analysis-analyze").click();
  await expect(page.locator('[data-capture-stage="result"]')).toBeVisible();
  await page.getByTestId("correction-zoom-all").click();
  await checkOrder(page, true);
});
