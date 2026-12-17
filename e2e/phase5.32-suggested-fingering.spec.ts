import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { assertNoHorizontalOverflow } from "./helpers/app";

async function openPopulatedVoicingLoop(page: Page, status = "both-hands") {
  await page.goto(`/?p527Status=${status}`);
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator("#main-content")).toBeVisible();
  await chooseVoicingLoop(page);
  return page.getByTestId("voicing-loop-workspace");
}

async function chooseVoicingLoop(page: Page) {
  const sidebar = page.locator('[data-nav="voicing-loop"]');
  if (await sidebar.isVisible()) { await sidebar.click(); return; }
  await page.locator('[data-nav="chord-dojo"]').click();
  await page.locator('[data-nav="voicing-loop"]').click();
}

test("P5.32 shows the resolved two-hand plan, edits personal fingering, and preserves playback", async ({ page }) => {
  // P23-06: the practice starts at the app-wide BPM; set it to the fixture progression's 96 (the drag below adds 8).
  await page.addInitScript(() => localStorage.setItem("loop-vault:global-bpm:v1", JSON.stringify({ version: 1, bpm: 96 })));
  const workspace = await openPopulatedVoicingLoop(page);
  await expect(page.locator('[data-nav="voicing-loop"]')).toBeVisible();
  await expect(workspace.getByTestId("voicing-loop-current-degree")).toHaveText("Ⅰmaj7");
  await expect(workspace.getByTestId("voicing-loop-next-degree")).toHaveText("Ⅱm7");
  await expect(workspace.getByTestId("voicing-loop-event-degree")).toHaveText(["Ⅰ", "Ⅱ"]);
  // P26 C12f: 「運指」 is a named button now.
  await expect(workspace.getByRole("button", { name: "運指", exact: true })).toHaveAttribute("aria-pressed", "true");
  // P23-20 L1: the note and the chord tone sit in each used slot card; the finger names are the card heads.
  await expect(workspace.getByTestId("voicing-loop-left-hand").locator(".voicing-hand-slot-pitch").first()).not.toBeEmpty();
  await expect(workspace.getByTestId("voicing-loop-left-hand").locator(".voicing-hand-slot-degree").first()).not.toBeEmpty();
  await expect(workspace.getByTestId("voicing-loop-left-hand").locator(".voicing-hand-slot-finger").first()).toHaveText("L5");
  await expect(workspace.getByTestId("voicing-loop-right-hand").locator(".voicing-hand-slot-finger").first()).toHaveText("R1");
  await expect(workspace.getByTestId("voicing-loop-next-left-hand")).toBeVisible();
  await expect(workspace.getByTestId("voicing-loop-next-right-hand")).toBeVisible();
  await expect(workspace).not.toContainText("DEGREE");
  await expect(workspace).not.toContainText("度数");
  await expect(workspace.getByRole("button", { name: "左手 L", exact: true })).toHaveCount(0);
  await expect(workspace.getByRole("button", { name: "右手 R", exact: true })).toHaveCount(0);
  await expect(workspace.locator("[data-finger-label]")).not.toHaveCount(0);
  await expect(workspace.locator("[data-midi-note] title").filter({ hasText: /, L[1-5]/ }).first()).toBeAttached();
  await expect(workspace.locator("[data-midi-note] title").filter({ hasText: /, R[1-5]/ }).first()).toBeAttached();

  const cards = workspace.getByTestId("voicing-loop-event");
  await cards.nth(1).click();
  await expect(workspace.locator("[data-keyboard-event-index='1']")).toBeAttached();
  await expect(workspace.locator('[data-midi-note="50"]')).toHaveAttribute("data-visual-state", "guide");

  const key = workspace.locator("#voicing-loop-key");
  await expect(key).toHaveValue("0");
  await key.selectOption("2");
  await expect(workspace.getByTestId("voicing-loop-current-next").locator("h2")).toHaveText("Em7");
  await cards.nth(1).click();
  await expect(workspace.locator('[data-midi-note="52"]')).toHaveAttribute("data-visual-state", "guide");

  // P23-32 K4: the practice has no BPM field of its own any more (the header's 共通 BPM applies).
  await expect(page.locator("#voicing-loop-bpm")).toHaveCount(0);
  await expect(page.getByTestId("voicing-loop-bpm-drag")).toHaveCount(0);

  await workspace.getByRole("button", { name: "運指を編集", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "運指を編集" });
  await expect(editor.getByText("左手", { exact: true })).toBeVisible();
  await expect(editor.getByText("右手", { exact: true })).toBeVisible();
  await editor.getByRole("group").nth(1).getByRole("button").nth(1).click();
  await editor.getByRole("button", { name: "保存", exact: true }).click();
  await expect(workspace.getByTestId("voicing-loop-right-hand")).toContainText("自分の運指");

  await workspace.getByRole("button", { name: "運指を編集", exact: true }).click();
  await page.getByRole("dialog", { name: "運指を編集" })
    .getByTestId("fingering-reset").click();
  await page.getByRole("dialog", { name: "運指を編集" })
    .getByRole("button", { name: "キャンセル", exact: true }).click();
  await expect(workspace.getByTestId("voicing-loop-right-hand")).toContainText("自分の運指");
  await workspace.getByRole("button", { name: "運指を編集", exact: true }).click();
  await editor.getByTestId("fingering-reset").click();
  await expect(editor).toBeVisible();
  await editor.getByTestId("fingering-save").click();
  await expect(workspace.getByTestId("voicing-loop-right-hand")).toContainText("おすすめ");

  // P26 C12f: 「運指」 is a named button now (aria-pressed, not a checkbox).
  const fingeringSwitch = workspace.getByRole("button", { name: "運指", exact: true });
  await fingeringSwitch.click();
  await expect(fingeringSwitch).toHaveAttribute("aria-pressed", "false");
  // P23-20 L1: with the fingering hidden the cards keep the notes and tones, and their finger names go away.
  await expect(workspace.getByTestId("voicing-loop-current-voicing").locator(".voicing-hand-slot-finger").first()).toHaveText("");
  await expect(workspace.getByTestId("voicing-loop-current-voicing").locator(".voicing-hand-slot-pitch").first()).not.toBeEmpty();
  await expect(workspace.getByTestId("voicing-loop-current-voicing").locator(".voicing-hand-slot-degree").first()).not.toBeEmpty();
  await expect(workspace.locator("[data-finger-label]")).toHaveCount(0);
  await fingeringSwitch.click();
  await expect(fingeringSwitch).toHaveAttribute("aria-pressed", "true");

  await page.getByLabel("カウントイン").selectOption("0");
  await workspace.getByRole("button", { name: /開始/ }).click();
  await expect(workspace.getByRole("button", { name: "一時停止", exact: true })).toBeVisible();
  await workspace.getByRole("button", { name: "停止", exact: true }).click();
});

