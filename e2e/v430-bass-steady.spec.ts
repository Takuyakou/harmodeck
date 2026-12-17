import { expect, test, type Locator, type Page } from "@playwright/test";
import { openApp, openBassPractice } from "./helpers/app";
import { setTakePlan, stageMicrophone } from "./helpers/bass-stage";
import { openSyntheticBass } from "./helpers/bass-ui";

/**
 * V430-FIX1b §3-2/§3-3: the Bass practice stage keeps its shape while お手本 plays, and the result head says
 * plainly whether everything matched.
 *
 * §3-2: the outlined play button and the lane keep their top through 押す前 / 鳴っている間 / 鳴り終わった後 (both the
 * automatic stop and 「■ で止める」). While it plays, the stop button keeps the same 42px height with a rose outline.
 * §3-3: 度数 shows the 全部合いました band for a perfect take, よく合っています at 3/4, and no band at 1/4;
 * ルートの動き shows the green 正解 band for a right first answer and the rose ちがいます band for a wrong one.
 *
 * The take goes through the same synthetic microphone as p23-62 (`helpers/bass-stage.ts`).
 */
test.use({ launchOptions: { args: ["--disable-audio-output", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] } });

type Mode = "degree" | "bassline" | "rhythm" | "root-motion";

const PRACTICE: Readonly<Record<Mode, { readonly name: string; readonly view: string }>> = {
  degree: { name: "度数", view: "degree-echo-view" },
  bassline: { name: "コード進行のベース", view: "bassline-echo-view" },
  rhythm: { name: "リズム", view: "rhythm-echo-view" },
  "root-motion": { name: "ルートの動き", view: "root-motion-echo-view" },
};
const MODES: readonly Mode[] = ["degree", "bassline", "rhythm", "root-motion"];

const viewOf = (page: Page, mode: Mode) => page.getByTestId(PRACTICE[mode].view);
const playButton = (page: Page, mode: Mode) => viewOf(page, mode).getByTestId(`${mode}-listen`);
const laneOf = (page: Page, mode: Mode) => viewOf(page, mode).getByTestId("bp-lane");

/** Positions are read to 0.01px; the rule is ±0.5px. */
const round = (value: number): number => Math.round(value * 100) / 100;

async function openMode(page: Page, mode: Mode): Promise<void> {
  await openApp(page);
  await page.locator('[data-nav="bass-practice"]').click();
  await expect(page.getByTestId("bass-practice-home")).toBeVisible();
  await openBassPractice(page, PRACTICE[mode].name);
  await expect(viewOf(page, mode)).toBeVisible();
}

