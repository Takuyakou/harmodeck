import { expect, test, type Page } from "@playwright/test";
import { openTextCapture } from "./helpers/app";
import { homeFixture } from "./helpers/p12DojoHome";

/**
 * P24-07 items 1–7. The photos go to p89-generated/P24-07/.
 */
const AT = "2026-11-17T00:00:00.000Z";
const captureOf = (page: Page) => page.getByTestId("text-progression-capture");
const inputOf = (page: Page) => captureOf(page).getByTestId("text-progression-input");

const MAIN = [
  "| Fmaj7 | Em7 A7 | Dm7 G7 | Cmaj7 |",
  "| Dm7 G7 | Cmaj7 Am7 |",
].join("\n");

async function settle(page: Page): Promise<void> {
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(async () => {
    const animations = typeof document.getAnimations === "function" ? document.getAnimations() : [];
    await Promise.all(animations.map((animation) => animation.finished.catch(() => undefined)));
  });
  await page.waitForTimeout(60);
}

test("1: the band has two setting buttons with a window each (mouse and keyboard)", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openTextCapture(page);
  const capture = captureOf(page);
  const meter = capture.getByTestId("text-progression-meter");
  const key = capture.getByTestId("text-progression-key");
  await expect(meter).toHaveAttribute("aria-haspopup", "listbox");
  await expect(meter.getByText("拍子")).toBeVisible();
  await expect(key.getByText("キー")).toBeVisible();
  // The old bold labels outside the buttons are gone.
  await expect(capture.locator("label", { hasText: /^拍子$/ })).toHaveCount(0);
  await expect(capture.locator("label", { hasText: /^キー$/ })).toHaveCount(0);
  await settle(page);
  await page.screenshot({ path: "p89-generated/P24-07/T-band-1440.png" });

  // Mouse: open and pick.
  await meter.click();
  await expect(capture.getByTestId("text-progression-meter-list")).toBeVisible();
  await expect(capture.getByTestId("text-progression-meter-list").getByRole("option")).toHaveCount(12);
  await capture.getByTestId("text-progression-meter-list").locator('[data-value="3/4"]').click();
  await expect(meter).toHaveAttribute("data-value", "3/4");
  await expect(meter.getByTestId("text-progression-meter-value")).toHaveText("3/4");
  // The key window lists the automatic, the unset and the keys in the old order.
  await key.click();
  const keyOptions = capture.getByTestId("text-progression-key-list").getByRole("option");
  await expect(keyOptions.first()).toHaveText(/自動|未確定/);
  await settle(page);
  await page.screenshot({ path: "p89-generated/P24-07/T-key-open-1440.png" });
  await page.keyboard.press("Escape");
  await expect(capture.getByTestId("text-progression-key-list")).toHaveCount(0);

  // Keyboard: Enter opens, arrows move, Enter picks, Esc closes.
  await meter.focus();
  await page.keyboard.press("Enter");
  await expect(capture.getByTestId("text-progression-meter-list")).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(meter).toHaveAttribute("data-value", "4/4");
  await meter.click();
  await page.keyboard.press("Escape");
  await expect(capture.getByTestId("text-progression-meter-list")).toHaveCount(0);

  // Clicking outside closes the window.
  await meter.click();
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await expect(capture.getByTestId("text-progression-meter-list")).toHaveCount(0);
});

test("2: the empty preview is four dotted bars and no 「書き方の早見」", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openTextCapture(page);
  await expect(captureOf(page).getByTestId("text-empty-bar")).toHaveCount(4);
  await expect(captureOf(page).getByText("書き方の早見")).toHaveCount(0);
  await expect(captureOf(page).getByTestId("text-writing-guide")).toHaveCount(0);
  await page.screenshot({ path: "p89-generated/P24-07/T-empty-1440.png" });
});

