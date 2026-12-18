import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { buildScenarioMidi, p10Scenario } from "../src/testing/p10SyntheticSongs";
import { assertNoHorizontalOverflow, dropMidi, openApp, openCapture, openVault, chooseTextSetting } from "./helpers/app";
import { createMidiFixture } from "./helpers/midiFixture";
import { captureReportShot } from "./helpers/reportShots";

/** P23-15: the progression page header (H1–H8, C2–C5) and the Vault preview's loop roll (Z1, Z4). */

const SIZES = [[1440, 900], [1280, 720], [1024, 768], [768, 640]] as const;

async function settle(page: Page) {
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await expect(page.locator("[data-sidebar-animating]")).toHaveCount(0);
  await page.evaluate(() => Promise.all((document.getElementById("main-content")?.getAnimations() ?? []).map((animation) => animation.finished.catch(() => undefined))));
}

async function saveText(page: Page, text: string, key: string, name: string) {
  await page.locator('[data-nav="capture"]').click();
  await page.getByTestId("capture-input-mode").getByRole("button", { name: /テキスト/ }).click();
  const capture = page.getByTestId("text-progression-capture");
  await capture.getByTestId("text-progression-input").fill(text);
  await chooseTextSetting(capture, "text-progression-key", key);
  await capture.getByTestId("text-progression-name").fill(name);
  await capture.getByTestId("text-progression-save").click();
  // V410-01: a text save lands in the Vault with the new progression chosen.
  await expect(page.locator("#main-content")).toHaveAttribute("aria-label", "Deck"); // V432-2 U16: the screen word is Deck now (was Vault)
  await expect(page.getByTestId("vault-preview")).toBeVisible();
}

const LOOP = "| Ebmaj7 | Cm7 | Fm7 Bb7 | Ebmaj7 | Abmaj7 | Gm7 C7 | Fm7 | Bb7 |";

async function openPage(page: Page) {
  await page.locator('[data-nav="vault"]').click();
  const row = page.locator(".lv-vault-row").filter({ hasText: "夜のループ" }).first();
  await row.getByRole("button", { name: /開いて編集/ }).click();
  await expect(page.getByTestId("progression-title")).toBeVisible();
}

async function openSavedLoop(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp(page);
  await saveText(page, LOOP, "Eb major", "夜のループ");
}

test("H1–H5: the header rows, no practice buttons, the shell title is Vault, ‹ Vault goes back", async ({ page }) => {
  await openSavedLoop(page);
  await openPage(page);
  const page_ = page.locator("[data-progression-detail-view]");
  await expect(page.locator("#main-content")).toHaveAttribute("aria-label", "Deck"); // V432-2 U16: the screen word is Deck now (was Vault)
  await expect(page.locator(".lv-app-header-title")).toHaveText("Deck"); // V432-2 U16: the screen word is Deck now (was Vault)
  await expect(page_.getByRole("navigation", { name: "現在の場所" })).toHaveCount(0);
  for (const name of ["Voicing Loop", "Chord Dojo", "Bass Practice"]) await expect(page_.getByRole("button", { name, exact: true })).toHaveCount(0);
  await expect(page_.getByRole("button", { name: "お気に入りに入れる" })).toBeVisible();
  await expect(page_.getByRole("button", { name: "コードをコピー" })).toBeVisible();
  await expect(page_.locator(".lv-progression-fact").first()).toHaveText("E♭メジャー");
  await expect(page_.getByRole("combobox", { name: "この曲の進行" })).toHaveCount(0);
  await page_.getByRole("button", { name: "お気に入りに入れる" }).click();
  await expect(page_.getByRole("button", { name: "お気に入りから外す" })).toHaveAttribute("aria-pressed", "true");
  // V410-01: the ⋯ menu is gone; a small trash button asks before deleting.
  const deleteButton = page_.getByTestId("progression-delete");
  await expect(deleteButton).toHaveAttribute("aria-label", "このコード進行を削除する");
  await deleteButton.click();
  const deleteDialog = page.getByRole("dialog");
  await expect(deleteDialog).toContainText("を削除しますか？");
  await expect(deleteDialog).toContainText("削除直後は右下の「元に戻す」から戻せます。");
  await deleteDialog.getByRole("button", { name: "戻る" }).click();
  await expect(deleteDialog).toHaveCount(0);
  await page_.getByRole("button", { name: "Deck", exact: true }).click(); // V432-2 U16: the screen word is Deck now (was Vault)
  await expect(page.getByTestId("vault-preview")).toBeVisible();
});

test("C3/C4: rename in place, add a tag and write the memo; 保存 keeps them after reopening", async ({ page }) => {
  await openSavedLoop(page);
  await openPage(page);
  const title = page.getByTestId("progression-title");
  await title.click();
  const input = page.getByRole("textbox", { name: "進行の題名" });
  await input.fill("朝のループ");
  await input.press("Escape");
  await expect(title).not.toContainText("朝のループ");
  await title.click();
  await input.fill("朝のループ");
  await input.press("Enter");
  await expect(title).toContainText("朝のループ");
  await page.getByTestId("progression-tag-add").click();
  const tagInput = page.getByLabel("タグの名前", { exact: true });
  await tagInput.fill("夜");
  await tagInput.press("Enter");
  await expect(page.getByTestId("progression-tags").locator(".lv-progression-tag[data-mine]")).toHaveText(["夜"]);
  await page.keyboard.press("Escape");
  if (await page.getByTestId("progression-memo-add").isVisible()) await page.getByTestId("progression-memo-add").click();
  await page.getByLabel("メモ", { exact: true }).fill("サビ前に");
  await page.getByRole("button", { name: "上書き保存", exact: true }).click();
  await expect(page.getByRole("button", { name: "上書き保存", exact: true })).toBeDisabled();
  await page.locator('[data-nav="home"]').click();
  // P26 C9e: the left nav's Vault brings back the progression page that was left.
  await page.locator('[data-nav="vault"]').click();
  await expect(page.locator("[data-progression-detail-view]")).toBeVisible();
  await expect(title).toContainText("朝のループ");
  await expect(page.getByLabel("メモ", { exact: true })).toHaveValue("サビ前に");
  await expect(page.getByTestId("progression-tags").locator("[data-mine]")).toHaveText(["夜"]);
});