/** Two frames: let any pending layout settle before measuring. */
async function settle(page: Page): Promise<void> {
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

interface Tops { readonly button: number; readonly lane: number; }

async function tops(page: Page, mode: Mode): Promise<Tops> {
  const button = await playButton(page, mode).boundingBox();
  const lane = await laneOf(page, mode).boundingBox();
  if (!button || !lane) throw new Error(`${mode}: the outlined play button and the lane are both on screen`);
  return { button: round(button.y), lane: round(lane.y) };
}

/** The playing shape: the pressed state, the rose background and the unchanged control height. */
interface PlayingShape {
  readonly pressed: string | null;
  readonly background: string;
  readonly width: number;
  readonly height: number;
}

async function playingShape(page: Page, mode: Mode): Promise<PlayingShape> {
  return playButton(page, mode).evaluate((button) => {
    const style = getComputedStyle(button);
    const box = button.getBoundingClientRect();
    return {
      pressed: button.getAttribute("aria-pressed"),
      background: style.backgroundColor,
      width: Math.round(box.width * 100) / 100,
      height: Math.round(box.height * 100) / 100,
    };
  });
}

for (const mode of MODES) {
  test(`§3-2 ${PRACTICE[mode].name}: the outlined play button and the lane keep their place while お手本 plays`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await openMode(page, mode);
    const button = playButton(page, mode);

    const before = await tops(page, mode);
    // 鳴っている間.
    await button.click();
    await expect(button).toHaveAttribute("aria-label", "止める", { timeout: 15_000 });
    // Leave the button: #2b1d28 is the resting pressed colour (hover is the darker #382433).
    await page.mouse.move(0, 0);
    await settle(page);
    const playing = await tops(page, mode);
    await expect(button).toHaveCSS("background-color", "rgb(43, 29, 40)");
    const shape = await playingShape(page, mode);
    // 自動で止まった後.
    await expect(button).toHaveAttribute("aria-label", "お手本を聴く", { timeout: 30_000 });
    await settle(page);
    const autoStopped = await tops(page, mode);
    // ■ で止めた後.
    await button.click();
    await expect(button).toHaveAttribute("aria-label", "止める", { timeout: 15_000 });
    await settle(page);
    await button.click();
    await expect(button).toHaveAttribute("aria-label", "お手本を聴く", { timeout: 15_000 });
    await settle(page);
    const manuallyStopped = await tops(page, mode);

    const measured = { before, playing, autoStopped, manuallyStopped };
    const moved = ([
      ["鳴っている間", playing],
      ["自動で止まった後", autoStopped],
      ["■ で止めた後", manuallyStopped],
    ] as const).flatMap(([label, point]) => [
      ...(Math.abs(point.button - before.button) > 0.5 ? [`${label}: the outlined play button moved ${round(point.button - before.button)}px`] : []),
      ...(Math.abs(point.lane - before.lane) > 0.5 ? [`${label}: the lane moved ${round(point.lane - before.lane)}px`] : []),
    ]);
    expect(moved, `${mode}: measured ${JSON.stringify(measured)}`).toEqual([]);

    const wrongShape = [
      ...(shape.pressed !== "true" ? [`aria-pressed is ${String(shape.pressed)}, not "true"`] : []),
      ...(shape.background !== "rgb(43, 29, 40)" ? [`the background is ${shape.background}, not #2b1d28`] : []),
      ...(shape.width < 146 || shape.height !== 42 ? [`the button is ${shape.width}×${shape.height}, expected at least 146×42`] : []),
    ];
    expect(wrongShape, `${mode}: the playing shape is ${JSON.stringify(shape)}`).toEqual([]);
  });
}

// ---- §3-3: the result band and the root motion's answer band ----

const laneNotes = (page: Page, mode: Mode) =>
  laneOf(page, mode).locator(".bp-lane-row[aria-label='お手本の段'] .bp-note");

/** 「お手本 1 音目 1 C3」 → the note name at the end (the degree and beat words are ignored). */
async function noteNames(page: Page, mode: Mode): Promise<string[]> {
  const labels = await laneNotes(page, mode).evaluateAll((notes) => notes.map((note) => note.getAttribute("aria-label") ?? ""));
  return labels.map((label) => label.split(" ").at(-1) ?? "");
}

/** C3 → 48 (the lane spells ♭/♯). */
function midiOf(name: string): number {
  const match = /^([A-G])([♭♯]?)(-?\d+)$/.exec(name);
  if (!match) throw new Error(`cannot read the note ${name}`);
  const base: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const accidental = match[2] === "♭" ? -1 : match[2] === "♯" ? 1 : 0;
  return 12 * (Number(match[3]) + 1) + (base[match[1]!] ?? 0) + accidental;
}

const bpmOf = async (page: Page, mode: Mode): Promise<number> => {
  const meta = await viewOf(page, mode).locator(".bp-meta").textContent();
  return Number(/(\d+) BPM/.exec(meta ?? "")?.[1] ?? "88");
};

async function openAllHints(page: Page, mode: Mode): Promise<void> {
  const view = viewOf(page, mode);
  for (let index = 0; index < 4; index += 1) {
    const next = view.locator(".bp-hint[data-state='next']");
    if (await next.count() === 0) return;
    await next.click();
  }
}

const verdictBand = (page: Page) => page.getByTestId("bp-verdict");
const css = (locator: Locator, property: string) => locator.evaluate((element, name) => getComputedStyle(element).getPropertyValue(name), property);

async function expectVerdict(page: Page, verdict: "perfect" | "good", words: string): Promise<void> {
  const band = verdictBand(page);
  await expect(band).toBeVisible();
  await expect(band).toHaveAttribute("data-verdict", verdict);
  await expect(band).toHaveAttribute("role", "status");
  await expect(band).toContainText(words);
  // Above the numbers.
  const bandBox = (await band.boundingBox())!;
  const bigBox = (await page.getByTestId("bp-result-big").boundingBox())!;
  const above = bandBox.y + bandBox.height <= bigBox.y + 0.5;
  const beside = bandBox.x + bandBox.width <= bigBox.x + 0.5;
  expect(above || beside, verdict + " verdict precedes the score without overlap").toBe(true);
  expect(await verdictBand(page).locator("svg").count(), "the band carries its mark").toBe(1);
}

