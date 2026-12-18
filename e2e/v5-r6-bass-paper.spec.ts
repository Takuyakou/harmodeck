import { expect, test, type Locator } from "@playwright/test";
import { openApp, openBassPractice } from "./helpers/app";
import { openSyntheticBass, syntheticBassMidi } from "./helpers/bass-ui";

test.use({ viewport: { width: 768, height: 640 }, colorScheme: "light" });
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("loop-vault:app-skin:v1", "paper"));
});
// The underline now moves with the shared selection pill rather than the label.
async function expectPaperSelection(selected: Locator) {
  await expect(selected).toBeChecked();
  const pill = selected.locator("..").locator(".lv-segment-pill");
  await expect(pill).toBeVisible();
  await expect(pill).toHaveCSS("box-shadow", /inset/);
  await expect.poll(async () => {
    const radio = await selected.boundingBox(), mark = await pill.boundingBox();
    if (!radio || !mark) return Infinity;
    return Math.max(Math.abs(radio.x - mark.x), Math.abs(radio.width - mark.width));
  }).toBeLessThanOrEqual(1);
}

async function onPaper(locator: Locator) {
  await expect(locator).toBeVisible();
  const rect = await locator.boundingBox();
  expect(rect).not.toBeNull();
  expect(rect!.x).toBeGreaterThanOrEqual(0);
  expect(rect!.x + rect!.width).toBeLessThanOrEqual(768.5);
  expect(rect!.y + rect!.height).toBeLessThanOrEqual(640.5);
}

