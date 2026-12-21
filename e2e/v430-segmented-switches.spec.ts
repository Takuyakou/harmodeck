import { expect, test, type Locator, type Page } from "@playwright/test";
import { openApp } from "./helpers/app";
import { openDojo } from "./helpers/p12";
import { openHarmonyMap, openUnit } from "./helpers/harmonyV420";

/**
 * V430-FIX1c §2: the hand-made switches replaced by the shared `SegmentedControl`.
 *
 * Every replaced place is checked the same way: the outer box is `.lv-segmented`, each choice is a
 * `.lv-segment` button with `role="radio"`, and the chosen one is the single `aria-checked="true"`
 * (where the place starts unchosen — the rating and the root-motion answer — none is chosen).
 */
const SWITCHED = /(^|\s)lv-segmented(\s|$)/;

async function expectSharedSwitch(scope: Page | Locator, label: string, choices: number, chosen?: number): Promise<Locator> {
  const group = scope.getByRole("radiogroup", { name: label, exact: true });
  await expect(group, `${label}: the shared switch`).toBeVisible();
  await expect(group, `${label}: the outer box`).toHaveClass(SWITCHED);
  const options = group.locator(".lv-segment");
  await expect(options, `${label}: every choice is a shared segment`).toHaveCount(choices);
  await expect(group.locator('[role="radio"]'), `${label}: the choices are radios`).toHaveCount(choices);
  expect(await options.evaluateAll((nodes) => nodes.every((node) => node.getAttribute("role") === "radio")), `${label}: role=radio`).toBe(true);
  if (chosen !== undefined) await expect(group.locator('[role="radio"][aria-checked="true"]'), `${label}: chosen`).toHaveCount(chosen);
  return group;
}

const bassCard = (page: Page, mode: string) => page.locator(`[data-testid='bass-home-card'][data-mode='${mode}']`);

test("V430-FIX1c §2: the Bass home's 楽器 and the practice's 共通の設定 are the shared switch", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp(page);
  await page.locator('[data-nav="bass-practice"]').click();
  const home = page.getByTestId("bass-practice-home");
  await expect(home).toBeVisible();

  // The three rows, with the home's words.
  await expectSharedSwitch(home, "弦", 2, 1);
  await expectSharedSwitch(home, "利き手", 2, 1);
  await expectSharedSwitch(home, "フレット", 3, 1);

  // §2-1: `fill` makes the three switches the same width, so their left and right edges line up, and the box
  // is the header's 30px one.
  const boxes = await home.locator(".lv-segmented").evaluateAll((groups) => groups.map((group) => {
    const box = group.getBoundingClientRect();
    return { left: Math.round(box.left), right: Math.round(box.right), height: Math.round(box.height) };
  }));
  expect(boxes).toHaveLength(3);
  expect(new Set(boxes.map((box) => box.left)).size, `left edges ${JSON.stringify(boxes)}`).toBe(1);
  expect(new Set(boxes.map((box) => box.right)).size, `right edges ${JSON.stringify(boxes)}`).toBe(1);
  expect(boxes.every((box) => Math.abs(box.height - 30) <= 1), `30px boxes ${JSON.stringify(boxes)}`).toBe(true);

  // The practice screen's 「共通の設定」: three switches with the home's words.
  await bassCard(page, "degree").click();
  await expect(page.getByTestId("degree-echo-view")).toBeVisible();
  await page.locator(".bass-mode-tools").getByRole("button", { name: /弦・右利き/ }).click();
  const settings = page.locator("fieldset.bass-instrument-options");
  await expect(settings).toBeVisible();
  await expectSharedSwitch(settings, "共通の弦数", 2, 1);
  await expectSharedSwitch(settings, "共通の利き手", 2, 1);
  await expectSharedSwitch(settings, "共通のフレット範囲", 3, 1);
  await expect(settings.getByRole("radio", { name: "5 弦", exact: true })).toBeVisible();
  await expect(settings.getByRole("radio", { name: "左利き", exact: true })).toBeVisible();
  await expect(settings.getByRole("radio", { name: "5〜17", exact: true })).toBeVisible();
});