test("§3-3 度数: 全部合うと perfect、3 / 4 は good、1 / 4 では帯を出さない", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await stageMicrophone(page);
  await openMode(page, "degree");
  const view = viewOf(page, "degree");
  await view.getByTestId("degree-listen").click();
  await expect(view).toHaveAttribute("data-practice-state", "recall", { timeout: 20_000 });
  await openAllHints(page, "degree");
  const notes = await noteNames(page, "degree");
  expect(notes.length).toBeGreaterThanOrEqual(4);
  const pitches = notes.map(midiOf);
  const bpm = await bpmOf(page, "degree");

  // 全部合った: perfect.
  await setTakePlan(page, pitches.map((pitch, beat) => ({ pitch, beat })), bpm);
  await view.getByTestId("degree-record").click();
  await expect(view).toHaveAttribute("data-stage-step", "2", { timeout: 40_000 });
  await expect(view.locator("[data-testid='bp-result-big'] b")).toHaveText(`${pitches.length} / ${pitches.length}`);
  await expectVerdict(page, "perfect", "全部合いました");
  expect(await css(verdictBand(page), "border-top-color")).toBe("rgb(54, 201, 144)");
  expect(await css(verdictBand(page), "background-color")).toBe("rgba(54, 201, 144, 0.14)");
  expect(await css(verdictBand(page), "color")).toBe("rgb(217, 247, 234)");
  expect(await css(verdictBand(page), "font-size")).toBe("15px");
  expect(await css(view.locator("[data-testid='bp-result-big'] b"), "color")).toBe("rgb(54, 201, 144)");

  // 3 / 4: good.
  await setTakePlan(page, pitches.map((pitch, beat) => ({ pitch: beat === 2 ? pitch + 2 : pitch, beat })), bpm);
  await view.getByTestId("degree-retake").click();
  // V431-B: the last result stays on screen until the retake starts; wait for 弾く first, or step 2 is the old take.
  await expect(view).toHaveAttribute("data-stage-step", "1", { timeout: 10_000 });
  await expect(view).toHaveAttribute("data-stage-step", "2", { timeout: 40_000 });
  await expect(view.locator("[data-testid='bp-result-big'] b")).toHaveText(`3 / ${pitches.length}`);
  await expectVerdict(page, "good", "よく合っています");
  expect(await css(verdictBand(page), "border-top-color")).toBe("rgba(54, 201, 144, 0.55)");
  expect(await css(verdictBand(page), "background-color")).toBe("rgba(0, 0, 0, 0)");
  expect(await css(verdictBand(page), "font-size")).toBe("14px");
  expect(await css(view.locator("[data-testid='bp-result-big'] b"), "color")).toBe("rgb(255, 255, 255)");

  // 1 / 4: no band.
  await setTakePlan(page, [{ pitch: pitches[0]!, beat: 0 }], bpm);
  await view.getByTestId("degree-retake").click();
  // V431-B: the last result stays on screen until the retake starts; wait for 弾く first, or step 2 is the old take.
  await expect(view).toHaveAttribute("data-stage-step", "1", { timeout: 10_000 });
  await expect(view).toHaveAttribute("data-stage-step", "2", { timeout: 40_000 });
  await expect(view.locator("[data-testid='bp-result-big'] b")).toHaveText(`1 / ${pitches.length}`);
  await expect(verdictBand(page)).toHaveCount(0);
});

/** The first two お手本 notes' names, revealed by opening every hint. */
async function revealedNotes(page: Page, mode: Mode): Promise<string[]> {
  await openAllHints(page, mode);
  const names = await noteNames(page, mode);
  expect(names.length, "the lane reveals at least two notes").toBeGreaterThanOrEqual(2);
  return names;
}

function directionOf(first: string, second: string): "同じ" | "上がる" | "下がる" {
  const a = midiOf(first);
  const b = midiOf(second);
  return b > a ? "上がる" : b < a ? "下がる" : "同じ";
}

async function answerFirstMotion(page: Page, direction: "同じ" | "上がる" | "下がる"): Promise<void> {
  const view = viewOf(page, "root-motion");
  await view.getByRole("group", { name: "答え" }).getByRole("radio", { name: direction, exact: true }).click();
  await expect(view.getByTestId("root-motion-submit")).toBeEnabled();
  await view.getByTestId("root-motion-submit").click();
  await expect(view.getByTestId("root-motion-first-answer")).toBeVisible();
}

