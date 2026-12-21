import { expect, type Locator, type Page } from "@playwright/test";
import { openFold } from "./fold";

export async function openApp(page: Page, query = ""): Promise<void> {
  await page.goto(`/${query}`);
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator("#main-content")).toBeVisible();
}

export async function openCapture(page: Page): Promise<void> {
  await page.locator('[data-nav="capture"]').click();
  await expect(page.locator("[data-capture-midi-drop-zone]")).toBeVisible();
}

export async function openTextCapture(page: Page, query = "") {
  await openApp(page, query);
  await page.locator('[data-nav="capture"]').click();
  await page.getByTestId("capture-input-mode").getByRole("button", { name: /テキスト/ }).click();
  const capture = page.getByTestId("text-progression-capture");
  await expect(capture).toBeVisible();
  return capture;
}

export async function dropMidi(
  page: Page,
  bytes: Uint8Array,
  fileName = "loop-vault-e2e.mid",
): Promise<void> {
  const base64 = Buffer.from(bytes).toString("base64");
  await page.locator("[data-capture-midi-drop-zone]:visible").first().evaluate(
    (target, payload) => {
      const binary = atob(payload.base64);
      const array = Uint8Array.from(binary, (character) => character.charCodeAt(0));
      const file = new File([array], payload.fileName, { type: "audio/midi" });
      const dataTransfer = new DataTransfer();
      dataTransfer.items.add(file);
      target.dispatchEvent(new DragEvent("dragenter", {
        bubbles: true,
        cancelable: true,
        dataTransfer,
      }));
      target.dispatchEvent(new DragEvent("dragover", {
        bubbles: true,
        cancelable: true,
        dataTransfer,
      }));
      target.dispatchEvent(new DragEvent("drop", {
        bubbles: true,
        cancelable: true,
        dataTransfer,
      }));
    },
    { base64, fileName },
  );
}

export async function loadMidiForPreAnalysis(
  page: Page,
  bytes: Uint8Array,
  fileName = "loop-vault-e2e.mid",
): Promise<void> {
  await openCapture(page);
  await dropMidi(page, bytes, fileName);
  await expect(page.locator('[data-capture-stage="pre-analysis"]')).toBeVisible();
}

/** After analysis the correction workspace is the screen (P10.0-06; the old one went in P10.0-07). */
export async function analyzeCurrentMidi(page: Page): Promise<void> {
  await page.getByTestId("pre-analysis-analyze").click();
  await expect(page.locator('[data-capture-stage="result"]')).toBeVisible();
  await expect(page.getByTestId("correction-workspace")).toBeVisible();
}

/** P10.2 addendum 1 §2: 「おすすめの範囲」 starts closed at the top of the panel; open it. */
export async function openRecommendedRanges(page: Page): Promise<void> {
  const workspace = page.getByTestId("correction-workspace");
  await openFold(page, "correction-recommended-toggle");
  await expect(workspace.getByTestId("correction-recommended")).toBeVisible();
}

/** The first recommended range (おすすめの範囲) becomes the save range; a closed narrow panel is opened first. */
export async function chooseFirstCandidate(page: Page): Promise<void> {
  const workspace = page.getByTestId("correction-workspace");
  const toggle = workspace.getByTestId("correction-panel-toggle");
  if (await toggle.isVisible() && await toggle.getAttribute("aria-expanded") !== "true") await toggle.click();
  await openRecommendedRanges(page);
  await workspace.getByTestId("correction-recommended").getByRole("button").first().click();
  await expect(workspace.getByTestId("correction-save-form")).toBeVisible();
}

/**
 * V430-W5: the save range is drawn on the bar row — press a bar, move 4px sideways, drag to another bar.
 * The bars are counted from 1 (bar 2 is the second one).
 */
