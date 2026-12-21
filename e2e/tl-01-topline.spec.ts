import { expect, test } from "@playwright/test";

/** TL-01: Voicing Loop's sixth shape 「トップライン」 and its locked 「なめらかにつなぐ」. */
test.describe("TL-01 トップライン", () => {
  for (const size of [{ width: 1280, height: 720 }, { width: 1440, height: 900 }]) {
    test(`choose it, the switch is shown ON and locked, another shape gets the remembered switch back (${size.width}×${size.height})`, async ({ page }) => {
      await page.setViewportSize(size);
      await page.goto("/?p527Status=p533-rules");
      await page.locator('[data-nav="voicing-loop"]').click();
      await page.getByTestId("voicing-loop-source-group").locator("summary").click();
      await page.getByRole("radio", { name: "自動生成", exact: true }).click();
      const trigger = page.getByTestId("voicing-loop-shape-button");
      const menu = page.getByTestId("voicing-loop-shape-menu");
      const smooth = menu.getByTestId("voicing-loop-shape-smooth").getByRole("switch");

      // Remember 「なめらかにつなぐ」 OFF on 基本 first.
      await trigger.click();
      await expect(menu.locator("[data-shape]")).toHaveCount(6);
      await expect(menu.locator('[data-shape="topline"]')).toContainText("トップライン");
      await expect(menu.locator('[data-shape="topline"]')).toContainText("最高音の流れをなめらかに");
      await expect(smooth).toHaveAttribute("aria-checked", "true");
      await smooth.click();
      await expect(smooth).toHaveAttribute("aria-checked", "false");

      // トップライン: ON, locked, 「自動適用」.
      await menu.locator('[data-shape="topline"]').click();
      await expect(trigger).toContainText("トップライン");
      await expect(menu.locator('[data-shape="topline"]')).toHaveAttribute("aria-pressed", "true");
      await expect(smooth).toHaveAttribute("aria-checked", "true");
      await expect(smooth).toBeDisabled();
      await expect(menu.getByTestId("voicing-loop-shape-smooth-auto")).toHaveText("自動適用");
      await expect(menu.getByTestId("voicing-loop-shape-tension")).toBeEnabled();
      await expect(menu.getByTestId("voicing-loop-shape-spread")).toBeEnabled();
      // The whole menu is on screen.
      const box = await menu.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.y + box!.height).toBeLessThanOrEqual(size.height);

      // テンション + 広げる are kept and named on the button.
      await menu.getByTestId("voicing-loop-shape-tension").check();
      await menu.getByTestId("voicing-loop-shape-spread").check();
      await page.keyboard.press("Escape");
      await expect(trigger.locator(".lv-tip")).toHaveAttribute("data-tip", "トップライン + テンション + 広げる");
      await expect(trigger).toHaveAttribute("aria-label", "ボイシング: トップライン + テンション + 広げる");
      const stored = await page.evaluate(() => JSON.parse(window.localStorage.getItem("loop-vault:voicing-loop-shape:v1") ?? "null"));
      expect(stored).toMatchObject({ shape: "topline", tension: true, spread: true });
      // Every card is played (no 「代わり」).
      await expect(page.getByTestId("voicing-loop-event").first()).toBeVisible();
      await expect(page.locator('[data-testid="voicing-loop-event"][data-auto-fallback="true"]')).toHaveCount(0);

      // Back to シェル: the remembered OFF comes back, unlocked.
      await trigger.click();
      await menu.locator('[data-shape="shell"]').click();
      await expect(smooth).toBeEnabled();
      await expect(smooth).toHaveAttribute("aria-checked", "false");
      await page.keyboard.press("Escape");

      // A reload keeps the choice.
      await trigger.click();
      await menu.locator('[data-shape="topline"]').click();
      await page.reload();
      await page.locator('[data-nav="voicing-loop"]').click();
      await expect(page.getByTestId("voicing-loop-shape-button")).toContainText("トップライン");
    });
  }

  test("all four part combinations play every card of the eight-chord fixture (no 代わり, start enabled)", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/?p527Status=p533-rules");
    await page.locator('[data-nav="voicing-loop"]').click();
    const workspace = page.getByTestId("voicing-loop-workspace");
    await page.getByTestId("voicing-loop-source-group").locator("summary").click();
    await page.getByRole("radio", { name: "自動生成", exact: true }).click();
    await expect(workspace.getByTestId("voicing-loop-event")).toHaveCount(8);
    const trigger = page.getByTestId("voicing-loop-shape-button");
    const menu = page.getByTestId("voicing-loop-shape-menu");
    await trigger.click();
    await menu.locator('[data-shape="topline"]').click();
    await page.keyboard.press("Escape");
    for (const [tension, spread] of [[false, false], [true, false], [false, true], [true, true]] as const) {
      await expect(menu).toHaveCount(0);
      await trigger.click();
      await menu.getByTestId("voicing-loop-shape-tension").setChecked(tension);
      await menu.getByTestId("voicing-loop-shape-spread").setChecked(spread);
      await page.keyboard.press("Escape");
      await expect(workspace.getByText(/個のコードを再生できません/)).toHaveCount(0);
      await expect(workspace.locator('[data-testid="voicing-loop-event"][data-auto-fallback="true"]')).toHaveCount(0);
      await expect(workspace.getByTestId("voicing-loop-transport").getByRole("button", { name: "開始", exact: true })).toBeEnabled();
    }
  });
});
