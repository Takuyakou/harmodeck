import { expect, test } from "@playwright/test";

/**
 * V431l: the home today-loop roll line used to vanish for the last 0.2–0.3 s of every chord whose saved
 * length stopped before the next chord's head (MIDI imports often have such gaps). The line now runs from
 * the cell's head to the next cell's head, so it never disappears while the song plays and arrives at the
 * next cell's left edge when that card lights.
 *
 * The fixture (`?p104=gaps`) is one synthetic progression with gaps: C 2 beats, gap, F 4, G 1, gap, Am 4.
 */

interface Crossing {
  chord: number;
  at: number;
  x: number;
  left: number;
  diff: number;
  litAt: number | null;
  litLag: number | null;
}

test("V431l: the home roll line runs through the gaps and reaches each next cell's left edge", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?p104=gaps");
  await page.evaluate(() => document.fonts.ready);
  await expect(page.getByTestId("home-today-loop")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("home-loop-roll")).toBeVisible();
  await expect(page.locator('[data-roll-chord]')).toHaveCount(4);

  const play = page.locator('[data-testid="home-today-loop"] button[aria-label="今日のループを再生"]');
  await play.click();

  const measured = await page.evaluate(() => new Promise<{
    hiddenFrames: number;
    visibleFrames: number;
    crossings: Crossing[];
    chipChanges: Array<{ chord: number; at: number }>;
    firstVisibleAt: number | null;
  }>((resolve) => {
    const head = () => document.querySelector<HTMLElement>('[data-testid="home-loop-roll-head"]');
    const cells = Array.from(document.querySelectorAll<HTMLElement>("[data-roll-chord]"));
    const chips = Array.from(document.querySelectorAll<HTMLElement>(".lv-home-chip"));
    const started = performance.now();
    let firstVisibleAt: number | null = null;
    let hiddenFrames = 0;
    let visibleFrames = 0;
    let lit = chips.findIndex((chip) => chip.getAttribute("data-current") === "true");
    const chipChanges: Array<{ chord: number; at: number }> = [];
    const crossings: Crossing[] = [];
    const tick = () => {
      const now = performance.now();
      const element = head();
      const x = element && !element.hidden
        ? Number(/translateX\((-?[\d.]+)px\)/.exec(element.style.transform)?.[1])
        : Number.NaN;
      if (Number.isFinite(x)) {
        if (firstVisibleAt === null) firstVisibleAt = now - started;
        visibleFrames += 1;
        // A crossing is the first frame on or after the next cell's left edge.
        for (let chord = crossings.length + 1; chord < cells.length; chord += 1) {
          const left = cells[chord]!.offsetLeft;
          if (x >= left - 0.01) {
            crossings.push({
              chord, at: now - started, x, left, diff: x - left,
              litAt: chipChanges.find((change) => change.chord === chord)?.at ?? null,
              litLag: null,
            });
            break;
          }
        }
      } else if (firstVisibleAt !== null && crossings.length < cells.length - 1) {
        hiddenFrames += 1;
      }
      const current = chips.findIndex((chip) => chip.getAttribute("data-current") === "true");
      if (current !== lit && current >= 0) {
        lit = current;
        chipChanges.push({ chord: current, at: now - started });
      }
      // The song is 16 beats at 96 BPM (10 s); stop a little after the last head.
      if (now - started < 9_000) {
        requestAnimationFrame(tick);
        return;
      }
      for (const crossing of crossings) {
        const change = chipChanges.find((entry) => entry.chord === crossing.chord);
        if (change) {
          crossing.litAt = change.at;
          crossing.litLag = change.at - crossing.at;
        }
      }
      resolve({ hiddenFrames, visibleFrames, crossings, chipChanges, firstVisibleAt });
    };
    requestAnimationFrame(tick);
  }));
  console.log(`V431L ${JSON.stringify(measured)}`);
  // Natural completion also clears the stop button; cleanup must not wait for it to reappear.
  await page.getByTestId("home-today-loop").evaluate(element =>
    element.querySelector<HTMLButtonElement>('button[aria-label="停止"]')?.click());

  expect(measured.firstVisibleAt, "the line appears").not.toBeNull();
  expect(measured.visibleFrames, "the line is drawn every frame").toBeGreaterThan(300);
  expect(measured.hiddenFrames, "the line never disappears inside the song").toBe(0);
  // C -> F (beat 4), F -> G (beat 8), G -> Am (beat 12).
  expect(measured.crossings.map((crossing) => crossing.chord)).toEqual([1, 2, 3]);
  for (const crossing of measured.crossings) {
    expect(Math.abs(crossing.diff), `cell ${crossing.chord}: the line is on the cell's left edge (±2px)`).toBeLessThanOrEqual(2);
  }
  // The card's light is a 100 ms read of the same clock, so it may trail the line by that read.
  for (const crossing of measured.crossings) {
    expect(crossing.litLag, `cell ${crossing.chord}: the light changes with the line`).not.toBeNull();
    expect(Math.abs(crossing.litLag!), `cell ${crossing.chord}: the light changes with the line (±200ms)`).toBeLessThanOrEqual(200);
  }
});