test("3: a card deletes from its menu, from Delete over it and from the chosen card; Ctrl+Z restores", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openTextCapture(page);
  const capture = captureOf(page);
  await inputOf(page).fill("| C | F | G | Am |");
  // Right-click the second card: one red 削除.
  const card = capture.getByTestId("text-preview-band").nth(1);
  await card.click({ button: "right" });
  const menu = capture.getByTestId("text-card-menu");
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("menuitem")).toHaveText("削除");
  await expect(menu.getByRole("menuitem")).toHaveCSS("color", "rgb(238, 107, 115)");
  await page.screenshot({ path: "p89-generated/P24-07/T-card-menu-1440.png" });
  await menu.getByRole("menuitem").click();
  await expect(inputOf(page)).toHaveValue("| C | G | Am |");
  // Ctrl+Z in the input puts it back.
  await inputOf(page).focus();
  await page.keyboard.press("Control+z");
  await expect(inputOf(page)).toHaveValue("| C | F | G | Am |");
  // Delete over a card (hover only).
  await capture.getByTestId("text-preview-band").first().hover();
  await page.keyboard.press("Delete");
  await expect(inputOf(page)).toHaveValue("| F | G | Am |");
  // Delete on the chosen card when the caret is not in the input (the card's selection puts it there;
  // clicking the footer's summary takes it out and moves the pointer away from the card).
  await capture.getByTestId("text-preview-band").nth(1).click();
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await page.mouse.move(5, 700);
  await page.keyboard.press("Backspace");
  await expect(inputOf(page)).toHaveValue("| F | Am |");
  // Undo once puts the deleted card back.
  await inputOf(page).focus();
  await page.keyboard.press("Control+z");
  await expect(inputOf(page)).toHaveValue("| F | G | Am |");
});

test("3: rests and unreadable cards delete by the same rule", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openTextCapture(page);
  const capture = captureOf(page);
  await inputOf(page).fill("| C _ | G |");
  await capture.getByTestId("text-preview-rest").click({ button: "right" });
  await capture.getByTestId("text-card-menu").getByRole("menuitem").click();
  await expect(inputOf(page)).toHaveValue("| C | G |");
  await inputOf(page).fill("| C Xm7 | G |");
  await capture.getByTestId("text-preview-card-error").click({ button: "right" });
  await capture.getByTestId("text-card-menu").getByRole("menuitem").click();
  await expect(inputOf(page)).toHaveValue("| C | G |");
});

test("4+5: the save row has no 「?」 list and no explanation sentences", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openTextCapture(page);
  const capture = captureOf(page);
  await inputOf(page).fill(MAIN);
  await expect(capture.getByTestId("text-progression-capability-details")).toHaveCount(0);
  await expect(capture.getByTestId("text-progression-capabilities")).toHaveCount(0);
  await expect(capture.getByTestId("text-preview-count")).not.toContainText("注記");
  await expect(capture.getByTestId("text-progression-key")).toHaveAttribute("data-value", "auto");
  // No feature-availability sentence (the key-pending one is gone too).
  await expect(capture.locator(".lv-text-save-reason")).toHaveCount(0);
  await expect(capture.getByText("保存後にキーを決めると使えます")).toHaveCount(0);
  await page.screenshot({ path: "p89-generated/P24-07/T-save-row-1440.png" });
});

test("6: 「詳細編集」 is hidden in the correction workspace too", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?p104=normal");
  await page.evaluate(() => document.fonts.ready);
  await page.locator('[data-nav="vault"]').click();
  const row = page.locator(".lv-vault-row").filter({ hasText: "P10.4 合成曲" }).first();
  await row.getByRole("button", { name: /開いて編集/ }).click();
  await expect(page.getByTestId("correction-piano-roll")).toBeVisible();
  await page.getByTestId("correction-card").first().click();
  await page.keyboard.press("F2");
  const quick = page.locator("[data-quick-chord-editor]");
  await expect(quick).toBeVisible();
  await expect(quick.getByText("詳細編集")).toHaveCount(0);
  await page.screenshot({ path: "p89-generated/P24-07/Q-quick-editor-correction-1440.png" });
});

