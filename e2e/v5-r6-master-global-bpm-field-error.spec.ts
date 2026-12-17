import { expect, test, type Page } from "@playwright/test";
import { openApp } from "./helpers/app";

const T = (page: Page, id: string) => page.getByTestId(id);
const tabs = ["turn", "grab", "test"] as const;
const errorId = "global-bpm-field-error";
const message = "BPM は 30〜240 の数値を入力してください。";

async function enterInvalid(page: Page, field: string) {
  await T(page, field + "-value").dblclick();
  const input = T(page, field + "-input");
  await input.fill("abc");
  await input.press("Enter");
  await expect(T(page, field + "-value")).toBeFocused();
}

for (const viewport of [{ width: 768, height: 640 }, { width: 1440, height: 900 }]) {
  test(`Paper Master: global BPM error leaves all tabs and piano clear at ${viewport.width}×${viewport.height}`, async ({ page }, info) => {
    await page.setViewportSize(viewport);
    await page.addInitScript(() => localStorage.setItem("loop-vault:app-skin:v1", "paper"));
    await openApp(page, "?p12=no-midi");
    await page.locator('[data-nav="chord-dojo"]').click();
    await T(page, "home-master").getByRole("button", { name: "2-5-1 Master", exact: true }).click();
    const piano = T(page, "master251-turn-keyboard").locator("svg").first();
    await expect(piano).toBeVisible();
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    });

    const before = await piano.boundingBox();
    expect(before).not.toBeNull();
    const initialScroll = await page.locator("#main-content").evaluate(el => [el.scrollTop, el.scrollHeight - el.clientHeight]);
    const value = T(page, "global-bpm-value");
    const commonBefore = (await value.getAttribute("aria-valuenow"))!;
    const ownBefore = (await T(page, "master251-bpm-value").getAttribute("aria-valuenow"))!;
    const error = T(page, errorId);
    await enterInvalid(page, "global-bpm");
    await expect(value).toHaveAttribute("aria-valuenow", commonBefore);
    await expect(value).toHaveAttribute("aria-describedby", errorId);
    await expect(error).toHaveText(message);
    await expect(error).toHaveAttribute("data-header-gap", "");
    if (viewport.width === 768) await expect(error).toHaveAttribute("data-header-compact", "");
    else await expect(error).not.toHaveAttribute("data-header-compact");
    await expect(error).toBeInViewport({ ratio: 1 });
    await expect(value.locator(".lv-tip")).toHaveCount(0);
    await expect(page.locator(".lv-toast").filter({ hasText: message })).toHaveCount(0);
    const after = (await piano.boundingBox())!;
    for (const key of ["x", "y", "width", "height"] as const) expect(Math.abs(after[key] - before![key])).toBeLessThan(0.6);
    expect(await page.locator("#main-content").evaluate(el => [el.scrollTop, el.scrollHeight - el.clientHeight])).toEqual(initialScroll);
    const geometry = await error.evaluate((el, tabNames) => {
      const inset = 0.6;
      const rect = el.getBoundingClientRect();
      const shell = document.querySelector(".lv-app-header")!.getBoundingClientRect();
      const leading = document.querySelector(".lv-app-header-leading")!;
      const controls = document.querySelector("[data-global-actions]")!.getBoundingClientRect();
      const title = Math.max(...Array.from(leading.children).map(child => child.getBoundingClientRect()).filter(r => r.width > 0).map(r => r.right));
      const intersects = (r: DOMRect) => Math.min(rect.right, r.right) - Math.max(rect.left, r.left) > inset
        && Math.min(rect.bottom, r.bottom) - Math.max(rect.top, r.top) > inset;
      const text = Array.from(el.querySelectorAll(":scope > span")).flatMap(part => {
        const range = document.createRange();
        range.selectNodeContents(part);
        return Array.from(range.getClientRects()).filter(r => r.width > 0 && r.height > 0);
      });
      const rows = new Set(text.map(r => Math.round(r.top))).size;
      const headerTitle = leading.querySelector(".lv-app-header-title")!;
      const titleInk = document.createRange();
      titleInk.selectNodeContents(headerTitle);
      const titleBox = headerTitle.getBoundingClientRect();
      const tabChecks = tabNames.map(tab => {
        const target = document.querySelector(`[data-testid="master251-tab-${tab}"]`)!;
        const r = target.getBoundingClientRect();
        return { tab, overlap: intersects(r), hit: target.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) };
      });
      return {
        fit: el.scrollWidth - el.clientWidth <= 1,
        range: (el.querySelector(":scope > span") as HTMLElement).innerText,
        gapsHidden: Array.from(el.querySelectorAll("[data-bpm-error-gap]")).every(gap => getComputedStyle(gap).display === "none"),
        size: getComputedStyle(el).fontSize,
        header: rect.left >= title + 3 && rect.right <= controls.left - 3 && rect.top >= shell.top && rect.bottom <= shell.bottom,
        ink: text.length > 0 && text.every(r => r.left >= rect.left - inset && r.right <= rect.right + inset && r.top >= rect.top - inset && r.bottom <= rect.bottom + inset),
        piano: intersects(document.querySelector('[data-testid="master251-turn-keyboard"] svg')!.getBoundingClientRect()),
        passive: getComputedStyle(el).pointerEvents === "none",
        rows,
        titleIntact: !intersects(titleBox) && Array.from(titleInk.getClientRects()).every(r => r.right <= titleBox.right + inset),
        tabChecks,
      };
    }, tabs);
    expect(geometry).toEqual({
      fit: true, range: viewport.width === 768 ? "BPMは30〜240" : "BPM は 30〜240", gapsHidden: viewport.width === 768, size: "11px",
      header: true, ink: true, piano: false, passive: true, rows: viewport.width === 768 ? 3 : 1, titleIntact: true,
      tabChecks: tabs.map(tab => ({ tab, overlap: false, hit: true })),
    });
    await info.attach("bpm-alert-bounds", { body: JSON.stringify(geometry), contentType: "application/json" });
    await page.screenshot({ path: info.outputPath("paper-master-bpm-error-no-obstruction.png") });

    for (const tab of ["grab", "test", "turn"] as const) {
      await T(page, `master251-tab-${tab}`).click();
      await expect(T(page, `master251-tab-${tab}`)).toHaveAttribute("aria-selected", "true");
      await expect(error).toBeVisible();
    }
    await value.dblclick();
    const input = T(page, "global-bpm-input");
    await expect(error).toHaveCount(0);
    await input.fill(commonBefore);
    await input.press("Enter");
    await expect(value).toHaveAttribute("aria-valuenow", commonBefore);
    await expect(value).toBeFocused();

    await enterInvalid(page, "master251-bpm");
    const practiceWarning = T(page, "master251-bpm-field-error");
    await expect(practiceWarning).toHaveText("BPM は 40〜140 の数値を入力してください。");
    await expect(practiceWarning).not.toHaveAttribute("data-header-gap");
    await expect(T(page, "master251-bpm-value")).toHaveAttribute("aria-valuenow", ownBefore);
    await expect(value).toHaveAttribute("aria-valuenow", commonBefore);
  });
}