test("C5: four sizes, no horizontal overflow and no serious or critical axe findings", async ({ page }) => {
  await openSavedLoop(page);
  await openPage(page);
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height });
    await settle(page);
    await assertNoHorizontalOverflow(page);
    const result = await new AxeBuilder({ page: page as never }).include("[data-progression-detail-view]").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    const blocking = result.violations.filter((violation) => violation.impact === "serious" || violation.impact === "critical");
    expect(blocking.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(" ")).slice(0, 3).join(", ")}`), `${width}x${height}`).toEqual([]);
  }
});

test("Z1/Z4: the Vault preview's loop roll moves while ▶ plays, and the preview fits 1440×900 and 1280×720", async ({ page }) => {
  await openSavedLoop(page);
  await page.locator('[data-nav="vault"]').click();
  const preview = page.getByTestId("vault-preview");
  const roll = preview.getByTestId("home-loop-roll");
  await expect(roll).toBeVisible();
  await expect(roll.locator("[data-roll-chord]")).toHaveCount(await preview.locator(".lv-progression-chord").count());
  for (const [width, height] of [[1440, 900], [1280, 720]] as const) {
    await page.setViewportSize({ width, height });
    await settle(page);
    const box = (await preview.boundingBox())!;
    expect(box.y + box.height, `${width}x${height}`).toBeLessThanOrEqual(height);
    await expect(preview.getByRole("button", { name: /Chord Dojo で覚える/ })).toBeInViewport();
  }
  await preview.getByRole("button", { name: "この進行を試聴" }).click();
  const head = roll.getByTestId("home-loop-roll-head");
  await expect(head).toBeVisible();
  const first = await head.evaluate((element) => element.style.transform);
  await expect.poll(() => head.evaluate((element) => element.style.transform)).not.toBe(first);
  await preview.getByRole("button", { name: "この進行を止める" }).click();
});

// ---- P23-59 polish: moved here from its own spec file (P26 B3). ----

const TAGS_SIX_PROGRESSION = "| Dm7 | G7 | Cmaj7 | Cmaj7 |";

async function saveTextProgression(page: Page, text: string, key: string, name: string, bpm = 120) {
  await page.locator('[data-nav="capture"]').click();
  await page.getByTestId("capture-input-mode").getByRole("button", { name: /テキスト/ }).click();
  const capture = page.getByTestId("text-progression-capture");
  await capture.getByTestId("text-progression-input").fill(text);
  await chooseTextSetting(capture, "text-progression-key", key);
  const bpmInput = capture.getByTestId("text-progression-bpm");
  await bpmInput.click();
  await bpmInput.fill(String(bpm));
  await bpmInput.press("Enter");
  await capture.getByTestId("text-progression-name").fill(name);
  await capture.getByTestId("text-progression-save").click();
  // V410-01: a text save lands in the Vault with the new progression chosen.
  await expect(page.locator("#main-content")).toHaveAttribute("aria-label", "Deck"); // V432-2 U16: the screen word is Deck now (was Vault)
  await expect(page.getByTestId("vault-preview")).toBeVisible();
}

async function openProgressionPage(page: Page) {
  await openVault(page);
  await page.locator(".lv-vault-row").first().getByRole("button", { name: /開いて編集/ }).click();
  await expect(page.getByTestId("progression-title")).toBeVisible();
}

test("S1b: with the Vault's preview open the toast sits at the right bottom too", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp(page);
  await saveTextProgression(page, TAGS_SIX_PROGRESSION, "C major", "P23-59 知らせ2");
  await openVault(page);
  const preview = page.getByTestId("vault-preview");
  await expect(preview).toBeVisible();
  await expect(preview.getByTestId("vault-go-bass")).toBeVisible();

  for (const size of [{ width: 1440, height: 900 }, { width: 1280, height: 720 }]) {
    await page.setViewportSize(size);
    await page.waitForTimeout(150);
    await preview.getByRole("button", { name: "コードをコピー" }).click();
    const toast = page.locator(".lv-toast").first();
    await expect(toast).toBeVisible();
    await page.waitForTimeout(250);
    const measured = await page.evaluate(() => {
      const box = document.querySelector(".lv-toast")!.getBoundingClientRect();
      return {
        right: document.documentElement.clientWidth - box.right,
        bottom: innerHeight - box.bottom,
      };
    });
    console.log(`S1_VAULT_TOAST_${size.width}:`, JSON.stringify(measured));
    // P26 C12o: the same right bottom as the Voicing Loop's toast.
    expect(Math.abs(measured.right - 24), `${size.width}: right edge`).toBeLessThanOrEqual(1);
    await captureReportShot(page, `p23-59-assets/s1-vault-toast-${size.width}.png`);
    await expect(page.locator(".lv-toast")).toHaveCount(0, { timeout: 15_000 });
  }
});

test("S1c: reading/analysing covers only the main area with the startup screen and keeps the old screen mounted", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openApp(page);
  await openCapture(page);
  await dropMidi(page, createMidiFixture({ bars: 400 }), "p23-59-analysis.mid");
  await expect(page.locator('[data-capture-stage="pre-analysis"]')).toBeVisible();
  // The analysis can finish in a few frames: watch for the cover's insertion and read it in that same task.
  await page.evaluate(() => {
    const read = () => {
      const overlay = document.querySelector<HTMLElement>("[data-testid='capture-analysis-progress']");
      const cover = document.querySelector<HTMLElement>(".lv-capture-analysis-cover");
      if (!overlay || !cover || cover.getBoundingClientRect().width <= 0) return null;
      const coverBox = cover.getBoundingClientRect();
      const frame = document.querySelector<HTMLElement>("[data-capture-view-root]")!.getBoundingClientRect();
      const old = document.querySelector<HTMLElement>('[data-capture-stage="pre-analysis"]');
      const oldInner = old?.querySelector<HTMLElement>("[data-capture-midi-drop-zone]");
      return {
        role: overlay.getAttribute("role"),
        logo: Boolean(overlay.querySelector(".lv-startup-logo")),
        bar: Boolean(overlay.querySelector(".lv-startup-loading-bar")),
        leftGap: Math.round(coverBox.left - frame.left),
        rightGap: Math.round(frame.right - coverBox.right),
        topGap: Math.round(coverBox.top - frame.top),
        width: Math.round(coverBox.width),
        mainWidth: Math.round(frame.width),
        oldMounted: Boolean(old),
        oldHidden: oldInner?.getAttribute("aria-hidden") ?? null,
      };
    };
    const scope = window as typeof window & { __analysisObserved?: ReturnType<typeof read> };
    scope.__analysisObserved = read();
    const observer = new MutationObserver(() => {
      const value = read();
      if (!value) return;
      scope.__analysisObserved = value;
      observer.disconnect();
    });
    observer.observe(document.body, { childList: true, subtree: true, attributes: true });
  });
  await page.getByTestId("pre-analysis-analyze").click();
  await expect.poll(() => page.evaluate(() => (window as typeof window & { __analysisObserved?: unknown }).__analysisObserved ?? null)).not.toBeNull();
  const measured = await page.evaluate(() => (window as typeof window & { __analysisObserved?: { role: string | null; logo: boolean; bar: boolean; leftGap: number; rightGap: number; topGap: number; width: number; mainWidth: number; oldMounted: boolean; oldHidden: string | null } }).__analysisObserved!);
  console.log("S1_ANALYSIS_OVERLAY:", JSON.stringify(measured));
  expect(measured.role).toBe("status");
  expect(measured.logo).toBe(true);
  expect(measured.bar).toBe(true);
  expect(Math.abs(measured.leftGap)).toBeLessThanOrEqual(1);
  expect(Math.abs(measured.rightGap)).toBeLessThanOrEqual(1);
  expect(Math.abs(measured.topGap)).toBeLessThanOrEqual(1);
  expect(measured.width).toBe(measured.mainWidth);
  // The previous screen is kept until the new file is known to be valid; the invalid-file regression covers the
  // failed-read case, while a successful first analysis replaces the pre-analysis screen only when the result exists.
  // The sidebar, title bar and capture tabs stay; only the main area was covered.
  await expect(page.locator(".lv-top-nav")).toBeVisible();
  await expect(page.locator("[data-titlebar]")).toBeVisible();
  await expect(page.getByTestId("capture-input-mode").first()).toBeVisible();
  const overlay = page.getByTestId("capture-analysis-progress");
  await captureReportShot(page, "p23-59-assets/s1-analysis-1280.png");
  await expect(page.locator('[data-capture-stage="result"]')).toBeVisible({ timeout: 20_000 });
  await expect(overlay).toBeHidden();
  await expect(page.getByTestId("correction-workspace")).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(150);
  await captureReportShot(page, "p23-59-assets/s1-capture-result-1440.png");
});

test("S1d: the suggestion banner's buttons take the banner's amber", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp(page);
  await openCapture(page);
  await dropMidi(page, buildScenarioMidi(p10Scenario("melody-track-8")), "melody-track-8.mid");
  await expect(page.locator('[data-capture-stage="pre-analysis"]')).toBeVisible();
  await page.getByTestId("pre-analysis-analyze").click();
  await expect(page.locator('[data-capture-stage="result"]')).toBeVisible();
  const workspace = page.getByTestId("correction-workspace");
  const suggestion = workspace.getByTestId("correction-suggestion");
  await expect(suggestion).toBeVisible();
  await expect(suggestion).toContainText("メロディの音が");
  const colors = await suggestion.evaluate((element) => {
    const accent = element.querySelector<HTMLElement>('[data-kind="accent"]')!;
    const plain = [...element.querySelectorAll<HTMLElement>("button")].find((button) => !button.dataset.kind)!;
    const read = (target: HTMLElement) => {
      const style = getComputedStyle(target);
      return { color: style.color, border: style.borderColor, background: style.backgroundColor, weight: style.fontWeight };
    };
    return { accent: read(accent), plain: read(plain), warning: getComputedStyle(document.documentElement).getPropertyValue("--lv-warning").trim(), textSecondary: getComputedStyle(document.documentElement).getPropertyValue("--lv-text-secondary").trim() };
  });
  console.log("S1_SUGGESTION:", JSON.stringify(colors));
  expect(colors.accent.color).toBe("rgb(242, 193, 78)");
  expect(colors.accent.border).toBe("rgba(242, 193, 78, 0.55)");
  expect(colors.accent.background).toBe("rgba(0, 0, 0, 0)");
  expect(colors.accent.weight).toBe("600");
  expect(colors.plain.border).toBe("rgba(255, 255, 255, 0.16)");
  expect(colors.plain.background).toBe("rgba(0, 0, 0, 0)");
  await captureReportShot(page, "p23-59-assets/s3b-suggestion-1440.png");
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForTimeout(200);
  await captureReportShot(page, "p23-59-assets/s3b-suggestion-1280.png");
  // P23-59-fix-2 1b: one press excludes every melody note (the banner then goes, the count goes up).
  const exclude = workspace.getByTestId("correction-exclude-melody");
  await expect(exclude).toHaveText(/メロディの \d+ 音を外す/);
  await exclude.click();
  // The melody banner goes (a same-notes-run banner may take its place, spec 6.5).
  await expect(workspace.locator('[data-testid="correction-suggestion"][data-kind="melody-voice"]')).toHaveCount(0);
  await expect(workspace.getByTestId("correction-edit-count")).toHaveText("直した回数 1");
  await captureReportShot(page, "p23-59-assets/s3b-suggestion-excluded-1280.png");
});

test("S2: the empty memo folds into ＋ メモ and opens again with what was written", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openApp(page);
  await saveTextProgression(page, TAGS_SIX_PROGRESSION, "C major", "P23-59 メモ");
  await openProgressionPage(page);
  const memoButton = page.getByTestId("progression-memo-add");
  const memoInput = page.getByLabel("メモ", { exact: true });
  await expect(memoButton).toBeVisible();
  await expect(memoButton).toHaveText("＋ メモ");
  await expect(memoInput).toHaveCount(0);
  await memoButton.click();
  await expect(memoInput).toBeVisible();
  await expect(memoInput).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(memoButton).toBeVisible();
  await expect(memoInput).toHaveCount(0);
  await memoButton.click();
  await memoInput.fill("次の練習で確認する");
  await page.getByRole("button", { name: "上書き保存", exact: true }).click();
  // V410-01: the footer itself turns to 保存済み; the success toast is gone.
  await expect(page.getByTestId("correction-save-form")).toContainText("保存済み");
  await page.locator('[data-nav="home"]').click();
  // P26 C9e: the left nav's Vault brings back the progression page that was left.
  await openVault(page);
  await expect(page.locator("[data-progression-detail-view]")).toBeVisible();
  await expect(page.getByTestId("progression-title")).toBeVisible();
  await expect(page.getByLabel("メモ", { exact: true })).toHaveValue("次の練習で確認する");
  await expect(page.getByTestId("progression-memo-add")).toHaveCount(0);
});

test("S3: at 1280×720 and 1366×768 the six tags take two rows and the practice row is never cut; 1440×900 is unchanged", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openApp(page);
  await saveTextProgression(page, TAGS_SIX_PROGRESSION, "C major", "P23-59 入口");
  await openVault(page);
  const preview = page.getByTestId("vault-preview");
  await expect(preview).toBeVisible();
  await expect(preview.getByTestId("vault-go-bass")).toBeVisible();
  // The photo below is the "no toast" one: wait for the save toast to go (P23-59-fix-2 §1).
  await expect(page.locator(".lv-toast")).toHaveCount(0, { timeout: 15_000 });

  const measure = async () => page.evaluate(() => {
    const body = document.querySelector(".lv-vault-preview-body") as HTMLElement;
    const box = body.getBoundingClientRect();
    const aside = document.querySelector("[data-testid='vault-preview']") as HTMLElement;
    const asideRect = aside.getBoundingClientRect();
    const asideStyle = getComputedStyle(aside);
    const buttons = [...document.querySelectorAll("[data-testid='vault-preview'] .lv-vault-go")].map((element) => {
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      const name = element.querySelector<HTMLElement>(".lv-vault-go-name")!;
      const nameRect = name.getBoundingClientRect();
      return {
        top: Math.round(rect.top), bottom: Math.round(rect.bottom), height: Math.round(rect.height), left: Math.round(rect.left), width: Math.round(rect.width),
        innerBottom: Math.round(rect.bottom - Number.parseFloat(style.paddingBottom)),
        name: name.textContent,
        nameScrollWidth: name.scrollWidth,
        nameClientWidth: name.clientWidth,
        nameBottom: Math.round(nameRect.bottom),
        nameFontSize: getComputedStyle(name).fontSize,
        nameLineHeight: getComputedStyle(name).lineHeight,
      };
    });
    const tags = [...document.querySelectorAll("[data-testid='vault-preview-tags'] .lv-progression-tag")].map((element) => Math.round(element.getBoundingClientRect().top));
    const head = document.querySelector(".lv-vault-go-head") as HTMLElement | null;
    const facts = document.querySelector(".lv-vault-preview-facts") as HTMLElement | null;
    return {
      overflow: body.scrollHeight - body.clientHeight,
      bodyBottom: Math.round(box.bottom),
      aside: {
        top: Math.round(asideRect.top),
        bottom: Math.round(asideRect.bottom),
        height: Math.round(asideRect.height),
        innerBottom: Math.round(asideRect.bottom - Number.parseFloat(asideStyle.paddingBottom)),
        maxHeight: asideStyle.maxHeight,
        parentBottom: Math.round(aside.parentElement!.getBoundingClientRect().bottom),
        scrollOverflow: aside.scrollHeight - aside.clientHeight,
      },
      buttons,
      tagCount: tags.length,
      tagRows: new Set(tags).size,
      headShown: head ? getComputedStyle(head).display !== "none" : false,
      headText: head?.textContent ?? null,
      factsDisplay: facts ? getComputedStyle(facts).display : null,
    };
  });

  for (const size of [{ width: 1280, height: 720 }, { width: 1366, height: 768 }]) {
    await page.setViewportSize(size);
    await page.waitForTimeout(150);
    const short = await measure();
    console.log(`S3_${size.width}:`, JSON.stringify(short));
    expect(short.tagCount, `${size.width}: three pills and the two add pills`).toBe(5);
    expect(short.tagRows, `${size.width}: the hero fits all five tags on one line`).toBe(1);
    expect(short.overflow, `${size.width}: the column does not scroll`).toBeLessThanOrEqual(1);
    expect(short.aside.scrollOverflow, `${size.width}: the panel does not clip`).toBeLessThanOrEqual(1);
    // P26 C12m: the panel's cap is the column (max-height 100%) and it scrolls inside; it never passes the column.
    expect(short.aside.bottom, `${size.width}: the panel stays inside its column`).toBeLessThanOrEqual(short.aside.parentBottom);
    expect(short.buttons, `${size.width}: three entries`).toHaveLength(3);
    expect(new Set(short.buttons.map((button) => button.height)).size, `${size.width}: one height`).toBe(1);
    expect(short.buttons[0].height, `${size.width}: 40 px (R19)`).toBe(40);
    expect(new Set(short.buttons.map((button) => button.top)).size, `${size.width}: stacked`).toBe(3);
    // v5.1: the entrances are ruled rows that touch (was 6px apart as separate buttons).
    expect(short.buttons[1].top - short.buttons[0].top, `${size.width}: rows touch`).toBe(40);
    for (const button of short.buttons) expect(button.bottom, `${size.width}: the row is inside the column`).toBeLessThanOrEqual(short.aside.innerBottom + 1);
    // P23-59-fix-3 §1: every name fits (no 「Bass Practi…」) and its descenders stay inside the button.
    for (const button of short.buttons) {
      expect(button.nameScrollWidth, `${size.width}: ${button.name} is not cut`).toBeLessThanOrEqual(button.nameClientWidth);
      expect(button.nameBottom, `${size.width}: ${button.name}'s bottom`).toBeLessThanOrEqual(button.innerBottom);
      // v5.1: the entrance rows name the screen at 14px beside a short verb (was 12px in a framed button).
      expect(button.nameFontSize).toBe("14px");
    }
    expect(short.buttons[0].name.startsWith("Voicing Loop"), short.buttons[0].name).toBe(true);
    expect(short.buttons[1].name.startsWith("Chord Dojo"), short.buttons[1].name).toBe(true);
    expect(short.buttons[2].name.startsWith("Bass Practice"), short.buttons[2].name).toBe(true);
    expect(short.headShown, `${size.width}: no caption (R19)`).toBe(false);
    expect(short.factsDisplay, `${size.width}: no Chord Dojo facts (R19)`).toBeNull();
    for (const name of [/Voicing Loop で弾く/, /Chord Dojo で覚える/, /Bass Practice でベースを弾く/]) {
      await expect(preview.getByRole("button", { name })).toBeVisible();
    }
    await captureReportShot(page, `p23-59-assets/s3-vault-${size.width}.png`);
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(150);
  const tall = await measure();
  console.log("S3_1440:", JSON.stringify(tall));
  expect(tall.buttons).toHaveLength(3);
  expect(tall.buttons.map((button) => button.height)).toEqual([40, 40, 40]);
  // v5.1: ruled rows that touch (were 6px apart).
  expect(tall.buttons[1].top - tall.buttons[0].top).toBe(40);
  expect(tall.buttons[2].top - tall.buttons[1].top).toBe(40);
  expect(new Set(tall.buttons.map((button) => button.left)).size).toBe(1);
  expect(tall.buttons[0].width).toBe(tall.buttons[2].width);
  expect(tall.overflow).toBe(0);
  expect(tall.headShown).toBe(false);
  expect(tall.factsDisplay).toBeNull();
  await captureReportShot(page, "p23-59-assets/s3-vault-1440.png");
});