test("7: the three resume bands and their Enter share one rect at 1280/1440/1920", async ({ page }) => {
  test.setTimeout(180_000);
  await page.addInitScript((file) => localStorage.setItem("loop-vault:chord-dojo-txt-jazz-v1:data", JSON.stringify(file)), homeFixture("many"));
  await page.addInitScript((value) => localStorage.setItem("loop-vault:dojo-recent:v1", JSON.stringify(value)), {
    version: 1,
    entries: [
      { kind: "standard", id: "ii-v-i-major", key: 0, random: false, at: AT },
      { kind: "jazz", id: "jazz-progressions-001", stage: "recall", key: 3, random: false, at: AT },
    ],
  });
  await page.addInitScript(({ lastKey, recentKey }) => {
    localStorage.setItem(recentKey, JSON.stringify({ version: 1, references: [{ ideaId: "public-vl15-c", blockId: "c" }] }));
    localStorage.setItem(lastKey, JSON.stringify({ version: 1, reference: { ideaId: "public-vl15-c", blockId: "c" }, at: new Date().toISOString() }));
  }, { lastKey: "loop-vault:voicing-loop-last:v1", recentKey: "loop-vault:voicing-loop-recents:v1" });
  // One finished 度数 attempt gives Bass Practice its band.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  await page.locator('[data-nav="bass-practice"]').click();
  await page.locator("[data-testid='bass-home-card'][data-mode='degree']").click();
  const view = page.getByTestId("degree-echo-view");
  await view.getByTestId("degree-listen").click();
  await expect(view).toHaveAttribute("data-practice-state", "recall", { timeout: 10_000 });
  await view.getByTestId("degree-play-without-take").click();
  await view.getByTestId("degree-show-answer").click();
  await view.locator("[data-review-rating='good']").click();
  await view.getByTestId("degree-next").click();
  await page.locator(".bass-modebar").getByRole("button", { name: /Bass Practice/ }).click();
  await expect(page.getByTestId("bass-home-resume")).toBeVisible();

  for (const size of [{ width: 1280, height: 800 }, { width: 1440, height: 900 }, { width: 1920, height: 1080 }]) {
    await page.setViewportSize(size);
    const rects: Record<string, { band: number[]; button: number[] }> = {};
    // Bass Practice
    await page.goto("/");
    await page.locator('[data-nav="bass-practice"]').click();
    await page.getByTestId("bass-home-resume").waitFor();
    rects.bp = await bandAndButton(page, "bass-home-resume", "bass-home-resume-open");
    await settle(page);
    await page.screenshot({ path: `p89-generated/P24-07/R-bp-${size.width}.png` });
    // Chord Dojo
    await page.goto("/");
    await page.locator('[data-nav="chord-dojo"]').click();
    await page.getByTestId("home-resume").waitFor();
    rects.cd = await bandAndButton(page, "home-resume", "home-resume-go");
    await settle(page);
    await page.screenshot({ path: `p89-generated/P24-07/R-cd-${size.width}.png` });
    // Voicing Loop
    await page.goto("/?p527Status=vl15-picker");
    await page.locator('[data-nav="voicing-loop"]').click();
    await page.getByTestId("voicing-loop-resume").waitFor();
    rects.vl = await bandAndButton(page, "voicing-loop-resume", "voicing-loop-resume-go");
    await settle(page);
    await page.screenshot({ path: `p89-generated/P24-07/R-vl-${size.width}.png` });
    for (const part of ["band", "button"] as const) {
      const values = [rects.bp![part], rects.cd![part], rects.vl![part]];
      expect(values[1], `${size.width} ${part} cd/bp`).toEqual(values[0]);
      expect(values[2], `${size.width} ${part} vl/bp`).toEqual(values[0]);
    }
  }
});

async function bandAndButton(page: Page, bandTestId: string, buttonTestId: string) {
  return {
    band: await page.getByTestId(bandTestId).evaluate((element) => {
      const box = element.getBoundingClientRect();
      return [box.x, box.y, box.width, box.height];
    }),
    button: await page.getByTestId(buttonTestId).evaluate((element) => {
      const box = element.getBoundingClientRect();
      return [box.x, box.y, box.width, box.height];
    }),
  };
}

// ---- P24-02 I-1, P25 V13 and P8.9-09b: moved here from their own spec files (P26 B3). ----

/**
 * P24-02 I-1: the three homes share one 「続ける Enter」. This spec reads the computed values that decide
 * how the button looks (not the colours, which the screens still own) on the homes at three window sizes
 * and requires them to be the same.
 *
 * The Voicing Loop band needs the synthetic Vault fixture (`VITE_P527_E2E_FIXTURE=1`, the extended tier:
 * see p23-41). Without it the picker has no progression, so the Voicing Loop part is skipped there; the
 * same button is still measured on the two homes that always have a band.
 */