test("R6 Bass Paper: all five practices, instrument, weekly history and generated conditions fit", async ({ page }) => {
  await openApp(page);
  await page.locator('[data-nav="bass-practice"]').click();
  await expect(page.locator('html')).toHaveAttribute("data-app-skin", "paper");
  await expect(page.getByTestId("bass-home-card")).toHaveCount(5);
  await onPaper(page.getByTestId("bass-home-card").last());
  await onPaper(page.locator("#bass-home-instrument-title"));
  await onPaper(page.getByTestId("bass-home-week-sum"));
  await expect(page.locator(".lv-bh-fretboard-box")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await openBassPractice(page, "コード進行のベース");
  const trigger = page.getByTestId("bassline-conditions");
  await trigger.click();
  await page.getByTestId("bassline-progression-select").selectOption("generated");
  await onPaper(page.getByLabel("ベースラインのレベル"));
  await onPaper(page.getByTestId("bassline-sound-fold"));
  await page.getByTestId("bassline-sound-fold").focus();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
});

test("R6 MIDI Paper: the record action appears without scrolling", async ({ page }) => {
  await openSyntheticBass(page);
  await onPaper(page.getByTestId("midi-record"));
});

test("R6 Custom Drill Paper: backing cards, full keyboard, and create preview are in view", async ({ page }) => {
  await openApp(page);
  await page.locator('[data-nav="custom-drill"]').click();
  await page.getByTestId("cd-card-sample-anticipation").click();
  const chordCard = page.locator(".cd-now .cd-chart-card").first();
  await onPaper(chordCard.locator(".dojo-original-notes"));
  await onPaper(page.locator(".cd-keyboard"));
  const title = await chordCard.locator(".dojo-endless-chord").boundingBox();
  const names = await chordCard.locator(".dojo-original-notes").boundingBox();
  expect(names!.y).toBeGreaterThanOrEqual(title!.y + title!.height - 0.5);
  await page.locator('[data-nav="custom-drill"]').click();
  await page.getByTestId("cd-new").click();
  await onPaper(page.getByRole("heading", { name: "まだ何も貼っていません" }));
  await onPaper(page.getByTestId("cd-paste"));
});

test("R6 Bass Paper: the titled input sheet shows both sections and closes to its original chip", async ({ page }) => {
  await openApp(page);
  await page.locator('[data-nav="bass-practice"]').click();
  await openBassPractice(page, "度数");
  const trigger = page.getByTestId("bass-input-chip");
  await trigger.click();
  const panel = page.getByRole("dialog", { name: "録音の入力" });
  await onPaper(panel);
  await expect(panel.getByRole("heading", { name: "録音の入力", exact: true })).toBeVisible();
  await expect(panel.getByTestId("retained-empty")).toBeVisible();
  await panel.getByRole("button", { name: "録音の入力を閉じる" }).click();
  await expect(panel).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test("R6 Bass Paper: MIDI assignment, octave explanation and save are visible in order", async ({ page }) => {
  await openSyntheticBass(page, true, 0);
  await page.getByRole("button", { name: "＋ MIDI を読み込む", exact: true }).click();
  const panel = page.getByRole("dialog", { name: "MIDI を読み込む" });
  await panel.getByLabel("MIDIファイル", { exact: true }).setInputFiles({
    name: "test-low.mid", mimeType: "audio/midi", buffer: syntheticBassMidi(26),
  });
  await expect(panel.getByRole("columnheader")).toHaveText(["ベース", "伴奏", "トラック", "音の数・音域", "見立て", "試聴"]);
  await onPaper(panel.getByTestId("bass-import-practice-range"));
  await onPaper(panel.getByRole("textbox", { name: "曲名" }));
  const save = panel.getByRole("button", { name: "保存して練習する" });
  await onPaper(save);
  const octave = panel.getByRole("checkbox", { name: "1オクターブ上げて練習する" });
  await octave.uncheck();
  await expect(save).toBeDisabled();
  await panel.getByRole("button", { name: "読み込みを閉じる" }).click();
  await expect(panel).toHaveCount(0);
});

for (const { width, height } of [{ width: 1440, height: 900 }, { width: 768, height: 640 }]) {
  test(`R6 Paper look Bass: true fret geometry and instrument settings at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openApp(page);
    await page.locator('[data-nav="bass-practice"]').click();
    const panel = page.locator('.lv-bh-side[aria-labelledby="bass-home-instrument-title"]');
    const board = panel.getByRole("img", { name: /^指板：/ });
    await expect(board.locator("[data-fret-label]")).toHaveText(["0", "3", "5", "7", "9", "12"]);
    await expect(board.locator("[data-open-note]")).toHaveCount(4);
    await expect(board.locator("[data-preview-pitch]")).toHaveCount(3);
    const selected = panel.getByRole("radio", { checked: true, name: "4 弦" });
    await expectPaperSelection(selected);
    const geometry = async () => {
      const b = await board.boundingBox(), p = await panel.boundingBox();
      const week = await page.getByTestId("bass-home-week-sum").boundingBox();
      const choices = await panel.getByRole("radiogroup").first().boundingBox();
      expect(b!.width).toBeGreaterThan(230);
      expect(b!.height).toBeGreaterThan(93);
      expect(b!.y + b!.height).toBeLessThanOrEqual(choices!.y + 1);
      expect(p!.y + p!.height).toBeLessThanOrEqual(week!.y);
      expect(week!.y + week!.height).toBeLessThanOrEqual(height + 1);
      const overlays = await board.evaluate((svg) => {
        const get = (q: string) => Array.from(svg.querySelectorAll(q), e => e.getBoundingClientRect());
        const circles = get(".lv-bh-preview-note circle");
        const labels = get("[data-fret-label], [data-open-note]");
        const overlap = (a: DOMRect, b: DOMRect) => a.left < b.right - .25 && b.left < a.right - .25 && a.top < b.bottom - .25 && b.top < a.bottom - .25;
        const all = [...circles, ...labels];
        return all.some((a, i) => all.slice(i + 1).some(b => overlap(a, b)));
      });
      expect(overlays).toBe(false);
      return b!;
    };
    const before = await geometry();
    await panel.getByRole("radio", { name: "5 弦" }).click();
    await expect(board.locator("[data-open-note]")).toHaveCount(5);
    await expect(board.locator('[data-open-note="23"]')).toHaveText("B0");
    await panel.getByRole("radio", { name: "左利き" }).click();
    await panel.getByRole("radio", { name: "5〜17" }).click();
    await expect(board).toHaveAttribute("data-handedness", "left");
    await expect(board.locator("[data-fret-label]")).toHaveText(["5","7","9","12","15","17"]);
    const low = await board.locator('[data-fret-label="5"]').boundingBox();
    const high = await board.locator('[data-fret-label="17"]').boundingBox();
    expect(low!.x).toBeGreaterThan(high!.x);
    const after = await geometry();
    expect(after.y).toBeCloseTo(before.y);
    expect(after.height).toBeCloseTo(before.height);
  });

  test(`R6 Paper look Drill: both real keybeds remain complete and live at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openApp(page, "?p12&cdprobe");
    await page.locator('[data-nav="custom-drill"]').click();
    type Midi = { connect(): Promise<void>; emit(notes: number[], down?: boolean): void };
    await page.evaluate(async () => (window as unknown as { __p12Midi: Midi }).__p12Midi.connect());
    for (const id of ["anticipation","thirds"]) {
      if (id === "thirds") await page.getByTestId("cd-stage").locator(".cd-back").click();
      await page.getByTestId(`cd-card-sample-${id}`).click();
      await page.getByTestId("cd-stage-1").click();
      const bed = page.locator(".cd-keyboard");
      const svg = bed.locator("svg");
      const region = bed.getByRole("region");
      await expect(region).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      await expect(bed.locator("[data-midi-note]")).toHaveCount(49);
      await expect(bed.locator("[data-c-label]")).toHaveText(["C2", "C3", "C4", "C5", "C6"]);
      const white = bed.locator('[data-midi-note="60"] > rect').first();
      const black = bed.locator('[data-midi-note="61"] > rect').first();
      await expect(white).toHaveCSS("fill", "rgb(232, 231, 227)");
      await expect(black).toHaveCSS("fill", "rgb(38, 37, 34)");
      const box = (await svg.boundingBox())!;
      const clip = (await region.boundingBox())!;
      const lane = (await page.locator('.cd-transport').boundingBox())!;
      const lo = (await bed.locator('[data-midi-note="36"] > rect').first().boundingBox())!;
      const hi = (await bed.locator('[data-midi-note="84"] > rect').first().boundingBox())!;
      expect(clip.x).toBeLessThanOrEqual(lo.x + 1);
      expect(clip.x + clip.width).toBeGreaterThanOrEqual(hi.x + hi.width - 1);
      expect(box.y).toBeGreaterThanOrEqual(lane.y + lane.height - 1);
      expect(box.y + box.height).toBeLessThanOrEqual(height + 1);
      await page.evaluate(() => (window as unknown as { __p12Midi: Midi }).__p12Midi.emit([60], true));
      await expect(bed.locator('[data-midi-note="60"]')).toHaveAttribute("data-visual-state", "held-correct");
      await expect(white).toHaveCSS("fill", "rgb(143, 183, 255)");
      await page.evaluate(() => (window as unknown as { __p12Midi: Midi }).__p12Midi.emit([60], false));
      await expect(white).toHaveCSS("fill", "rgb(232, 231, 227)");
    }
  });
}

test("R6 Bass residual: MIDI list's decorative marker follows the song and compact footer fits", async ({ page }) => {
  await openSyntheticBass(page, true, 3);
  const main = page.locator("#main-content");
  const jacket = page.locator(".bs-head .bass-art img");
  await expect(jacket).toBeHidden(); // The compact header leaves room for the controls.
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(jacket).toBeVisible();
  const chosen = await jacket.getAttribute("src");
  expect(chosen).not.toBeNull();
  await page.setViewportSize({ width: 768, height: 640 });
  await expect.poll(() => main.evaluate((el) => el.scrollHeight - el.clientHeight)).toBe(0);
  await page.getByRole("button", { name: "‹ 曲一覧", exact: true }).click();
  const filters = page.getByRole("radiogroup", { name: "一覧の表示" });
  await expectPaperSelection(filters.getByRole("radio", { name: /すべて/ }));
  await filters.getByRole("radio", { name: /お気に入り/ }).click();
  await expectPaperSelection(filters.getByRole("radio", { name: /お気に入り/ }));
  await expect(page.getByTestId("midi-bass-song")).toHaveCount(0);
  await filters.getByRole("radio", { name: /すべて/ }).click();
  const markers = page.getByTestId("midi-bass-song").locator(".bass-art img");
  await expect(markers).toHaveCount(3);
  expect(new Set(await markers.evaluateAll((els) => els.map((el) => el.getAttribute("src")))).size).toBe(3);
  const first = page.getByTestId("midi-bass-song").filter({ has: page.getByRole("button", { name: "合成ベース A", exact: true }) });
  await expect(first.locator(".bass-art img")).toHaveAttribute("src", chosen!);
  await first.getByRole("button", { name: "合成ベース A", exact: true }).click();
  await expect(jacket).toHaveAttribute("src", chosen!);
});

test("R6 Bass residual: Paper Drill backing alone shows filled guide keys and create fits", async ({ page }) => {
  await openApp(page, "?p12&cdprobe");
  await page.locator('[data-nav="custom-drill"]').click();
  await page.getByTestId("cd-card-sample-anticipation").click();
  const stage = page.getByTestId("cd-stage");
  await expect(stage).toHaveAttribute("data-comping", "true");
  const keybed = stage.locator(".cd-keyboard");
  for (const [hand, color] of [["left", "#f59e0b"], ["right", "#22d3ee"]]) {
    const key = keybed.locator(`[data-guide-hand="${hand}"][data-visual-state="guide"]`).first();
    await expect(key).toBeVisible();
    expect(await key.evaluate((el) => getComputedStyle(el).getPropertyValue("--cd-key-guide").trim())).toBe(color);
    await expect(key.locator("rect").first()).toHaveCSS("fill", /color\(srgb/);
    await expect(key.locator("[data-answer-marker]")).toBeHidden();
  }
  await stage.locator(".cd-back").click();
  await page.getByTestId("cd-card-sample-thirds").click();
  await expect(stage).not.toHaveAttribute("data-comping", "true");
  await stage.locator(".cd-back").click();
  await page.getByTestId("cd-new").click();
  await onPaper(page.getByTestId("cd-paste"));
  await expect.poll(() => page.locator("#main-content").evaluate((el) => el.scrollHeight - el.clientHeight)).toBe(0);
});
