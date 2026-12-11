import { expect, test } from "@playwright/test";

/**
 * V433 B2: the MIDI keyboard's electric piano sounded rough when played normally. The monitor's soft clip bent
 * everything over 0.5, so an everyday three- to six-note chord (velocity 0.4..0.9, a pedalled legato, one note struck
 * again) was already rounded. Rendered offline (fixture probe) before and after the monitor's real soft clip: up to
 * a before-peak of 0.9 the clip passes the sound through (|after − before| ≤ 0.001, as the Voicing Loop's does); only
 * above it is the sound rounded, with no click the instrument did not already make and nothing over 1.0.
 */
test("V433 B2: everyday keyboard playing passes the monitor's soft clip untouched", async ({ page }) => {
  test.setTimeout(600_000);
  await page.goto("/?p12=midi");
  await expect(page.locator("#main-content")).toBeVisible();
  type Row = {
    prePeak: number; postPeak: number; maxDifference: number; preClicks: number; postClicks: number;
    bentShare: number; bentShareKnee05: number;
    versions: Record<string, { peak: number; clicks: number; maxDifference: number }>;
  };
  const scenes = await page.evaluate(async () => {
    const measure = (window as typeof window & { __lvMeasureMonitorEveryday?: () => Promise<Record<string, Row>> }).__lvMeasureMonitorEveryday;
    if (!measure) throw new Error("no everyday probe");
    return measure();
  });
  console.log(`V433 B2 MONITOR EVERYDAY ${JSON.stringify(scenes)}`);
  for (const [name, row] of Object.entries(scenes)) {
    if (row.prePeak <= 0.9) {
      expect(row.maxDifference, `${name}: |after − before| at a before-peak of ${row.prePeak.toFixed(3)}`).toBeLessThanOrEqual(0.001);
    } else {
      expect(row.postClicks, `${name}: clicks after the soft clip`).toBeLessThanOrEqual(row.preClicks);
    }
    expect(row.postPeak, `${name}: the output stays under 1.0`).toBeLessThanOrEqual(1);
  }
});