test("V430-FIX1c §2: the rating and the root-motion answer are the shared switch", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp(page);
  await page.locator('[data-nav="bass-practice"]').click();
  await bassCard(page, "degree").click();
  const view = page.getByTestId("degree-echo-view");
  await view.getByTestId("degree-listen").click();
  await expect(view).toHaveAttribute("data-practice-state", "recall", { timeout: 20_000 });
  await view.getByTestId("degree-play-without-take").click();
  await expect(view).toHaveAttribute("data-stage-step", "1");
  await view.getByTestId("degree-show-answer").click();
  await expect(view).toHaveAttribute("data-practice-state", "review");

  // The rating starts with nothing chosen (value is left out).
  const rating = await expectSharedSwitch(view, "評価", 4, 0);
  await expect(rating.getByRole("radio", { name: /もう一度/ })).toHaveAttribute("data-review-rating", "again");
  await view.locator("[data-review-rating='good']").click();
  await expect(rating.locator('[role="radio"][aria-checked="true"]')).toHaveCount(1);
  await expect(view.locator("[data-review-rating='good']")).toHaveAttribute("aria-checked", "true");

  // The root-motion answer: level 1 asks the direction (3 choices) first, and nothing is chosen yet. The
  // category (6) and the semitones (8) are the same shared switch when a higher level asks them.
  await page.locator(".bass-modebar").getByRole("button", { name: /Bass Practice/ }).click();
  await expect(page.getByTestId("bass-practice-home")).toBeVisible();
  await bassCard(page, "root-motion").click();
  const rootMotion = page.getByTestId("root-motion-echo-view");
  await rootMotion.getByTestId("root-motion-listen").click();
  await expect(rootMotion.getByRole("group", { name: "答え" })).toBeVisible({ timeout: 20_000 });
  await expectSharedSwitch(rootMotion, "方向", 3, 0);
  await rootMotion.getByRole("radio", { name: "上がる", exact: true }).click();
  await expect(rootMotion.getByRole("radiogroup", { name: "方向" }).locator('[role="radio"][aria-checked="true"]')).toHaveCount(1);
  await expect(rootMotion.getByTestId("root-motion-submit")).toBeEnabled();
});

test("V430-FIX1c §2: the ear practice's 問題・長さ・譜面の音 and the records' 6 levels are the shared switch", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openDojo(page, "midi");
  await page.getByTestId("ear-open").click();
  await expect(page.getByTestId("ear-start")).toBeVisible();

  const ear = page.getByTestId("ear-practice");
  await expectSharedSwitch(ear, "問題", 3, 1);
  await expectSharedSwitch(ear, "長さ", 3, 1);

  // The records' level filter has 6 choices (すべて + levels 1–5), so it is converted too.
  await page.getByTestId("ear-open-records").click();
  const records = page.getByTestId("ear-records");
  await expect(records).toBeVisible();
  await expectSharedSwitch(records, "レベル", 6, 1);

  // 譜面の音 on the result: play one 4-bar question to the end and look at the score's switch.
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("ear-start")).toBeVisible();
  await page.getByTestId("ear-start").click();
  await expect(page.getByTestId("ear-run")).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("ear-run")).toHaveAttribute("data-phase", "play");
  const count = await page.evaluate(() => {
    const ask = (window as unknown as { __earAnswer: (index: number) => number[] | undefined }).__earAnswer;
    let length = 0;
    while (ask(length)) length += 1;
    return length;
  });
  for (let index = 0; index < count; index += 1) {
    const notes = await page.evaluate((chord) => (window as unknown as { __earAnswer: (index: number) => number[] }).__earAnswer(chord), index);
    await page.evaluate(({ notes, on, spread }) => (window as unknown as { __p12Midi: { emit: (notes: number[], on?: boolean, spread?: number) => void } }).__p12Midi.emit(notes, on, spread), { notes, on: true, spread: 30 });
    if (index < count - 1) await expect(page.getByTestId(`ear-card-${index}`)).toHaveAttribute("data-done", "true", { timeout: 4_000 });
    else await expect(page.getByTestId("ear-result")).toBeVisible({ timeout: 4_000 });
    await page.evaluate(({ notes, on, spread }) => (window as unknown as { __p12Midi: { emit: (notes: number[], on?: boolean, spread?: number) => void } }).__p12Midi.emit(notes, on, spread), { notes, on: false, spread: 0 });
  }
  const score = page.getByTestId("ear-result-score");
  await expect(score).toBeVisible();
  await expectSharedSwitch(score, "譜面の音", 2, 1);
  await page.getByTestId("ear-score-which-played").click();
  await expect(score.getByRole("radiogroup", { name: "譜面の音" }).locator('[role="radio"][aria-checked="true"]')).toHaveCount(1);
});

