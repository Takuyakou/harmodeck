import { writeFileSync } from "node:fs";
import { expect, test, type Locator } from "@playwright/test";
import { buildScenarioMidi, p10Scenario } from "../src/testing/p10SyntheticSongs";
import { analyzeCurrentMidi, dropMidi, openApp, openCapture } from "./helpers/app";

const viewports = [
  { skin: "moss", width: 768, height: 640, transport: [89, 34] },
  { skin: "moss", width: 1440, height: 900, transport: [126, 35] },
  { skin: "paper", width: 768, height: 640, transport: [70, 30] },
] as const;

async function centerHits(locator: Locator): Promise<boolean> {
  return locator.evaluate(node => {
    const rect = node.getBoundingClientRect();
    return node.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
  });
}

for (const { skin, width, height, transport } of viewports) {
  test(`${skin} ${width}: unsaved MIDI review keeps the warning, roll and actual save in view`, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.addInitScript(skin => localStorage.setItem("loop-vault:app-skin:v1", skin), skin);
    await openApp(page, "?p104=vault");
    await openCapture(page);
    await dropMidi(page, buildScenarioMidi(p10Scenario("melody-in-piano-8")), "synthetic-warning.mid");
    await analyzeCurrentMidi(page);
    const capture = page.locator('[data-capture-stage="result"]');
    const ws = capture.getByTestId("correction-workspace");
    const keys = ws.locator(".lv-cw-keys");
    const timeline = ws.getByTestId("correction-timeline-scroll");
    const name = ws.getByTestId("correction-inspector-name");
    const warning = ws.getByTestId("correction-review-count");
    const save = ws.getByTestId("correction-save-direct");
    const main = page.locator("#main-content");
    const assertFirstViewport = async () => {
      await expect(name).toBeInViewport({ ratio: 0.99 });
      await expect(save).toBeInViewport({ ratio: 0.99 });
      await expect(keys).toBeInViewport({ ratio: 0.99 });
      const roll = (await timeline.boundingBox())!;
      const side = (await name.boundingBox())!;
      expect(roll.x + roll.width).toBeLessThanOrEqual(side.x + 1);
      expect((await keys.boundingBox())!.height).toBeGreaterThan(80);
      expect(await main.evaluate(el => [el.scrollTop, el.scrollHeight - el.clientHeight])).toEqual([0, 0]);
      expect(await centerHits(save)).toBe(true);
    };

    await expect(warning).toContainText("3");
    await expect(ws.getByTestId("correction-card").first()).toBeAttached();
    await warning.click();
    await expect(name).toHaveText("G13");
    await page.screenshot({ path: info.outputPath("capture-review-initial.png"), animations: "disabled" });
    writeFileSync(info.outputPath("geometry.json"), JSON.stringify({
      skin, width, height, name: await name.textContent(), selected: await name.boundingBox(), keys: await keys.boundingBox(),
      save: await save.boundingBox(), timeline: await timeline.boundingBox(),
      pageOverflow: await main.evaluate(el => el.scrollHeight - el.clientHeight),
    }, null, 2));
    await assertFirstViewport();
    await ws.getByRole("button", { name: "次の要確認", exact: true }).click();
    await expect(name).toHaveText("F13");
    await assertFirstViewport();

    const play = ws.getByTestId("correction-play-song");
    const initial = (await play.boundingBox())!;
    expect([initial.width, initial.height]).toEqual([...transport]);
    await play.click();
    await expect(play).toHaveAttribute("aria-pressed", "true");
    expect(await play.boundingBox()).toEqual(initial);
    await play.click();
    await expect(play).toHaveAttribute("aria-pressed", "false");

    await ws.getByTestId("correction-mode-edit").click();
    const card = ws.locator('[data-testid="correction-card"][aria-pressed="true"]');
    const id = await card.getAttribute("data-card-id");
    const note = ws.locator(`.lv-cw-note[data-card="${id}"]:is([data-kind="harmony"],[data-kind="warn"])`).first();
    await note.click({ modifiers: ["Control"] });
    await expect(note).toHaveAttribute("data-selected", "true");
    await expect(ws.getByTestId("correction-selection-bar")).toContainText("1音を選択中");
    await page.keyboard.press("Escape");
    await expect(note).not.toHaveAttribute("data-selected", "true");
    await expect(save).toBeEnabled();
    await expect(save).toBeInViewport({ ratio: 0.99 });
    expect(await centerHits(save)).toBe(true);
  });
}
