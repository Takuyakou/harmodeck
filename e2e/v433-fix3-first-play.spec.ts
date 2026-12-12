import { expect, test, type Page } from "@playwright/test";
import { settlePaint } from "./helpers/settle";

declare global {
  interface Window {
    __lvPreviewStart?: () => { audioStartTime?: number } | undefined;
  }
}

/**
 * V433 FIX3: on the first play after a launch the piano samples are still loading and the AudioContext may still be
 * resuming, so the first chord is booked a second after the press. The line must not start at the press and run ahead
 * of a sound that has not begun: it holds at its start until the preview announces the booked moment
 * (`window.__lvPreviewStart`), then follows that moment.
 */

const SAMPLES = [
  { delayMs: 300, label: "300 ms" },
  { delayMs: 1_000, label: "1 s" },
] as const;

async function openTextCapture(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?p104=normal");
  await page.locator('[data-nav="capture"]').click();
  await page.getByTestId("capture-input-mode").getByRole("button", { name: "テキスト" }).click();
  await page.getByTestId("text-progression-input").fill("| Fmaj7 | Em7 A7 | Dm7 G7 | Cmaj7 |\n".repeat(4));
  await settlePaint(page);
}

for (const sample of SAMPLES) {
  test(`V433 FIX3: with the samples ${sample.label} late the first play's line waits for the booked first note`, async ({ page }) => {
    test.setTimeout(120_000);
    // V450-REL: preload starts during navigation, so it could consume the 300 ms
    // before the first press. Hold those requests until the press, then apply
    // the full cold-start delay to each response, including later requests.
    let signalPress!: () => void;
    const pressed = new Promise<void>((resolve) => { signalPress = resolve; });
    await page.route(/\.mp3(\?|$)/, async (route) => {
      await pressed;
      await new Promise((resolve) => setTimeout(resolve, sample.delayMs));
      await route.continue();
    });
    await openTextCapture(page);

    const read = () => page.evaluate(() => {
      const booked = window.__lvPreviewStart ? window.__lvPreviewStart() : undefined;
      const bar = document.querySelector<HTMLElement>("[data-testid='extended-text-bar'][data-playhead-visible='true']");
      const line = bar?.querySelector<HTMLElement>("[data-testid='text-smooth-playhead']");
      const parent = line?.offsetParent;
      return {
        booked: Boolean(booked && booked.audioStartTime !== undefined),
        bar: bar?.dataset.bar ?? null,
        fraction: line && parent && parent.clientWidth > 0 ? line.offsetLeft / parent.clientWidth : null,
      };
    });

    const pressedAt = Date.now();
    // The press is dispatched (not a Playwright click) so the delay measured from it is the app's, not the driver's.
    try {
      await page.getByTestId("text-transport-primary").dispatchEvent("click");
    } finally {
      signalPress();
    }
    const samples: { at: number; booked: boolean; bar: string | null; fraction: number | null }[] = [];
    for (let step = 0; step < 80; step += 1) {
      samples.push({ at: Date.now() - pressedAt, ...(await read()) });
      await page.waitForTimeout(50);
    }

    const bookedFirst = samples.find((entry) => entry.booked);
    expect(bookedFirst, "the first note is booked").toBeTruthy();
    // The delayed load really happened: the booking could not land on the press itself.
    // The first booking must still follow the press by more than one observation interval.
    expect(bookedFirst!.at, "the booking did not land on the press").toBeGreaterThan(50);

    // Before the booking the line is still at the score's start (no bar lit, or bar 1 at 0).
    const before = samples.filter((entry) => !entry.booked);
    expect(before.length, "there are samples before the booking").toBeGreaterThanOrEqual(2);
    // At the very start the line already sits at the first card's left edge (a few per cent of the bar), so the
    // still line is read against where it stood on the first sample.
    const startFraction = samples[0]?.fraction ?? 0;
    for (const entry of before) {
      expect(
        entry.bar === null || (entry.bar === "1" && Math.abs((entry.fraction ?? 0) - startFraction) <= 0.012),
        `before the booking the line is at its start (bar ${entry.bar}, ${entry.fraction} vs ${startFraction})`,
      ).toBe(true);
    }

    // After it, the line moves with the take.
    const after = samples.filter((entry) => entry.booked);
    expect(
      after.some((entry) => entry.bar !== null && (Number(entry.bar) > 1 || (entry.fraction ?? 0) > 0.05)),
      "the line moves once the first note is booked",
    ).toBe(true);
  });
}
