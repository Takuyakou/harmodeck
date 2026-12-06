import { expect, test, type Locator, type Page } from "@playwright/test";
import { buildScenarioMidi, p10Scenario } from "../src/testing/p10SyntheticSongs";
import { createSavedProgression, dropMidi, openApp, openCapture } from "./helpers/app";
import { settlePaint } from "./helpers/settle";

/**
 * V430-FIX2 §2: every screen shows the app's toast 24px from the right and 24px from the bottom (a fixed bottom
 * bar adds its own height, as before), and it does not cover the controls along the bottom.
 * Four screens raise it: 取り込む (「最初からやり直す」), ホーム (他のループ), the Vault list (コードをコピー) and the
 * Custom Drill practice (結果をコピー).
 */

const SIZES = [{ width: 1440, height: 900 }, { width: 1280, height: 800 }, { width: 1024, height: 768 }] as const;

interface Box { readonly x: number; readonly y: number; readonly width: number; readonly height: number }

const overlaps = (a: Box, b: Box) => Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 0
  && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 0;

/** The toast's corner distance, and how much of the bottom the screen reserves for its fixed bar. */
async function corner(page: Page, label: string): Promise<{ right: number; bottom: number; reserved: number }> {
  const toast = page.locator(".lv-toast").first();
  await expect(toast, label).toBeVisible();
  await expect(page.locator(".lv-toast-stack")).not.toHaveClass(/lv-toast-stack-dialog/);
  await toast.evaluate(async (element) => {
    await Promise.all(element.getAnimations().map((animation) => animation.finished.catch(() => undefined)));
  });
  await page.waitForTimeout(120);
  return page.evaluate((name) => {
    const stack = document.querySelector<HTMLElement>(".lv-toast-stack")!;
    const box = document.querySelector(".lv-toast")!.getBoundingClientRect();
    stack.style.setProperty("--lv-toast-offset-bottom", "0px");
    const reserved = Number.parseFloat(getComputedStyle(stack).bottom);
    stack.style.removeProperty("--lv-toast-offset-bottom");
    return {
      right: document.documentElement.clientWidth - box.right,
      bottom: innerHeight - box.bottom,
      reserved,
      label: name,
    };
  }, label);
}

async function expectCorner(page: Page, label: string, controls: Locator[] = []): Promise<void> {
  const measured = await corner(page, label);
  expect(Math.abs(measured.right - 24), `${label}: right edge ${measured.right}`).toBeLessThanOrEqual(1);
  expect(Math.abs(measured.bottom - (24 + measured.reserved)), `${label}: bottom ${measured.bottom} vs 24 + ${measured.reserved}`)
    .toBeLessThanOrEqual(1);
  const toast = (await page.locator(".lv-toast").first().boundingBox())!;
  for (const control of controls) {
    if (await control.count() === 0) continue;
    const box = await control.first().boundingBox();
    if (box) expect(overlaps(toast, box), `${label}: the toast overlaps a bottom control`).toBe(false);
  }
  // It stays inside the window.
  expect(toast.x).toBeGreaterThanOrEqual(0);
  expect(toast.y).toBeGreaterThanOrEqual(0);
  expect(toast.x + toast.width).toBeLessThanOrEqual((await page.evaluate(() => innerWidth)) + 0.5);
  expect(toast.y + toast.height).toBeLessThanOrEqual((await page.evaluate(() => innerHeight)) + 0.5);
}

async function dismiss(page: Page): Promise<void> {
  const close = page.locator(".lv-toast-close").first();
  if (await close.count() > 0) await close.click().catch(() => undefined);
  await page.waitForTimeout(150);
}

async function restartInWorkspace(page: Page): Promise<void> {
  await openApp(page);
  await openCapture(page);
  await dropMidi(page, buildScenarioMidi(p10Scenario("plain-8")), "v430-toast-margin.mid");
  await expect(page.locator('[data-capture-stage="pre-analysis"]')).toBeVisible();
  await page.getByTestId("pre-analysis-analyze").click();
  const workspace = page.getByTestId("correction-workspace");
  await expect(workspace).toBeVisible();
  await workspace.getByTestId("correction-card").first().click();
  await workspace.getByTestId("correction-mode-edit").click();
  await workspace.getByTestId("correction-note-list").getByRole("button", { name: /削除|外す/ }).first().click();
  await workspace.getByTestId("correction-settings").click();
  await workspace.getByTestId("correction-restart").click();
  await page.getByRole("dialog").getByRole("button", { name: "最初からやり直す" }).click();
}

test("V430-FIX2 §2: 取り込む puts the toast 24px from the corner, clear of the save form", async ({ page }) => {
  test.setTimeout(180_000);
  for (const size of SIZES) {
    await page.setViewportSize(size);
    await restartInWorkspace(page);
    const workspace = page.getByTestId("correction-workspace");
    const label = `取り込む ${size.width}×${size.height}`;
    await expectCorner(page, label, [
      workspace.locator(".lv-cw-save-primary:visible"),
      workspace.locator('[data-testid="correction-save-name"]:visible'),
      workspace.locator('[data-testid="correction-save-range"]:visible'),
    ]);
    await dismiss(page);
  }
});