test("§3-3 ルートの動き: 正しく答えると緑の「正解」、違うとローズの「ちがいます」", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await stageMicrophone(page);

  // 正解: the revealed notes give the direction the first move actually took.
  await openMode(page, "root-motion");
  const view = viewOf(page, "root-motion");
  await view.getByTestId("root-motion-listen").click();
  await expect(view.getByRole("group", { name: "答え" })).toBeVisible({ timeout: 20_000 });
  const names = await revealedNotes(page, "root-motion");
  await answerFirstMotion(page, directionOf(names[0]!, names[1]!));
  const correct = view.getByTestId("root-motion-first-answer");
  await expect(correct).toHaveAttribute("role", "status");
  await expect(correct).toHaveAttribute("data-tone", "correct");
  await expect(correct).toContainText("正解");
  await expect(correct).not.toContainText("あなた：");
  await expect(correct).toContainText("答え：");
  expect(await css(correct, "border-top-color")).toBe("rgb(54, 201, 144)");
  expect(await css(correct, "background-color")).toBe("rgba(54, 201, 144, 0.14)");
  expect(await css(correct, "color")).toBe("rgb(217, 247, 234)");
  expect(await css(correct.locator("small"), "font-size")).toBe("12.5px");

  // ちがいます: the same screen again (same exercise), answered with another direction.
  await openMode(page, "root-motion");
  const wrongView = viewOf(page, "root-motion");
  await wrongView.getByTestId("root-motion-listen").click();
  await expect(wrongView.getByRole("group", { name: "答え" })).toBeVisible({ timeout: 20_000 });
  const wrongNames = await revealedNotes(page, "root-motion");
  const right = directionOf(wrongNames[0]!, wrongNames[1]!);
  await answerFirstMotion(page, right === "同じ" ? "上がる" : "同じ");
  const wrong = wrongView.getByTestId("root-motion-first-answer");
  await expect(wrong).toHaveAttribute("role", "status");
  await expect(wrong).toHaveAttribute("data-tone", "wrong");
  await expect(wrong).toContainText("ちがいます");
  await expect(wrong).toContainText("答え：");
  await expect(wrong).toContainText("あなた：");
  expect(await css(wrong, "border-top-color")).toBe("rgba(238, 107, 115, 0.6)");
  expect(await css(wrong, "background-color")).toBe("rgba(238, 107, 115, 0.12)");
  expect(await css(wrong, "color")).toBe("rgb(255, 217, 220)");
  expect(await css(wrong.locator("svg"), "color")).toBe("rgb(238, 107, 115)");
});

test("V430-FIX2 §6: the MIDI bassline shows the same mark", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await stageMicrophone(page);
  await openSyntheticBass(page);
  const view = page.getByTestId("midi-bass-practice");
  const band = page.getByTestId("bp-verdict");
  const record = () => view.getByRole("button", { name: "● 録って弾く", exact: true }).click();

  // 全部合った: perfect.
  await setTakePlan(page, [{ pitch: 28, beat: 0 }, { pitch: 33, beat: 1 }, { pitch: 38, beat: 2 }, { pitch: 28, beat: 3 }], 120);
  await record();
  await expect(page.getByTestId("midi-bass-result")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("midi-bass-result")).toContainText("4 / 4");
  await expect(band).toBeVisible();
  await expect(band).toHaveAttribute("data-verdict", "perfect");
  await expect(band).toContainText("全部合いました");

  // 3 / 4: good. 「もう一度」 records at once, so the plan is set before it.
  await setTakePlan(page, [{ pitch: 28, beat: 0 }, { pitch: 33, beat: 1 }, { pitch: 40, beat: 2 }, { pitch: 28, beat: 3 }], 120);
  await page.getByTestId("midi-record-again").click();
  await expect(page.getByTestId("midi-bass-result")).toContainText("3 / 4", { timeout: 30_000 });
  await expect(band).toHaveAttribute("data-verdict", "good");
  await expect(band).toContainText("よく合っています");

  // 1 / 4: no band.
  await setTakePlan(page, [{ pitch: 28, beat: 0 }], 120);
  await page.getByTestId("midi-record-again").click();
  await expect(page.getByTestId("midi-bass-result")).toContainText("1 / 4", { timeout: 30_000 });
  await expect(band).toHaveCount(0);
});
