import { expect, test, type Locator, type Page } from "@playwright/test";

/**
 * V434-RUN E: the small Live MIDI window's played chords are the Deck's chord cards in one sideways column above
 * the 88 keys, the newest on the right; the key settles from the played order and colours the cards, and ▶ walks
 * the column from the oldest card.
 */

const preview = (page: Page) => page.getByTestId("live-midi-web-preview");
const mini = (page: Page) => preview(page).locator(".lv-live-mini");
const count = (page: Page) => page.getByTestId("live-midi-mini-count");
const trail = (page: Page) => page.getByTestId("live-midi-mini-trail");
const cards = (page: Page) => page.locator("[data-testid='live-midi-mini-card']");

type MidiControl = { connect(): Promise<void>; emit(notes: number[], on?: boolean, at?: number): void };

const C_MAJ7 = [60, 64, 67, 71];
const A_MIN7 = [57, 60, 64, 67];
const F_MAJ7 = [53, 57, 60, 64];
const G7 = [55, 59, 62, 65];
const D_MIN7 = [50, 53, 57, 60];
const C_MAJ7_AGAIN = [60, 64, 67, 71];
const A_MIN7_AGAIN = [57, 60, 64, 67];

async function openLiveMidi(page: Page): Promise<void> {
  await page.goto("/?p12=midi");
  await page.evaluate(async () => { await (window as unknown as { __p12Midi: MidiControl }).__p12Midi.connect(); });
  await page.locator('[data-nav="live-midi"]').click();
  await expect(preview(page)).toBeVisible();
}

async function playChord(page: Page, notes: number[], expected: number): Promise<void> {
  await page.evaluate((values) => (window as unknown as { __p12Midi: MidiControl }).__p12Midi.emit(values, true, 0), notes);
  await expect(count(page)).toHaveAttribute("aria-label", new RegExp(`^${expected} 個`));
  await page.evaluate((values) => (window as unknown as { __p12Midi: MidiControl }).__p12Midi.emit(values, false), notes);
}

/** The 1-6-4-5 in C three times, then the 2-5-1-6 that settles the key (16 chords in all). */
async function playSixteen(page: Page): Promise<void> {
  const twelve = [C_MAJ7, A_MIN7, F_MAJ7, G7, C_MAJ7, A_MIN7, F_MAJ7, G7, C_MAJ7, A_MIN7, F_MAJ7, G7];
  for (const [index, chord] of twelve.entries()) await playChord(page, chord, index + 1);
  for (const [index, chord] of [D_MIN7, G7, C_MAJ7_AGAIN, A_MIN7_AGAIN].entries()) await playChord(page, chord, 13 + index);
}

async function resizePreview(page: Page, width: number, height: number): Promise<void> {
  await preview(page).evaluate((element, size) => {
    element.style.width = `${size.width}px`;
    element.style.height = `${size.height}px`;
  }, { width, height });
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

const currentIndex = (page: Page) => page.evaluate(() => {
  const all = [...document.querySelectorAll<HTMLElement>("[data-testid='live-midi-mini-card']")];
  return all.findIndex((card) => card.querySelector(".lv-live-mini-card-face")?.hasAttribute("data-current"));
});

const scrollLeft = (page: Page) => trail(page).evaluate((element) => element.scrollLeft);
const scrollMax = (page: Page) => trail(page).evaluate((element) => element.scrollWidth - element.clientWidth);

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
});

test("E1 the cards: one column, newest right, every chord kept, 2-5-1-6 gives キー C and ii V I vi with colours", async ({ page }) => {
  await openLiveMidi(page);
  const sequence = [
    C_MAJ7, A_MIN7, F_MAJ7, G7, C_MAJ7, A_MIN7, F_MAJ7, G7, C_MAJ7, A_MIN7, F_MAJ7, G7,
    D_MIN7, G7, C_MAJ7_AGAIN, A_MIN7_AGAIN,
  ];
  for (const [index, chord] of sequence.entries()) {
    await playChord(page, chord, index + 1);
    if (index === 1) {
      // Two chords are too few for the key: no key word, no function colour.
      await expect(count(page).locator(".lv-live-mini-count-short")).toHaveText("2");
      await expect(cards(page).nth(0).locator(".lv-live-mini-card-face")).not.toHaveAttribute("data-fn", /.+/);
    }
  }
  await expect(count(page).locator(".lv-live-mini-count-short")).toHaveText("16 · C");
  await expect(cards(page)).toHaveCount(16);
  // One column in play order, newest on the right.
  const boxes = await cards(page).evaluateAll((items) => items.map((item) => item.getBoundingClientRect()).map((box) => ({ x: box.x, width: box.width })));
  expect(boxes.every((box) => Math.abs(box.width - 66) < 0.6)).toBe(true);
  expect(boxes.map((box) => box.x)).toEqual([...boxes.map((box) => box.x)].sort((left, right) => left - right));

  const faces = cards(page).locator(".lv-live-mini-card-face");
  for (const [index, degree] of [[12, "Ⅱm7"], [13, "Ⅴ7"], [14, "Ⅰmaj7"], [15, "Ⅵm7"]] as const) {
    await expect(faces.nth(index).locator("small")).toHaveText(degree);
  }
  await expect(faces.nth(12)).toHaveAttribute("data-fn", "SD");
  await expect(faces.nth(13)).toHaveAttribute("data-fn", "D");
  await expect(faces.nth(14)).toHaveAttribute("data-fn", "T");
  await expect(faces.nth(15)).toHaveAttribute("data-fn", "T");
  // The newest card is the current one at rest.
  await expect(faces.nth(15)).toHaveAttribute("data-current", "true");
});