export async function dragSaveRange(page: Page, fromBar: number, toBar: number): Promise<void> {
  const workspace = page.getByTestId("correction-workspace");
  // The bar row scrolls with the song: bring the first bar into view, then measure where the bars are.
  await workspace.evaluate(async (root, bar) => {
    const scroller = root.querySelector<HTMLElement>('[data-testid="correction-timeline-scroll"]')!;
    const canvas = root.querySelector<HTMLElement>(".lv-cw-canvas")!;
    const barPx = Number.parseFloat(getComputedStyle(canvas).getPropertyValue("--lv-cw-bar"));
    scroller.scrollLeft = Math.max(0, (Number(bar) - 1) * barPx - 120);
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
  }, fromBar);
  const geo = await workspace.evaluate((root) => {
    const ruler = root.querySelector<HTMLElement>('[data-testid="correction-ruler"]')!;
    const canvas = root.querySelector<HTMLElement>(".lv-cw-canvas")!;
    const barPx = Number.parseFloat(getComputedStyle(canvas).getPropertyValue("--lv-cw-bar"));
    const box = ruler.getBoundingClientRect();
    const firstNumber = [...ruler.querySelectorAll<HTMLElement>(".lv-cw-bar-no")][0];
    // The numbers are drawn only around the view, so the first drawn one gives the bar at the row's left edge.
    const numberBar = Number(firstNumber?.textContent ?? "1");
    const firstLeft = firstNumber?.getBoundingClientRect().left ?? box.left;
    const barAtLeft = Number.isFinite(numberBar) && barPx > 0
      ? numberBar - Math.round((firstLeft - box.left) / barPx)
      : 1;
    return {
      barPx,
      left: box.left,
      width: box.width,
      middle: box.top + box.height / 2,
      barAtLeft,
    };
  });
  const x = (bar: number) => {
    const raw = geo.left + (bar - geo.barAtLeft) * geo.barPx + geo.barPx * 0.5;
    const left = geo.left + 2;
    const right = geo.left + geo.width - 2;
    return Math.min(right, Math.max(left, raw));
  };
  // One bar: start at a quarter of it and end at three quarters, so the 4px move still happens inside it.
  const from = fromBar === toBar ? x(fromBar) - geo.barPx * 0.25 : x(fromBar);
  const to = fromBar === toBar ? x(fromBar) + geo.barPx * 0.25 : x(toBar);
  await page.mouse.move(from, geo.middle);
  await page.mouse.down();
  await page.mouse.move(to, geo.middle, { steps: 6 });
  await page.mouse.up();
  await expect(workspace.getByTestId("correction-range-band")).toBeVisible();
}

/** V410-01-fix-1: fill the form's name once, then the direct save button saves and opens the Vault. */
export async function saveChosenRange(page: Page, title: string): Promise<void> {  const form = page.getByTestId("correction-save-form");
  await form.getByTestId("correction-save-name").fill(title);
  await form.getByTestId("correction-save-direct").click();
  await expect(page.locator("#main-content")).toHaveAttribute("aria-label", "Deck"); // V432-2 U16: the screen word is Deck now (was Vault)
  await expect(page.getByTestId("vault-preview")).toBeVisible();
}

export async function saveFirstCandidate(page: Page): Promise<void> {
  await chooseFirstCandidate(page);
  await saveChosenRange(page, "E2E 保存済み進行");
}

export async function createSavedProgression(
  page: Page,
  title = "E2E 保存済み進行",
  options: { voiceCount?: number; fileName?: string } = {},
): Promise<void> {
  await loadMidiForPreAnalysis(
    page,
    (await import("./midiFixture")).createMidiFixture({
      voiceCount: options.voiceCount ?? 3,
    }),
    options.fileName ?? "e2e-saved-progression.mid",
  );
  await analyzeCurrentMidi(page);
  await chooseFirstCandidate(page);
  await saveChosenRange(page, title);
}

export async function openVault(page: Page): Promise<void> {
  await page.locator('[data-nav="vault"]').click();
  await expect(page.locator("#main-content")).toHaveAttribute("aria-label", "Deck"); // V432-2 U16: the screen word is Deck now (was Vault)
}