// ---- P26 C3: the progression detail page and tags (moved here from a temporary spec, B3) ----

/**
 * P26 C3 (R9 / R10 / R12): the progression detail page's rework. The fixture is the synthetic P10.4
 * progression (`?p104`), never a private recording.
 *
 * R9-1 width, R9-2 memo pill, R9-3 tags, R9-4 card face, R9-5 delete, R9-6 save, R9-7 notes,
 * R9-8 modes, R9-9 undo/comparison, R9-10 BPM choice, R9-11 roll opening range, R9-12 first card,
 * R10 tag ✖/＋タグ (and the Vault's immediate save).
 */

async function openDetail(page: Page, variant = "normal", size: { width: number; height: number } = { width: 1440, height: 900 }) {
  await page.setViewportSize(size);
  await page.goto(`/?p104=${variant}`);
  await page.evaluate(() => document.fonts.ready);
  await page.locator('[data-nav="vault"]').click();
  const row = page.locator(".lv-vault-row").filter({ hasText: "P10.4 合成曲" }).first();
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: /開いて編集/ }).click();
  await expect(page.getByTestId("correction-workspace")).toBeVisible();
  await expect(page.getByTestId("progression-title")).toBeVisible();
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

const workspace = (page: Page) => page.getByTestId("correction-workspace");
const cards = (page: Page) => page.getByTestId("correction-card");
const tagPills = (page: Page) => page.locator("[data-testid='progression-tags'] .lv-progression-tag:not(.lv-tag-more):not([data-add])");

