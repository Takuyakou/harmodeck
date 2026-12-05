import { expect, test, type Page } from "@playwright/test";
import { SAMPLE_PACKS } from "../src/domain/customDrill/samples";

/**
 * V420-REL 1-2e: a running lap must not move the practice screen — the chart cards, the lane, the keyboard
 * and the start/stop button keep one place. Measured at 1440×900 before the run, while it runs (before and
 * after a chord change), when a lap's band appears and after the stop; every edge has to keep within 0.5px
 * (the same measuring as `e2e/v420-ui1-steady.spec.ts`).
 */
const TOLERANCE = 0.5;

interface Box { readonly x: number; readonly y: number; readonly width: number; readonly height: number }
type Snapshot = { readonly at: string; readonly boxes: Readonly<Record<string, Box | undefined>> };

const EDGES = ["x", "y", "width", "height"] as const;
/** 始める and 止める are two buttons with different words: only their top-left has to stay. */
const CORNERS = ["x", "y"] as const;

/** The chart cards, the lane, the keyboard and the transport's button (start or stop). */
const measure = (page: Page, at: string): Promise<Snapshot> => page.evaluate((label) => {
  const box = (selector: string): Box | undefined => {
    const element = document.querySelector<HTMLElement>(selector);
    if (!element) return undefined;
    const rect = element.getBoundingClientRect();
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
  };
  return {
    at: label,
    boxes: {
      chart: box(".cd-chart"),
      lane: box(".cd-lane"),
      keyboard: box(".cd-keyboard"),
      transport: box('[data-testid="cd-stop"]') ?? box('[data-testid="cd-start"]'),
    },
  };
}, at);

function expectSteady(name: string, snapshots: readonly Snapshot[]): void {
  const first = snapshots[0]!;
  for (const snapshot of snapshots.slice(1)) {
    for (const key of Object.keys(first.boxes)) {
      const before = first.boxes[key];
      const after = snapshot.boxes[key];
      expect(before, `${name}: ${key} is not on the screen`).toBeDefined();
      expect(after, `${name} ${snapshot.at}: ${key} is not on the screen`).toBeDefined();
      for (const edge of key === "transport" ? CORNERS : EDGES) {
        expect(Math.abs(after![edge] - before![edge]), `${name} ${snapshot.at}: ${key} ${edge} ${before![edge]} → ${after![edge]}`)
          .toBeLessThanOrEqual(TOLERANCE);
      }
    }
  }
}

/**
 * The app's own samples, stage 3 open and calibrated. The packs themselves stay the app's — this test is about
 * the layout, not about what a pack holds.
 */
async function prepare(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 });
  const file = {
    app: "loopvault-custom-drill", fileVersion: 1, version: 1, contentVersion: 1, revision: 1,
    entries: Object.fromEntries(SAMPLE_PACKS.map((sample) => [sample.id, {
      id: sample.id, pack: sample.pack, sampleId: sample.id, createdAt: "2026-12-01T00:00:00.000Z",
      progress: { passedStage: 2, streak: 0 },
    }])),
    seededSamples: SAMPLE_PACKS.map((sample) => sample.id),
    calibration: { offsetMs: 0, sdMs: 12, kept: 16, at: "2026-12-01T00:00:00.000Z" },
  };
  await page.addInitScript((data) => {
    for (const key of Object.keys(localStorage)) if (key.startsWith("loop-vault:custom-drill-v1:")) localStorage.removeItem(key);
    localStorage.setItem("loop-vault:custom-drill-v1:data", data);
  }, JSON.stringify(file));
  await page.goto("/?p12&cdprobe");
  // The stage's start button is live only with the keyboard connected (the MIDI fixture of `?p12`).
  await page.evaluate(async () => { await (window as unknown as { __p12Midi: { connect(): Promise<void> } }).__p12Midi.connect(); });
  await page.locator('[data-nav="custom-drill"]').click();
  await expect(page.getByTestId("cd-list")).toBeVisible();
}

/** Runs stage 3 with nothing played: the lap's band appears (a failed lap) and the run stays on. */
async function steadyRun(page: Page, cardId: string): Promise<void> {
  await page.getByTestId(`cd-card-${cardId}`).click();
  await expect(page.getByTestId("cd-stage")).toBeVisible();
  await page.getByTestId("cd-stage-3").click();
  await expect(page.getByTestId("cd-phase")).toContainText("ゆっくり弾く");

  const idle = await measure(page, "走り出す前");
  await page.getByTestId("cd-start").click();
  await expect(page.getByTestId("cd-stop")).toBeVisible({ timeout: 20_000 });
  const running = await measure(page, "走っている間");

  // The comping sample changes its chord at the bar line: measure the first bar before the change, then the next.
  const current = page.locator(".cd-now-chord b").first();
  const first = await current.textContent();
  await expect(page.locator(".cd-now-bar")).toContainText("2 /", { timeout: 40_000 });
  expect(await current.textContent(), "the second bar names another chord").not.toBe(first);
  const changed = await measure(page, "コードが替わった後");

  // Stopped in the middle of a lap: the practice screen comes back, nothing having moved.
  await page.getByTestId("cd-stop").click();
  await expect(page.getByTestId("cd-start")).toBeVisible({ timeout: 20_000 });
  const stopped = await measure(page, "止めた時");

  // A lap with nothing played fails: the band shows in its reserved place while the run stays on.
  await page.getByTestId("cd-start").click();
  await expect(page.getByTestId("cd-lap-band")).toBeVisible({ timeout: 60_000 });
  const band = await measure(page, "帯が出た時");
  expectSteady(cardId, [idle, running, changed, stopped, band]);
}

test("V420-REL 1-2e: the comping sample's stage 3 keeps every part in place", async ({ page }) => {
  test.setTimeout(180_000);
  await prepare(page);
  await steadyRun(page, "sample-anticipation");
});

test("V420-REL 1-2e: the single line's stage 3 keeps every part in place", async ({ page }) => {
  test.setTimeout(180_000);
  await prepare(page);
  await steadyRun(page, "sample-thirds");
});