test("E2 the save window shows the same key (C)", async ({ page }) => {
  await openLiveMidi(page);
  await playSixteen(page);
  await preview(page).getByTestId("live-midi-mini-save").click();
  const dialog = page.getByTestId("live-midi-import");
  await expect(dialog).toBeVisible();
  await expect(page.getByTestId("live-midi-import-key")).toHaveText("C");
  await expect(page.getByTestId("live-midi-import-summary")).toContainText("キー");
});

test("E3 ▶ walks from the oldest card while the column follows; the newest loses its teal until the stop", async ({ page }) => {
  await openLiveMidi(page);
  for (const [index, chord] of [C_MAJ7, A_MIN7, F_MAJ7, G7, C_MAJ7, A_MIN7, F_MAJ7, G7, C_MAJ7, A_MIN7, F_MAJ7, G7].entries()) {
    await playChord(page, chord, index + 1);
  }
  // Four bars a second: one card a second at 240 BPM.
  await page.getByTestId("global-bpm-value").dblclick();
  await page.getByTestId("global-bpm-input").fill("240");
  await page.getByTestId("global-bpm-input").press("Enter");
  const max = await scrollMax(page);
  expect(max).toBeGreaterThan(100);
  expect(await scrollLeft(page)).toBeGreaterThan(max - 2);
  await expect(cards(page).nth(11).locator(".lv-live-mini-card-face")).toHaveAttribute("data-current", "true");

  await mini(page).getByRole("button", { name: "弾いたコードを聴く" }).click();
  await expect.poll(() => currentIndex(page), { timeout: 4000 }).toBe(0);
  await expect(cards(page).nth(11).locator(".lv-live-mini-card-face")).not.toHaveAttribute("data-current", "true");
  await expect.poll(() => scrollLeft(page), { timeout: 4000 }).toBeLessThan(max - 40);
  // One card a second: the walk advances (a poll step may pass a card, so ask for at least the second one).
  await expect.poll(() => currentIndex(page), { timeout: 4000 }).toBeGreaterThanOrEqual(2);

  await mini(page).getByRole("button", { name: "止める" }).click();
  await expect(cards(page).nth(11).locator(".lv-live-mini-card-face")).toHaveAttribute("data-current", "true");
  await expect.poll(() => scrollLeft(page), { timeout: 4000 }).toBeGreaterThan(max - 2);
});

test("E4 the wheel shows the older cards; a new chord comes back to the right edge; a card's × drops it", async ({ page }) => {
  await openLiveMidi(page);
  for (const [index, chord] of [C_MAJ7, A_MIN7, F_MAJ7, G7, C_MAJ7, A_MIN7, F_MAJ7, G7, C_MAJ7, A_MIN7, F_MAJ7, G7].entries()) {
    await playChord(page, chord, index + 1);
  }
  const max = await scrollMax(page);
  await trail(page).hover();
  await page.mouse.wheel(0, -400);
  await expect.poll(() => scrollLeft(page)).toBeLessThan(max - 100);

  await playChord(page, D_MIN7, 13);
  await expect.poll(() => scrollLeft(page), { timeout: 4000 }).toBeGreaterThan(max - 2);

  const newest = cards(page).nth(12);
  const remove = newest.locator(".lv-live-mini-card-remove");
  await page.mouse.move(8, 8);
  await expect(remove).toHaveCSS("opacity", "0");
  await newest.hover();
  await expect(remove).toHaveCSS("opacity", "1");
  await remove.click();
  await expect(count(page)).toContainText("12 個");
  await expect(cards(page)).toHaveCount(12);
});

