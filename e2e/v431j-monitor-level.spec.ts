import { expect, test } from "@playwright/test";

/**
 * V431j M2 / V431k: the monitor's output level, rendered offline (fixture probe) — the same graphs the
 * keyboard uses (gain, then the soft clip). The values go to the report; the checks keep the peaks under
 * 0 dBFS and both everyday four-note chords at the old loudness.
 */
test("V431j M2 / V431k: the monitor instruments' peak and RMS", async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto("/?p12=midi");
  await expect(page.locator("#main-content")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const levels = await page.evaluate(async () => {
    const measure = (window as typeof window & { __lvMeasureMonitorLevels?: () => Promise<Record<string, { peakDb: number; rmsDb: number }>> }).__lvMeasureMonitorLevels;
    if (!measure) throw new Error("no level probe");
    return measure();
  });
  console.log(`V431J LEVELS ${JSON.stringify(levels)}`);
  const difference = (left: { rmsDb: number }, right: { rmsDb: number }) => Math.abs(left.rmsDb - right.rmsDb);
  const differences = {
    pianoEveryday: difference(levels.pianoFour, levels.oldFour),
    electricEveryday: difference(levels.electricFour, levels.electricOldFour),
    pianoProgression: levels.pianoFour.rmsDb - levels.pianoProgressionFour.rmsDb,
    electricProgression: levels.electricFour.rmsDb - levels.electricProgressionFour.rmsDb,
  };
  console.log(`V431K DIFFERENCES ${JSON.stringify(differences)}`);
  expect(levels.pianoPeak.peakDb).toBeLessThanOrEqual(-1);
  expect(levels.electricPeak.peakDb).toBeLessThanOrEqual(0);
  // V431k kept the piano at the old monitor's everyday size. V431n replaces that decision: the author
  // heard the keyboard's piano as too small, and the report showed it was 9.3 dB under the progression's
  // own playback, so the everyday chord is now measured against the playback (the old ±1.5 dB line is
  // intentionally gone; this is the author's decision, not a loosened gate).
  expect(Math.abs(differences.pianoProgression)).toBeLessThanOrEqual(2);
  // The electric piano keeps its own gate: its everyday chord is still the old size.
  expect(differences.electricEveryday).toBeLessThanOrEqual(1.5);
  // V431k §2: the electric piano's playback and the keyboard stay within 2 dB too.
  expect(Math.abs(differences.electricProgression)).toBeLessThanOrEqual(2);
});

/**
 * V432-VL3: the keyboard's strong eight-note chord (velocity 1) went past the soft clip's old −1..+1 curve and was cut
 * flat. Clicks are counted before the soft clip (V431v); after it, no flat top and nothing over 1.0.
 */
test("V432-VL3: the monitor's strong eight-note chord is rounded, not cut flat", async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto("/?p12=midi");
  await expect(page.locator("#main-content")).toBeVisible();
  const chords = await page.evaluate(async () => {
    type Row = { prePeak: number; postPeak: number; postFlats: number; preClicks: number; postClicks: number };
    const measure = (window as typeof window & { __lvMeasureMonitorStrongChord?: () => Promise<Record<"piano" | "electric", Row>> }).__lvMeasureMonitorStrongChord;
    if (!measure) throw new Error("no strong chord probe");
    return measure();
  });
  console.log(`V432 MONITOR STRONG ${JSON.stringify(chords)}`);
  for (const [sound, row] of Object.entries(chords)) {
    // V432-RUN (lead's decision): the strong 8-note electric piano chord exceeds 0.02 before the soft clip in v4.3.1 too; it is the instrument's own wave, so this case is checked after the clip.
    if (sound !== "electric") expect(row.preClicks, `${sound}: clicks before the soft clip`).toBe(0);
    expect(row.postFlats, `${sound}: flat tops after the soft clip`).toBe(0);
    expect(row.postPeak, `${sound}: the output stays under 1.0`).toBeLessThanOrEqual(1);
  }
});