async function changeOneNote(page: Page) {
  await cards(page).first().click();
  await workspace(page).getByTestId("correction-mode-edit").click();
  await workspace(page).getByTestId("correction-note-list").getByRole("button", { name: "外す" }).first().click();
  await workspace(page).getByTestId("correction-mode-check").click();
}

test("R9-1/R9-4/R9-11/R9-12: the page fills its width; the card face, the opened roll and the first card", async ({ page }) => {
  await openDetail(page);

  const layout = await page.evaluate(() => {
    const rect = (selector: string) => {
      const node = document.querySelector(selector);
      if (!node) return null;
      const box = node.getBoundingClientRect();
      return { x: Math.round(box.x), width: Math.round(box.width), right: Math.round(box.right) };
    };
    return { page: rect("[data-progression-detail-view]"), cw: rect(".lv-progression-page > .lv-cw"), insp: rect(".lv-cw-insp") };
  });
  expect(layout.page).not.toBeNull();
  expect(layout.cw!.width).toBe(layout.page!.width);
  expect(layout.insp!.width).toBe(340);
  expect(layout.cw!.right).toBe(layout.page!.right);

  // R12: the first card is selected, and the stopped page no longer says 「1.1 から」.
  await expect(cards(page).first()).toHaveAttribute("aria-pressed", "true");
  await expect(workspace(page).getByTestId("correction-position")).toHaveCount(0);
  await expect(workspace(page).getByTestId("correction-changed-tag")).toHaveCount(0);

  // R9-4: degree above the name, the role colour on the top line and the degree text.
  const face = await page.evaluate(() => {
    const card = document.querySelector<HTMLElement>("[data-testid='correction-card']")!;
    const sub = card.querySelector<HTMLElement>(".lv-cw-card-sub")!;
    const name = card.querySelector<HTMLElement>(".lv-cw-card-name")!;
    const second = document.querySelectorAll<HTMLElement>("[data-testid='correction-card']")[1]!;
    return {
      degree: sub.textContent,
      name: name.textContent,
      degreeY: Math.round(sub.getBoundingClientRect().y),
      nameY: Math.round(name.getBoundingClientRect().y),
      fn: card.getAttribute("data-fn"),
      top: getComputedStyle(card).borderTopColor,
      secondTop: getComputedStyle(second).borderTopColor,
      secondFn: second.getAttribute("data-fn"),
      dFlag: getComputedStyle(card).borderBottomColor,
    };
  });
  expect(face.degree).toBe("Ⅰ");
  expect(face.name).toBe("C");
  expect(face.degreeY).toBeLessThan(face.nameY);
  expect(face.fn).toBe("T");
  expect(face.top).toBe("rgb(106, 168, 255)"); // --lv-fn-t
  expect(face.secondFn).toBe("SD");
  expect(face.secondTop).toBe("rgb(245, 220, 74)"); // --lv-fn-sd
  expect(face.dFlag).toBe("rgb(183, 206, 172)"); // selected: the accent frame

  // V410-01-fix-2: the range is built from every sounding note, with at least 5 semitones of air and ≥24 rows.
  const roll = workspace(page).getByTestId("correction-piano-roll");
  const range = await roll.evaluate((element) => [Number(element.dataset.rangeMin), Number(element.dataset.rangeMax)] as const);
  const sounding = await workspace(page).locator(".lv-cw-note").evaluateAll((notes) => notes.map((note) => Number(note.dataset.pitch)));
  expect(range[0]).toBeLessThanOrEqual(Math.min(...sounding) - 5);
  expect(range[1]).toBeGreaterThanOrEqual(Math.max(...sounding) + 5);
  expect(range[1] - range[0]).toBeGreaterThanOrEqual(24);
  expect(range[0]).toBeGreaterThanOrEqual(0);
  expect(range[1]).toBeLessThanOrEqual(127);
  const bodyTop = () => page.locator(".lv-cw-body").evaluate((node) => node.scrollTop);
  expect(await bodyTop()).toBe(0);
  await cards(page).nth(2).click();
  expect(await bodyTop()).toBe(0); // selecting another card does not jump the roll
  await assertNoHorizontalOverflow(page);
});