test("V430-FIX1c §2: the voicing loop's 音の出どころ is the shared switch, with one chosen", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?p527Status=p533-rules");
  await page.locator('[data-nav="voicing-loop"]').click();
  await expect(page.getByTestId("voicing-loop-workspace")).toBeVisible();

  await page.getByTestId("voicing-loop-source-group").locator("summary").click();
  const group = page.getByTestId("voicing-loop-source-group").getByRole("radiogroup", { name: "音の出どころ", exact: true });
  await expect(group).toHaveClass(SWITCHED);
  await expect(group.locator(".lv-segment")).toHaveCount(4);
  await expect(group.locator('[role="radio"]')).toHaveCount(4);
  // Exactly one of the four is chosen.
  await expect(group.locator('[role="radio"][aria-checked="true"]')).toHaveCount(1);
  await expect(group.getByRole("radio", { name: "自動生成", exact: true })).toHaveAttribute("aria-checked", "true");

  // Switching keeps exactly one chosen, and the practice stays on the same screen.
  await group.getByRole("radio", { name: "元MIDI", exact: true }).click();
  await page.getByTestId("voicing-loop-source-group").locator("summary").click();
  await expect(group.locator('[role="radio"][aria-checked="true"]')).toHaveCount(1);
  await expect(group.getByRole("radio", { name: "元MIDI", exact: true })).toHaveAttribute("aria-checked", "true");

  // An unavailable source is disabled and keeps its words in both the description and the shared hover chip.
  await page.goto("/?p527Status=p11-source-empty");
  await page.locator('[data-nav="voicing-loop"]').click();
  await expect(page.getByTestId("voicing-loop-workspace")).toBeVisible();
  await page.getByTestId("voicing-loop-source-group").locator("summary").click();
  const empty = page.getByTestId("voicing-loop-source-group").getByRole("radiogroup", { name: "音の出どころ", exact: true });
  await expect(empty.locator('[role="radio"][aria-checked="true"]')).toHaveCount(1);
  for (const name of ["保存した音", "元MIDI", "カスタム"]) {
    const option = empty.getByRole("radio", { name, exact: true });
    await expect(option).toBeDisabled();
    await expect(option).toHaveAttribute("aria-description", new RegExp(`${name}のVoicingがありません`));
    await expect(option.locator(".lv-tip")).toHaveAttribute("data-tip", new RegExp(`${name}のVoicingがありません`));
  }
});

