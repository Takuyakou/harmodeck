import { expect, test, type Page } from "@playwright/test";
import { openApp, openTextCapture } from "./helpers/app";

/**
 * V420-REL 1-9: on the text intake's playback row, the first button stops the sound while it runs — the same
 * rose as the Vault's ■ 停止 — and only the stopped ▶ 再生 / the paused ▶ 再開 keep the teal play colour.
 * The row's other buttons must not move by a single pixel when the words change.
 */
const SHEET = "| Cmaj7 | Am7 | Dm7 | G7 |";
const ROSE = "rgb(43, 29, 40)";

const style = (page: Page, testId: string, property: string) =>
  page.getByTestId(testId).evaluate((element, prop) => getComputedStyle(element).getPropertyValue(prop as never), property);

const rgbOf = (page: Page, value: string) => page.evaluate((css) => {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d")!;
  context.fillStyle = css;
  context.fillRect(0, 0, 1, 1);
  const [red, green, blue] = context.getImageData(0, 0, 1, 1).data;
  return `rgb(${red}, ${green}, ${blue})`;
}, value);

const boxOf = async (page: Page, testId: string) => {
  const box = await page.getByTestId(testId).boundingBox();
  if (!box) throw new Error(`nothing to measure: ${testId}`);
  return box;
};

test("V420-REL 1-9: the pause button reads as a stop button while the text plays", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp(page);
  const capture = await openTextCapture(page);
  await capture.getByTestId("text-progression-input").fill(SHEET);

  const primary = page.getByTestId("text-transport-primary");
  const others = ["text-transport-stop", "text-transport-beginning", "text-transport-loop"] as const;
  const boxes = Object.fromEntries(await Promise.all(others.map(async (id) => [id, await boxOf(page, id)]))) as Record<typeof others[number], Awaited<ReturnType<typeof boxOf>>>;
  const playBackground = await style(page, "text-transport-primary", "background-color");

  // ▶ 再生 → Ⅱ 一時停止, and the button that stops the sound is rose.
  await primary.click();
  // The pointer rests on the button it just pressed (a hover colour); take it away before reading the colour.
  await page.mouse.move(5, 5);
  await expect(primary).toHaveText("Ⅱ 一時停止", { timeout: 20_000 });
  await expect(primary).toHaveAttribute("data-stopping", "true");
  // The page may report a color-mix as oklab: resolve it to sRGB, and let the colour transition finish.
  const primaryRgb = async () => rgbOf(page, await style(page, "text-transport-primary", "background-color"));
  await expect.poll(primaryRgb).toBe(ROSE);

  // The pause again → ▶ 再開, the play colour, no stop mark.
  await primary.click();
  await page.mouse.move(5, 5);
  await expect(primary).toHaveText("▶ 再開");
  await expect(primary).not.toHaveAttribute("data-stopping", /.*/);
  const playRgb = await rgbOf(page, playBackground);
  await expect.poll(primaryRgb).toBe(playRgb);

  // ■ 停止 → ▶ 再生, still the play colour.
  await page.getByTestId("text-transport-stop").click();
  await page.mouse.move(5, 5);
  await expect(primary).toHaveText("▶ 再生");
  await expect(primary).not.toHaveAttribute("data-stopping", /.*/);

  // The words change, the row does not: the other buttons keep their x.
  for (const id of others) {
    const now = await boxOf(page, id);
    expect(Math.abs(now.x - boxes[id].x), `${id} x ${boxes[id].x} → ${now.x}`).toBeLessThanOrEqual(0.5);
  }
});
/**
 * V420-FIX1 4: a 2・1・1 bar draws equal-width cards but the line moves inside the sounding card, so the line and
 * the lit card agree; the first card stays lit about twice as long as the second.
 */