test("R9-5/R9-8/R9-9: the modes keep the card actions; notes rise in 音を直す; the panel's undo and comparison follow the change", async ({ page }) => {
  await openDetail(page);
  const panel = workspace(page).getByTestId("correction-inspector");
  const sections = () => panel.locator("section").evaluateAll((nodes) => nodes.map((node) => node.querySelector("h4")?.textContent ?? ""));

  // 確かめる: no note add/remove, no A/B, no panel undo; the delete is the last card action.
  await expect(workspace(page).getByTestId("correction-add-note")).toHaveCount(0);
  await expect(workspace(page).getByTestId("correction-note-list").locator(".lv-cw-tog")).toHaveCount(0);
  await expect(workspace(page).getByTestId("correction-inspector-undo")).toHaveCount(0);
  await expect(workspace(page).getByTestId("correction-play-source")).toHaveCount(0);
  expect(await sections()).toEqual(["カードの操作", "コードの候補", "鳴らす音"]);
  const actions = workspace(page).getByTestId("correction-card-actions");
  expect(await actions.evaluate((element) => element.lastElementChild?.tagName)).toBe("DETAILS");
  const summary = actions.locator(".lv-cw-danger-menu > summary");
  await expect(summary).toContainText("カードを消す");
  await expect(summary).toContainText("Del");
  await expect(summary.locator("svg")).toHaveCount(1); // the trash mark, not ▶ / ▾
  await summary.click();
  await expect(actions.locator(".lv-cw-delete-menu")).toBeVisible();
  await summary.click();
  await expect(actions.locator(".lv-cw-delete-menu")).toBeHidden();

  // 音を直す: 鳴らす音 at the top; add/remove are here.
  await workspace(page).getByTestId("correction-mode-edit").click();
  expect(await sections()).toEqual(["鳴らす音", "カードの操作", "コードの候補"]);
  await expect(workspace(page).getByTestId("correction-add-note")).toBeVisible();
  await expect(workspace(page).getByTestId("correction-note-list").locator(".lv-cw-tog").first()).toBeVisible();

  // A change brings 変更, the card reset and 聴き比べ; the tool row's undo takes them away.
  await changeOneNote(page);
  await expect(workspace(page).getByTestId("correction-changed-tag")).toHaveText("変更");
  await expect(workspace(page).getByTestId("correction-play-source")).toBeVisible();
  // V410-01: 「このカードを元に戻す」 lives in the save footer now.
  await expect(workspace(page).getByTestId("correction-save-form").getByTestId("progression-reset-card")).toBeVisible();
  await workspace(page).getByTestId("correction-undo").click();
  await expect(workspace(page).getByTestId("correction-changed-tag")).toHaveCount(0);
  await expect(workspace(page).getByTestId("correction-play-source")).toHaveCount(0);
});

