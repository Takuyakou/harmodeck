import { expect, test, type Locator, type Page } from "@playwright/test";
import { openDojo, type MidiControl } from "./helpers/p12";

const scale = [65, 67, 69, 70, 72, 74, 76, 77];
const cyan = "rgb(34, 211, 238)";
const orange = "rgb(245, 158, 11)";
const scaleGuides = (keys: Locator) => keys.locator("svg [data-midi-note][data-guide-hand]").evaluateAll(items => items.map(item => {
  const face = item.querySelector("rect")!;
  return {
    midi: Number(item.getAttribute("data-midi-note")),
    hand: item.getAttribute("data-guide-hand"),
    studio: item.getAttribute("data-studio-guide"),
    finger: item.querySelector("[data-finger-label]")?.textContent,
    fill: getComputedStyle(face).fill,
    dot: getComputedStyle(item.querySelector("[data-answer-marker]")!).fill,
    position: ["x", "y", "width", "height"].map(name => face.getAttribute(name)),
  };
}).sort((a, b) => a.midi - b.midi));

const emit = (page: Page, note: number, pressed: boolean) => page.evaluate(({ note, pressed }) =>
  (window as typeof window & { __p12Midi: MidiControl }).__p12Midi.emit([note], pressed), { note, pressed });

for (const [width, height] of [[1440, 900], [768, 640]] as const) {
  test(`Paper Circle: F-major Step 1 paints only the selected hand at ${width}×${height}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript(() => localStorage.setItem("loop-vault:app-skin:v1", "paper"));
    await openDojo(page);
    await page.getByTestId("home-harmony-lab").getByRole("button", { name: "和声ラボ", exact: true }).click();
    await page.getByTestId("harmony-lab-map-cof").click();
    const stage = page.getByTestId("harmony-lab-cof");
    const f = stage.getByTestId("cof-strip-key-5");
    if (await f.isVisible()) await f.click();
    else if (await stage.getByTestId("cof-wheel-key-5").isVisible()) await stage.getByTestId("cof-wheel-key-5").click();
    else {
      await stage.getByTestId("cof-wheel-trigger").click();
      await page.getByTestId("cof-wheel-modal-key-5").click();
    }

    const keys = stage.getByTestId("harmony-lab-cof-keyboard");
    const inputs = stage.getByTestId("harmony-lab-cof-inputs");
    const hands = stage.getByTestId("cof-hands");
    const nextNote = hands.locator("span").filter({ hasText: "次の音" });
    const nextDot = nextNote.locator("i");
    const left = stage.getByTestId("cof-fingering-hand-left");
    await expect(stage.getByRole("heading", { name: "F メジャー", exact: true })).toBeVisible();
    await expect(stage.getByTestId("cof-fingering-hand-right")).toHaveAttribute("aria-pressed", "true");
    await expect(nextNote).toHaveText(/^次の音\s*F4$/);
    await expect(nextDot).toBeVisible();
    await expect(nextDot).toHaveAttribute("data-hand", "right");
    await expect(nextDot).toHaveCSS("background-color", cyan);
    await expect(keys.locator('svg [data-studio-guide="right"]')).toHaveCount(8);
    const rightGuides = await scaleGuides(keys);
    expect(rightGuides.map(g => [g.midi, g.hand, g.studio, g.fill, g.dot])).toEqual(
      scale.map(note => [note, "right", "right", cyan, cyan]),
    );
    expect(rightGuides.map(g => g.finger).join("")).toBe("12341234");

    await left.press("Space");
    await expect(left).toHaveAttribute("aria-pressed", "true");
    await expect(inputs).toHaveText("入力 0 / 19");
    await expect(nextNote).toHaveText(/^次の音\s*F4$/);
    await expect(nextDot).toBeVisible();
    await expect(nextDot).toHaveAttribute("data-hand", "left");
    await expect(nextDot).toHaveCSS("background-color", orange);
    await expect(keys.locator('svg [data-studio-guide="left"]')).toHaveCount(8);
    const leftGuides = await scaleGuides(keys);
    expect(leftGuides.map(g => [g.midi, g.hand, g.studio, g.fill, g.dot])).toEqual(
      scale.map(note => [note, "left", "left", orange, orange]),
    );
    expect(leftGuides.map(g => g.finger).join("")).toBe("54321321");
    expect(leftGuides.map(g => g.position)).toEqual(rightGuides.map(g => g.position));
    await page.screenshot({ path: info.outputPath("circle-f-scale-left-hand.png") });

    for (const [index, note] of scale.entries()) {
      await emit(page, note, true);
      await expect(inputs).toHaveText(`入力 ${index + 1} / 19`);
      await emit(page, note, false);
    }
    await expect(stage).toHaveAttribute("data-step", "2");
    await expect(nextDot).toHaveCount(0);
    await expect(hands.locator('i[data-hand="left"]')).toHaveCSS("background-color", orange);
    await expect(hands.locator('i[data-hand="right"]')).toHaveCSS("background-color", cyan);
    await expect(keys.locator("svg [data-studio-guide]")).toHaveCount(4);
    const chordGuides = await scaleGuides(keys);
    expect(chordGuides.map(g => [g.midi, g.hand, g.fill])).toEqual([
      [53, "left", orange], [65, "right", cyan], [69, "right", cyan], [72, "right", cyan],
    ]);
    await info.attach("actual-circle-guide-paint", {
      body: JSON.stringify({ rightGuides, leftGuides, chordGuides }), contentType: "application/json",
    });
  });
}