test("P5.32 is keyboard-operable, 320px/200%, reduced-motion, and axe clean", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 812 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const workspace = await openPopulatedVoicingLoop(page, "both-hands-long");
  const edit = workspace.getByRole("button", { name: "運指を編集", exact: true });
  await edit.focus();
  await page.keyboard.press("Enter");
  const editor = page.getByRole("dialog", { name: "運指を編集" });
  await expect(editor).toBeVisible();
  // V411-02 §4-3: the pills are buttons; Escape still leaves the dialog.
  const firstPill = editor.getByRole("group").first().getByRole("button").first();
  await firstPill.focus();
  await page.keyboard.press("Escape");
  await expect(editor).toBeHidden();
  const keyboardRegion = workspace.getByRole("region", { name: "ピアノ鍵盤" });
  expect(await keyboardRegion.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);
  const timelineViewport = workspace.getByTestId("voicing-loop-timeline-viewport");
  expect(await timelineViewport.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
  const cardSizes = await workspace.getByTestId("voicing-loop-event").evaluateAll((cards) =>
    cards.map((card) => ({ height: card.getBoundingClientRect().height, width: card.getBoundingClientRect().width })));
  expect(cardSizes.every(({ height, width }) => height === 54 && width > 0)).toBe(true);
  await assertNoHorizontalOverflow(page);
  const axe = await new AxeBuilder({ page: page as never })
    .include("[data-testid='voicing-loop-workspace']")
    .analyze();
  expect(axe.violations.filter((violation) =>
    violation.impact === "serious" || violation.impact === "critical")).toEqual([]);

  await page.setViewportSize({ width: 640, height: 900 });
  await page.evaluate(() => { document.documentElement.style.zoom = "2"; });
  await assertNoHorizontalOverflow(page);
});

