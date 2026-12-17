import { expect, test } from "@playwright/test";
import { dropMidi, openApp, openCapture } from "./helpers/app";
import { createMidiFixture } from "./helpers/midiFixture";

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => localStorage.setItem("loop-vault:app-skin:v1", "moss"));
});

test("Moss saved editor keeps the roll beside the selected chord and both saves without scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 640 });
  await openApp(page, "?p104=vault");
  await page.locator('[data-nav="vault"]').click();
  await page.getByTestId("vault-preview").getByRole("button", { name: "開いて編集" }).click();
  const workspace = page.getByTestId("correction-workspace");
  const inspector = workspace.getByTestId("correction-inspector-name");
  const cards = workspace.getByTestId("correction-card");
  const roll = workspace.getByTestId("correction-piano-roll");
  const viewport = workspace.getByTestId("correction-timeline-scroll");
  const saves = workspace.getByTestId("correction-save-form");
  for (const index of [0, 1]) {
    if (index > 0) await cards.nth(index).click();
    await expect(inspector).toHaveText(index === 0 ? "C" : "Am7");
    for (const item of [inspector, workspace.getByTestId("correction-notes-section"),
      saves.getByRole("button", { name: "別の版として保存" }), saves.getByRole("button", { name: "上書き保存" })]) {
      await expect(item).toBeInViewport({ ratio: 1 });
    }
    // The timeline scrolls horizontally by design. Check its visible height and both vertical edges.
    const chart = (await viewport.boundingBox())!;
    const notes = (await roll.boundingBox())!;
    const side = (await inspector.boundingBox())!;
    expect(side.x).toBeGreaterThanOrEqual(chart.x + chart.width - 1);
    expect(notes.height).toBeGreaterThan(80);
    expect(notes.y + notes.height).toBeLessThanOrEqual(chart.y + chart.height + 1);
    expect(notes.y + notes.height).toBeLessThanOrEqual(640);
    expect(await page.locator("#main-content").evaluate(el => [el.scrollTop, el.scrollHeight - el.clientHeight])).toEqual([0, 0]);
  }
  await expect(workspace.getByTestId("correction-play-song")).toHaveCSS("width", "89px");
  await expect(workspace.getByTestId("correction-play-song")).toHaveCSS("height", "34px");
});

for (const viewport of [{ width: 1440, height: 900 }, { width: 768, height: 640 }]) {
  test(`Moss sleeve, drop and three-track preview use the adopted surfaces at ${viewport.width}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await openApp(page, "?p104=vault");
    await openCapture(page);
    await expect(page.locator(".lv-capture-sleeve-moss")).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId("capture-entry-zone")).toHaveCSS("background-color", "rgb(34, 41, 38)");
    await expect(page.getByTestId("capture-choose-midi")).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId("capture-entry-text")).toBeInViewport({ ratio: 1 });
    await dropMidi(page, createMidiFixture({ bars: 8, voiceCount: 3 }), "synthetic.mid");
    const canvas = page.getByTestId("pre-analysis-piano-roll");
    await expect(canvas).toBeVisible();
    await expect.poll(() => canvas.evaluate((node: HTMLCanvasElement) => {
      const { data } = node.getContext("2d")!.getImageData(0, 0, node.width, node.height);
      const counts = { green: 0, legacy: 0 };
      for (let i = 0; i < data.length; i += 4) {
        const rgb = (data[i]! << 16) | (data[i + 1]! << 8) | data[i + 2]!;
        if (rgb === 0x222926 || rgb === 0x1c2320) counts.green++;
        if (rgb === 0x101b29 || rgb === 0x0d1521) counts.legacy++;
      }
      return counts.green > node.width * node.height / 2 && counts.legacy === 0;
    })).toBe(true);
  });
}