test("E5 the layout at the three window sizes: the keys are last, nothing is cut, the middle width and key height stay", async ({ page }, testInfo) => {
  await openLiveMidi(page);
  for (const [index, chord] of [C_MAJ7, A_MIN7, F_MAJ7, G7, C_MAJ7, A_MIN7, F_MAJ7, G7].entries()) {
    await playChord(page, chord, index + 1);
  }

  const inside = async (locator: Locator) => {
    const box = (await preview(page).boundingBox())!;
    const target = (await locator.first().boundingBox())!;
    return target.y >= box.y - 1 && target.y + target.height <= box.y + box.height + 1
      && target.x >= box.x - 1 && target.x + target.width <= box.x + box.width + 1;
  };
  const keysBox = () => page.getByTestId("live-midi-mini-keys").boundingBox();
  const cardBox = () => trail(page).boundingBox();
  const chordWidth = () => page.locator(".lv-live-mini-chord").evaluate((element) => element.getBoundingClientRect().width);

  // 420×260 (the default): the middle box keeps its width and the key strip its height; the keys are the last row.
  const previewBox = (await preview(page).boundingBox())!;
  expect(await chordWidth()).toBe(previewBox.width - 26);
  expect((await keysBox())!.height).toBe(18);
  const atDefault = { keys: (await keysBox())!, trail: (await cardBox())! };
  expect(atDefault.trail.y + atDefault.trail.height).toBeLessThan(atDefault.keys.y);
  const visibleFace = () => cards(page).last().locator(".lv-live-mini-card-face");
  for (const locator of [page.locator(".lv-live-mini-label"), visibleFace(), page.getByTestId("live-midi-mini-count"), page.getByTestId("live-midi-mini-save")]) {
    expect(await inside(locator)).toBe(true);
  }
  await page.screenshot({ path: testInfo.outputPath("e-live-mini-420x260.png") });

  // 320×200: the cards are 36px and lose the degree row; the function line stays; nothing is cut.
  await resizePreview(page, 320, 200);
  expect((await cardBox())!.height).toBe(36);
  const face = cards(page).first().locator(".lv-live-mini-card-face");
  expect((await face.boundingBox())!.height).toBe(36);
  await expect(face.locator("small")).toBeHidden();
  await expect(face).toHaveAttribute("data-fn", "T");
  const atSmall = { keys: (await keysBox())!, trail: (await cardBox())! };
  expect(atSmall.trail.y + atSmall.trail.height).toBeLessThan(atSmall.keys.y);
  for (const locator of [page.locator(".lv-live-mini-label"), cards(page).last().locator(".lv-live-mini-card-face"), page.getByTestId("live-midi-mini-count"), page.getByTestId("live-midi-mini-save"), page.getByTestId("live-midi-mini-keys")]) {
    expect(await inside(locator)).toBe(true);
  }
  await page.screenshot({ path: testInfo.outputPath("e-live-mini-320x200.png") });

  // The large window keeps the 1280px column in the middle.
  await resizePreview(page, 1280, 600);
  const largeBox = (await preview(page).boundingBox())!;
  expect(await page.locator(".lv-live-mini-foot").evaluate((element) => element.getBoundingClientRect().width)).toBe(largeBox.width - 26);
  expect(await innerWidth(page, ".lv-live-mini-chord")).toBe(largeBox.width - 26);
  for (const locator of [page.locator(".lv-live-mini-label"), cards(page).last().locator(".lv-live-mini-card-face"), page.getByTestId("live-midi-mini-keys")]) {
    expect(await inside(locator)).toBe(true);
  }
  await page.screenshot({ path: testInfo.outputPath("e-live-mini-large.png") });
});

test("E6 the narrow window keeps two cards at 420 and one at 320; the count shortens only below 520", async ({ page }) => {
  await openLiveMidi(page);
  for (const [index, chord] of [C_MAJ7, A_MIN7, F_MAJ7, G7, C_MAJ7, A_MIN7, F_MAJ7, G7].entries()) {
    await playChord(page, chord, index + 1);
  }
  const visibleCards = async () => {
    const previewBox = (await preview(page).boundingBox())!;
    return cards(page).evaluateAll((items, box) => items.filter((item) => {
      const rect = item.getBoundingClientRect();
      return rect.left >= box.x - 1 && rect.right <= box.x + box.width + 1;
    }).length, { x: previewBox.x, width: previewBox.width });
  };

  expect(await visibleCards()).toBeGreaterThanOrEqual(2);
  await expect(count(page).locator(".lv-live-mini-count-short")).toHaveText("8 · C");
  await expect(page.getByTestId("live-midi-mini-delete-last")).toBeHidden();
  await preview(page).screenshot({ path: "D:/dev/lv-handoff/check/v4.4.0/v440-0-live-mini-420x260.png" });

  await resizePreview(page, 320, 200);
  expect(await visibleCards()).toBeGreaterThanOrEqual(1);
  await expect(count(page).locator(".lv-live-mini-count-short")).toHaveText("8 · C");
  await preview(page).screenshot({ path: "D:/dev/lv-handoff/check/v4.4.0/v440-0-live-mini-320x200.png" });

  // 520 and wider keeps the original words and controls.
  await resizePreview(page, 520, 260);
  await expect(count(page).locator(".lv-live-mini-count-long")).toHaveText("8 個 · キー C");
  await expect(page.getByTestId("live-midi-mini-delete-last")).toBeVisible();
  await preview(page).screenshot({ path: "D:/dev/lv-handoff/check/v4.4.0/v440-0-live-mini-520x260.png" });
});

async function innerWidth(page: Page, selector: string): Promise<number> {
  return page.locator(selector).evaluate((element) => element.getBoundingClientRect().width);
}
