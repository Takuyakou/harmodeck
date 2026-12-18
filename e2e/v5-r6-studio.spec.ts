import { expect, test } from "@playwright/test";
import { openDojo, type MidiControl } from "./helpers/p12";

for (const size of [{ width: 1440, height: 900 }, { width: 768, height: 640 }]) {
  test(`Dojo guide card opens the first guide and the tonic has a larger title at ${size.width}`, async ({ page }) => {
    await page.setViewportSize(size);
    await openDojo(page, "midi");
    await expect(page.getByTestId("home-resume")).toHaveCount(0);
    const guide = page.getByTestId("home-guide-levels");
    await expect(guide).toBeInViewport();
    await guide.click();
    await expect(page.getByTestId("course-map")).toBeVisible();
    await expect(page.getByTestId("course-map-go")).toHaveCSS("background-image", "none");
    await openDojo(page, "midi");
    await page.getByRole("button", { name: "2-5-1 Master", exact: true }).click();
    const titles = page.locator(".master251-chords .p29-chord > b");
    await expect(titles).toHaveCount(3);
    const sizes = await titles.evaluateAll(nodes => nodes.map(node => parseFloat(getComputedStyle(node).fontSize)));
    expect(sizes[2]).toBeGreaterThan(sizes[0]!);
    await expect(titles.last()).toBeInViewport({ ratio: 1 });
  });
}

for (const skin of ["moss", "paper", "rose", "mono"]) {
  test(`Input modes fit beside MIDI status on a narrow ${skin} header`, async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 640 });
    await page.addInitScript(name => localStorage.setItem("loop-vault:app-skin:v1", name), skin);
    await page.goto("/?p12=midi");
    await page.locator('[data-nav="capture"]').click();
    await page.getByTestId("capture-entry-text").click();
    const modes = page.getByTestId("capture-input-mode");
    await expect(modes).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await page.getByTestId("text-progression-input").fill("| Dm7 | G7 | Cmaj7 |");
    const first = page.getByTestId("text-preview-band").first();
    await expect(first).toBeInViewport();
    await first.click();
    await expect(page.getByTestId("text-dock-head")).toBeInViewport();
    await page.keyboard.press("Escape");
    await expect(first).toBeFocused();
    for (const width of [768, 821, 1024, 1280]) {
      await page.setViewportSize({ width, height: 640 });
      const bounds = await modes.boundingBox();
      const actions = await page.locator(".lv-app-header-actions").boundingBox();
      expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(actions!.x);
      await expect(modes.getByRole("button", { name: "テキスト" })).toHaveAttribute("aria-pressed", "true");
    }
  });
}

test("Escape closes the text editor and restores focus to the original chord", async ({ page }) => {
  await page.goto("/?p12=midi");
  await page.locator('[data-nav="capture"]').click();
  await page.getByTestId("capture-entry-text").click();
  const source = "| Bbmaj7 | Gm7 | Cm7 | F7 |";
  const input = page.getByTestId("text-progression-input");
  await input.fill(source);
  const face = page.getByTestId("text-preview-band").first();
  await face.click();
  await expect(page.locator(".lv-text-note-editor")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("text-card-dock-slot")).toHaveAttribute("aria-hidden", "true");
  await expect(face).toHaveAttribute("aria-expanded", "false");
  await expect(face).toBeFocused();
  await expect(input).toHaveValue(source);
});

test("Live MIDI distinguishes the previous chord from a held chord and clears the label with history", async ({ page }) => {
  await page.goto("/?p12=midi");
  await page.evaluate(async () => { await (window as typeof window & { __p12Midi: MidiControl }).__p12Midi.connect(); });
  await page.locator('[data-nav="live-midi"]').click();
  await expect(page.getByTestId("live-midi-web-preview")).toBeVisible();
  const emit = (on: boolean) => page.evaluate(on => {
    (window as typeof window & { __p12Midi: MidiControl }).__p12Midi.emit([57, 60, 64, 67], on, 0);
  }, on);
  const label = page.locator(".lv-live-mini-label");
  await emit(true);
  await expect(page.getByTestId("live-midi-mini-count")).toContainText("1 個");
  await expect(label).toContainText("Am7");
  await expect(label).not.toHaveAttribute("data-previous", "true");
  await emit(false);
  await expect(page.locator(".lv-live-mini-badge")).toHaveText("直前");
  await expect(label).toHaveAttribute("data-previous", "true");
  await expect(label).toContainText("Am7");
  await page.getByRole("button", { name: "Am7 を鳴らす" }).hover();
  await page.getByRole("button", { name: "Am7 を消す" }).click();
  await expect(label).not.toContainText("Am7");
});

test("Narrow Voicing Loop summaries separate complete chords and count the remainder", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 640 });
  await page.goto("/?p104=vault&p528Direct=1&p12=no-midi");
  await page.locator('[data-nav="voicing-loop"]').click();
  const summary = page.locator(".lv-vl-row-chords[data-compact-chord-summary]").first();
  await expect(summary).toBeInViewport();
  await expect(summary.locator(".lv-vl-row-chord:visible")).toHaveCount(4);
  await expect(summary.locator(".lv-vl-row-more-compact")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const overflow = await page.locator(".lv-vl-row-chord:visible").evaluateAll(chords =>
    chords.filter(chord => chord.scrollWidth > chord.clientWidth + 1).map(chord => chord.textContent));
  expect(overflow).toEqual([]);
});
