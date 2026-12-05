import { expect, test, type Page } from "@playwright/test";
import { createMidiFixture } from "./helpers/midiFixture";
import { loadMidiForPreAnalysis, openApp, openTextCapture, openVault, waitForSidebarSettled } from "./helpers/app";
import { practiceFromVault } from "./helpers/practice";

/**
 * V411-02: the photos the lead looks at. Two sizes each, under p89-generated/V411-02/
 * (generated, never committed). Every screen is reached the way a person reaches it.
 */
const SIZES = [[1280, 720], [1440, 900]] as const;

const settle = (page: Page) => page.evaluate(() => Promise.all((document.getElementById("main-content")?.getAnimations() ?? [])
  .map((animation) => animation.finished.catch(() => undefined))));

async function shot(page: Page, name: string, width: number, height: number) {
  await settle(page);
  await page.waitForTimeout(200);
  await page.screenshot({ path: `p89-generated/V411-02/${name}-${width}x${height}.png` });
}

/** The header's 曲 {songBpm} chip, with its words out. */
async function hoverHeaderChip(page: Page) {
  const chip = page.getByTestId("global-bpm-song");
  await expect(chip).toBeVisible();
  await chip.hover();
  await expect(chip.locator(".lv-tip")).toBeVisible();
}

test.describe("V411-02 shots", () => {
  for (const [width, height] of SIZES) {
    test(`header tips at ${width}x${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      // The 曲 {songBpm} chip appears where a song names its own tempo: the Voicing Loop practice.
      await page.goto("/?p104=normal");
      await page.evaluate(() => document.fonts.ready);
      await openVault(page);
      await practiceFromVault(page, "Voicing Loop");
      await expect(page.getByTestId("voicing-loop-current-panel")).toBeVisible();
      await waitForSidebarSettled(page);
      await hoverHeaderChip(page);
      await shot(page, "header-tips", width, height);
    });

    test(`live MIDI settings at ${width}x${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await openApp(page);
      await page.getByRole("button", { name: /設定/ }).first().click();
      const rows = page.locator(".lv-live-settings-rows, [data-testid='live-midi-settings']").first();
      await expect(rows.or(page.getByTestId("settings-view")).first()).toBeVisible();
      await shot(page, "live-midi-settings", width, height);
    });

    test(`live MIDI mini menu at ${width}x${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto("/?p12=midi");
      await page.evaluate(() => document.fonts.ready);
      await page.locator('[data-nav="live-midi"]').click();
      const preview = page.getByTestId("live-midi-web-preview");
      await expect(preview).toBeVisible();
      await page.evaluate(async () => {
        const bridge = (window as unknown as { __p12Midi?: { connect: () => Promise<void> } }).__p12Midi;
        await bridge?.connect();
      });
      const mini = preview.locator(".lv-live-mini");
      await expect(mini).toBeVisible();
      await mini.getByRole("combobox").first().click();
      await expect(page.locator("[role='listbox']")).toBeVisible();
      await shot(page, "live-midi-mini-menu", width, height);
    });

    test(`text intake heads at ${width}x${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await openTextCapture(page);
      await expect(page.locator(".lv-text-unified-head").first()).toBeVisible();
      await shot(page, "text-intake-heads", width, height);
    });

    test(`vault rows and dates at ${width}x${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto("/?p104=normal");
      await page.evaluate(() => document.fonts.ready);
      await openVault(page);
      const row = page.locator(".lv-vault-row").first();
      await expect(row).toBeVisible();
      // The first row is chosen when the Vault opens, so the preview is already there.
      await expect(page.getByTestId("vault-preview-dates")).toContainText("保存");
      await shot(page, "vault-list", width, height);

      // An overwrite on another day writes 「保存 … · 更新 …」.
      await row.getByRole("button", { name: /開いて編集/ }).click();
      const workspace = page.getByTestId("correction-workspace");
      await expect(workspace).toBeVisible();
      await workspace.getByTestId("correction-card").nth(1).click();
      const typed = workspace.locator("[data-testid='correction-name-candidates'] button:not([data-start])").nth(1);
      await typed.click();
      await page.getByRole("button", { name: "上書き保存", exact: true }).click();
      await openVault(page);
      await expect(page.locator(".lv-vault-row").first()).toBeVisible();
      await expect(page.getByTestId("vault-preview-dates")).toContainText("更新");
      await shot(page, "vault-preview-updated", width, height);
    });

    test(`workspace bar and inspector at ${width}x${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto("/?p104=normal");
      await page.evaluate(() => document.fonts.ready);
      await openVault(page);
      await page.locator(".lv-vault-row").first().getByRole("button", { name: /開いて編集/ }).click();
      const workspace = page.getByTestId("correction-workspace");
      await expect(workspace).toBeVisible();
      await workspace.getByTestId("correction-mode-edit").click();
      await shot(page, "correction-bar-vault", width, height);

      await workspace.getByTestId("correction-card").nth(2).click();

      // A sentence chip on a small button: it stays on one line, inside the right column.
      const typeName = workspace.getByTestId("correction-inspector").getByRole("button", { name: /コードを入力/ });
      await typeName.hover();
      await expect(typeName.locator(".lv-tip")).toBeVisible();
      await shot(page, "inspector-tip-type", width, height);

      await workspace.getByTestId("correction-name-candidates").locator("button:not([data-start])").nth(1).click();
      await expect(workspace.getByTestId("correction-changed-tag")).toHaveText("変更");
      await shot(page, "inspector-badge", width, height);

      await workspace.getByTestId("correction-mode-check").click();
      await workspace.getByRole("button", { name: /コードを入力/ }).click();
      const editor = page.locator("[data-testid='quick-chord-editor'], [role='dialog']").last();
      await expect(editor).toBeVisible();
      await shot(page, "quick-chord-editor", width, height);
    });

    test(`correction bar in the MIDI capture at ${width}x${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await openApp(page);
      await loadMidiForPreAnalysis(page, createMidiFixture({ voiceCount: 3 }), "v411-02-shots.mid");
      await page.getByTestId("pre-analysis-analyze").click();
      const workspace = page.getByTestId("correction-workspace");
      await expect(workspace).toBeVisible();
      await workspace.getByTestId("correction-card").first().click();
      await workspace.getByTestId("correction-mode-edit").click();
      await shot(page, "correction-bar-capture", width, height);
    });

    test(`fingering editor at ${width}x${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto("/?p527Status=p533-rules");
      await page.evaluate(() => document.fonts.ready);
      await page.locator('[data-nav="voicing-loop"]').click();
      const workspace = page.getByTestId("voicing-loop-workspace");
      await expect(workspace).toBeVisible();
      await workspace.getByRole("button", { name: "運指を編集", exact: true }).click();
      const editor = page.getByRole("dialog", { name: "運指を編集" });
      await expect(editor).toBeVisible();
      await shot(page, "fingering-editor-ok", width, height);

      const rows = editor.locator("[data-testid^='fingering-row-right-']");
      await expect(rows.first()).toBeVisible();
      await editor.locator("[data-testid='fingering-pill-right-1-1']").click();
      await expect(editor.getByTestId("fingering-error")).toBeVisible();
      await shot(page, "fingering-editor-error", width, height);
    });

    test(`pre-analysis at ${width}x${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await openApp(page);
      await loadMidiForPreAnalysis(page, createMidiFixture({ voiceCount: 4 }), "v411-02-pre.mid");
      const workspace = page.getByTestId("pre-analysis-workspace");
      await expect(workspace).toBeVisible();
      await page.getByTestId("pre-analysis-vzoom-in").click();
      await expect(page.getByTestId("pre-analysis-piano-roll")).toBeVisible();
      await shot(page, "pre-analysis", width, height);

      await page.locator(".lv-pa-bottom").getByRole("button", { name: /詳しい設定/ }).click();
      await expect(page.getByTestId("pre-analysis-advanced")).toBeVisible();
      await shot(page, "pre-analysis-advanced", width, height);
    });
  }
});