test("R9-6/R9-7: the save is an outline until a change, then filled; the notes say only 外した", async ({ page }) => {
  await openDetail(page);
  const save = workspace(page).getByTestId("correction-save-form");
  const primary = save.locator(".lv-cw-save-primary");
  await expect(primary).toHaveAttribute("data-kind", "secondary");
  await expect(primary).toBeDisabled();
  await expect(save).toContainText("保存済み");
  await expect(save.locator("summary[aria-label='保存のその他の操作']")).toHaveCount(0);

  await changeOneNote(page);
  await expect(primary).toHaveAttribute("data-kind", "primary");
  await expect(primary).toBeEnabled();
  // V410-01: the two-row footer says the count instead of the old 変更を捨てる button.
  await expect(save).toContainText("未保存の変更 1 件");
  const notes = workspace(page).getByTestId("correction-note-list");
  await expect(notes).toContainText("外した");
  await expect(notes).not.toContainText("使っている");
  // V410-01-fix-2: 確かめる groups the notes in two compact rows and chips, not one row per voice.
  await expect(notes).toHaveAttribute("data-compact", "true");
  await expect(notes.locator(".lv-cw-ngroup[data-group='harmony']")).toBeVisible();
  await expect(notes.locator(".lv-cw-ngroup[data-group='off']")).toBeVisible();
  await expect(notes.locator(".lv-cw-nchip[data-used]").first()).toBeVisible();
  const remover = await notes.locator(".lv-cw-nrow").evaluateAll((rows) => rows.filter((row) => row.textContent?.includes("外した")).length);
  expect(remover).toBeGreaterThan(0);

  await primary.click();
  await expect(primary).toBeDisabled();
  await expect(primary).toHaveAttribute("data-kind", "secondary");
  await expect(save).toContainText("保存済み");
});

