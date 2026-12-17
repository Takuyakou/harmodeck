import { expect, test, type Page } from "@playwright/test";
import { openDojo, selectDojoCategory } from "./helpers/p12";
import { assertNoHorizontalOverflow, loadMidiForPreAnalysis, openApp } from "./helpers/app";
import { createMidiFixture } from "./helpers/midiFixture";

async function dojoList(page: Page) {
  await page.setViewportSize({ width: 768, height: 640 });
  await openDojo(page, "midi");
  await page.getByRole("button", { name: "定番の進行", exact: true }).click();
}

for (const name of ["original", "endless"] as const) {
  test(`v5 ${name}: auditions at the shared tempo without advancing or recording the practice`, async ({ page }) => {
    await dojoList(page);
    await selectDojoCategory(page, name === "original" ? "original" : "jpop");
    if (name === "original") {
      await page.locator(".dojo-original-card[data-original=op-traditional-passing]").getByRole("button", { name: / を練習する$/ }).click();
    } else {
      await page.getByTestId("dojo-random-toggle").click();
      await page.locator(".dojo-builtin-card").filter({ has: page.getByRole("heading", { name: "王道進行", exact: true }) })
        .getByRole("button", { name: / を練習する$/ }).click();
    }
    const stage = page.getByTestId(`dojo-${name}`);
    await expect(stage).toBeVisible();
    await assertNoHorizontalOverflow(page);
    const current = () => stage.locator(".dojo-endless-cards button").evaluateAll(items =>
      items.findIndex(item => item.getAttribute("data-state") === "current"));
    const initial = await current();
    expect(initial).toBeGreaterThanOrEqual(0);
    const recordingKeys = ["loop-vault:original-practice-v1:data", "loop-vault:chord-dojo-txt-jazz-v1:data"];
    const records = () => page.evaluate(keys => keys.map(k => localStorage.getItem(k)), recordingKeys);
    const before = await records();
    const field = page.getByTestId(`${name}-bpm-value`);
    const header = page.getByTestId("global-bpm-value");
    await field.dblclick();
    const input = page.getByTestId(`${name}-bpm-input`);
    await input.fill("160");
    await input.press("Enter");
    await expect(header).toHaveAttribute("aria-valuenow", "160");
    const guide = page.getByTestId(`${name}-listen-all`);
    await guide.click();
    await expect(guide).toHaveText("止める");
    const firstSounding = stage.locator(".dojo-endless-cards [data-playing='true']");
    await expect(firstSounding).toHaveCount(1);
    const indexOfActive = () => stage.locator(".dojo-endless-cards button").evaluateAll(items =>
      items.findIndex(item => item.getAttribute("data-playing") === "true"));
    const playing = await indexOfActive();
    await header.press("ArrowDown");
    await expect(field).toHaveAttribute("aria-valuenow", "159");
    await expect(guide).toHaveText("止める");
    await expect.poll(indexOfActive).toBeGreaterThan(playing);
    expect(await current()).toBe(initial);
    expect(await records()).toEqual(before);
    if (name === "endless") await expect(stage).toContainText("このキーは秒数を数えません");
    await guide.click();
    await expect(guide).toHaveText("通して聴く");
  });
}

test("v5 pre-analysis: arrow seeking and advanced disclosure keep an accessible focus path", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 640 });
  await openApp(page);
  await loadMidiForPreAnalysis(page, createMidiFixture({ voiceCount: 3 }), "keyboard-check.mid");
  const roll = page.getByTestId("pre-analysis-piano-roll");
  const read = async () => Number(await roll.getAttribute("data-playhead-beat"));
  await roll.focus();
  const before = await read();
  await roll.press("ArrowRight");
  await expect.poll(read).toBe(before + 1);
  await roll.press("ArrowLeft");
  await expect.poll(read).toBe(before);
  const advanced = page.locator('[aria-controls="pre-analysis-advanced"]');
  await advanced.click();
  await expect(advanced).toHaveAttribute("aria-expanded", "true");
  const panel = page.getByTestId("pre-analysis-advanced");
  await expect(panel).toBeVisible();
  await expect(panel).not.toHaveAttribute("inert", "");
  await page.keyboard.press("Escape");
  await expect(advanced).toBeFocused();
  await expect(advanced).toHaveAttribute("aria-expanded", "false");
  await expect(panel).toBeHidden();
  await assertNoHorizontalOverflow(page);
});
