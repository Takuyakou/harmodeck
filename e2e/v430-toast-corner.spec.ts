import { expect, test, type Locator, type Page } from "@playwright/test";
import { buildScenarioMidi, p10Scenario } from "../src/testing/p10SyntheticSongs";
import { dropMidi, openApp, openCapture } from "./helpers/app";

/**
 * V430-FIX1 §3: the workspace screen shows 「最初からやり直しました」 in the app's one toast at the bottom-right
 * corner, and the toast must not cover the save button, the name field or the save-range sentence at 1440×900,
 * 1280×800 and 1024×768. The corner is the viewport's (12 px from the bottom): the save form no longer reserves
 * that space, which used to lift the toast into the form, over the save-range sentence.
 * The Vault edit screen is not checked: it draws no 「最初からやり直す」 (see the note at the end of this file).
 */
interface Box { x: number; y: number; width: number; height: number }

const overlaps = (a: Box, b: Box) =>
  Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 0
  && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 0;

async function importScenario(page: Page) {
  await openApp(page);
  await openCapture(page);
  await dropMidi(page, buildScenarioMidi(p10Scenario("plain-8")), "v430-toast.mid");
  await expect(page.locator('[data-capture-stage="pre-analysis"]')).toBeVisible();
  await page.getByTestId("pre-analysis-analyze").click();
  await expect(page.getByTestId("correction-workspace")).toBeVisible();
}

/** Something to undo, then 「最初からやり直す」 from the settings, and wait for its toast in the corner stack. */
async function restart(page: Page) {
  const workspace = page.getByTestId("correction-workspace");
  await workspace.getByTestId("correction-card").first().click();
  await workspace.getByTestId("correction-mode-edit").click();
  await workspace.getByTestId("correction-note-list").getByRole("button", { name: "外す" }).first().click();
  await workspace.getByTestId("correction-settings").click();
  await workspace.getByTestId("correction-restart").click();
  await page.getByRole("dialog", { name: "最初からやり直しますか？" }).getByRole("button", { name: "最初からやり直す" }).click();
  const toast = page.locator(".lv-toast").filter({ hasText: "最初からやり直しました" });
  await expect(toast).toBeVisible();
  // The stack leaves its dialog position; wait for the entrance animation before measuring.
  await expect(page.locator(".lv-toast-stack")).not.toHaveClass(/lv-toast-stack-dialog/);
  await toast.evaluate(async (element) => {
    await Promise.all(element.getAnimations().map((animation) => animation.finished.catch(() => undefined)));
  });
  return toast;
}

async function boxes(targets: Array<{ name: string; locator: Locator }>): Promise<Array<{ name: string; box: Box }>> {
  const found: Array<{ name: string; box: Box }> = [];
  for (const target of targets) {
    if (await target.locator.count() === 0) continue;
    const box = await target.locator.boundingBox();
    if (box) found.push({ name: target.name, box });
  }
  return found;
}

async function toastOverlaps(page: Page, size: string, screen: string): Promise<string[]> {
  const workspace = page.getByTestId("correction-workspace");
  const toast = await restart(page);
  const toastBox = (await toast.boundingBox())!;
  const targets = await boxes([
    { name: "the save button", locator: workspace.locator(".lv-cw-save-primary:visible").first() },
    { name: "the name field", locator: workspace.locator('[data-testid="correction-save-name"]:visible').first() },
    { name: "the save-range sentence", locator: workspace.locator('[data-testid="correction-save-range"]:visible').first() },
  ]);
  return targets
    .filter((target) => overlaps(toastBox, target.box))
    .map((target) => `${screen} at ${size}: the toast ${JSON.stringify(toastBox)} overlaps ${target.name} ${JSON.stringify(target.box)}`);
}

test("V430-FIX1 §3 capture: the restart toast keeps clear of the save form at three sizes", async ({ page }) => {
  test.setTimeout(180_000);
  const failures: string[] = [];
  for (const size of ["1440x900", "1280x800", "1024x768"]) {
    const [width, height] = size.split("x").map(Number);
    await page.setViewportSize({ width: width!, height: height! });
    await importScenario(page);
    failures.push(...await toastOverlaps(page, size, "取り込む"));
  }
  expect(failures).toEqual([]);
});

// The Vault edit screen (ProgressionWorkspacePage → CorrectionWorkspace with `progression`) does not render the
// settings menu that holds 「最初からやり直す」 (`progression ? null` at CorrectionWorkspace.tsx:1099), and the
// save form's `onDiscard` is passed but never drawn. So the toast cannot be raised there; the report names this
// gap instead of inventing a control. Both screens draw the same save form and the same `:has(.lv-cw-save)`
// toast placement, so the capture screen above covers the placement for both.