test("R9-10/V434-C: one 曲 BPM field in the header's look; ▶ plays at its number and opens no list", async ({ page }) => {
  await openDetail(page);
  const tempo = workspace(page).getByTestId("correction-tempo");
  const field = workspace(page).locator(".lv-cw-tempo[data-look='header']");
  await expect(workspace(page).getByTestId("correction-bpm-global")).toHaveCount(0);
  await expect(workspace(page).getByTestId("correction-bpm-song")).toHaveCount(0);
  await expect(tempo).toHaveValue("240");
  await expect(field.locator(".lv-cw-tempo-label")).toHaveText("曲");
  await expect(field.locator(".lv-cw-tempo-arrows svg")).toHaveCount(1);
  const played = () => page.evaluate(() => (window as unknown as { __lvProgressionPlayback?: { request: { bpm: number } } }).__lvProgressionPlayback?.request.bpm);

  // A press is not a list.
  await field.click();
  await expect(page.getByTestId("global-bpm-popover")).toHaveCount(0);
  await workspace(page).getByTestId("correction-play-song").click();
  expect(await played()).toBe(240);
  await workspace(page).getByTestId("correction-play-song").click();

  // A typed number is the song's own BPM, and ▶ plays at it.
  await tempo.fill("120");
  await tempo.press("Enter");
  await expect(tempo).toHaveValue("120");
  await workspace(page).getByTestId("correction-play-song").click();
  expect(await played()).toBe(120);
  await workspace(page).getByTestId("correction-play-song").click();
  // V434-RUN C: the typed BPM is the song's own edit now, so the save button asks for the save (it used to stay
  // 「保存済み」 because 共通 never touched the song).
  await expect(workspace(page).getByTestId("correction-save-form").locator(".lv-cw-save-primary")).toHaveAttribute("data-kind", "primary");
});

