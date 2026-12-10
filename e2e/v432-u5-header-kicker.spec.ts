import { expect, test, type Page } from "@playwright/test";

// V432-1 U5 (author's decision): each screen names what it is for, in a small line above its title.

const SCREENS: [nav: string, title: string, kicker: string | null][] = [
  ["home", "ホーム", null],
  ["capture", "取り込む", "コード進行を取り出す"],
  ["vault", "Deck", "コード進行をためる"], // V432-2 U16: the screen word is Deck now (was Vault)
  ["voicing-loop", "Voicing Loop", "コード進行を繰り返す"],
  ["chord-dojo", "Chord Dojo", "コード進行を弾く"],
  ["bass-practice", "Bass Practice", "低音を弾く"],
  ["custom-drill", "Custom Drill", "アプリに無い練習を、その場で作って弾く"],
  ["settings", "設定", "アプリを自分に合わせる"],
];
const SIZES = [[1280, 720], [1366, 768], [1920, 1080], [1024, 720]] as const;

async function go(page: Page, nav: string, title: string) {
  await page.locator(`[data-nav="${nav}"]`).click();
  await expect(page.locator(".lv-app-header-title")).toHaveText(title);
  await page.evaluate(() => Promise.all((document.getElementById("main-content")?.getAnimations() ?? [])
    .map((animation) => animation.finished.catch(() => undefined))));
}

const measure = (page: Page) => page.evaluate(() => {
  const box = (el: Element | null) => el ? el.getBoundingClientRect() : null;
  const header = box(document.querySelector(".lv-app-header"))!;
  const titleEl = document.querySelector<HTMLElement>(".lv-app-header-title")!;
  const title = titleEl.getBoundingClientRect();
  const kickerEl = document.querySelector<HTMLElement>(".lv-app-header-kicker");
  const shown = kickerEl !== null && getComputedStyle(kickerEl).display !== "none";
  const kicker = shown ? box(kickerEl) : null;
  const name = shown ? box(kickerEl!.parentElement) : null;
  return {
    headerHeight: Math.round(header.height),
    kickerText: shown ? kickerEl!.textContent : null,
    kickerLook: shown ? (() => { const s = getComputedStyle(kickerEl!); return `${s.fontSize} ${s.fontWeight} ${s.color}`; })() : null,
    titleLook: (() => { const s = getComputedStyle(titleEl); return `${s.fontSize} ${s.fontWeight}`; })(),
    stacked: kicker ? kicker.bottom <= title.top + 0.5 && Math.abs(kicker.left - title.left) < 1 : null,
    inside: (kicker ?? title).top >= header.top && title.bottom <= header.bottom,
    centered: name ? Math.abs((name.top + name.bottom) / 2 - (header.top + header.bottom) / 2) <= 1.5 : null,
    cut: titleEl.scrollWidth > titleEl.clientWidth + 1 || (shown && kickerEl!.scrollWidth > kickerEl!.clientWidth + 1),
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  };
});

test("U5 the header shows a small line above each screen's name, in two rows inside the 56px bar; it hides first when narrow", async ({ page }) => {
  await page.goto("/?p12");
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height });
    for (const [nav, title, kicker] of SCREENS) {
      await go(page, nav, title);
      const m = await measure(page);
      const label = `${nav} ${width}x${height}`;
      expect(m.headerHeight, label).toBe(56);
      expect(m.titleLook, label).toBe("18px 700");
      expect(m.inside, label).toBe(true);
      expect(m.cut, label).toBe(false);
      expect(m.overflow, label).toBeLessThanOrEqual(0);
      if (kicker === null || width < 1100) {
        expect(m.kickerText, label).toBeNull();
      } else {
        expect(m.kickerText, label).toBe(kicker);
        // The same look as the Custom Drill list's kicker had (.hl-kicker: 11px, 600, the muted colour).
        expect(m.kickerLook, label).toBe("11px 600 rgb(127, 144, 170)");
        expect(m.stacked, label).toBe(true);
        expect(m.centered, label).toBe(true);
      }
      if (nav === "custom-drill") {
        // The line moved up into the header; the list keeps its heading only.
        await expect(page.getByTestId("cd-list").locator(".hl-kicker")).toHaveCount(0);
        await expect(page.getByTestId("cd-list").getByRole("heading", { level: 1 })).toContainText("ドリルの一覧");
      }
    }
    await go(page, "custom-drill", "Custom Drill");
    await page.locator(".lv-app-header").screenshot({ path: `p89-generated/v432-run/u5-header-custom-drill-${width}x${height}.png` });
    await go(page, "vault", "Deck"); // V432-2 U16: the screen word is Deck now (was Vault)
    await page.locator(".lv-app-header").screenshot({ path: `p89-generated/v432-run/u5-header-vault-${width}x${height}.png` });
  }
});
