import { expect, test, type Page } from "@playwright/test";

/** V420-CD: the screens for the lead to look at (not baselines), 1440×900. */
const SHOTS = "test-results/v420-cd-shots";

type Midi = { connect(): Promise<void>; emitAt(notes: number[], receivedAtMs: number, on?: boolean): void };
type Probe = { kind: "calibration" | "lap"; firstLapEpochMs: number; targets: { atMs: number }[] };

const shot = (page: Page, name: string) => page.screenshot({ path: `${SHOTS}/${name}.png` });

async function openApp(page: Page): Promise<void> {
  await page.addInitScript(() => {
    for (const key of Object.keys(localStorage)) if (key.startsWith("loop-vault:custom-drill-v1:")) localStorage.removeItem(key);
  });
  await page.goto("/?p12&cdprobe");
  await page.evaluate(async () => { await (window as unknown as { __p12Midi: Midi }).__p12Midi.connect(); });
  await page.locator('[data-nav="custom-drill"]').click();
  await expect(page.getByTestId("cd-list")).toBeVisible();
}

test("V420-CD shots", async ({ page, context }) => {
  test.setTimeout(240_000);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp(page);
  await shot(page, "01-list");

  await page.getByTestId("cd-more-sample-anticipation").click();
  await shot(page, "07-list-menu");
  await page.getByTestId("cd-delete-sample-anticipation").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await shot(page, "08-list-confirm");
  await page.getByRole("button", { name: /取り消す/ }).click();

  await page.getByTestId("cd-new").click();
  await expect(page.getByTestId("cd-create")).toBeVisible();
  await page.getByTestId("cd-copy-prompt").click();
  const prompt = await page.evaluate(() => navigator.clipboard.readText());
  const example = /```json\r?\n([\s\S]*?)\r?\n```/.exec(prompt)?.[1];
  expect(example, "the prompt carries the example pack").toBeTruthy();
  await page.getByTestId("cd-paste").fill(example!);
  await page.getByTestId("cd-paste").evaluate((element) => { element.scrollTop = 0; });
  await expect(page.getByTestId("cd-read-ok")).toBeVisible();
  await shot(page, "02-create-ok");

  const broken = JSON.parse(example!) as { pattern: { rh: string[] } };
  broken.pattern.rh = ["X..X|..X.|..X.|.X..", "X..X|..X.|..X.|.X."];
  await page.getByTestId("cd-paste").fill(JSON.stringify(broken, null, 2));
  await expect(page.getByTestId("cd-read-errors")).toBeVisible();
  await shot(page, "03-create-error");

  await page.getByTestId("cd-paste").fill(example!);
  await page.getByTestId("cd-listen").click();
  await expect(page.getByTestId("cd-save")).toBeEnabled({ timeout: 30_000 });
  await page.getByTestId("cd-save").click();
  await expect(page.getByTestId("cd-stage")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("cd-stage-2")).toHaveAttribute("aria-checked", "true");
  await shot(page, "04-stage-idle");

  // V420-FIX1: the calibration is opened from the list (no mandatory screen on start); the done button returns
  // to the list, and the card is opened again for the lap.
  await page.locator(".cd-back").click();
  await expect(page.getByTestId("cd-list")).toBeVisible();
  await page.getByTestId("cd-calibration-pill").click();
  await expect(page.getByTestId("cd-calibrate")).toBeVisible();
  await page.getByTestId("cd-calibrate-start").click();
  await page.waitForFunction(() => (window as unknown as { __cdProbe?: unknown }).__cdProbe !== undefined, undefined, { timeout: 20_000 });
  const info = await page.evaluate(() => (window as unknown as { __cdProbe: Probe }).__cdProbe);
  for (const target of info.targets) await page.evaluate(({ at, offset }) => {
    const midi = (window as unknown as { __p12Midi: Midi }).__p12Midi;
    midi.emitAt([60], at + offset);
    midi.emitAt([60], at + offset + 40, false);
  }, { at: info.firstLapEpochMs + target.atMs, offset: 20 });
  await expect(page.getByTestId("cd-calib-done")).toBeVisible({ timeout: 25_000 });
  await shot(page, "10-calibrate-done");
  await page.getByTestId("cd-calibrate-done").click();
  await expect(page.getByTestId("cd-list")).toBeVisible();
  await page.locator(".cd-card").first().click();
  await expect(page.getByTestId("cd-stage")).toBeVisible();

  await page.getByTestId("cd-start").click();
  const band = page.getByTestId("cd-lap-band");
  await expect(band).toBeVisible({ timeout: 60_000 });
  await expect(band).toContainText("今回は不合格");
  await page.getByTestId("cd-stop").click();
  await shot(page, "04b-stage-band");
});