test("P5.32 compact practice surface fits a 1920x1080 desktop without page scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  const workspace = await openPopulatedVoicingLoop(page, "both-hands-long");
  await expect(workspace.getByTestId("voicing-loop-controls")).toBeVisible();
  await expect(workspace.getByTestId("voicing-loop-current-next")).toBeVisible();
  await expect(workspace.getByTestId("voicing-loop-status")).toBeVisible();
  await expect(workspace.getByTestId("voicing-loop-timeline")).toBeVisible();
  await expect(workspace.getByTestId("voicing-loop-detail")).toBeVisible();
  await expect(workspace.getByTestId("voicing-loop-transport")).toBeVisible();

  const mainOverflow = await page.locator("#main-content").evaluate((element) => ({
    clientHeight: element.clientHeight,
    scrollHeight: element.scrollHeight,
    clientWidth: element.clientWidth,
    scrollWidth: element.scrollWidth,
  }));
  expect(mainOverflow.scrollHeight).toBeLessThanOrEqual(mainOverflow.clientHeight + 1);
  expect(mainOverflow.scrollWidth).toBeLessThanOrEqual(mainOverflow.clientWidth + 1);

  const keyboard = workspace.getByRole("region", { name: "ピアノ鍵盤" });
  const keyboardSvg = keyboard.locator("svg");
  const keyboardBox = await keyboard.boundingBox();
  expect(keyboardBox).not.toBeNull();
  expect(keyboardBox!.height).toBeGreaterThanOrEqual(140);
  expect(await keyboard.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
  await expect(keyboardSvg).toHaveAttribute("preserveAspectRatio", "none");
  await expect(keyboard.locator('[data-midi-note="9"]')).toBeAttached();
  await expect(keyboard.locator('[data-midi-note="96"]')).toBeAttached();
  await expect(keyboard.locator('[data-c-label="C1"]')).toBeAttached();
  await expect(keyboard.locator('[data-c-label="C8"]')).toBeAttached();
  await expect(keyboard.locator("[data-midi-note]")).toHaveCount(88);
  const keyboardScale = await keyboard.locator("[data-key-layer='white']").evaluate((element) => {
    const matrix = (element as SVGGraphicsElement).getScreenCTM();
    if (!matrix) throw new Error("Keyboard transform matrix is unavailable");
    return {
      x: Math.hypot(matrix.a, matrix.b),
      y: Math.hypot(matrix.c, matrix.d),
    };
  });
  expect(keyboardScale.x).toBeGreaterThan(0);
  expect(keyboardScale.y).toBeGreaterThan(0);

  const timelineCards = workspace.getByTestId("voicing-loop-event");
  const widths = await timelineCards.evaluateAll((cards) => cards.map((card) => card.getBoundingClientRect().width));
  expect(widths.every((width) => width > 0)).toBe(true);
  await assertNoHorizontalOverflow(page);
});

for (const [width, height] of [[768, 640], [1440, 900]] as const) {
  test(`R6 fingering editor stacks the hands and mirrors drafts on its own read-only keyboard at ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const workspace = await openPopulatedVoicingLoop(page);
    const edit = workspace.getByRole("button", { name: "運指を編集", exact: true });
    await edit.click();
    const modal = page.getByRole("dialog", { name: "運指を編集" });
    const keyboard = modal.getByTestId("fingering-keyboard-preview");
    await expect(keyboard).toBeVisible();
    await expect(modal).toBeInViewport({ ratio: 1 });
    const leftCard = (await modal.locator(".lv-vl-fe-card[data-hand='left']").boundingBox())!;
    const rightCard = (await modal.locator(".lv-vl-fe-card[data-hand='right']").boundingBox())!;
    const piano = (await keyboard.getByTestId("fingering-keyboard-range").first().boundingBox())!;
    expect(rightCard.y).toBeGreaterThan(leftCard.y + leftCard.height);
    expect(rightCard.x).toBe(leftCard.x);
    expect(leftCard.width).toBe(rightCard.width);
    expect(piano.height).toBeGreaterThanOrEqual(width === 768 ? 88 : 116);
    await expect(modal.getByTestId("fingering-save")).toBeInViewport({ ratio: 1 });
    await expect(keyboard).toHaveAttribute("aria-label", /左手：.*L[1-5].*右手：.*R[1-5]/);
    await expect(keyboard.locator("button,input,[tabindex]")).toHaveCount(0);
    const key = "loop-vault:voicing-loop-fingering-preferences:v1";
    const store = () => page.evaluate(k => localStorage.getItem(k), key);
    const before = await store();
    const label = await keyboard.getAttribute("aria-label");
    const candidate = modal.getByTestId("fingering-row-right-0").locator("button[aria-pressed='false']").first();
    const optionId = await candidate.getAttribute("data-testid");
    expect(optionId).toMatch(/^fingering-pill-right-0-/);
    const option = modal.getByTestId(optionId!);
    await option.click();
    await expect(option).toHaveAttribute("aria-pressed", "true");
    await expect(keyboard).not.toHaveAttribute("aria-label", label!);
    expect(await store()).toBe(before);
    await assertNoHorizontalOverflow(page);
    await modal.getByRole("button", { name: "キャンセル", exact: true }).click();
    await expect(modal).toHaveCount(0);
    await expect(edit).toBeFocused();
    await edit.click();
    await expect(keyboard).toHaveAttribute("aria-label", label!);
    expect(await store()).toBe(before);
    await page.keyboard.press("Escape");
    await expect(modal).toHaveCount(0);
    await expect(edit).toBeFocused();
  });
}
