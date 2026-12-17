import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { assertNoHorizontalOverflow, createSavedProgression, openApp, openVault } from "./helpers/app";

/**
 * P23-26: the settings screen regrouped into 表示 / MIDI 入力 / データ / このアプリについて (V410-01 dropped 開発者向け),
 * the song page given the base look and its new empty sentence, and the Bass Practice home's duplicated title gone (X1 is
 * checked in e2e/p23-25-bass-practice.spec.ts, which owns that screen).
 */
const PREFS = "loop-vault:live-midi-preferences:v1";

async function openSettings(page: Page) {
  await page.locator('[data-nav="settings"]').click();
  await expect(page.getByTestId("settings-view")).toBeVisible();
}

test("C1 S1-S6 + C2: the four groups hold every setting that was there", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp(page);
  await createSavedProgression(page, "P23-26 settings");
  await openSettings(page);
  const view = page.getByTestId("settings-view");

  // S1: the four groups, in this order, in the page and in the left list.
  const headings = await view.locator("h2").evaluateAll((elements) => elements.map((element) => element.textContent));
  expect(headings).toEqual(["表示", "MIDI 入力", "データ", "このアプリについて"]);
  const nav = view.locator('nav[aria-label="設定の欄"]');
  expect(await nav.getByRole("button").evaluateAll((buttons) => buttons.map((button) => button.textContent))).toEqual(
    ["表示", "MIDI 入力", "データ", "このアプリについて"],
  );
  // S3: the reader's section is lit, and the MIDI row carries the same state dot as the top band.
  await expect(nav.getByRole("button").first()).toHaveAttribute("aria-current", "true");
  await expect(nav.locator(".lv-midi-dot")).toHaveCount(1);

  // S4: rows are name + explanation on the left, the control on the right (the checkboxes are switches).
  for (const id of ['settings-show-degrees', 'settings-standard-title-bar']) {
    const toggle = view.getByTestId(id);
    await expect(toggle).toHaveAttribute("role", "switch");
    await expect(toggle).toHaveAttribute("aria-checked", /true|false/);
  }
  const degreeRow = view.locator(".lv-settings-row").filter({ hasText: "コードカードに度数を表示" });
  await expect(degreeRow.locator(".lv-settings-row-text")).toContainText("キーが分かる場合");
  await expect(degreeRow.locator(".lv-settings-row-control [role='switch']")).toHaveCount(1);

  // S5: 「今の様子」 — name/state, the 88 keys, the last note, 再検出.
  await expect(view.getByTestId("settings-midi-status")).toBeVisible();
  await expect(view.getByTestId("settings-midi-keys").locator("[data-midi]")).toHaveCount(88);
  await expect(view.getByTestId("settings-midi-last-note")).toContainText(/最後に届いた音|鍵盤を弾くと|つながると/);
  await expect(view.getByRole("button", { name: "再検出" })).toBeVisible();
  // The MIDI settings themselves (the old 「音と MIDI」 and 「Live MIDI」).
  await expect(view.locator("#settings-live-midi-device")).toBeVisible();
  await expect(view.getByRole("switch", { name: "起動時に自動接続" })).toBeVisible();
  await expect(view.locator("#settings-record-channel")).toBeVisible();
  // S7: the one setting this release adds.
  await expect(view.getByTestId("settings-live-midi-always-on-top")).toHaveAttribute("aria-checked", "true");

  // S6: location (with the counts), two cards, the backup list.
  await expect(view.locator(".lv-settings-path-text")).toBeVisible();
  await expect(view.locator(".lv-settings-counts")).toContainText("進行");
  await expect(view.locator(".lv-settings-counts")).toContainText("曲");
  await expect(view.locator(".lv-settings-io-card")).toHaveCount(2);
  await expect(view.getByRole("button", { name: "JSONを書き出す" })).toBeVisible();
  await expect(view.getByRole("button", { name: "JSONを読み込む" })).toBeVisible();
  await expect(view.locator(".lv-settings-backup-head")).toContainText("バックアップ");

  // このアプリについて: the format facts, the build information and the piano attribution live here now.
  const about = view.locator("#settings-about");
  await expect(about.locator("[data-testid='loop-vault-format-info']")).toBeVisible();
  await expect(about.locator("[data-testid='piano-sample-attribution']")).toContainText("Salamander Grand Piano V3");
  await expect(about.locator("[data-testid='loop-vault-build-info']")).toBeVisible();
  // V410-01: the developer tab is gone, and a key removal only appears when a key is really stored.
  await expect(view.locator("#settings-developer")).toHaveCount(0);
  await expect(view.getByTestId("stored-api-key-removal")).toHaveCount(0);
});