const RESUME02_AT = "2026-11-08T00:00:00.000Z";

const RESUME02_SIZES = [
  { width: 1280, height: 800 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
] as const;

const RESUME02_BUTTON_PROPERTIES = [
  "display", "height", "padding-top", "padding-right", "padding-bottom", "padding-left",
  "border-top-width", "border-radius", "font-family", "font-size", "font-weight", "line-height", "gap",
] as const;

const RESUME02_KEY_PROPERTIES = [
  "display", "font-family", "font-size", "font-weight", "padding-top", "padding-right",
  "padding-bottom", "padding-left", "margin-left", "border-top-width", "border-radius",
] as const;

const RESUME02_HOMES = {
  cd: { band: "[data-testid='home-resume']", button: "[data-testid='home-resume-go']", background: "rgb(66, 216, 198)" },
  bp: { band: "[data-testid='bass-home-resume']", button: "[data-testid='bass-home-resume-open']", background: "rgb(167, 156, 255)" },
  vl: { band: "[data-testid='voicing-loop-resume']", button: "[data-testid='voicing-loop-resume-go']", background: "rgb(66, 216, 198)" },
} as const;

type Resume02HomeKey = keyof typeof RESUME02_HOMES;

async function resume02ReadStyles(page: Page, selector: string, properties: readonly string[]) {
  return page.locator(selector).evaluate((element, names) => {
    const style = getComputedStyle(element);
    return Object.fromEntries(names.map((name) => [name, style.getPropertyValue(name)]));
  }, properties as string[]);
}

async function resume02Seed(page: Page): Promise<void> {
  await page.addInitScript((file) => localStorage.setItem("loop-vault:chord-dojo-txt-jazz-v1:data", JSON.stringify(file)), homeFixture("many"));
  await page.addInitScript((value) => localStorage.setItem("loop-vault:dojo-recent:v1", JSON.stringify(value)), {
    version: 1,
    entries: [
      { kind: "standard", id: "ii-v-i-major", key: 0, random: false, at: RESUME02_AT },
      { kind: "jazz", id: "jazz-progressions-001", stage: "recall", key: 3, random: false, at: RESUME02_AT },
      { kind: "drill", id: "cycle-a", stage: "see", key: 0, random: false, at: RESUME02_AT },
    ],
  });
  await page.addInitScript(({ lastKey, recentKey }) => {
    localStorage.setItem(recentKey, JSON.stringify({ version: 1, references: [{ ideaId: "public-vl15-c", blockId: "c" }] }));
    localStorage.setItem(lastKey, JSON.stringify({ version: 1, reference: { ideaId: "public-vl15-c", blockId: "c" }, at: new Date().toISOString() }));
  }, { lastKey: "loop-vault:voicing-loop-last:v1", recentKey: "loop-vault:voicing-loop-recents:v1" });
}

/** One finished 度数 attempt gives the Bass Practice home its 続きから band (the P23-41 route). */
async function resume02FinishDegree(page: Page): Promise<void> {
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  await page.locator('[data-nav="bass-practice"]').click();
  await expect(page.getByTestId("bass-practice-home")).toBeVisible();
  await page.locator("[data-testid='bass-home-card'][data-mode='degree']").click();
  const view = page.getByTestId("degree-echo-view");
  await view.getByTestId("degree-listen").click();
  await expect(view).toHaveAttribute("data-practice-state", "recall", { timeout: 10_000 });
  await view.getByTestId("degree-play-without-take").click();
  await expect(view).toHaveAttribute("data-stage-step", "1");
  await view.getByTestId("degree-show-answer").click();
  await expect(view).toHaveAttribute("data-practice-state", "review", { timeout: 10_000 });
  await view.locator("[data-review-rating='good']").click();
  await view.getByTestId("degree-next").click();
  await page.locator(".bass-modebar").getByRole("button", { name: /Bass Practice/ }).click();
  await expect(page.getByTestId("bass-home-resume")).toBeVisible();
}

test("P24-02 I-1: the 続ける Enter buttons compute the same at three window sizes", async ({ page }) => {
  test.setTimeout(300_000);
  await resume02Seed(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await resume02FinishDegree(page);

  const seen: Partial<Record<Resume02HomeKey, Record<string, { button: Record<string, string>; key: Record<string, string> }>>> = {};

  for (const size of RESUME02_SIZES) {
    const label = `${size.width}x${size.height}`;
    await page.setViewportSize(size);

    await page.goto("/");
    await page.locator('[data-nav="chord-dojo"]').click();
    await expect(page.getByTestId("home-resume")).toBeVisible();
    (seen.cd ??= {})[label] = await measure(page, "cd");

    await page.goto("/");
    await page.locator('[data-nav="bass-practice"]').click();
    await expect(page.getByTestId("bass-home-resume")).toBeVisible();
    (seen.bp ??= {})[label] = await measure(page, "bp");

    await page.goto("/?p527Status=vl15-picker");
    await page.evaluate(() => document.fonts.ready);
    await page.locator('[data-nav="voicing-loop"]').click();
    const band = page.getByTestId("voicing-loop-resume");
    if (await band.count()) {
      (seen.vl ??= {})[label] = await measure(page, "vl");
    }
    // Without the synthetic fixture build the picker has no progression, so the band is absent there.
  }

  const measured = (["cd", "bp", "vl"] as const).filter((key) => seen[key]?.["1440x900"]);
  expect(measured).toContain("cd");
  expect(measured).toContain("bp");

  for (const size of RESUME02_SIZES) {
    const label = `${size.width}x${size.height}`;
    const reference = seen[measured[0]!]?.[label];
    if (!reference) continue;
    for (const key of measured) {
      const values = seen[key]?.[label];
      if (!values) continue;
      for (const property of RESUME02_BUTTON_PROPERTIES) {
        expect(values.button[property], `${key} ${label} button ${property}`).toBe(reference.button[property]);
      }
      for (const property of RESUME02_KEY_PROPERTIES) {
        expect(values.key[property], `${key} ${label} key ${property}`).toBe(reference.key[property]);
      }
    }
  }

  const sample = seen.cd!["1440x900"]!;
  // Inside the band's flex row `inline-flex` computes as `flex`, and the span as `block`.
  // P25 V13: 「続ける」 in the band follows Resume.dc.html 「案」 (36px, 13px bold, the key a little apart).
  expect(sample.button).toMatchObject({
    display: "flex", height: "36px", "padding-top": "0px", "padding-right": "16px", "border-radius": "10px",
    "font-size": "13px", "font-weight": "700", "line-height": "16px",
  });
  expect(sample.key).toMatchObject({
    display: "block", "margin-left": "8px", "padding-left": "5px", "font-size": "10px", "font-weight": "600", "border-radius": "5px",
  });

  // The pointer changes the colour only, and never the values.
  for (const key of measured) {
    await openHome(page, key);
    const largest = `${RESUME02_SIZES[2].width}x${RESUME02_SIZES[2].height}`;
    const target = RESUME02_HOMES[key].button;
    await page.locator(target).hover();
    const hovered = await resume02ReadStyles(page, target, ["backgroundColor", ...RESUME02_BUTTON_PROPERTIES]);
    expect(hovered.backgroundColor, `${key} hover colour`).not.toBe(RESUME02_HOMES[key].background);
    if (seen[key]?.[largest]) {
      for (const property of RESUME02_BUTTON_PROPERTIES) {
        expect(hovered[property], `${key} hover ${property}`).toBe(seen[key]![largest]!.button[property]);
      }
    }
  }

  async function openHome(target: Page, key: Resume02HomeKey): Promise<void> {
    if (key === "cd") {
      await target.goto("/");
      await target.locator('[data-nav="chord-dojo"]').click();
      await expect(target.getByTestId("home-resume")).toBeVisible();
      return;
    }
    if (key === "bp") {
      await target.goto("/");
      await target.locator('[data-nav="bass-practice"]').click();
      await expect(target.getByTestId("bass-home-resume")).toBeVisible();
      return;
    }
    await target.goto("/?p527Status=vl15-picker");
    await target.locator('[data-nav="voicing-loop"]').click();
    await expect(target.getByTestId("voicing-loop-resume")).toHaveCount(1);
  }

  async function measure(target: Page, key: Resume02HomeKey) {
    await expect(target.locator(RESUME02_HOMES[key].button)).toBeVisible();
    return {
      button: await resume02ReadStyles(target, RESUME02_HOMES[key].button, RESUME02_BUTTON_PROPERTIES),
      key: await resume02ReadStyles(target, `${RESUME02_HOMES[key].button} .lv-resume-go-key`, RESUME02_KEY_PROPERTIES),
    };
  }
});

/**
 * P25 V13: the 「続きから」 band of the three homes (Resume.dc.html 「案」). One row of 56px, the title at
 * 16px, the facts as small tags and the day on the right. The page must not scroll more than before the
 * change: BEFORE holds the scrollHeight measured on 56ca1d07 with this same spec.
 */
const RESUME13_AT = "2026-11-08T00:00:00.000Z";
const RESUME13_SIZES = [
  { width: 1440, height: 900 },
  { width: 1280, height: 720 },
  { width: 1024, height: 768 },
] as const;

type Resume13Home = "vl" | "cd" | "bp";
const RESUME13_BAND: Record<Resume13Home, string> = { vl: "voicing-loop-resume", cd: "home-resume", bp: "bass-home-resume" };

/** scrollHeight of the band's scrolling ancestor and of the document, measured on 56ca1d07. */
const RESUME13_BEFORE: Record<Resume13Home, Record<string, { scroller: number; document: number }>> = {
  vl: { "1440x900": { scroller: 792, document: 900 }, "1280x720": { scroller: 612, document: 720 }, "1024x768": { scroller: 660, document: 768 } },
  // P27-03-fix-2 F16 + P29-01: the Chord Dojo home is two tiers and 2-5-1 Master gained its quick-launch row,
  // so at 1280 and 1024 it scrolls further than the earlier record (measured on 363b619f: 962 and 1082; 1440 stays 808).
  cd: { "1440x900": { scroller: 808, document: 900 }, "1280x720": { scroller: 962, document: 720 }, "1024x768": { scroller: 1082, document: 768 } },
  bp: { "1440x900": { scroller: 792, document: 900 }, "1280x720": { scroller: 737, document: 720 }, "1024x768": { scroller: 1213, document: 768 } },
};

async function resume13Seed(page: Page): Promise<void> {
  await page.addInitScript((file) => localStorage.setItem("loop-vault:chord-dojo-txt-jazz-v1:data", JSON.stringify(file)), homeFixture("many"));
  await page.addInitScript((value) => localStorage.setItem("loop-vault:dojo-recent:v1", JSON.stringify(value)), {
    version: 1,
    entries: [
      { kind: "standard", id: "ii-v-i-major", key: 0, random: false, at: RESUME13_AT },
      { kind: "jazz", id: "jazz-progressions-001", stage: "recall", key: 3, random: false, at: RESUME13_AT },
      { kind: "drill", id: "cycle-a", stage: "see", key: 0, random: false, at: RESUME13_AT },
    ],
  });
  await page.addInitScript(({ lastKey, recentKey }) => {
    localStorage.setItem(recentKey, JSON.stringify({ version: 1, references: [{ ideaId: "public-vl15-c", blockId: "c" }] }));
    localStorage.setItem(lastKey, JSON.stringify({ version: 1, reference: { ideaId: "public-vl15-c", blockId: "c" }, at: new Date().toISOString() }));
  }, { lastKey: "loop-vault:voicing-loop-last:v1", recentKey: "loop-vault:voicing-loop-recents:v1" });
}

/** One finished 度数 attempt gives the Bass Practice home its band (the P23-41 route). */
async function resume13FinishDegree(page: Page): Promise<void> {
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  await page.locator('[data-nav="bass-practice"]').click();
  await page.locator("[data-testid='bass-home-card'][data-mode='degree']").click();
  const view = page.getByTestId("degree-echo-view");
  await view.getByTestId("degree-listen").click();
  await expect(view).toHaveAttribute("data-practice-state", "recall", { timeout: 10_000 });
  await view.getByTestId("degree-play-without-take").click();
  await expect(view).toHaveAttribute("data-stage-step", "1");
  await view.getByTestId("degree-show-answer").click();
  await expect(view).toHaveAttribute("data-practice-state", "review", { timeout: 10_000 });
  await view.locator("[data-review-rating='good']").click();
  await view.getByTestId("degree-next").click();
  await page.locator(".bass-modebar").getByRole("button", { name: /Bass Practice/ }).click();
  await expect(page.getByTestId("bass-home-resume")).toBeVisible();
}

async function resume13OpenHome(page: Page, home: Resume13Home): Promise<void> {
  await page.goto(home === "vl" ? "/?p527Status=vl15-picker" : "/");
  await page.evaluate(() => document.fonts.ready);
  await page.locator(`[data-nav="${home === "vl" ? "voicing-loop" : home === "cd" ? "chord-dojo" : "bass-practice"}"]`).click();
  await expect(page.getByTestId(RESUME13_BAND[home])).toBeVisible();
  await page.waitForTimeout(400);
}

async function resume13Measure(page: Page, home: Resume13Home) {
  return page.getByTestId(RESUME13_BAND[home]).evaluate((band) => {
    let scroller: HTMLElement | null = band.parentElement;
    while (scroller && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;
    return {
      band: band.getBoundingClientRect().height,
      scroller: (scroller ?? document.documentElement).scrollHeight,
      document: document.documentElement.scrollHeight,
    };
  });
}

test("V13: the three bands are 56px and the homes scroll no more than before", async ({ page }) => {
  test.setTimeout(300_000);
  await resume13Seed(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await resume13FinishDegree(page);
  const seen: Record<string, unknown> = {};
  for (const size of RESUME13_SIZES) {
    await page.setViewportSize(size);
    const label = `${size.width}x${size.height}`;
    for (const home of ["vl", "cd", "bp"] as const) {
      await resume13OpenHome(page, home);
      const value = await resume13Measure(page, home);
      seen[`${home} ${label}`] = value;
      const before = RESUME13_BEFORE[home][label]!;
      if (process.env.P25_V13_MEASURE === "1") continue;
      expect(Math.abs(value.band - 56), `${home} ${label} band height ${value.band}`).toBeLessThanOrEqual(1);
      expect(value.scroller, `${home} ${label} scroller`).toBeLessThanOrEqual(before.scroller);
      expect(value.document, `${home} ${label} document`).toBeLessThanOrEqual(before.document);
    }
  }
  console.log(`V13 MEASURE ${JSON.stringify(seen)}`);
  if (process.env.P25_V13_MEASURE === "1") return;

  // The parts at 1440×900: one line of words, the tags, the day on the right, 「続ける」 36px, the round chips.
  await page.setViewportSize({ width: 1440, height: 900 });
  await resume13OpenHome(page, "vl");
  const vl = page.getByTestId(RESUME13_BAND.vl);
  const parts = await vl.evaluate((band) => {
    const box = (selector: string) => band.querySelector(selector)!.getBoundingClientRect();
    const line = getComputedStyle(band, "::before");
    return {
      label: box(".lv-resume-band-label"), title: box(".lv-resume-band-title"),
      titleSize: getComputedStyle(band.querySelector(".lv-resume-band-title")!).fontSize,
      tags: [...band.querySelectorAll(".lv-resume-band-tag")].map((tag) => tag.textContent),
      when: band.querySelector(".lv-resume-band-when")!.textContent,
      go: box("[data-testid='voicing-loop-resume-go']").height,
      line: { width: line.width, background: line.backgroundColor },
    };
  });
  expect(Math.abs(parts.label.top + parts.label.height / 2 - (parts.title.top + parts.title.height / 2))).toBeLessThanOrEqual(3);
  expect(parts.titleSize).toBe("16px");
  expect(parts.tags.length).toBeGreaterThan(0);
  expect(parts.when).toBe("きょう");
  expect(parts.go).toBeCloseTo(36, 1);
  expect(parts.line).toEqual({ width: "3px", background: "rgb(66, 216, 198)" });

  // Hover: 1px up, the border lights; the band keeps its place in the layout.
  const layoutTop = await vl.evaluate((band) => (band as HTMLElement).offsetTop);
  await vl.hover({ position: { x: 300, y: 28 } });
  await expect.poll(() => vl.evaluate((band) => new DOMMatrix(getComputedStyle(band).transform).m42)).toBe(-1);
  expect(await vl.evaluate((band) => (band as HTMLElement).offsetTop)).toBe(layoutTop);
  expect(await vl.evaluate((band) => getComputedStyle(band).borderTopColor)).not.toBe("rgba(150, 170, 195, 0.14)");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(() => vl.evaluate((band) => getComputedStyle(band).transform)).toBe("none");
  await page.emulateMedia({ reducedMotion: "no-preference" });

  await resume13OpenHome(page, "cd");
  const chips = page.getByTestId(RESUME13_BAND.cd).locator(".lv-resume-band-chip");
  expect(await chips.count()).toBeGreaterThanOrEqual(1);
  const chip = await chips.first().evaluate((element) => ({ radius: getComputedStyle(element).borderTopLeftRadius, height: element.getBoundingClientRect().height, decoration: getComputedStyle(element).textDecorationLine }));
  expect(chip).toEqual({ radius: "15px", height: 30, decoration: "none" });

  await resume13OpenHome(page, "bp");
  const bp = await page.getByTestId(RESUME13_BAND.bp).evaluate((band) => ({ image: getComputedStyle(band).backgroundImage, line: getComputedStyle(band, "::before").backgroundColor }));
  expect(bp.line).toBe("rgb(167, 156, 255)");
  expect(bp.image).toContain("linear-gradient(90deg");
});

test("C9m: on the Chord Dojo home the day and ほかの最近 sit on one text line", async ({ page }) => {
  test.setTimeout(120_000);
  await resume13Seed(page);
  await resume13OpenHome(page, "cd");
  const band = page.getByTestId("home-resume");
  await expect(band).toBeVisible();
  const centers = await band.evaluate((element) => {
    const center = (selector: string) => {
      const range = document.createRange();
      range.selectNodeContents(element.querySelector(selector)!);
      const rect = range.getBoundingClientRect();
      return (rect.top + rect.bottom) / 2;
    };
    return { when: center(".lv-resume-band-when"), extra: center(".lv-resume-band-extra-label"), height: element.getBoundingClientRect().height };
  });
  expect(Math.abs(centers.when - centers.extra)).toBeLessThanOrEqual(0.5);
  expect(centers.height).toBeCloseTo(56, 0);
});

test("P8.9-09b 続きから strip keeps 7-character chord names whole and plays a chord on click", async ({ page }) => {
  const capture = await openTextCapture(page);
  await capture.getByTestId("text-progression-input").fill(
    "| C#m7b5 | Dmaj7 | Eadd9 | Bbmaj7 | Cm7 | F7 | Abmaj7 | G7 | C#m7b5 | Dmaj7 | Eadd9 | Bbmaj7 | Cm7 | F7 | Abmaj7 | G7 |",
  );
  await capture.getByTestId("text-progression-name").fill("Continue strip");
  await capture.getByTestId("text-progression-save").click();
  // V410-01: a text save lands in the Vault with the new progression chosen.
  await expect(page.locator("#main-content")).toHaveAttribute("aria-label", "Vault");
  await expect(page.getByTestId("vault-preview")).toBeVisible();

  for (const [width, height, cells] of [[1920, 1080, 16], [1440, 900, 16], [960, 1032, 8], [768, 640, 8]] as const) {
    await page.setViewportSize({ width, height });
    await page.locator('[data-nav="home"]').click();
    const strip = page.getByTestId("home-continue").locator(".lv-home-strip");
    await expect(strip).toBeVisible();
    // The cells re-fit after the viewport change through ResizeObserver; measure inside a poll so that a re-layout
    // mid-measure (which under load read a mid-reflow count) retries until the strip settles.
    await expect.poll(async () => {
      const fit = await strip.evaluate((element) => {
        const chords = [...element.querySelectorAll<HTMLElement>(".lv-home-strip-chord")].filter((chord) => chord.offsetParent !== null);
        return `${chords.length}|${chords.filter((chord) => chord.scrollWidth > chord.clientWidth).length}`;
      });
      return fit;
    }, { timeout: 10_000, message: `${width}px: the continue strip shows ${cells} whole cells` }).toBe(`${cells}|0`);
  }

  const chord = page.getByTestId("home-continue").getByRole("button", { name: "試聴: Dmaj7" }).first();
  await chord.click();
  await expect(chord).toHaveAttribute("data-playing", "true");
  await chord.click();
  await expect(chord).toHaveAttribute("data-playing", "false");
});
