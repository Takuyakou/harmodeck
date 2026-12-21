import { expect, test, type Page } from "@playwright/test";

// V432-1 U5 (author's decision): each screen names what it is for, in a small line above its title.

const SCREENS: [nav: string, title: string, kicker: string | null][] = [
  ["home", "ホーム", null],
  ["capture", "取り込む", "コード進行を取り出す"],
  ["vault", "Deck", "コード進行をためる"], // V432-2 U16: the screen word is Deck now (was Vault)
  ["voicing-loop", "Voicing Loop", null],
  ["chord-dojo", "Chord Dojo", "コード進行を弾く"],
  ["bass-practice", "Bass Practice", "低音を弾く"],
  ["custom-drill", "Custom Drill", "アプリに無い練習を、その場で作って弾く"],
  ["settings", "設定", "アプリを自分に合わせる"],
];
const SIZES = [[1280, 720], [1366, 768], [1920, 1080], [1024, 720], [768, 640]] as const;

async function go(page: Page, nav: string, title: string) {
  await page.locator(`[data-nav="${nav}"]`).click();
  await expect(page.locator(".lv-app-header-title")).toHaveText(title);
  await page.evaluate(() => Promise.all((document.getElementById("main-content")?.getAnimations() ?? [])
    .map((animation) => animation.finished.catch(() => undefined))));
}

const measure = (page: Page) => page.evaluate(() => {
  const box = (el: Element | null) => el ? el.getBoundingClientRect() : null;
  const headerEl = document.querySelector<HTMLElement>(".lv-app-header")!;
  const header = headerEl.getBoundingClientRect();
  const titleEl = document.querySelector<HTMLElement>(".lv-app-header-title")!;
  const title = titleEl.getBoundingClientRect();
  const kickerEl = document.querySelector<HTMLElement>(".lv-app-header-kicker");
  const shown = kickerEl !== null && getComputedStyle(kickerEl).display !== "none";
  const kicker = shown ? box(kickerEl) : null;
  const name = shown ? box(kickerEl!.parentElement) : null;
  const kickerLook = shown ? (() => {
    const style = getComputedStyle(kickerEl!);
    const probe = document.createElement("span");
    probe.style.position = "absolute";
    probe.style.color = "var(--lv-text-muted)";
    kickerEl!.append(probe);
    const muted = getComputedStyle(probe).color;
    probe.remove();

    // Sample the resolved color so this also handles the palettes' color-mix() backgrounds.
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    const luminance = (color: string) => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 1, 1);
      const data = ctx.getImageData(0, 0, 1, 1).data;
      if (data[3] !== 255) throw new Error(`The header contrast check expects an opaque resolved color: ${color}`);
      const [r, g, b] = [...data.slice(0, 3)].map((channel) => {
        const s = channel / 255;
        return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const text = luminance(style.color);
    const background = luminance(getComputedStyle(headerEl).backgroundColor);
    return {
      fontSize: style.fontSize,
      fontWeight: style.fontWeight,
      color: style.color,
      muted,
      contrast: (Math.max(text, background) + 0.05) / (Math.min(text, background) + 0.05),
    };
  })() : null;
  return {
    headerHeight: Math.round(header.height),
    kickerText: shown ? kickerEl!.textContent : null,
    kickerLook,
    titleLook: (() => { const s = getComputedStyle(titleEl); return `${s.fontSize} ${s.fontWeight}`; })(),
    beside: kicker ? kicker.left > title.right && kicker.top < title.bottom : null,
    inside: (kicker ?? title).top >= header.top && title.bottom <= header.bottom,
    centered: name ? Math.abs((name.top + name.bottom) / 2 - (header.top + header.bottom) / 2) <= 1.5 : null,
    cut: titleEl.scrollWidth > titleEl.clientWidth + 1 || (shown && kickerEl!.scrollWidth > kickerEl!.clientWidth + 1),
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  };
});

for (const skin of ["moss", "mono", "rose", "paper"] as const) {
  test(`U5 ${skin} shows muted captions share the header baseline and edition codes survive at narrow widths`, async ({ page }, info) => {
    await page.addInitScript((name) => localStorage.setItem("loop-vault:app-skin:v1", name), skin);
    await page.goto("/?p12");
    await expect(page.locator("html")).toHaveAttribute("data-app-skin", skin);
    await page.evaluate(() => document.fonts.ready);
    for (const [width, height] of SIZES) {
      await page.setViewportSize({ width, height });
      for (const [nav, title, kicker] of SCREENS) {
        await go(page, nav, title);
        const m = await measure(page);
        const label = `${skin} ${nav} ${width}×${height}`;
        expect(m.headerHeight, label).toBe(48);
        const px = width < 1180 ? 18 : Math.min(30, width * 0.0185);
        expect(m.titleLook, label).toBe(Number(px.toFixed(3)) + "px 750");
        expect(m.inside, label).toBe(true);
        expect(m.cut, label).toBe(false);
        expect(m.overflow, label).toBeLessThanOrEqual(0);
        if (kicker === null || (width < 1180 && !kicker.startsWith("HD–"))) {
          expect(m.kickerText, label).toBeNull();
        } else {
          expect(m.kickerText, label).toBe(kicker);
          // Match the muted text role in the active theme, not the retired one-palette RGB value.
          expect(m.kickerLook, label).toMatchObject({ fontSize: width < 951 ? "9px" : width < 1180 ? "10px" : "11px", fontWeight: "400" });
          expect(m.kickerLook?.color, label).toBe(m.kickerLook?.muted);
          expect(m.kickerLook?.contrast, label).toBeGreaterThanOrEqual(4.5);
          expect(m.beside, label).toBe(width >= 1180);
          expect(m.centered, label).toBe(true);
        }
        if (nav === "voicing-loop") {
          // The practice mark lives beside the menu button and disappears at compact widths.
          const mark = await page.locator(".lv-app-header-leading").evaluate((el) => getComputedStyle(el, "::after").content);
          expect(mark, label).toBe(width >= 1180 ? '"HD–VL　/　PRACTICE"' : "none");
          await expect(page.locator(".lv-app-header-home")).toHaveAccessibleName("Voicing Loop のメニューへ");
        }
        if (nav === "custom-drill") {
          // The line moved up into the header; the list keeps its heading only.
          await expect(page.getByTestId("cd-list").locator(".hl-kicker")).toHaveCount(0);
          await expect(page.getByTestId("cd-list").getByRole("heading", { level: 1, name: "ドリルの一覧" })).toBeVisible();
          await expect(page.getByTestId("cd-list").getByTestId("cd-count")).toHaveText(/\d/);
        }
      }
      await go(page, "custom-drill", "Custom Drill");
      await page.locator(".lv-app-header").screenshot({ path: info.outputPath(`u5-header-custom-drill-${width}x${height}.png`) });
      await go(page, "vault", "Deck"); // V432-2 U16: the screen word is Deck now (was Vault)
      await page.locator(".lv-app-header").screenshot({ path: info.outputPath(`u5-header-vault-${width}x${height}.png`) });
    }
  });
}