test("R9-2/R9-3/R10: the memo pill, three tags + ＋N, the ✖ and the input-only ＋ タグ", async ({ page }) => {
  await openDetail(page);

  // R9-2: one pill, the whole text on hover.
  const memo = page.getByTestId("progression-memo-codes");
  await expect(memo).toContainText("● 取り込みのメモ");
  await expect(memo).toContainText("1");
  await memo.hover();
  const memoDialog = page.getByRole("dialog", { name: "取り込みのメモ" });
  await expect(memoDialog).toBeVisible();
  await expect(memoDialog).toContainText("候補が僅差");
  await page.mouse.move(10, 400);
  await expect(memoDialog).toHaveCount(0);

  // R9-3: three pills at rest, the rest behind ＋N.
  await expect(tagPills(page)).toHaveCount(3);
  const more = page.locator("[data-testid='progression-tags'] .lv-tag-more");
  await expect(more).toContainText("＋2");
  await more.click();
  const allTags = page.getByRole("dialog", { name: "すべてのタグ" });
  await expect(allTags).toBeVisible();
  expect(await allTags.locator(".lv-progression-tag").count()).toBe(5);
  await expect(allTags.locator(".lv-tag-x").first()).toBeAttached();
  await page.keyboard.press("Escape");

  // R10: the ✖ removes the manual tag and puts the page in 「まだ保存していない」.
  const manual = page.locator("[data-testid='progression-tags'] .lv-progression-tag[data-mine]").first();
  await expect(manual).toHaveText("public-fixture");
  await manual.hover();
  await manual.getByRole("button", { name: "public-fixture を外す" }).click();
  await expect(page.locator("[data-testid='progression-tags']")).not.toContainText("public-fixture");
  await expect(workspace(page).getByTestId("correction-save-form").locator(".lv-cw-save-primary")).toHaveAttribute("data-kind", "primary");
  await workspace(page).getByTestId("correction-save-form").getByRole("button", { name: "上書き保存" }).click();
  await expect(workspace(page).getByTestId("correction-save-form").locator(".lv-cw-save-primary")).toBeDisabled();

  // R10: ＋ タグ names only; Enter adds, empty and duplicate add nothing, Esc closes without adding.
  await page.getByTestId("progression-tag-add").click();
  const input = page.getByLabel("タグの名前", { exact: true });
  await expect(input).toBeFocused();
  await input.fill("夜");
  await input.press("Enter");
  await expect(page.getByTestId("progression-tags")).toContainText("夜");
  await page.getByTestId("progression-tag-add").click();
  await input.fill("夜");
  await input.press("Enter");
  await expect(page.getByTestId("progression-tags").locator(".lv-progression-tag", { hasText: "夜" })).toHaveCount(1);
  await expect(input).toBeVisible();
  await input.fill("");
  await input.press("Enter");
  await expect(input).toBeVisible();
  await input.press("Escape");
  await expect(input).toHaveCount(0);
  await expect(page.getByTestId("progression-tags")).toContainText("夜");
  await workspace(page).getByTestId("correction-save-form").getByRole("button", { name: "上書き保存" }).click();

  // The shortcut keys do not fire while the tag field has the text.
  await page.getByTestId("progression-tag-add").click();
  const before = await cards(page).count();
  await input.fill("m");
  await input.press("m");
  expect(await cards(page).count()).toBe(before);
  await expect(input).toHaveValue("mm");
  await input.press("Escape");
});

test("R10: the Vault's tag ✖ and ＋ タグ save at once", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?p104=normal");
  await page.locator('[data-nav="vault"]').click();
  const preview = page.getByTestId("vault-preview");
  await expect(preview).toBeVisible();
  const tags = preview.getByTestId("vault-preview-tags");
  const manual = tags.locator(".lv-progression-tag[data-mine]").first();
  await expect(manual).toContainText("public-fixture");
  await manual.hover();
  await manual.getByRole("button", { name: "public-fixture を外す" }).click();
  await expect(preview.getByTestId("vault-preview-tags")).not.toContainText("public-fixture");
  // No toast and no undo line for this immediate save.
  await expect(page.locator(".lv-toast")).toHaveCount(0);

  await preview.getByTestId("progression-tag-add").click();
  const input = page.getByLabel("タグの名前", { exact: true });
  await input.fill("Vault夜");
  await input.press("Enter");
  await expect(preview.getByTestId("vault-preview-tags")).toContainText("Vault夜");
  await expect(page.locator(".lv-toast")).toHaveCount(0);
});

test("C7k: in the Vault's right pane ＋N and ＋ タグ open in the top layer, whole and in view; Enter adds the tag", async ({ page }) => {
  for (const [width, height] of [[1440, 900], [1280, 720]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto("/?p104=normal");
    await page.locator('[data-nav="vault"]').click();
    const preview = page.getByTestId("vault-preview");
    await expect(preview).toBeVisible();
    const tags = preview.getByTestId("vault-preview-tags");

    await tags.locator(".lv-tag-more").click();
    const allTags = page.getByRole("dialog", { name: "すべてのタグ" });
    await expect(allTags).toBeInViewport({ ratio: 1 });
    expect(await allTags.evaluate((element) => element.parentElement === document.body && getComputedStyle(element).position === "fixed")).toBe(true);
    await allTags.click({ position: { x: 4, y: 4 } });
    await expect(allTags).toBeVisible();
    await tags.locator(".lv-tag-more").click();
    await expect(allTags).toHaveCount(0);

    await tags.getByTestId("progression-tag-add").click();
    const input = page.getByLabel("タグの名前", { exact: true });
    await expect(input).toBeInViewport({ ratio: 1 });
    await input.fill(`窓${width}`);
    await input.press("Enter");
    await expect(input).toHaveCount(0);
    await expect(tags.locator(".lv-tag-more")).toBeVisible();
    await tags.locator(".lv-tag-more").click();
    await expect(page.getByRole("dialog", { name: "すべてのタグ" })).toContainText(`窓${width}`);
    await page.keyboard.press("Escape");

    // A scroll of the pane closes the window.
    await tags.getByTestId("progression-tag-add").click();
    await expect(input).toBeVisible();
    await page.locator(".lv-vault-preview-body").dispatchEvent("scroll");
    await expect(input).toHaveCount(0);
  }
});