test("V420-FIX1 4: the playhead stays inside the lit card when a 2・1・1 bar plays", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => localStorage.setItem("loop-vault:preview-sound:v1", JSON.stringify({ version: 1, sound: "piano" })));
  await openApp(page);
  const capture = await openTextCapture(page);
  await capture.getByTestId("text-progression-input").fill("| Gm7 Fmaj9 B9(#11) | Bbmaj9 |");
  await expect(capture.getByTestId("text-preview-count")).toHaveText(/^2 小節 · 4 コード$/);
  const bar = capture.locator('[data-testid="extended-text-bar"][data-bar="1"]');
  await expect(bar.getByTestId("text-preview-band")).toHaveCount(3);
  await page.getByTestId("text-transport-primary").click();

  let inside = 0;
  let sampled = 0;
  let active = -1;
  let t0 = 0;
  let t1 = 0;
  let t2 = 0;
  const started = Date.now();
  while (Date.now() - started < 2_800) {
    const sample = await bar.evaluate((element) => {
      const line = element.querySelector<HTMLElement>("[data-testid='text-smooth-playhead']");
      const cards = [...element.querySelectorAll<HTMLElement>("[data-testid='text-preview-band']")];
      const current = cards.findIndex((card) => card.dataset.playbackActive === "true");
      if (!line || current < 0) return { active: current, inside: null as boolean | null };
      const lineBox = line.getBoundingClientRect();
      const cardBox = cards[current]!.getBoundingClientRect();
      return { active: current, inside: lineBox.left >= cardBox.left - 1 && lineBox.left <= cardBox.right + 1 };
    });
    const now = Date.now();
    if (sample.inside !== null) {
      sampled += 1;
      if (sample.inside) inside += 1;
    }
    if (sample.active !== active && sample.active >= 0) {
      if (active === -1) t0 = now;
      else if (active === 0 && sample.active === 1) t1 = now;
      else if (active === 1 && sample.active === 2) { t2 = now; break; }
      active = sample.active;
    }
    await page.waitForTimeout(40);
  }
  await page.getByTestId("text-transport-stop").click();
  expect(sampled, "the line and the lit card are read while it plays").toBeGreaterThan(10);
  expect(inside, `the line is inside the lit card in ${sampled} samples`).toBe(sampled);
  expect(t1).toBeGreaterThan(t0);
  expect(t2).toBeGreaterThan(t1);
  const ratio = (t1 - t0) / (t2 - t1);
  expect(ratio, `the first card held ${t1 - t0} ms, the second ${t2 - t1} ms`).toBeGreaterThanOrEqual(1.6);
  expect(ratio, `the first card held ${t1 - t0} ms, the second ${t2 - t1} ms`).toBeLessThanOrEqual(2.4);
});

/**
 * V420-REL 1-10: three chords in one 4/4 bar sound 2・1・1 — the cards are 2 : 1 : 1 wide and the second
 * chord starts on beat 3 (1.0 s after the transport starts at 120 BPM).
 */
test("V420-REL 1-10: three chords in a bar take 2・1・1 beats", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => localStorage.setItem("loop-vault:preview-sound:v1", JSON.stringify({ version: 1, sound: "piano" })));
  await openApp(page);
  const capture = await openTextCapture(page);
  await capture.getByTestId("text-progression-input").fill("| Gm7 Fmaj9 B9(#11) | Bbmaj9 |");
  await expect(capture.getByTestId("text-preview-count")).toHaveText(/^2 小節 · 4 コード$/);

  // The bar's own cards (the dock reuses the same testid).
  const cards = capture.locator('[data-testid="extended-text-bar"][data-bar="1"]').getByTestId("text-preview-band");
  await expect(cards).toHaveCount(3);
  // The workspace lays every card out as an equal flex face and keeps the sounding proportion in `data-width`.
  const widths = await Promise.all([0, 1, 2].map((index) => cards.nth(index).getAttribute("data-width")));
  expect(widths.map(Number)).toEqual([50, 25, 25]);
  const firstWidth = Number(widths[0]);
  const secondWidth = Number(widths[1]);
  expect(firstWidth / secondWidth).toBeGreaterThanOrEqual(1.8);
  expect(firstWidth / secondWidth).toBeLessThanOrEqual(2.2);

  // The playhead names the sounding card. At 120 BPM the first chord holds 2 beats (1.0 s) and the second
  // starts on beat 3, so the move from card 1 to card 2 takes about a second — not the 0.67 s of an equal split.
  const activeCard = () => cards.evaluateAll((elements) => elements.findIndex((element) => element.dataset.playbackActive === "true"));
  await page.getByTestId("text-transport-primary").click();
  await expect.poll(activeCard, { timeout: 5_000, intervals: [25] }).toBe(0);
  const startedAt = Date.now();
  await expect.poll(activeCard, { timeout: 5_000, intervals: [25] }).toBe(1);
  const elapsed = Date.now() - startedAt;
  expect(elapsed, `the first chord held ${elapsed} ms`).toBeGreaterThanOrEqual(800);
  expect(elapsed, `the first chord held ${elapsed} ms`).toBeLessThanOrEqual(1400);
  await page.getByTestId("text-transport-stop").click();
});