test("V430-FIX2 §2: ホーム puts the toast 24px from the corner", async ({ page }) => {
  test.setTimeout(180_000);
  await openApp(page);
  await createSavedProgression(page, "V430 toast home");
  await page.locator('[data-nav="home"]').click();
  const loop = page.getByTestId("home-today-loop");
  await expect(loop).toBeVisible();
  for (const size of SIZES) {
    await page.setViewportSize(size);
    await expect(page.locator(".lv-toast")).toHaveCount(0, { timeout: 10_000 });
    await loop.getByRole("button", { name: "他のループ", exact: true }).click();
    await expectCorner(page, `ホーム ${size.width}×${size.height}`);
    await dismiss(page);
  }
});

test("V430-FIX2 §2: the Vault list puts the toast 24px from the corner", async ({ page, context }) => {
  test.setTimeout(180_000);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await openApp(page);
  await createSavedProgression(page, "V430 toast vault");
  await page.locator('[data-nav="vault"]').click();
  await expect(page.getByTestId("vault-preview")).toBeVisible();
  for (const size of SIZES) {
    await page.setViewportSize(size);
    await expect(page.locator(".lv-toast")).toHaveCount(0, { timeout: 10_000 });
    await page.getByTestId("vault-preview").getByRole("button", { name: "コードをコピー", exact: true }).click();
    await expectCorner(page, `Vault の一覧 ${size.width}×${size.height}`);
    await dismiss(page);
  }
});

/** A two-bar pack: stage ② plays it in about 2.4s, so its result's copy toast comes quickly. */
const SHORT_PACK = {
  schemaVersion: 1, kind: "comping", title: "トーストの確認",
  goal: "2 小節の型を同じ高さで弾く", focus: "左手は 1 拍目だけ",
  tags: ["test"], key: "C", timeSignature: "4/4", bpm: 200, slotsPerBeat: 2,
  chart: "| Cmaj7 | Am7 |",
  voicing: { shape: "shell" },
  pattern: { rh: ["X.X.|X.X."], lh: ["B...|B..."] },
};

test("V430-FIX2 §2: the Custom Drill practice puts the toast 24px from the corner", async ({ page, context }) => {
  test.setTimeout(240_000);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.addInitScript(({ raw }) => {
    localStorage.setItem("loop-vault:live-midi-preferences:v1", JSON.stringify({ alwaysOnTop: true, showHistory: true, preferredInput: { backendId: "p12-synthetic", name: "synthetic", previousIndex: 0 } }));
    localStorage.setItem("loop-vault:live-midi-connection:v1", JSON.stringify({ autoConnect: true }));
    localStorage.setItem("loop-vault:custom-drill-v1:data", raw);
  }, {
    raw: JSON.stringify({
      app: "loopvault-custom-drill", fileVersion: 1, version: 1, contentVersion: 1, revision: 1,
      entries: { short: { id: "short", pack: SHORT_PACK, createdAt: "2026-12-05T00:00:00.000Z", progress: { passedStage: 2, streak: 0 } } },
      seededSamples: ["sample-anticipation", "sample-shuffle", "sample-thirds"],
      calibration: { offsetMs: 0, sdMs: 12, kept: 16, at: "2026-12-01T00:00:00.000Z" },
    }),
  });
  await page.goto("/?p12=midi&cdprobe");
  await page.evaluate(async () => (window as unknown as { __p12Midi: { connect(): Promise<void> } }).__p12Midi.connect());
  await expect(page.locator('[data-midi-kind="connected"]').first()).toBeVisible({ timeout: 15_000 });
  await page.locator('[data-nav="custom-drill"]').click();
  await page.getByTestId("cd-card-short").click();
  await expect(page.getByTestId("cd-stage")).toBeVisible();
  await page.getByTestId("cd-stage-2").click();
  await settlePaint(page);

  const openShortStage = async () => {
    await page.locator('[data-nav="custom-drill"]').click();
    await expect(page.getByTestId("cd-list")).toBeVisible();
    await page.getByTestId("cd-card-short").click();
    await expect(page.getByTestId("cd-stage")).toBeVisible();
    await page.getByTestId("cd-stage-2").click();
    await settlePaint(page);
  };

  for (const size of SIZES) {
    await page.setViewportSize(size);
    await openShortStage();
    await expect(page.locator(".lv-toast")).toHaveCount(0, { timeout: 10_000 });
    await page.getByTestId("cd-start").click();
    await expect(page.getByTestId("cd-lap-band")).toBeVisible({ timeout: 30_000 });
    await page.getByTestId("cd-stop").click();
    await expect(page.getByTestId("cd-result")).toBeVisible({ timeout: 15_000 });
    await page.getByTestId("cd-copy-result").click();
    await expectCorner(page, `Custom Drill ${size.width}×${size.height}`, [
      page.getByTestId("cd-copy-result"),
      page.getByTestId("cd-again"),
    ]);
    await dismiss(page);
  }
});
