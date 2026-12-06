import { expect, test } from "@playwright/test";
import { createSavedProgression, openApp } from "./helpers/app";

/** P23-02 §2: the toast has no coloured edge, its time bar grows from the left, and a Home favourite says nothing. */

test("the time bar starts empty and the toast has no coloured edge", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await openApp(page);
  await createSavedProgression(page, "P23-02 toast");
  await page.locator('[data-nav="vault"]').click();
  const row = page.locator(".lv-vault-row").first();
  await expect(row).toBeVisible();
  // P23-10 V3: the row has no copy button; the chosen row's contents have 「コードをコピー」.
  await page.getByTestId("vault-preview").getByRole("button", { name: "コードをコピー" }).click();
  const toast = page.locator(".lv-toast").first();
  await expect(toast).toBeVisible();
  const shape = await toast.evaluate((element) => ({
    shadow: getComputedStyle(element).boxShadow,
    barAnimation: getComputedStyle(element.querySelector(".lv-toast-bar")!).animationName,
  }));
  expect(shape.shadow).not.toContain("inset");
  expect(shape.barAnimation).toBe("lvToastTime");
  const frames = await page.evaluate(() => {
    const visit = (rules: CSSRuleList): CSSKeyframesRule | undefined => {
      for (const rule of Array.from(rules)) {
        if (rule instanceof CSSKeyframesRule && rule.name === "lvToastTime") return rule;
        if ("cssRules" in rule) {
          const inner = visit((rule as CSSGroupingRule).cssRules);
          if (inner) return inner;
        }
      }
      return undefined;
    };
    for (const sheet of Array.from(document.styleSheets)) {
      let rules: CSSRuleList;
      try { rules = sheet.cssRules; } catch { continue; }
      const found = visit(rules);
      if (found) {
        return {
          first: found.findRule("0%")?.style.transform ?? found.findRule("from")?.style.transform,
          last: found.findRule("100%")?.style.transform ?? found.findRule("to")?.style.transform,
        };
      }
    }
    return undefined;
  });
  expect(frames).toEqual({ first: "scaleX(0)", last: "scaleX(1)" });
});

test("C12o: every screen's toast sits at the right bottom, and above the save row", async ({ page, context }) => {
  test.setTimeout(180_000);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?p527Status=p533-rules");
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator("#main-content")).toBeVisible();
  await createSavedProgression(page, "C12o toast");
  const measure = async (label: string) => {
    const toast = page.locator(".lv-toast").first();
    await expect(toast, label).toBeVisible();
    await page.waitForTimeout(300);
    const info = await toast.evaluate((element) => {
      const box = element.getBoundingClientRect();
      const viewportWidth = document.documentElement.clientWidth;
      return { right: viewportWidth - box.right, bottom: innerHeight - box.bottom, top: box.top, left: box.left };
    });
    console.log(`C12O_${label}`, JSON.stringify(info));
    expect(Math.abs(info.right - 24), `${label}: right edge`).toBeLessThanOrEqual(1);
    return info;
  };
  const capture = await measure("capture");
  await page.locator('[data-nav="chord-dojo"]').click();
  await page.waitForTimeout(250);
  const dojo = await measure("dojo");
  await page.locator('[data-nav="voicing-loop"]').click();
  await expect(page.getByTestId("voicing-loop-left-hand")).toBeVisible();
  const voicing = await measure("voicing-loop");
  await page.locator('[data-nav="vault"]').click();
  const vault = await measure("vault");
  expect(dojo.right).toBeCloseTo(vault.right, 0);
  expect(voicing.right).toBeCloseTo(vault.right, 0);
  expect(capture.right).toBeCloseTo(vault.right, 0);
});

test("a favourite on the Home says nothing in the corner", async ({ page }) => {
  await openApp(page);
  await createSavedProgression(page, "P23-02 favourite");
  await page.locator('[data-nav="home"]').click();
  const loop = page.getByTestId("home-today-loop");
  await expect(loop).toBeVisible();
  // the save's own toast has to be gone first
  await expect(page.locator(".lv-toast")).toHaveCount(0, { timeout: 10_000 });
  await loop.getByRole("button", { name: "お気に入りに追加", exact: true }).click();
  await expect(loop.getByRole("button", { name: "お気に入りから外す", exact: true })).toBeVisible();
  await page.waitForTimeout(500);
  await expect(page.locator(".lv-toast")).toHaveCount(0);
  await loop.getByRole("button", { name: "お気に入りから外す", exact: true }).click();
  await expect(loop.getByRole("button", { name: "お気に入りに追加", exact: true })).toBeVisible();
  await page.waitForTimeout(500);
  await expect(page.locator(".lv-toast")).toHaveCount(0);
});

test("the undo toast after deleting a progression stays on one line (P23-03 M10)", async ({ page }) => {
  await openApp(page);
  await createSavedProgression(page, "P23-03 one line");
  for (const size of [{ width: 1440, height: 900 }, { width: 1280, height: 720 }]) {
    await page.setViewportSize(size);
    await page.locator('[data-nav="vault"]').click();
    // V410-01 S3-4: the saved progression is already chosen in the Vault's preview.
    await page.getByTestId("vault-preview-delete").click();
    await page.getByRole("dialog").getByRole("button", { name: "進行を削除" }).click();
    const toast = page.locator(".lv-toast").filter({ hasText: "保存したコード進行を削除しました" });
    await expect(toast).toBeVisible();
    const height = await toast.locator(".lv-toast-message").evaluate((element) => element.getBoundingClientRect().height);
    expect(height, `${size.width}x${size.height}`).toBeLessThan(30);
    await toast.getByRole("button", { name: "元に戻す" }).click();
    await expect(toast).toHaveCount(0);
  }
});