test("V430-FIX2 §4: the voicing loop's 判定 is the shared switch", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?p527Status=p533-rules&p12=midi");
  await page.locator('[data-nav="voicing-loop"]').click();
  await expect(page.getByTestId("voicing-loop-workspace")).toBeVisible();
  await page.evaluate(async () => { await (window as unknown as { __p12Midi: { connect: () => Promise<void> } }).__p12Midi.connect(); });
  await page.getByRole("button", { name: "弾き合わせ", exact: true }).click();
  const wrapper = page.getByTestId("voicing-loop-play-along-judge");
  await expect(wrapper).toBeVisible();
  const group = await expectSharedSwitch(wrapper, "判定", 2, 1);
  // V430-REL2d §1: this narrow row uses the compact form, 32px tall with 26px buttons, so the keyboard keeps
  // its 128px height; every other switch keeps the 36px default.
  const judgeBox = (await group.boundingBox())!;
  expect(Math.round(judgeBox.height), "判定: the compact box is 32px").toBe(32);
  const judgeButtons = await group.locator(".lv-segment").evaluateAll((nodes) => nodes.map((node) => Math.round(node.getBoundingClientRect().height)));
  expect(judgeButtons, "判定: the compact buttons are 26px").toEqual([26, 26]);
  await page.getByTestId("voicing-loop-source-group").locator("summary").click();
  await expect(page.getByTestId("voicing-loop-workspace").getByRole("radiogroup", { name: "音の出どころ" })).not.toHaveAttribute("data-size", "compact");
  await group.getByRole("radio", { name: "押さえ方どおり", exact: true }).click();
  await expect(group.getByRole("radio", { name: "押さえ方どおり", exact: true })).toHaveAttribute("aria-checked", "true");
  await expect(group.getByRole("radio", { name: "コード一致", exact: true })).toHaveAttribute("aria-checked", "false");
});

/**
 * V430-REL2c §1: Harmony Lab and Custom Drill draw their stage row with the shared switch, and the Harmony
 * Lab's 長調｜短調 is that switch too. The round marks stay: ✓ on a done stage, a filled circle on the current
 * one, a grey circle on the rest, and the shared faint look on a stage that cannot be pressed.
 */
const DRILL_PACK = {
  schemaVersion: 1, kind: "comping", title: "確かめ用 8 小節",
  goal: "8 小節の進行を、形が変わっても同じ音で弾く", focus: "左手の 1 拍目と 3 拍目で動かない・右手は和音の短い動き",
  tags: ["test"], key: "C", timeSignature: "4/4", bpm: 200, slotsPerBeat: 2,
  chart: "| Cmaj7 | Am7 | Dm7 | G7 | Fmaj7 | Bm7b5 | Em7 | A7 |",
  voicing: { shape: "shell" },
  pattern: { rh: ["X.X.|X.X."], lh: ["B...|B..."] },
};

const drillFile = () => ({
  app: "loopvault-custom-drill", fileVersion: 1, version: 1, contentVersion: 1, revision: 1,
  entries: {
    eight: { id: "eight", pack: DRILL_PACK, createdAt: "2026-12-05T00:00:00.000Z", progress: { passedStage: 2, streak: 0 } },
  },
  seededSamples: ["sample-anticipation", "sample-shuffle", "sample-thirds"],
  calibration: { offsetMs: 0, sdMs: 12, kept: 16, at: "2026-12-01T00:00:00.000Z" },
});

async function openDrillEight(page: Page): Promise<void> {
  await page.addInitScript((data) => {
    localStorage.setItem("loop-vault:custom-drill-v1:data", data);
  }, JSON.stringify(drillFile()));
  await page.goto("/?p12&cdprobe");
  await page.locator('[data-nav="custom-drill"]').click();
  await page.getByTestId("cd-card-eight").click();
  await expect(page.getByTestId("cd-stage")).toBeVisible();
}

