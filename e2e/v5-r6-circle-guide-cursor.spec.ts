import { expect, test, type Page } from "@playwright/test";
import { openDojo, type MidiControl } from "./helpers/p12";

const scale = [60, 62, 64, 65, 67, 69, 71, 72];
const emit = (page: Page, note: number, on: boolean) => page.evaluate(({ note, on }) =>
  (window as typeof window & { __p12Midi: MidiControl }).__p12Midi.emit([note], on, 0), { note, on });
async function circle(page: Page, mode = "midi") {
  await openDojo(page, mode);
  await page.getByTestId("harmony-lab-map-cof").click();
  const stage = page.getByTestId("harmony-lab-cof");
  await expect(stage.getByRole("heading", { name: "C メジャー", exact: true })).toBeVisible();
  return stage;
}

for (const { skin, width, height } of [
  { skin: "moss", width: 1440, height: 900 },
  { skin: "moss", width: 768, height: 640 },
  { skin: "paper", width: 768, height: 640 },
]) {
  test(`R6 Circle connected scale follows the next key without hiding hand guides: ${skin} ${width}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript(value => localStorage.setItem("loop-vault:app-skin:v1", value), skin);
    const stage = await circle(page);
    const keyboard = stage.getByTestId("harmony-lab-cof-keyboard");
    const allKeys = keyboard.locator("svg [data-midi-note]");
    const passed = keyboard.locator("svg [data-completed-guide]");
    const outline = keyboard.locator("svg [data-next-guide]");
    const nextNote = stage.getByTestId("cof-hands").locator("span").filter({ hasText: "次の音" });
    const inputs = stage.getByTestId("harmony-lab-cof-inputs");
    const key = (note: number) => keyboard.locator(`svg [data-midi-note="${note}"]`);
    const guides = (hand: string) => keyboard.locator(`svg [data-studio-guide="${hand}"]`);
    const candidate = (index: number) => stage.getByTestId(`cof-note-${index}`);
    await expect(stage).toHaveAttribute("data-step", "1");
    await expect(allKeys).toHaveCount(49);
    await expect(keyboard.locator("svg")).toBeInViewport({ ratio: 1 });
    const bed = await keyboard.locator("svg").boundingBox();
    await expect(guides("right")).toHaveCount(8);
    await expect(guides("right").locator("[data-finger-label]")).toHaveCount(8);
    await expect(nextNote).toHaveText(/^次の音\s*C4$/);
    await expect(candidate(0)).toHaveAttribute("data-state", "current");
    await expect(outline).toHaveCount(1);
    await expect(key(60).locator("[data-next-guide]")).toBeAttached();
    await expect(outline).toHaveAttribute("fill", "none");
    await expect(outline).toHaveAttribute("stroke-width", "2.5");
    await page.screenshot({ path: info.outputPath("before-C.png"), animations: "disabled" });

    await emit(page, 60, true);
    await expect(inputs).toHaveText("入力 1 / 19");
    await expect(candidate(0)).toHaveAttribute("data-state", "done");
    await expect(candidate(1)).toHaveAttribute("data-state", "current");
    await expect(nextNote).toHaveText(/^次の音\s*D4$/);
    await expect(key(60)).toHaveAttribute("data-visual-state", "guide-and-held");
    await expect(key(60).locator("rect").first()).toHaveAttribute("fill", "#8fb7ff");
    await expect(key(60).locator("[data-next-guide]")).toHaveCount(0);
    await expect(key(62).locator("[data-next-guide]")).toBeAttached();
    await emit(page, 60, false);
    await expect(key(60).locator("[data-completed-guide]")).toBeVisible();
    await expect(key(62).locator("[data-completed-guide]")).toHaveCount(0);
    await expect(guides("right")).toHaveCount(8);
    await expect(guides("right").locator("[data-finger-label]")).toHaveCount(8);
    await expect(keyboard.locator("svg").boundingBox()).resolves.toEqual(bed);
    await page.screenshot({ path: info.outputPath("after-C.png"), animations: "disabled" });

    await emit(page, 61, true);
    await expect(stage.getByTestId("harmony-lab-cof-feedback")).toHaveAttribute("data-status", "wrong");
    await expect(inputs).toHaveText("入力 1 / 19");
    await expect(candidate(1)).toHaveAttribute("data-state", "current");
    await expect(key(62).locator("[data-next-guide]")).toBeAttached();
    await emit(page, 61, false);
    await expect(passed).toHaveCount(1);
    const left = stage.getByTestId("cof-fingering-hand-left");
    await left.click();
    await expect(left).toHaveAttribute("aria-checked", "true");
    await expect(guides("left")).toHaveCount(8);
    await expect(guides("left").locator("[data-finger-label]")).toHaveCount(8);
    await expect(key(62).locator("[data-next-guide]")).toBeAttached();

    for (let i = 1; i < scale.length; i += 1) {
      await emit(page, scale[i]!, true);
      await expect(inputs).toHaveText(`入力 ${i + 1} / 19`);
      await expect(outline).toHaveCount(i < scale.length - 1 ? 1 : 0);
      if (i < scale.length - 1) await expect(key(scale[i + 1]!).locator("[data-next-guide]")).toBeAttached();
      await emit(page, scale[i]!, false);
      await expect(passed).toHaveCount(i < scale.length - 1 ? i + 1 : 0);
    }
    await expect(stage).toHaveAttribute("data-step", "2");
    await expect(outline).toHaveCount(0);
  });
}

test("R6 Circle no MIDI leaves all scale guides and no next-note outline", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 640 });
  const stage = await circle(page, "no-midi");
  const keyboard = stage.getByTestId("harmony-lab-cof-keyboard");
  await expect(stage.getByTestId("harmony-lab-cof-feedback")).toHaveAttribute("data-status", "waiting");
  await expect(keyboard.locator('svg [data-studio-guide="right"]')).toHaveCount(8);
  await expect(keyboard.locator("svg [data-next-guide]")).toHaveCount(0);
});

test("scale checks follow black keys and reset on a new key", async ({page}) => {
  await page.setViewportSize({width:1440,height:900});
  const stage = await circle(page);
  await stage.getByTestId("cof-wheel-key-11").click();
  await stage.getByTestId("cof-fingering-hand-left").click();
  for (const note of [59,61,63]) {
    await emit(page, note, true);
    await emit(page, note, false);
  }
  const keyboard = stage.getByTestId("harmony-lab-cof-keyboard");
  await expect(keyboard.locator('[data-key-kind="black"] [data-completed-guide]')).toHaveCount(2);
  await expect(keyboard.locator('[data-midi-note="64"] [data-next-guide]')).toBeVisible();
  await stage.getByTestId("cof-wheel-key-0").click();
  await expect(keyboard.locator("[data-completed-guide]")).toHaveCount(0);
});