export async function assertNoHorizontalOverflow(page: Page): Promise<void> {
  const dimensions = await page.locator("body").evaluate((body) => ({
    clientWidth: body.clientWidth,
    scrollWidth: body.scrollWidth,
  }));
  expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.clientWidth + 1);
}

export async function capturePageErrors(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  return errors;
}

/** The top navigation stays in place while its underline or the work area animates. */
export async function waitForNavigationSettled(page: Page): Promise<void> {
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await expect(page.getByRole("navigation", { name: "メインメニュー" })).toBeVisible();
}

/** Compatibility name used by older route-geometry checks. */
export const waitForSidebarSettled = waitForNavigationSettled;

/** P23-25: the five practices are opened from the home's cards (the 5-button bar is gone). */
/** P23-62: the screen names are Japanese now; the old English names stay here so older specs still find a card. */
const BASS_MODE_BY_NAME: Readonly<Record<string, "degree" | "rhythm" | "bassline" | "root-motion" | "midi">> = {
  度数: "degree",
  リズム: "rhythm",
  コード進行のベース: "bassline",
  ルートの動き: "root-motion",
  "MIDI のベースライン": "midi",
  "Degree Echo": "degree",
  "Rhythm Echo": "rhythm",
  "Bassline Echo": "bassline",
  "Root Motion Echo": "root-motion",
};

export async function openBassPractice(page: Page, name: string): Promise<void> {
  const mode = BASS_MODE_BY_NAME[name];
  if (!mode) throw new Error(`unknown Bass Practice: ${name}`);
  const card = page.locator(`[data-testid='bass-home-card'][data-mode='${mode}']`);
  if (!(await card.isVisible().catch(() => false))) {
    const back = page.getByRole("button", { name: "‹ Bass Practice" });
    if (await back.count()) await back.first().click().catch(() => undefined);
  }
  await card.first().click();
}


/** P24-07 item 1: the 拍子/キー picker is a button plus a small listbox (no native select any more). */
export async function chooseTextSetting(root: Page | Locator, testId: string, value: string): Promise<void> {
  await root.getByTestId(testId).click();
  const list = root.getByTestId(`${testId}-list`);
  await expect(list).toBeVisible();
  await root.locator(`[data-testid="${testId}-list"] [data-value="${value}"]`).first().click();
}

/** P26 C9d: every button in a dialog, with its words and whether it shows a border or a fill. */
export async function dialogButtons(dialog: Locator): Promise<{ text: string; border: string; background: string; weight: string; visible: boolean }[]> {
  return dialog.locator("button").evaluateAll((buttons) => buttons.map((button) => {
    const style = getComputedStyle(button);
    const clear = (colour: string) => colour === "transparent" || /^rgba\(.*,\s*0\)$/.test(colour);
    const hasBorder = parseFloat(style.borderTopWidth) > 0 && style.borderTopStyle !== "none" && !clear(style.borderTopColor);
    return { text: button.textContent ?? "", border: style.borderTopColor, background: style.backgroundColor, weight: style.fontWeight, visible: hasBorder || style.boxShadow.includes("inset") || !clear(style.backgroundColor) };
  }));
}

/**
 * P26 C12y: a text saved from 取り込む gives no notice, so a test opens it the way a person does: the Vault's row,
 * then the preview's 「Voicing Loop で弾く」.
 */
export async function openSavedProgressionInVoicingLoop(page: Page, name: string): Promise<Locator> {
  await page.locator('[data-nav="vault"]').click();
  const row = page.locator(".lv-vault-row", { hasText: name }).first();
  // A second click on the selected progression opens its editor.
  if (await row.getAttribute("data-selected") !== "true") await row.locator(".lv-vault-progression").click();
  await expect(row).toHaveAttribute("data-selected", "true");
  await page.getByTestId("vault-preview").getByRole("button", { name: /^Voicing Loop(?: 繰り返し弾く)?$/ }).click();
  const workspace = page.getByTestId("voicing-loop-workspace");
  await expect(workspace).toBeVisible();
  return workspace;
}