/** One line, inside the window, and no overlap with the heading beside it. */
async function expectStageRowOneLine(page: Page, label: string, heading?: Locator): Promise<Locator> {
  const group = page.getByRole("radiogroup", { name: label, exact: true });
  await expect(group).toBeVisible();
  const box = (await group.boundingBox())!;
  const viewport = page.viewportSize()!;
  const overflow = await group.evaluate((element) => element.scrollWidth - element.clientWidth);
  expect(overflow, `${label}: the row does not scroll sideways`).toBeLessThanOrEqual(1);
  expect(box.height, `${label}: the row stays one line (${box.height}px)`).toBeLessThanOrEqual(46);
  expect(box.x + box.width, `${label}: the row ends inside the window`).toBeLessThanOrEqual(viewport.width + 0.5);
  if (heading) {
    const head = (await heading.boundingBox())!;
    expect(head.x + head.width <= box.x + 0.5 || head.y + head.height <= box.y + 0.5, label + " clears the heading").toBe(true);
  }
  return group;
}

test("V430-REL2c §1: the Harmony Lab's stage row and 長調｜短調 are the shared switch", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openHarmonyMap(page);
  await openUnit(page, "dominant-seventh");
  const stages = await expectSharedSwitch(page, "練習の段階", 4, 1);
  await expect(page.getByTestId("harmony-lab-stage-1"), "① is the current stage").toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("harmony-lab-stage-3"), "③ needs ① first, so it cannot be pressed").toBeDisabled();

  // A stage that can be pressed moves the practice there.
  await page.getByTestId("harmony-lab-stage-2").click();
  await expect(page.getByTestId("harmony-lab-stage-2")).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("harmony-lab-stage-2")).toHaveAttribute("data-state", "current");
  // Switching tabs without hearing the example is not completion.
  await expect(page.getByTestId("harmony-lab-stage-1")).toHaveAttribute("data-state", "todo");
  await expect(stages.locator(".lv-stage-n").first()).not.toHaveText("✓");

  const tonality = await expectSharedSwitch(page, "調性", 2, 1);
  await expect(page.getByTestId("harmony-lab-tonality-major")).toHaveAttribute("aria-checked", "true");
  await page.getByTestId("harmony-lab-tonality-minor").click();
  await expect(page.getByTestId("harmony-lab-tonality-minor")).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("harmony-lab-tonality-major")).toHaveAttribute("aria-checked", "false");
  await expect(tonality.locator('[role="radio"][aria-checked="true"]')).toHaveCount(1);
});

test("V430-REL2c §1: the Custom Drill's stage row is the shared switch, with ✓ and faint stages", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openDrillEight(page);
  const stages = await expectSharedSwitch(page, "段階", 5, 1);
  // The seeded pack passed ① and ②, so both carry ✓; ③ is current, and ④ ⑤ cannot be pressed yet.
  await expect(stages.locator(".lv-stage-n").nth(0)).toHaveText("✓");
  await expect(stages.locator(".lv-stage-n").nth(1)).toHaveText("✓");
  await expect(page.getByTestId("cd-stage-3")).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("cd-stage-4")).toBeDisabled();
  await expect(page.getByTestId("cd-stage-5")).toBeDisabled();
});

test("V430-REL2c §1: both stage rows fit one line at 1024×768, 1280×800 and 1440×900", async ({ page }) => {
  test.setTimeout(180_000);
  const sizes = [{ width: 1024, height: 768 }, { width: 1280, height: 800 }, { width: 1440, height: 900 }] as const;
  await page.setViewportSize(sizes[2]);
  await openDrillEight(page);
  for (const size of sizes) {
    await page.setViewportSize(size);
    await expectStageRowOneLine(page, "段階", page.locator(".hl-head-main h1"));
  }

  await page.setViewportSize(sizes[2]);
  await openHarmonyMap(page);
  await openUnit(page, "dominant-seventh");
  for (const size of sizes) {
    await page.setViewportSize(size);
    const group = await expectStageRowOneLine(page, "練習の段階");
    // The row sits in its own phase row under the head; the sub (key names) may hide but the names stay.
    await expect(group.locator(".lv-stage-label").first()).toBeVisible();
    await expectSharedSwitch(page, "調性", 2, 1);
  }
});