test("C3 S7: always-on-top turns off, is written to the record and stays off after a reload", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp(page);
  await openSettings(page);
  const toggle = page.getByTestId("settings-live-midi-always-on-top");
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "null")?.alwaysOnTop, PREFS)).toBe(false);

  await page.reload();
  await openSettings(page);
  await expect(page.getByTestId("settings-live-midi-always-on-top")).toHaveAttribute("aria-checked", "false");
});

test("C1 D1/D2: the Vault preview's delete asks first and keeps the undo toast", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp(page);
  await createSavedProgression(page, "P23-26 song page");
  await openVault(page);
  // V410-01 S3-4: the saved progression is already chosen in the Vault's preview.
  await page.getByTestId("vault-preview-delete").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("を削除しますか？");
  await expect(dialog).toContainText("削除直後は右下の「元に戻す」から戻せます。");
  await dialog.getByRole("button", { name: "進行を削除" }).click();
  const deleted = page.locator(".lv-toast").filter({ hasText: "保存したコード進行を削除しました" });
  await expect(deleted).toBeVisible();
});

test("C6: four widths stay inside the window, axe is clean and the keys still work", async ({ page }) => {
  test.setTimeout(120_000);
  const sizes = [
    { width: 1440, height: 900 },
    { width: 1280, height: 720 },
    { width: 1024, height: 768 },
    { width: 768, height: 640 },
  ];

  for (const size of sizes) {
    await page.setViewportSize(size);
    await openApp(page);
    await openSettings(page);
    await assertNoHorizontalOverflow(page);

    // Numbers instead of eyes: every row keeps its text and its control apart, and inside the card.
    const box = await page.evaluate(() => {
      const rect = (element: Element) => {
        const bounds = element.getBoundingClientRect();
        return { x: bounds.x, y: bounds.y, right: bounds.right, bottom: bounds.bottom, width: bounds.width, height: bounds.height };
      };
      const view = document.querySelector<HTMLElement>("[data-testid='settings-view']")!;
      const rows = [...view.querySelectorAll<HTMLElement>(".lv-settings-row")].map((row) => ({
        row: rect(row),
        text: rect(row.querySelector(".lv-settings-row-text")!),
        control: rect(row.querySelector(".lv-settings-row-control")!),
      }));
      return { view: rect(view), rows, body: { client: document.body.clientWidth, scroll: document.body.scrollWidth } };
    });
    for (const entry of box.rows) {
      expect(entry.text.width).toBeGreaterThan(80);
      expect(entry.control.width).toBeGreaterThan(0);
      // Either side by side (no overlap) or wrapped onto its own line.
      const sideBySide = entry.control.x >= entry.text.right - 1;
      const wrapped = entry.control.y >= entry.text.bottom - 1;
      expect(sideBySide || wrapped, `row overlap at ${size.width}`).toBe(true);
      expect(entry.row.right).toBeLessThanOrEqual(box.view.right + 1);
    }
    expect(box.body.scroll).toBeLessThanOrEqual(box.body.client + 1);

    const nav = page.getByRole("navigation", { name: "設定の欄" });
    const navBox = (await nav.boundingBox())!;
    const contentBox = (await page.locator(".lv-settings-content").boundingBox())!;
    if (size.width === 768) {
      expect(navBox.y + navBox.height).toBeLessThanOrEqual(contentBox.y + 1);
    } else if (size.width === 1440) {
      expect(navBox.x + navBox.width).toBeLessThanOrEqual(contentBox.x + 1);
    }
    await page.screenshot({ path: `p89-generated/p23-26/settings-${size.width}x${size.height}.png`, fullPage: true });
  }

  // C6: no serious/critical accessibility violation.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.reload();
  await openSettings(page);
  // The content fades in when the view changes; measure the settled screen, not a frame of the fade.
  await page.evaluate(() => Promise.all((document.getElementById("main-content")?.getAnimations() ?? [])
    .map((animation) => animation.finished.catch(() => undefined))));
  const axe = await new AxeBuilder({ page: page as never })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  const blocking = axe.violations.filter((violation) => violation.impact === "critical" || violation.impact === "serious");
  expect(blocking.map((violation) => ({
    id: violation.id,
    nodes: violation.nodes.map((node) => ({ target: node.target, summary: node.failureSummary })),
  }))).toEqual([]);

  // C6: the keys are the ones the screen had — the switches take Space, the left list takes Enter.
  const degrees = page.getByTestId("settings-show-degrees");
  await degrees.focus();
  await page.keyboard.press("Space");
  await expect(degrees).toHaveAttribute("aria-checked", "false");
  await page.keyboard.press("Space");
  await expect(degrees).toHaveAttribute("aria-checked", "true");

  await page.locator('nav[aria-label="設定の欄"]').getByRole("button", { name: "データ" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator('nav[aria-label="設定の欄"]').getByRole("button", { name: "データ" })).toHaveAttribute("aria-current", "true");
});

test("Settings preserves the shared main menu and global search separately from its own section index", async ({ page }) => {
  for (const [width, height] of [[1440, 900], [768, 640]] as const) {
    await page.setViewportSize({ width, height });
    await openApp(page);
    await openSettings(page);
    const view = page.getByTestId("settings-view");
    const appNav = page.getByRole("navigation", { name: "メインメニュー" });
    const sectionNav = view.getByRole("navigation", { name: "設定の欄" });
    await expect(appNav.locator('[data-nav="home"]')).toBeVisible();
    await expect(appNav.locator('[data-nav="settings"]')).toHaveAttribute("aria-current", "page");
    await expect(sectionNav.getByRole("button")).toHaveCount(4);
    await expect(view.locator('[data-titlebar-search]')).toHaveCount(0);
    await page.locator('[data-titlebar-search]').click();
    await expect(page.getByTestId("command-palette-input")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("command-palette-input")).toHaveCount(0);
    await expect(view).toBeVisible();
    const local = sectionNav.getByRole("button", { name: "MIDI 入力" });
    await local.click();
    await expect(local).toHaveAttribute("aria-current", "true");
    await expect(appNav.locator('[data-nav="settings"]')).toHaveAttribute("aria-current", "page");
  }
});

test("the local Settings index stays visible and brings each heading below it", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 640 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openApp(page);
  await openSettings(page);

  const nav = page.getByRole("navigation", { name: "設定の欄" });
  for (const name of ["データ", "このアプリについて", "MIDI 入力", "表示"]) {
    const item = nav.getByRole("button", { name, exact: true });
    await item.click();
    await expect(item).toHaveAttribute("aria-current", "true");
    const navBox = (await nav.boundingBox())!;
    const headingBox = (await page.getByRole("heading", { name, exact: true }).boundingBox())!;
    expect(navBox.y).toBeGreaterThan(0);
    expect(headingBox.y).toBeGreaterThanOrEqual(navBox.y + navBox.height - 1);
    expect(headingBox.y).toBeLessThan(280);
  }
  await expect(page.locator('[data-nav="settings"]')).toHaveAttribute("aria-current", "page");
});

test("MIDI input reveals a clipped device name on focus without adding a separate visible control", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 640 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openApp(page, "?p12=midi&longMidiName");
  await page.evaluate(async () => {
    await (window as typeof window & { __p12Midi: { connect: () => Promise<void> } }).__p12Midi.connect();
  });
  await openSettings(page);
  await page.getByRole("navigation", { name: "設定の欄" }).getByRole("button", { name: "MIDI 入力" }).click();
  const caption = page.locator(".lv-settings-midi-device-caption");
  const names = page.getByTestId("settings-midi-status");
  await expect(names).toHaveAttribute("data-midi-kind", "connected");
  await expect(caption).toHaveAttribute("tabindex", "0");
  await expect(caption).toContainText("Long MIDI controller port");
  await page.keyboard.press("Tab");
  await caption.focus();
  const tip = caption.locator(".lv-tip");
  await expect(tip).toBeVisible();
  await expect(tip).toHaveAttribute("data-tip", /Long MIDI controller port/);
  await expect(page.getByTestId("settings-midi-keys").locator("[data-midi]")).toHaveCount(88);
  await assertNoHorizontalOverflow(page);
});

test("the two recovery notices open Settings Data without performing an import or restore", async ({ page }) => {
  for (const [kind, viewport] of [
    ["no-backups", { width: 768, height: 640 }],
    ["quarantine", { width: 1440, height: 900 }],
  ] as const) {
    await page.setViewportSize(viewport);
    await openApp(page, "?p12=no-midi");
    await expect(page.getByTestId("startup-loading")).toHaveCount(0);
    await page.evaluate((mode) => {
      (window as typeof window & { __startupDataCase: (value: typeof mode) => void }).__startupDataCase(mode);
    }, kind);
    await page.getByRole("button", { name: "設定のデータを開く" }).click();
    const settings = page.getByTestId("settings-view");
    await expect(settings).toBeVisible();
    await expect(settings.getByRole("heading", { name: "データ", exact: true })).toBeFocused();
    await expect(settings.getByRole("button", { name: "データ", exact: true })).toHaveAttribute("aria-current", "true");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(settings.getByRole("button", { name: "JSONを読み込む" })).toBeEnabled();
    await expect(page.locator('#settings-import-mode')).toHaveValue("merge");
  }
});
