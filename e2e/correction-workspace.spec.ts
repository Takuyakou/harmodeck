import { expect, test, type Page } from "@playwright/test";
import { buildScenarioMidi, p10Scenario } from "../src/testing/p10SyntheticSongs";
import { dialogButtons, dragSaveRange, dropMidi, openApp, openCapture, openRecommendedRanges } from "./helpers/app";
import { settleScroll } from "./helpers/settle";

// V432-R H (V431s E-2): the tests of this file run side by side; alone with --workers=6, three runs in a row were green.
test.describe.configure({ mode: "parallel" });


/** P10.0-02..06: the correction workspace, the default screen after a MIDI analysis since P10.0-06. */

/** P10.2 §1: 「押して鳴らす」 and 「凡例を出す」 live in the ⚙ menu. */
async function openSettings(page: Page) {
  const menu = page.getByTestId("correction-settings-menu");
  if (!(await menu.isVisible())) await page.getByTestId("correction-settings").click();
  await expect(menu).toBeVisible();
}

/** P10.2 §1: 「操作 n」 is gone; the count is 「直した回数」, the last operation is in ↶'s name. */
const editCount = (page: Page, n: number) => expect(page.getByTestId("correction-edit-count")).toHaveText(`直した回数 ${n}`);
const lastEdit = (page: Page, text: string | RegExp) => expect(page.getByTestId("correction-undo")).toHaveAttribute("aria-label", typeof text === "string" ? new RegExp(`^元に戻す：.*${text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`) : text);

/** P10.1 §2: the workspace opens with no card selected. */
async function selectCard(page: Page, index: number) {
  await page.getByTestId("correction-workspace").getByTestId("correction-card").nth(index).click();
}

async function importScenario(page: Page, id: string) {
  await openApp(page);
  await openCapture(page);
  await dropMidi(page, buildScenarioMidi(p10Scenario(id)), `${id}.mid`);
  await expect(page.locator('[data-capture-stage="pre-analysis"]')).toBeVisible();
  await page.getByTestId("pre-analysis-analyze").click();
  await expect(page.locator('[data-capture-stage="result"]')).toBeVisible();
}

test("P10.0-02 shows the analysis cards and moves between them", async ({ page }) => {
  await importScenario(page, "melody-track-8");
  const workspace = page.getByTestId("correction-workspace");
  await expect(workspace).toBeVisible();
  const workspaceNames = await workspace.getByTestId("correction-card").locator(".lv-cw-card-name").evaluateAll((items) => items.map((item) => item.getAttribute("data-full-name") ?? ""));

  // Song-wide suggestion for the melody voice; そのままにする hides it.
  const suggestion = workspace.getByTestId("correction-suggestion");
  await expect(suggestion).toContainText("メロディの音が");
  await suggestion.getByRole("button", { name: "そのままにする" }).click();
  await expect(suggestion).toHaveCount(0);

  // ] / [ walk the review cards; ← / → walk all cards; the inspector follows.
  const name = workspace.getByTestId("correction-inspector-name");
  const selectedName = () => workspace.locator('[data-testid="correction-card"][aria-pressed="true"] .lv-cw-card-name').getAttribute("data-full-name");
  await selectCard(page, 0);
  await workspace.getByTestId("correction-review-count").focus();
  const first = await name.textContent();
  expect(await selectedName()).toBe(first);
  await page.locator("body").press("ArrowRight");
  await expect(name).not.toHaveText(first ?? "");
  expect(await name.textContent()).toBe(await selectedName());
  await page.locator("body").press("ArrowLeft");
  await expect(name).toHaveText(first ?? "");
  const position = workspace.getByTestId("correction-review-position");
  const total = Number((await position.textContent())!.split("/")[1]!.trim());
  if (total > 1) {
    await workspace.getByTestId("correction-review-count").click(); // start on the first review card
    const before = await position.textContent();
    await page.locator("body").press("]");
    await expect(position).not.toHaveText(before ?? "");
    await page.locator("body").press("[");
    await expect(position).toHaveText(before ?? "");
  }

  // The cards are the analysis's chords in order (the old screen to compare with went in P10.0-07).
  expect(workspaceNames.length).toBeGreaterThan(0);
  expect(workspaceNames.every((name) => name.length > 0)).toBe(true);
});

test("P10.0-02 a long song opens at the readable scale and the page never scrolls sideways at 768x640", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 640 });
  await importScenario(page, "long-64");
  const workspace = page.getByTestId("correction-workspace");
  await expect(workspace).toBeVisible();
  // P26 C6: the opening scale is the widest one where at least 80% of the card names are whole.
  const zoom = await workspace.getAttribute("data-zoom");
  const zoomLabel = zoom === "all" ? "全体" : `${zoom}小節`;
  await expect(workspace.getByRole("radio", { name: zoomLabel, exact: true })).toHaveAttribute("aria-checked", "true");
  const overflow = await page.evaluate(() => {
    const main = document.querySelector<HTMLElement>("#main-content");
    return Math.max(document.documentElement.scrollWidth - innerWidth, main ? main.scrollWidth - main.clientWidth : 0);
  });
  expect(overflow).toBeLessThanOrEqual(0);
  const scroller = workspace.getByTestId("correction-timeline-scroll");
  expect(await scroller.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);
  // P10.0-05 draws only the visible beats (plus one view each side), not all 97 cards.
  const drawn = await workspace.getByTestId("correction-card").count();
  expect(drawn).toBeGreaterThan(0);
  expect(drawn).toBeLessThan(97);
});

// ---- P10.0-03 note editing -------------------------------------------------------------

async function center(locator: ReturnType<Page["locator"]>) {
  await locator.scrollIntoViewIfNeeded();
  const box = (await locator.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

function rollNote(page: Page, id: string) {
  return page.locator(`[data-testid="correction-piano-roll"] [data-note-id="${id}"]`);
}

async function firstNoteId(page: Page, kind: string): Promise<string> {
  return (await page.locator(`[data-testid="correction-piano-roll"] .lv-cw-note[data-kind="${kind}"]`).first().getAttribute("data-note-id"))!;
}

test("P10.0-03 right-click excludes a note and Ctrl+Z brings it back", async ({ page }) => {
  await importScenario(page, "plain-8");
  const workspace = page.getByTestId("correction-workspace");
  const id = await firstNoteId(page, "harmony");
  const point = await center(rollNote(page, id));
  await page.mouse.move(point.x, point.y);
  await page.mouse.down({ button: "right" });
  await page.mouse.up({ button: "right" });
  await expect(rollNote(page, id)).toHaveAttribute("data-kind", "off");
  await expect(workspace.getByTestId("correction-edit-count")).toContainText("1");
  await lastEdit(page, "を外した");
  await page.keyboard.press("Control+z");
  await expect(rollNote(page, id)).toHaveAttribute("data-kind", "harmony");
  await expect(workspace.getByTestId("correction-edit-count")).toContainText("0");
  await page.keyboard.press("Control+y");
  await expect(rollNote(page, id)).toHaveAttribute("data-kind", "off");
});

test("P10.0-03 ② adds a note with one click, and a drag moves the pitch in one step", async ({ page }) => {
  await importScenario(page, "plain-8");
  // P10.1: nothing is selected when the workspace opens; pick the first card.
  await selectCard(page, 0);
  const workspace = page.getByTestId("correction-workspace");

  // Pitch drag in ①: two rows up, one history entry, the original stays as a ghost.
  const id = await firstNoteId(page, "harmony");
  const start = await center(rollNote(page, id));
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  for (let step = 1; step <= 4; step += 1) await page.mouse.move(start.x, start.y - step * 3);
  await page.mouse.up();
  await expect(rollNote(page, id)).toHaveAttribute("data-moved", "true");
  await editCount(page, 1);
  await lastEdit(page, "→");
  await expect(page.locator(".lv-cw-ghost")).toHaveCount(1);

  // ② (N): one click on an empty row inside the selected card adds a MANUAL_ADDED note.
  await page.keyboard.press("n");
  await expect(workspace).toHaveAttribute("data-mode", "edit");
  const cardBox = await center(page.locator(".lv-cw-window"));
  const target = await page.evaluate(({ x, y }) => {
    const roll = document.querySelector('[data-testid="correction-piano-roll"]')!.getBoundingClientRect();
    for (let row = roll.top + 3; row < Math.min(roll.bottom, innerHeight) - 3; row += 6) {
      const blocked = document.elementsFromPoint(x, row).some((element) => element.closest("[data-note-id],[data-melody-line]"));
      if (!blocked && Math.abs(row - y) < 400) return row;
    }
    return undefined;
  }, cardBox);
  expect(target).toBeDefined();
  await page.mouse.click(cardBox.x, target!);
  await expect(page.locator('[data-testid="correction-piano-roll"] .lv-cw-note[data-kind="manual"]')).toHaveCount(1);
  await editCount(page, 2);
  await lastEdit(page, "を足した");
  await expect(workspace.getByTestId("correction-note-list")).toContainText("手動で足した音");
  await page.keyboard.press("Enter");
  await expect(workspace).toHaveAttribute("data-mode", "check");
});

test("P10.0-03 the melody suggestion excludes every melody-voice note in one press", async ({ page }) => {
  await importScenario(page, "melody-track-8");
  const workspace = page.getByTestId("correction-workspace");
  const melody = workspace.locator('[data-testid="correction-suggestion"][data-kind="melody-voice"]');
  await expect(melody).toContainText("メロディの音が");
  const button = workspace.getByTestId("correction-exclude-melody");
  const count = Number(/メロディの (\d+) 音を外す/.exec((await button.textContent()) ?? "")?.[1]);
  expect(count).toBeGreaterThan(1);
  const excluded = page.locator('[data-testid=correction-piano-roll] .lv-cw-note[data-kind="off"], [data-testid=correction-piano-roll] .lv-cw-note[data-kind="melody"]');
  const before = await excluded.count();
  const melodyMarked = page.locator('[data-testid=correction-piano-roll] .lv-cw-note[data-kind="melody"]');
  const beforeMelody = await melodyMarked.count();
  await button.click();
  // The melody suggestion goes (neighbours that now sound the same bring the next one, spec 6.5).
  await expect(melody).toHaveCount(0);
  await editCount(page, 1);
  await lastEdit(page, "を外した");
  await expect(excluded).toHaveCount(before + count);
  // Every note the melody suggestion named is now one of the excluded (dashed / melody-outlined) notes.
  await expect(melodyMarked).toHaveCount(beforeMelody + count);
  await page.keyboard.press("Control+z");
  await expect(melody).toBeVisible();
});

test("P10.0-03 「＋ 音を足す」 and keyboard-only exclude and restore", async ({ page }) => {
  await importScenario(page, "plain-8");
  // P10.1: nothing is selected when the workspace opens; pick the first card.
  await selectCard(page, 0);
  const workspace = page.getByTestId("correction-workspace");
  // P26 C3 R9-8: notes are added and removed in 音を直す.
  await workspace.getByTestId("correction-mode-edit").click();
  const list = workspace.getByTestId("correction-note-list");
  const rows = await list.locator("li").count();
  await workspace.getByTestId("correction-add-note").click();
  await workspace.getByRole("group", { name: "足す音を選ぶ" }).getByRole("button").nth(1).click();
  await expect(list.locator("li")).toHaveCount(rows + 1);
  await expect(list).toContainText("手動で足した音");
  await editCount(page, 1);

  // Keyboard only: → next card, Ctrl+A, Delete, R, Ctrl+Z.
  await workspace.getByTestId("correction-review-count").focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Delete");
  await expect(list.getByRole("button", { name: "外す" })).toHaveCount(0);
  await expect(workspace.getByTestId("correction-inspector")).toContainText("2音以上にしてください");
  await editCount(page, 2);
  await page.keyboard.press("r");
  await expect(list.getByRole("button", { name: "戻す" })).toHaveCount(0);
  await editCount(page, 3);
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+z");
  await expect(list.getByRole("button", { name: "戻す" })).toHaveCount(0);
  await editCount(page, 1);
});

// ---- P10.0-04 card editing -------------------------------------------------------------

const cards = (page: Page) => page.getByTestId("correction-workspace").getByTestId("correction-card");

test("P10.0-04 M merges with ×2 and Ctrl+Z undoes it; S splits; Shift+M asks first (Esc / Enter)", async ({ page }) => {
  await importScenario(page, "plain-8");
  // P10.1: nothing is selected when the workspace opens; pick the first card.
  await selectCard(page, 0);
  const workspace = page.getByTestId("correction-workspace");
  await expect(cards(page)).toHaveCount(8);
  await workspace.getByTestId("correction-review-count").focus();
  await page.keyboard.press("m");
  await expect(cards(page)).toHaveCount(7);
  await expect(cards(page).first().locator(".lv-cw-x")).toHaveText("×2");
  await lastEdit(page, "と次をつないだ");
  await page.keyboard.press("Control+z");
  await expect(cards(page)).toHaveCount(8);

  await page.keyboard.press("s");
  await expect(cards(page)).toHaveCount(9);
  await expect(cards(page).first()).toContainText("2拍");
  // The two halves play the same notes: Shift+M lists 1 place; Esc cancels, Enter merges.
  await page.keyboard.press("Shift+M");
  const dialog = page.getByRole("dialog", { name: "同じ音が続く所をつなぐ" });
  await expect(dialog).toContainText("1 か所つなぎます");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(cards(page)).toHaveCount(9);
  await page.keyboard.press("Shift+M");
  await expect(dialog).toBeVisible();
  // V440-REL: V434-R H-43 changed this on purpose: Enter in a confirmation window goes to the focused button, and the
  // window opens on 「やめる」, so move to 「つなぐ」 first.
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("button", { name: /つなぐ/ })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog).toHaveCount(0);
  await expect(cards(page)).toHaveCount(8);
  await editCount(page, 2);
});

test("P10.0-04 boundary handle moves by a beat, and by ¼ beat with Alt", async ({ page }) => {
  await importScenario(page, "plain-8");
  const first = cards(page).first();
  const box = (await first.boundingBox())!;
  const beatPx = (box.width + 2) / 4;
  const handle = page.getByTestId("correction-boundary").first();
  const start = await (async () => { await handle.scrollIntoViewIfNeeded(); const h = (await handle.boundingBox())!; return { x: h.x + h.width / 2, y: h.y + h.height / 2 }; })();
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  for (let step = 1; step <= 5; step += 1) await page.mouse.move(start.x - (beatPx * step) / 5, start.y);
  await page.mouse.up();
  await expect(first).toContainText("3拍");
  await lastEdit(page, "境目を 1.4 へ");

  const moved = (await page.getByTestId("correction-boundary").first().boundingBox())!;
  const from = { x: moved.x + moved.width / 2, y: moved.y + moved.height / 2 };
  await page.keyboard.down("Alt");
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let step = 1; step <= 4; step += 1) await page.mouse.move(from.x - (beatPx * 0.25 * step) / 4, from.y);
  await page.mouse.up();
  await page.keyboard.up("Alt");
  await expect(first).toContainText("2.75拍");
  await editCount(page, 2);
});

test("P10.0-04 names: 1–4 picks a candidate, F2 types one", async ({ page }) => {
  await importScenario(page, "plain-8");
  // P10.1: nothing is selected when the workspace opens; pick the first card.
  await selectCard(page, 0);
  const workspace = page.getByTestId("correction-workspace");
  const inspector = workspace.getByTestId("correction-inspector");
  const candidates = workspace.getByTestId("correction-name-candidates").getByRole("button");
  const second = (await candidates.nth(1).locator(".lv-cw-alt-name").textContent())!;
  await workspace.getByTestId("correction-review-count").focus();
  await page.keyboard.press("2");
  await expect(workspace.getByTestId("correction-inspector-name")).toHaveText(second);
  await expect(inspector).toContainText("候補から選択"); // V411-02 3-3-2: the state is one short pill now
  // Bar 5 plays the same notes under the old name: offer the same fix, confirm, one step.
  await workspace.getByTestId("correction-same-fix").click();
  await page.getByRole("dialog", { name: "同じ直しを他にも反映" }).getByRole("button", { name: /反映する/ }).click();
  await expect(cards(page).nth(4).locator(".lv-cw-card-name")).toHaveAttribute("data-full-name", second);
  await editCount(page, 2);
  // review #29: the workspace's keys wait until the closing dialog has left the page.
  await expect(page.getByRole("dialog", { name: "同じ直しを他にも反映" })).toHaveCount(0);

  await page.keyboard.press("F2");
  const editor = page.locator("[data-quick-chord-editor]");
  await expect(editor).toBeVisible();
  await editor.press("ArrowRight");
  await editor.press("Enter");
  await expect(editor).toHaveCount(0);
  await expect(workspace.getByTestId("correction-inspector-name")).not.toHaveText(second);
  await editCount(page, 3);
});

test("P26 C9d: closing the quick edit with a change asks with three buttons, each with a border or a fill", async ({ page }) => {
  await importScenario(page, "plain-8");
  await selectCard(page, 0);
  await page.getByTestId("correction-review-count").focus();
  await page.keyboard.press("F2");
  const editor = page.locator("[data-quick-chord-editor]");
  await expect(editor).toBeVisible();
  await editor.press("ArrowRight");
  await editor.press("Escape");
  const ask = page.getByRole("dialog", { name: "編集したコードをどうしますか？" });
  await expect(ask).toBeVisible();
  const looks = await dialogButtons(ask);
  // 編集に戻る on the left, then 破棄して閉じる (red outline) and 適用して閉じる (teal fill) on the right.
  expect(looks.map((look) => look.text)).toEqual(["編集に戻る", "破棄して閉じる", "適用して閉じる"]);
  for (const look of looks) expect(look.visible, look.text).toBe(true);
  for (const look of looks) expect(look.weight, look.text).toBe("700");
  expect(looks.map((look) => [look.border, look.background])).toEqual([
    ["rgba(150, 170, 195, 0.28)", "rgba(0, 0, 0, 0)"],
    ["rgba(238, 107, 115, 0.55)", "rgba(0, 0, 0, 0)"],
    ["rgb(66, 216, 198)", "rgb(66, 216, 198)"],
  ]);
  const xs = await ask.locator("button").evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect().x));
  expect(xs[0]!).toBeLessThan(xs[1]!);
  expect(xs[1]!).toBeLessThan(xs[2]!);
  await ask.getByRole("button", { name: "編集に戻る" }).click();
  await expect(ask).toHaveCount(0);
  await expect(editor).toBeVisible();
});

test("P10.0-04 Y moves to the next review card; the run suggestion merges after a confirm", async ({ page }) => {
  await importScenario(page, "melody-track-8");
  const workspace = page.getByTestId("correction-workspace");
  await workspace.getByTestId("correction-suggestion").getByRole("button", { name: "そのままにする" }).click();
  const count = workspace.getByTestId("correction-review-count");
  const before = Number(await count.locator("b").textContent());
  const selected = () => workspace.locator('[data-testid="correction-card"][aria-pressed="true"]').getAttribute("data-card-id");
  await count.click(); // P10.1: nothing is selected on open; the count walks to the first review card
  const firstId = await selected();
  await page.keyboard.press("y");
  await expect(count.locator("b")).toHaveText(String(before - 1));
  expect(await selected()).not.toBe(firstId);

  // plain-8: split, then touch a note of the second half → 「同じ音が続く所が 1 か所」.
  await importScenario(page, "plain-8");
  await selectCard(page, 0);
  await page.getByTestId("correction-review-count").focus();
  await page.keyboard.press("s");
  await page.keyboard.press("ArrowRight");
  await page.getByTestId("correction-mode-edit").click();
  const list = page.getByTestId("correction-note-list");
  await list.getByRole("button", { name: "外す" }).first().click();
  await list.getByRole("button", { name: "戻す" }).first().click();
  const suggestion = page.getByTestId("correction-suggestion");
  await expect(suggestion).toContainText("同じ音が続く所が 1 か所");
  await suggestion.getByTestId("correction-confirm-runs").click();
  await page.getByRole("dialog", { name: "同じ音が続く所をつなぐ" }).getByRole("button", { name: /つなぐ/ }).click();
  await expect(cards(page)).toHaveCount(8);
  await expect(suggestion).toHaveCount(0);
});

// ---- P10.0-05 long songs and narrow screens --------------------------------------------

/** Median ms from an action to two painted frames, over five runs. */
async function timeIt(page: Page, action: "scroll" | "right" | "zoom" | "end"): Promise<number> {
  return page.evaluate(async (kind) => {
    const scroller = document.querySelector<HTMLElement>('[data-testid="correction-timeline-scroll"]')!;
    const frames = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const zoomButtons = [...document.querySelectorAll<HTMLButtonElement>(".lv-cw-bar button")].filter((button) => ["16小節", "4小節"].includes(button.getAttribute("aria-label") ?? ""));
    const runs: number[] = [];
    for (let run = 0; run < 5; run += 1) {
      const t0 = performance.now();
      if (kind === "scroll") scroller.scrollLeft += scroller.clientWidth;
      else if (kind === "right") window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
      else if (kind === "end") window.dispatchEvent(new KeyboardEvent("keydown", { key: run % 2 ? "Home" : "End", bubbles: true }));
      else zoomButtons[run % 2 === 0 ? 1 : 0]!.click();
      await frames();
      runs.push(performance.now() - t0);
    }
    return runs.sort((a, b) => a - b)[2]!;
  }, action);
}

for (const id of ["long-300", "long-300-5k"]) {
  test(`P10.0-05 ${id}: scrolling, → , zoom and End stay quick and draw only the visible part`, async ({ page }) => {
    test.setTimeout(120_000);
    const started = Date.now();
    await importScenario(page, id);
    const workspace = page.getByTestId("correction-workspace");
    await expect(workspace).toBeVisible();
    const openMs = Date.now() - started;
    await workspace.getByTestId("correction-review-count").focus();
    const dom = await workspace.evaluate((element) => element.querySelectorAll("*").length);
    const notes = await workspace.locator(".lv-cw-note").count();
    const scroll = await timeIt(page, "scroll");
    const right = await timeIt(page, "right");
    const zoom = await timeIt(page, "zoom");
    const end = await timeIt(page, "end");
    console.log(`P10.0-05 perf ${id}: open ${openMs}ms, DOM ${dom}, drawn notes ${notes}, scroll ${scroll.toFixed(1)}ms, → ${right.toFixed(1)}ms, zoom ${zoom.toFixed(1)}ms, Home/End ${end.toFixed(1)}ms`);
    test.info().annotations.push({ type: "perf", description: `${id} DOM=${dom} notes=${notes} scroll=${scroll.toFixed(1)} right=${right.toFixed(1)} zoom=${zoom.toFixed(1)} end=${end.toFixed(1)}` });
    expect(dom).toBeLessThan(3000);
    for (const ms of [scroll, right, zoom, end]) expect(ms).toBeLessThan(500);
    // End reaches the last card and shows it.
    await page.keyboard.press("End");
    const last = workspace.locator('[data-testid="correction-card"][aria-pressed="true"]');
    await expect(last).toBeVisible();
    await expect(last).toBeInViewport();
  });
}

test("P10.0-05 Ctrl+wheel keeps the beat under the pointer; the wheel scrolls sideways and stops following", async ({ page }) => {
  await importScenario(page, "long-64");
  const workspace = page.getByTestId("correction-workspace");
  const scroller = workspace.getByTestId("correction-timeline-scroll");
  await scroller.scrollIntoViewIfNeeded();
  const box = (await scroller.boundingBox())!;
  const pointer = { x: box.x + box.width * 0.6, y: box.y + 60 };
  const beatAt = () => scroller.evaluate((element, x) => {
    const px = Number.parseFloat(getComputedStyle(element.firstElementChild!).getPropertyValue("--lv-cw-beat"));
    return (element.scrollLeft + x - element.getBoundingClientRect().left) / px;
  }, pointer.x);
  await scroller.evaluate((element) => { element.scrollLeft = 400; });
  // The beat under the pointer is read once the scroll (and the zoom's own correction) has stopped moving.
  await settleScroll(page, scroller);
  const before = await beatAt();
  await page.mouse.move(pointer.x, pointer.y);
  await page.keyboard.down("Control");
  await page.mouse.wheel(0, -100);
  await page.keyboard.up("Control");
  await expect(workspace.getByRole("radio", { name: "16小節", exact: true })).toHaveAttribute("aria-checked", "false");
  await settleScroll(page, scroller);
  await expect.poll(beatAt).toBeGreaterThan(before - 0.5);
  expect(Math.abs((await beatAt()) - before)).toBeLessThan(0.5);

  // Plain wheel: sideways.
  const left = await scroller.evaluate((element) => element.scrollLeft);
  await page.mouse.wheel(0, 200);
  await expect.poll(() => scroller.evaluate((element) => element.scrollLeft)).toBeGreaterThan(left);

  // While the song plays, a wheel turns following off.
  const followButton = workspace.getByRole("button", { name: "追従", exact: true });
  await expect(followButton).toHaveAttribute("aria-pressed", "true");
  await workspace.getByTestId("correction-play-song").click();
  await expect(workspace.getByTestId("correction-play-song")).toHaveAttribute("aria-pressed", "true");
  await page.mouse.move(pointer.x, pointer.y);
  await page.mouse.wheel(0, 200);
  await expect(followButton).toHaveAttribute("aria-pressed", "false");
  await workspace.getByTestId("correction-play-song").click();
});

test("P10.0-05 at 768x640 the roll shows 160px or more and the closed panel is one line below it", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 640 });
  await importScenario(page, "long-64");
  const workspace = page.getByTestId("correction-workspace");
  const roll = workspace.getByTestId("correction-piano-roll");
  await roll.scrollIntoViewIfNeeded();
  const visible = await roll.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return Math.min(rect.bottom, innerHeight) - Math.max(rect.top, 0);
  });
  expect(visible).toBeGreaterThanOrEqual(160);
  // A name that does not fit shows only its root: no drawn name is clipped (spec 6.2).
  const clipped = await workspace.locator(".lv-cw-card-name").evaluateAll((items) => items
    .filter((item) => item.textContent && item.scrollWidth > item.clientWidth + 1)
    .map((item) => `${item.textContent}/${item.getAttribute("data-full-name")}`));
  expect(clipped).toEqual([]);
  const toggle = workspace.getByTestId("correction-panel-toggle");
  const rollBox = (await roll.boundingBox())!;
  const toggleBox = (await toggle.boundingBox())!;
  expect(toggleBox.y).toBeGreaterThanOrEqual(rollBox.y + rollBox.height);
  expect(toggleBox.height).toBeLessThan(60);
  // Opened: a sheet from the bottom, at most 60% of the window.
  await selectCard(page, 0);
  await toggle.click();
  const panel = workspace.locator(".lv-cw-insp");
  await expect(workspace.getByTestId("correction-inspector")).toBeVisible();
  const panelBox = (await panel.boundingBox())!;
  expect(panelBox.height).toBeLessThanOrEqual(640 * 0.6 + 1);
  expect(Math.round(panelBox.y + panelBox.height)).toBe(640);
  const overflow = await page.evaluate(() => {
    const main = document.querySelector<HTMLElement>("#main-content");
    return Math.max(document.documentElement.scrollWidth - innerWidth, main ? main.scrollWidth - main.clientWidth : 0);
  });
  expect(overflow).toBeLessThanOrEqual(0);
});

// ---- P10.0-06 small layout fixes ------------------------------------------------------

test("P10.0-06 root letters from 14px, segment names stay in view, one row per pitch, file bar on one line", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await importScenario(page, "long-64");
  const workspace = page.getByTestId("correction-workspace");
  const fileBar = workspace.locator(".lv-cw-file");
  expect((await fileBar.boundingBox())!.height).toBeLessThan(56);

  // One row per pitch in 「鳴らす音」.
  const pitches = await workspace.getByTestId("correction-note-list").locator(".lv-cw-nrow-pitch").allTextContents();
  expect(new Set(pitches).size).toBe(pitches.length);

  // Zoomed in and scrolled into the first segment: its name is still on screen.
  await workspace.getByRole("radio", { name: "4小節", exact: true }).click();
  const scroller = workspace.getByTestId("correction-timeline-scroll");
  await scroller.evaluate((element) => { element.scrollLeft = element.clientWidth * 1.2; });
  const name = workspace.getByTestId("correction-segment").first().locator(".lv-cw-segment-name");
  await expect.poll(async () => (await name.boundingBox())!.x).toBeGreaterThanOrEqual((await scroller.boundingBox())!.x - 1);

  // 768: cards at least 22px wide always show something (a root letter at the least).
  await page.setViewportSize({ width: 768, height: 640 });
  await workspace.getByRole("radio", { name: "16小節", exact: true }).click();
  const empty = await workspace.getByTestId("correction-card").evaluateAll((cards) => cards
    .filter((card) => card.getBoundingClientRect().width >= 22 && !card.querySelector(".lv-cw-card-name")?.textContent)
    .length);
  expect(empty).toBe(0);
});

// ---- P10.0-07 fixes from the EXE check -------------------------------------------------

test("P10.1 「押して鳴らす」: on by default, a plain click plays the card, Shift+click does not, and off is remembered", async ({ page }) => {
  await importScenario(page, "plain-8");
  const workspace = page.getByTestId("correction-workspace");
  const cards = workspace.getByTestId("correction-card");
  const playingB = workspace.getByTestId("correction-play-card");
  const toggle = workspace.getByTestId("card-preview-sound-toggle");
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await cards.nth(2).click();
  await expect(playingB).toHaveAttribute("aria-pressed", "true");
  await cards.nth(4).click({ modifiers: ["Shift"] });
  await expect(cards.nth(4)).toHaveAttribute("aria-pressed", "true");
  await expect(playingB).toHaveAttribute("aria-pressed", "false");

  // Off is remembered, and then a click only selects.
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await page.reload();
  await importScenario(page, "plain-8");
  await expect(page.getByTestId("card-preview-sound-toggle")).toHaveAttribute("aria-pressed", "false");
  await page.getByTestId("correction-card").nth(1).click();
  await expect(page.getByTestId("correction-play-card")).toHaveAttribute("aria-pressed", "false");
});

test("P10.0-07 the playhead moves every frame while the song plays", async ({ page }) => {
  await importScenario(page, "plain-8");
  const workspace = page.getByTestId("correction-workspace");
  await workspace.getByTestId("correction-play-song").click();
  const playhead = workspace.getByTestId("correction-playhead");
  await expect(playhead).toBeAttached({ timeout: 10_000 });
  const distinct = await playhead.evaluate((element) => new Promise<number>((resolve) => {
    const seen = new Set<string>();
    const until = performance.now() + 500;
    const sample = () => {
      seen.add((element as HTMLElement).style.transform);
      if (performance.now() < until) requestAnimationFrame(sample);
      else resolve(seen.size);
    };
    requestAnimationFrame(sample);
  }));
  expect(distinct).toBeGreaterThanOrEqual(20);
  await workspace.getByTestId("correction-play-song").click();
});

test("P10.0-07 元に戻す in the right panel, and no 「印はありません」 while a card has a warning", async ({ page }) => {
  await importScenario(page, "plain-8");
  // P10.1: nothing is selected when the workspace opens; pick the first card.
  await selectCard(page, 0);
  const workspace = page.getByTestId("correction-workspace");
  const undoButton = workspace.getByTestId("correction-inspector-undo");
  await expect(undoButton).toBeDisabled();
  // P26 C3 R9-8: the note's remove is 音を直す only.
  await workspace.getByTestId("correction-mode-edit").click();
  const list = workspace.getByTestId("correction-note-list");
  while (await list.getByRole("button", { name: "外す" }).count() > 1) await list.getByRole("button", { name: "外す" }).first().click();
  const inspector = workspace.getByTestId("correction-inspector");
  await expect(inspector).toContainText("2音以上にしてください");
  await expect(inspector).not.toContainText("このカードに要確認の印はありません");
  const before = await workspace.getByTestId("correction-undo").getAttribute("aria-label");
  await undoButton.click();
  await expect(workspace.getByTestId("correction-undo")).not.toHaveAttribute("aria-label", before ?? "");
});

// ---- P10.1 layout and playback --------------------------------------------------------

test("P10.1 the control bar is on top, then 曲全体・小節・区切り・コード・ピアノロール; no bottom play row", async ({ page }) => {
  await importScenario(page, "plain-8");
  const workspace = page.getByTestId("correction-workspace");
  const top = async (locator: ReturnType<Page["locator"]>) => (await locator.boundingBox())!.y;
  const order = [
    await top(workspace.getByTestId("correction-control-bar")),
    await top(workspace.getByTestId("correction-overview")),
    await top(workspace.locator(".lv-cw-ruler")),
    await top(workspace.locator(".lv-cw-segments")),
    await top(workspace.locator(".lv-cw-cards")),
    await top(workspace.getByTestId("correction-piano-roll")),
  ];
  expect([...order].sort((a, b) => a - b)).toEqual(order);
  await expect(workspace.locator(".lv-cw-transport, .lv-cw-tools")).toHaveCount(0);
  // 再生 and 表示 always share the first line of the bar.
  const playY = (await workspace.getByRole("group", { name: "再生" }).boundingBox())!.y;
  const viewY = (await workspace.getByRole("radiogroup", { name: "表示" }).boundingBox())!.y;
  expect(Math.abs(playY - viewY)).toBeLessThan(4);
  // 8 bars sits between 16 and 4.
  const zooms = await workspace.getByRole("radiogroup", { name: "表示" }).getByRole("radio").evaluateAll((radios) => radios.map((radio) => radio.getAttribute("aria-label")));
  expect(zooms).toEqual(["全体", "16小節", "8小節", "4小節"]);
  await workspace.getByRole("radio", { name: "8小節", exact: true }).click();
  await expect(workspace.getByRole("radio", { name: "8小節", exact: true })).toHaveAttribute("aria-checked", "true");
});

test("P10.1 plays from the selected card or from the start; following turns on with every play", async ({ page }) => {
  await importScenario(page, "plain-8");
  const workspace = page.getByTestId("correction-workspace");
  const play = workspace.getByTestId("correction-play-song");
  const follow = workspace.getByTestId("correction-follow");

  // Nothing selected on open: from the start.
  await expect(workspace.getByTestId("correction-inspector-empty")).toContainText("カードを押すと、ここに音と名前が出ます。");
  await expect(play).toHaveAttribute("aria-label", "1.1 から再生（Space）"); // P10.2 §3: the first card in view
  await play.click();
  // V430-W4: the position words are gone; the teal line is the one playhead (2px, the capture roll's colour).
  const playhead = workspace.getByTestId("correction-playhead");
  await expect(playhead).toBeVisible();
  await expect(playhead).toHaveCSS("width", "2px");
  await play.click();

  // A card selected: from that card; following was turned off by hand and comes back on.
  await workspace.getByTestId("correction-card").nth(3).click();
  await expect(play).toHaveAttribute("aria-label", "4.1 から再生（Space）");
  await follow.click();
  await expect(follow).toHaveAttribute("aria-pressed", "false");
  await play.click();
  await expect(follow).toHaveAttribute("aria-pressed", "true");
  // V430-W4: the line starts at the chosen card (bar 4), read from its own translateX.
  const fromBar4 = await workspace.getByTestId("correction-card").nth(3).evaluate((card) => Number.parseFloat((card as HTMLElement).style.left));
  await expect.poll(async () => Number(/translateX\(([-\d.]+)px\)/.exec((await playhead.getAttribute("style")) ?? "")?.[1] ?? "NaN"))
    .toBeGreaterThanOrEqual(fromBar4 - 1);
  await play.click();

  // V430-W1: an empty press in the code mode chooses the card at that place (it used to clear the choice),
  // and no single note sounds.
  const roll = workspace.getByTestId("correction-piano-roll");
  const box = (await roll.boundingBox())!;
  const empty = await page.evaluate(({ x, top, bottom }) => {
    for (let y = top + 3; y < bottom - 3; y += 6) {
      if (!document.elementsFromPoint(x, y).some((element) => element.closest("[data-note-id]"))) return y;
    }
    return undefined;
  }, { x: box.x + box.width - 8, top: box.y, bottom: Math.min(box.y + box.height, 900) });
  await page.mouse.click(box.x + box.width - 8, empty!);
  await expect(workspace.locator('[data-testid="correction-card"][aria-pressed="true"]')).toHaveCount(1);
  // The right end of the roll is the last bar, so the last card is the one chosen (and played from).
  await expect(play).toHaveAttribute("aria-label", "8.1 から再生（Space）");
});

// ---- P10.1 keys and selection ----------------------------------------------------------

test("P10.1 Space plays and stops after any button or checkbox, without pressing it; text keeps its spaces", async ({ page }) => {
  await importScenario(page, "plain-8");
  const workspace = page.getByTestId("correction-workspace");
  const play = workspace.getByTestId("correction-play-song");
  const zoom16 = workspace.getByRole("radio", { name: "16小節", exact: true });
  await workspace.getByRole("radio", { name: "全体", exact: true }).click();
  await zoom16.click();
  await workspace.getByRole("radio", { name: "全体", exact: true }).click(); // focus stays on 全体
  await page.keyboard.press("Space");
  await expect(play).toHaveAttribute("aria-pressed", "true");
  await expect(zoom16).toHaveAttribute("aria-checked", "false"); // the focused option was not chosen again
  await page.keyboard.press("Space");
  await expect(play).toHaveAttribute("aria-pressed", "false");

  const box = workspace.getByTestId("card-preview-sound-toggle");
  await box.click(); // off
  await expect(box).toHaveAttribute("aria-pressed", "false");
  await page.keyboard.press("Space");
  await expect(play).toHaveAttribute("aria-pressed", "true");
  await expect(box).toHaveAttribute("aria-pressed", "false"); // not switched by the Space
  await page.keyboard.press("Space");
  await expect(play).toHaveAttribute("aria-pressed", "false");

  // In a text field Space is a space.
  await page.keyboard.press("Escape"); // the settings menu, still open, covers the panel's top
  await openRecommendedRanges(page);
  await workspace.getByTestId("correction-recommended").getByRole("button").first().click();
  const title = workspace.getByTestId("correction-save-name");
  await title.fill("a");
  await title.press("Space");
  await expect(title).toHaveValue("a ");
  await expect(play).toHaveAttribute("aria-pressed", "false");
});

test("P10.1 no focus ring after a mouse press and Esc; Tab still shows it", async ({ page }) => {
  await importScenario(page, "plain-8");
  const workspace = page.getByTestId("correction-workspace");
  // A ring is a focus-visible element that draws an outline (the workspace itself takes focus without one).
  const ring = () => page.evaluate(() => {
    const active = document.activeElement;
    if (!active || !active.matches(":focus-visible")) return false;
    const style = getComputedStyle(active);
    return style.outlineStyle !== "none" && style.outlineWidth !== "0px";
  });
  await workspace.getByTestId("correction-card").first().click();
  await page.keyboard.press("n");
  await workspace.getByTestId("correction-select-above-line").click();
  await page.keyboard.press("Escape");
  expect(await ring()).toBe(false);
  await workspace.getByRole("radio", { name: "16小節", exact: true }).click();
  await page.keyboard.press("Escape");
  expect(await ring()).toBe(false);
  await page.keyboard.press("Tab");
  expect(await ring()).toBe(true);
});

test("P10.1 selected notes have a bar to act on or stop; the line button turns into 選択をやめる", async ({ page }) => {
  await importScenario(page, "melody-track-8");
  const workspace = page.getByTestId("correction-workspace");
  await workspace.getByTestId("correction-card").first().click();
  await page.keyboard.press("n");
  const lineButton = workspace.getByTestId("correction-select-above-line");
  await expect(lineButton).toContainText("線より上の音を選ぶ");
  await lineButton.click();
  const bar = workspace.getByTestId("correction-selection-bar");
  await expect(bar).toContainText(/\d+音を選択中/);
  await expect(bar.getByRole("button", { name: /外す/ })).toBeVisible();
  await expect(lineButton).toHaveText("選択をやめる（Esc）");
  await bar.getByTestId("correction-selection-clear").click();
  await expect(bar).toHaveCount(0);
  await expect(lineButton).toContainText("線より上の音を選ぶ");
  // The line button stops its own selection too.
  await lineButton.click();
  await lineButton.click();
  await expect(bar).toHaveCount(0);
});

test("P10.1 the save range panel is always there; 範囲を外す is the band's × (V430-W5); recommended ranges fold and stay folded", async ({ page }) => {
  await importScenario(page, "plain-8");
  const workspace = page.getByTestId("correction-workspace");
  const form = workspace.getByTestId("correction-save-form");
  const band = workspace.getByTestId("correction-range-band");
  await expect(form.getByTestId("correction-save-range")).toHaveText("曲全体（1〜8小節）"); // P10.2 addendum 2: no range = the whole song
  await expect(form.getByRole("button", { name: "範囲を外す" })).toHaveCount(0);
  await expect(band).toHaveCount(0);
  // P10.2 addendum 1 §2: 「おすすめの範囲」 starts closed; open and closed are remembered.
  const toggle = workspace.getByTestId("correction-recommended-toggle");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(workspace.getByTestId("correction-recommended")).toHaveCount(0);
  await toggle.click();
  await workspace.getByTestId("correction-recommended").getByRole("button").first().click();
  await expect(band).toBeVisible();
  await expect(workspace.getByTestId("correction-recommended")).toBeVisible(); // still offered with a range
  await band.getByRole("button", { name: "範囲を外す（Esc）" }).click();
  await expect(band).toHaveCount(0);
  await page.reload();
  await importScenario(page, "plain-8");
  await expect(page.getByTestId("correction-recommended-toggle")).toHaveAttribute("aria-expanded", "true");
  await page.getByTestId("correction-recommended-toggle").click();
  await page.reload();
  await importScenario(page, "plain-8");
  await expect(page.getByTestId("correction-recommended-toggle")).toHaveAttribute("aria-expanded", "false");
});

// ---- P10.1 names and tempo ---------------------------------------------------------------

test("P10.1 names follow the notes: automatic changes with a notice, a typed name stays with a suggestion", async ({ page }) => {
  await importScenario(page, "plain-8");
  const workspace = page.getByTestId("correction-workspace");
  await selectCard(page, 0); // C
  const name = workspace.getByTestId("correction-inspector-name");
  await expect(workspace.getByTestId("correction-name-tag")).toHaveText("自動判定");
  await workspace.getByTestId("correction-mode-edit").click();
  await workspace.getByTestId("correction-add-note").click();
  await workspace.getByRole("group", { name: "足す音を選ぶ" }).getByRole("button").nth(10).click(); // B♭
  await expect(name).toHaveText(/^C7/);
  // V430-W6: the notice is the app's toast now, not a line inside the control bar.
  await expect(page.locator(".lv-toast").filter({ hasText: /名前を C7.* にしました（音から）/ })).toBeVisible();
  await expect(workspace.locator('[data-testid="correction-card"][aria-pressed="true"] .lv-cw-card-name')).toHaveAttribute("data-full-name", /^C7/);

  // Typed with F2: stays after a note edit; the notes' reading is offered.
  await workspace.getByTestId("correction-review-count").focus();
  await page.keyboard.press("F2");
  const editor = page.locator("[data-quick-chord-editor]");
  await editor.press("ArrowRight");
  await editor.press("Enter");
  const typed = (await name.textContent())!;
  await expect(workspace.getByTestId("correction-name-tag")).toHaveText("手入力で固定");
  await workspace.getByTestId("correction-note-list").getByRole("button", { name: "外す" }).first().click();
  await expect(name).toHaveText(typed);
  const suggestion = workspace.getByTestId("correction-name-suggestion");
  await expect(suggestion).toContainText("音からの判別：");
  await suggestion.getByRole("button", { name: "このコードにする" }).click();
  await expect(workspace.getByTestId("correction-name-tag")).toHaveText("自動判定");
});

interface SongRequest { type: string; fromBeat: number; bpm: number; notes: { pitch: number; startBeat: number; velocity: number }[] }
/** The last song request (the E2E build keeps it on window; P10.2 §2). */
const songRequest = (page: Page) => page.evaluate(() => (window as unknown as { __lvWorkspaceSong?: SongRequest }).__lvWorkspaceSong!);
const chordAt = (request: SongRequest, beat: number) => request.notes.filter((note) => note.velocity !== 46 && note.startBeat === beat).map((note) => note.pitch).sort((a, b) => a - b);
const clicksOf = (request: SongRequest) => request.notes.filter((note) => note.velocity === 46);

test("P10.2 the song plays the corrected notes: a removed note is not in the song", async ({ page }) => {
  await importScenario(page, "plain-8");
  const workspace = page.getByTestId("correction-workspace");
  const play = workspace.getByTestId("correction-play-song");
  await selectCard(page, 0);
  await play.click();
  const before = await songRequest(page);
  expect(before.type).toBe("notes");
  const chord = chordAt(before, 0);
  expect(chord.length).toBeGreaterThan(2);
  await play.click();

  await workspace.getByTestId("correction-mode-edit").click();
  await workspace.getByTestId("correction-note-list").getByRole("button", { name: "外す" }).first().click();
  await play.click();
  const after = await songRequest(page);
  expect(chordAt(after, 0)).toHaveLength(chord.length - 1);
  // The other cards play as before.
  expect(chordAt(after, 4)).toEqual(chordAt(before, 4));
  await play.click();
});

test("P10.2 the header's metronome clicks in song playback; the workspace has no switch of its own", async ({ page }) => {
  await importScenario(page, "plain-8");
  const workspace = page.getByTestId("correction-workspace");
  const play = workspace.getByTestId("correction-play-song");
  const metronome = page.getByTestId("global-metronome");
  await expect(workspace.getByRole("button", { name: /メトロノーム/ })).toHaveCount(0);
  if (await metronome.getAttribute("aria-pressed") === "true") await metronome.click();

  await play.click();
  expect(clicksOf(await songRequest(page))).toHaveLength(0);
  // Switched on while playing: carries on from the sounding card, now with clicks on the song's beats.
  await metronome.click();
  await expect.poll(async () => clicksOf(await songRequest(page)).length).toBeGreaterThan(0);
  const on = await songRequest(page);
  expect(on.fromBeat % 4).toBe(0); // plain-8: every card starts a bar
  expect(clicksOf(on).filter((click) => click.pitch === 96).every((click) => (click.startBeat + on.fromBeat) % 4 === 0)).toBe(true);
  await expect(play).toHaveAttribute("aria-pressed", "true");
  await play.click();

  // From the middle: the accents stay on the song's bar heads.
  await selectCard(page, 5);
  await play.click();
  const middle = await songRequest(page);
  expect(middle.fromBeat).toBe(20);
  expect(clicksOf(middle)[0]).toMatchObject({ startBeat: 0, pitch: 96 });
  await play.click();
  await metronome.click();
});

test("P10.2 with no card selected the song starts at the first card in view, marked 「▶ ここから」", async ({ page }) => {
  await importScenario(page, "long-64");
  const workspace = page.getByTestId("correction-workspace");
  const scroll = workspace.getByTestId("correction-timeline-scroll");
  const cue = workspace.locator("[data-start-cue]");
  await expect(cue).toHaveCount(1);
  await expect(cue).toHaveAttribute("aria-label", /^1小節1拍/);

  // Wait for the scroll-driven cue update before reading its start label.
  // The old cue can already differ from the card whose head we scroll past.
  const initialCue = (await cue.getAttribute("data-card-id"))!;
  // Scroll so a card's head is just left of the view: the next card is where it starts.
  const passed = await scroll.evaluate((element) => {
    const card = [...element.querySelectorAll<HTMLElement>('[data-testid="correction-card"]')][6]!;
    element.scrollLeft = parseFloat(card.style.left) + 3;
    return card.getAttribute("data-card-id");
  });
  await expect(cue).not.toHaveAttribute("data-card-id", initialCue);
  await expect(cue).not.toHaveAttribute("data-card-id", passed!);
  const label = (await cue.getAttribute("aria-label"))!;
  const [, bar, beat] = /^(\d+)小節(\d+)拍/.exec(label)!;
  await expect(workspace.getByTestId("correction-play-song")).toHaveAttribute("aria-label", `${bar}.${beat} から再生（Space）`);
  await page.locator("body").press("Space");
  // V430-W4: the position words are gone; the teal line is the one playhead.
  const playhead = workspace.getByTestId("correction-playhead");
  await expect(playhead).toBeVisible();
  await expect(playhead).toHaveCSS("width", "2px");
  await expect(cue).toHaveCount(0);
  await page.locator("body").press("Space");
});

test("P10.2 ⏮ and Home go to the start; playing, the song starts over", async ({ page }) => {
  await importScenario(page, "long-64");
  const workspace = page.getByTestId("correction-workspace");
  const scroll = workspace.getByTestId("correction-timeline-scroll");
  const play = workspace.getByTestId("correction-play-song");
  // V411-02 3-1: the words are the button's name; no native title repeats them.
  await expect(workspace.getByTestId("correction-go-start")).toHaveAttribute("aria-label", "曲の先頭へ（Home）");
  expect(await workspace.getByTestId("correction-go-start").getAttribute("title")).toBeNull();

  await scroll.evaluate((element) => { element.scrollLeft = 900; });
  await selectCard(page, 4);
  await workspace.getByTestId("correction-go-start").click();
  await expect(workspace.locator('[data-testid="correction-card"][aria-pressed="true"]')).toHaveCount(0);
  await expect.poll(() => scroll.evaluate((element) => element.scrollLeft)).toBe(0);

  await selectCard(page, 4);
  await play.click();
  expect((await songRequest(page)).fromBeat).toBeGreaterThan(0);
  await page.locator("body").press("Home");
  await expect.poll(async () => (await songRequest(page)).fromBeat).toBe(0);
  await expect(play).toHaveAttribute("aria-pressed", "true");
  // V430-W4: the line goes back to the song's first bar.
  const firstBarEnd = await workspace.getByTestId("correction-card").nth(1).evaluate((card) => Number.parseFloat((card as HTMLElement).style.left));
  await expect.poll(async () => Number(/translateX\(([-\d.]+)px\)/.exec((await workspace.getByTestId("correction-playhead").getAttribute("style")) ?? "")?.[1] ?? "NaN"))
    .toBeLessThan(Math.max(1, firstBarEnd));
  await play.click();
});

test("P10.2 the sounding card looks like Voicing Loop's current card, apart from the selected one; its notes light up", async ({ page }) => {
  await importScenario(page, "plain-8");
  const workspace = page.getByTestId("correction-workspace");
  const cards = workspace.getByTestId("correction-card");
  await selectCard(page, 1);
  const selectedLook = await cards.nth(1).evaluate((element) => getComputedStyle(element).backgroundColor);
  await workspace.getByTestId("correction-play-song").click();
  await expect(cards.nth(1)).toHaveAttribute("data-playing", "");
  await expect(workspace.locator('.lv-cw-note[data-playing]').first()).toBeVisible();
  // Selecting another card while playing does not jump; the two look different.
  await cards.nth(6).click();
  await expect(cards.nth(1)).toHaveAttribute("data-playing", "");
  await expect(cards.nth(6)).not.toHaveAttribute("data-playing", "");
  const playingLook = "rgb(18, 59, 58)"; // --lv-accent-soft
  await expect(cards.nth(1)).toHaveCSS("background-color", playingLook);
  await expect(cards.nth(1).locator(".lv-cw-card-name")).toHaveCSS("color", "rgb(66, 216, 198)"); // --lv-accent
  expect(await cards.nth(6).evaluate((element) => getComputedStyle(element).backgroundColor)).not.toBe(playingLook);
  expect(selectedLook).not.toBe(playingLook);
  // The mark moves on with the song, and goes when it stops.
  await expect(cards.nth(2)).toHaveAttribute("data-playing", "", { timeout: 4000 });
  await expect(workspace.locator('[data-testid="correction-card"][data-playing]')).toHaveCount(1);
  await workspace.getByTestId("correction-play-song").click();
  await expect(workspace.locator("[data-playing]")).toHaveCount(0);
});

// ---- P10.2 choosing, ranges and segments -------------------------------------------------

test("P10.2 a click anywhere on the bar row selects the card on that bar's first beat; dragging it makes a range", async ({ page }) => {
  await importScenario(page, "plain-8");
  const workspace = page.getByTestId("correction-workspace");
  const ruler = workspace.getByTestId("correction-ruler");
  const box = (await ruler.boundingBox())!;
  const barWidth = box.width / 8;
  // Not on the number: the right part of bar 3.
  await page.mouse.move(box.x + barWidth * 2.8, box.y + box.height / 2);
  await page.mouse.click(box.x + barWidth * 2.8, box.y + box.height / 2);
  await expect(workspace.locator('[data-testid="correction-card"][aria-pressed="true"]')).toHaveAttribute("aria-label", /^3小節1拍/);
  await expect(workspace.getByTestId("correction-play-song")).toHaveAttribute("aria-pressed", "false"); // 押して鳴らす does not play from the bar row
  // V430-W5: a sideways drag on the bar row draws the range (the Shift+click is gone).
  await page.mouse.move(box.x + barWidth * 2.5, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + barWidth * 5.5, box.y + box.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect(workspace.getByTestId("correction-range-band")).toBeVisible();
  await expect(workspace.getByTestId("correction-save-range")).toContainText("3〜6小節");
});

test("P10.2 the card menu has no range items; the bar row draws the range and Esc drops it (V430-W5)", async ({ page }) => {
  await importScenario(page, "plain-8");
  const workspace = page.getByTestId("correction-workspace");
  const cards = workspace.getByTestId("correction-card");
  // V430-W5: 「ここから保存する範囲を選ぶ」「この小節を保存する範囲にする」「範囲の選択をやめる」 are gone.
  await cards.nth(1).click({ button: "right" });
  await expect(page.getByRole("menu")).toBeVisible();
  await expect(page.getByRole("menuitem", { name: /保存する範囲/ })).toHaveCount(0);
  await expect(page.getByRole("menuitem", { name: "範囲の選択をやめる" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(cards.nth(1)).not.toHaveAttribute("data-range-from", "true");

  // The drag on the bar row makes it; the words are in the save form.
  const ruler = workspace.getByTestId("correction-ruler");
  const box = (await ruler.boundingBox())!;
  const barWidth = box.width / 8;
  await page.mouse.move(box.x + barWidth * 1.5, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + barWidth * 4.5, box.y + box.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect(workspace.getByTestId("correction-save-range")).toHaveText("2〜5小節（4コード）・ループもこの範囲");
  // P10.3 §1: said to screen readers only; the band is the picture.
  await expect(workspace.getByTestId("correction-announce")).toHaveText("保存する範囲を 2〜5小節（4コード）にしました");
  await expect(page.locator(".lv-toast")).toHaveCount(0);

  // Esc drops the range; the chosen card stays.
  await page.keyboard.press("Escape");
  await expect(workspace.getByTestId("correction-range-band")).toHaveCount(0);
  await expect(workspace.getByTestId("correction-save-range")).toHaveText("曲全体（1〜8小節）");

  // Shift+F10 opens the same menu, which no longer marks 「ここから」.
  await cards.nth(0).focus();
  await page.keyboard.press("Shift+F10");
  await expect(page.getByRole("menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);

  // The piano roll's right-click still removes a note.
  const id = await firstNoteId(page, "harmony");
  const point = await center(rollNote(page, id));
  await page.mouse.move(point.x, point.y);
  await page.mouse.down({ button: "right" });
  await page.mouse.up({ button: "right" });
  await expect(rollNote(page, id)).toHaveAttribute("data-kind", "off");
});

test("P10.2 dragging a segment edge moves the segment border by bars; a press alone makes it the range; undo, not an unsaved change", async ({ page }) => {
  await importScenario(page, "long-64"); // segments of 8 bars, touching: 1–8, 9–16, …
  const workspace = page.getByTestId("correction-workspace");
  const segments = workspace.getByTestId("correction-segment");
  const range = workspace.getByTestId("correction-save-range");
  const edge = workspace.locator('[data-testid="correction-segment-edge"][data-segment-id="segment-0"]');
  await expect(edge).toHaveAttribute("data-edge", "end");
  const barWidth = (await segments.nth(0).boundingBox())!.width / 8;
  const overview = workspace.locator(".lv-cw-ov-seg").first();
  const overviewBefore = (await overview.boundingBox())!.width;

  // A press without moving: the segment becomes the save range.
  await edge.click();
  await expect(range).toContainText("1〜8小節");

  const from = await center(edge);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x - barWidth * 0.7, from.y, { steps: 4 });
  await expect(workspace.getByTestId("correction-segment-tip")).toHaveText("7小節まで");
  await page.mouse.move(from.x - barWidth * 1.1, from.y, { steps: 4 });
  await page.mouse.up();
  // The first segment is 1–7 now, the second 8–16; the range that was the first followed it; the overview too.
  await expect(range).toContainText("1〜7小節");
  await expect.poll(async () => (await overview.boundingBox())!.width).toBeLessThan(overviewBefore - 1);
  await segments.nth(1).click();
  await expect(range).toContainText("8〜16小節");
  await expect(workspace.getByTestId("correction-edit-count")).toContainText("0");

  // Alt+→ on the first segment moves its right edge back; Ctrl+Z undoes it.
  await segments.nth(0).focus();
  await page.keyboard.press("Alt+ArrowRight");
  await segments.nth(1).click();
  await expect(range).toContainText("9〜16小節");
  await page.keyboard.press("Control+z");
  await segments.nth(1).click();
  await expect(range).toContainText("8〜16小節");
  await expect(workspace.getByTestId("correction-edit-count")).toContainText("0");
});

// ---- P10.2 the whole screen, the control bar, the tempo ------------------------------------

test("P10.2 at 1280 the control bar is one line; no review buttons with nothing to review; 「要確認 n / m」 otherwise", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await importScenario(page, "plain-8");
  const workspace = page.getByTestId("correction-workspace");
  const bar = workspace.getByTestId("correction-control-bar");
  await expect(workspace.getByTestId("correction-review-count")).toContainText("0");
  await expect(bar.getByRole("group", { name: "要確認" })).toHaveCount(0);
  await expect(bar).not.toContainText("操作");
  // Every control's middle on one line.
  const middles = await bar.locator("button, input, .lv-cw-time").evaluateAll((items) => items.filter((item) => item.getBoundingClientRect().height > 0).map((item) => item.getBoundingClientRect().top + item.getBoundingClientRect().height / 2));
  expect(Math.max(...middles) - Math.min(...middles)).toBeLessThan(6);
  expect((await bar.boundingBox())!.height).toBeLessThan(52);
  await expect(workspace.locator('.lv-cw-card-sub:has-text("4拍")')).toHaveCount(0); // a one-bar card says no 「4拍」

  await importScenario(page, "melody-track-8");
  const review = page.getByTestId("correction-control-bar").getByRole("group", { name: "要確認" });
  await expect(review).toContainText(/要確認 – \/ \d+/);
  await review.getByRole("button", { name: "次の要確認" }).click();
  await expect(review).toContainText(/要確認 1 \/ \d+/);
});

test("P10.2 the ⚙ menu holds 凡例を出す and the card switch lives in the tool row", async ({ page }) => {
  await importScenario(page, "plain-8");
  const workspace = page.getByTestId("correction-workspace");
  await expect(workspace.getByTestId("correction-legend")).toBeVisible();
  await openSettings(page);
  await expect(workspace.getByTestId("correction-legend-toggle")).toHaveCount(1);
  await workspace.getByTestId("correction-legend-toggle").uncheck();
  await expect(workspace.getByTestId("correction-legend")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(workspace.getByTestId("correction-settings-menu")).toHaveCount(0);
  await page.reload();
  await importScenario(page, "plain-8");
  await expect(page.getByTestId("correction-legend")).toHaveCount(0);
  await openSettings(page);
  await expect(page.getByTestId("correction-restart")).toBeDisabled(); // nothing changed yet
  await page.getByTestId("correction-legend-toggle").check();
  await expect(page.getByTestId("correction-legend")).toBeVisible();
});

test("P10.2 「最初からやり直す」 asks first; 戻る keeps everything, confirming goes back to the import, with no leave question", async ({ page }) => {
  await importScenario(page, "plain-8");
  const workspace = page.getByTestId("correction-workspace");
  await selectCard(page, 0);
  await workspace.getByTestId("correction-mode-edit").click();
  await workspace.getByTestId("correction-note-list").getByRole("button", { name: "外す" }).first().click();
  // V420-UI-3: the tempo is fixed on this screen now, so the second edit is another note.
  await workspace.getByTestId("correction-note-list").getByRole("button", { name: "外す" }).first().click();
  await workspace.getByTestId("correction-segment").first().click();
  await editCount(page, 2);

  await openSettings(page);
  await workspace.getByTestId("correction-restart").click();
  const dialog = page.getByRole("dialog", { name: "最初からやり直しますか？" });
  await expect(dialog).toContainText("Deck に保存した進行は消えません。"); // V432-2 U16: the screen word is Deck now (was Vault)
  await expect(dialog.getByRole("button", { name: "戻る" })).toBeFocused();
  await dialog.getByRole("button", { name: "戻る" }).click();
  await editCount(page, 2);

  await openSettings(page);
  await workspace.getByTestId("correction-restart").click();
  await page.getByRole("dialog", { name: "最初からやり直しますか？" }).getByRole("button", { name: "最初からやり直す" }).click();
  await editCount(page, 0);
  await expect(workspace.getByTestId("correction-save-form")).toHaveAttribute("data-whole"); // no range: the whole song (addendum 2)
  await expect(workspace.getByTestId("correction-inspector-empty")).toBeVisible();
  await expect(workspace.getByTestId("correction-undo")).toBeDisabled(); // the history is empty too
  // Nothing to lose: leaving asks nothing.
  await page.locator('[data-nav="vault"]').click();
  await expect(page.getByRole("dialog", { name: "保存していない変更があります" })).toHaveCount(0);
});

test("P10.2 at 1440x900 the piano roll reaches the bottom; the panel scrolls inside with the save range always in view", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await importScenario(page, "melody-track-8");
  const workspace = page.getByTestId("correction-workspace");
  await workspace.getByTestId("correction-suggestion").getByRole("button", { name: "そのままにする" }).click();
  await selectCard(page, 1);
  const roll = (await workspace.getByTestId("correction-piano-roll").boundingBox())!;
  const legend = (await workspace.getByTestId("correction-legend").boundingBox())!;
  const work = (await workspace.locator(".lv-cw-work").boundingBox())!;
  expect(legend.y - (roll.y + roll.height)).toBeLessThan(24); // the legend right under the roll
  expect(work.y + work.height - (legend.y + legend.height)).toBeLessThan(40); // no big gap under it
  // The page does not scroll; the panel does, and the save range stays in view.
  expect(await page.evaluate(() => document.getElementById("main-content")!.scrollHeight - document.getElementById("main-content")!.clientHeight)).toBeLessThanOrEqual(1);
  const scroller = workspace.locator(".lv-cw-insp-scroll");
  await scroller.evaluate((element) => { element.scrollTop = element.scrollHeight; });
  await expect(workspace.getByTestId("correction-save-form")).toBeInViewport({ ratio: 1 });
  await expect(workspace.getByTestId("correction-inspector")).not.toContainText("要確認の印はありません");
  await expect(workspace.getByTestId("capture-analysis-preset-summary")).not.toContainText(/BPM|小節/);
});

// ---- P10.2 addendum 1: the decided range, the panel order, the chord tones -------------------

test("P10.2 addendum 1: the decided save range is drawn on the bar row whichever way it was chosen (V430-W5)", async ({ page }) => {
  await importScenario(page, "plain-8");
  const workspace = page.getByTestId("correction-workspace");
  const cards = workspace.getByTestId("correction-card");
  const band = workspace.getByTestId("correction-range-band");
  await expect(band).toHaveCount(0);
  await dragSaveRange(page, 2, 5);
  await expect(band).toBeVisible();
  await expect(workspace.getByTestId("correction-save-range")).toHaveText("2〜5小節（4コード）・ループもこの範囲");
  await expect(workspace.getByTestId("correction-overview-range")).toBeVisible();
  await expect(cards.nth(2)).toHaveAttribute("data-in-range", "true");
  await expect(cards.nth(6)).toHaveAttribute("data-out-of-range", "true");
  // Outside the range the cards of the row and the notes of the roll are dimmed.
  await expect(cards.nth(6)).toHaveCSS("opacity", "0.45");
  await expect(workspace.locator('.lv-cw-note[data-out-of-range]').first()).toHaveCSS("opacity", "0.35");

  // The segment band, a recommended range: the same band. The × takes it away.
  await workspace.getByTestId("correction-segment").first().click();
  await expect(band).toBeVisible();
  await expect(workspace.getByTestId("correction-save-range")).toContainText("1〜8小節（8コード）");
  await openRecommendedRanges(page);
  const first = workspace.getByTestId("correction-recommended").getByRole("button").first();
  const label = (await first.locator("b").textContent())!;
  await first.click();
  await expect(workspace.getByTestId("correction-save-range")).toContainText(label.split("小節")[0]);
  await expect(first).toHaveAttribute("aria-current", "true");
  await workspace.getByTestId("correction-range-clear").click();
  await expect(band).toHaveCount(0);
});

test("P26 C9b: a recommended range scrolls its first bar to one bar from the left without sound; pressing it again drops the range", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await importScenario(page, "long-64");
  const workspace = page.getByTestId("correction-workspace");
  await workspace.getByRole("radio", { name: "4小節", exact: true }).click();
  await expect(workspace.getByTestId("card-preview-sound-toggle")).toHaveAttribute("aria-pressed", "true");
  const scroll = workspace.getByTestId("correction-timeline-scroll");
  const width = await scroll.evaluate((element) => element.clientWidth);
  await openRecommendedRanges(page);
  const second = workspace.getByTestId("correction-recommended").getByRole("button").nth(1);
  const startBar = Number((await second.locator("b").textContent())!.match(/^\d+/)![0]);
  await second.click();
  await expect(second).toHaveAttribute("aria-current", "true");
  const expected = await scroll.evaluate((element, bar) => {
    const barPx = parseFloat(getComputedStyle(element.querySelector<HTMLElement>(".lv-cw-canvas")!).getPropertyValue("--lv-cw-bar"));
    return Math.min(element.scrollWidth - element.clientWidth, Math.max(0, (bar - 2) * barPx));
  }, startBar);
  expect(expected).toBeGreaterThan(0);
  await expect.poll(() => scroll.evaluate((element) => element.scrollLeft)).toBeCloseTo(expected, 0);
  expect(await scroll.evaluate((element) => element.clientWidth)).toBe(width); // the zoom stays
  await expect(workspace).toHaveAttribute("data-zoom", "4");
  // The first card is selected, and nothing sounds.
  const picked = workspace.locator('[data-testid="correction-card"][aria-pressed="true"]');
  await expect(picked).toHaveCount(1);
  const barPx = await scroll.evaluate((element) => parseFloat(getComputedStyle(element.querySelector<HTMLElement>(".lv-cw-canvas")!).getPropertyValue("--lv-cw-bar")));
  expect((await picked.boundingBox())!.x - (await scroll.boundingBox())!.x).toBeCloseTo(barPx, -1);
  await expect(workspace.getByTestId("correction-play-card")).toHaveAttribute("aria-pressed", "false");
  await expect(workspace.getByTestId("correction-play-source")).toHaveAttribute("aria-pressed", "false");
  expect(await page.evaluate(() => (window as unknown as { __lvWorkspaceSong?: unknown }).__lvWorkspaceSong)).toBeUndefined();
  await expect(workspace.getByTestId("correction-range-band")).toBeVisible();
  // The chosen one again: no save range (as the band's ×).
  await second.click();
  await expect(workspace.getByTestId("correction-range-band")).toHaveCount(0);
  await expect(second).not.toHaveAttribute("aria-current", "true");
});

test("P10.2 addendum 1: the panel is おすすめ on top, the card in the middle, 保存する範囲 at the bottom", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await importScenario(page, "plain-8");
  const workspace = page.getByTestId("correction-workspace");
  await selectCard(page, 2);
  const toggle = workspace.getByTestId("correction-recommended-toggle");
  const y = async (locator: ReturnType<Page["locator"]>) => (await locator.boundingBox())!.y;
  expect(await y(toggle)).toBeLessThan(await y(workspace.getByTestId("correction-inspector")));
  expect(await y(workspace.getByTestId("correction-inspector"))).toBeLessThan(await y(workspace.getByTestId("correction-save-form")));
  await expect(toggle).toContainText("おすすめの範囲（6）");
  await expect(workspace.getByTestId("correction-save-form").getByTestId("correction-recommended-toggle")).toHaveCount(0);
  await toggle.click();
  const list = workspace.getByTestId("correction-recommended");
  expect(await y(list)).toBeLessThan(await y(workspace.getByTestId("correction-inspector")));
  // At most 35% of the panel; the card stays below it.
  const panel = (await workspace.locator(".lv-cw-insp").boundingBox())!;
  expect((await workspace.locator(".lv-cw-reco").boundingBox())!.height).toBeLessThanOrEqual(panel.height * 0.35 + 1);
});

test("P10.2 addendum 1: chord tones only when they differ; the missing ones are dashed 「＋音」 chips that add the note", async ({ page }) => {
  await importScenario(page, "plain-8");
  const workspace = page.getByTestId("correction-workspace");
  await selectCard(page, 0); // C: C E G, all there
  await expect(workspace.getByTestId("correction-tones")).toHaveCount(0);
  await workspace.getByTestId("correction-mode-edit").click();
  await workspace.getByTestId("correction-note-list").getByRole("button", { name: "外す" }).first().click(); // the top note goes
  const tones = workspace.getByTestId("correction-tones");
  const missing = tones.locator('[data-testid="correction-addable"] button');
  await expect(missing).toHaveCount(1);
  await expect(missing).toHaveText(/^＋[A-G]/);
  await expect(tones.getByRole("heading").locator(".lv-tip")).toHaveAttribute("data-tip", /点線の音は、コードの構成音にあって今の音に無い音です。/);
  await expect(workspace.getByTestId("correction-inspector")).not.toContainText("足すかは耳で");
  await missing.click();
  await expect(workspace.getByTestId("correction-tones")).toHaveCount(0); // added back: no difference
});

// ---- P10.3 checkpoint 1: notices, the gear, the save range's words (V430-W5) --------------------

test("V430-W5: the range's words sit in the save form, right above 名前; the band's × drops it", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await importScenario(page, "plain-8");
  const workspace = page.getByTestId("correction-workspace");
  const form = workspace.getByTestId("correction-save-form");
  await expect(form.getByTestId("correction-save-range")).toHaveText("曲全体（1〜8小節）");
  await workspace.getByTestId("correction-segment").first().click();
  await expect(workspace.getByTestId("correction-range-band")).toBeVisible();
  const words = form.getByTestId("correction-save-range");
  await expect(words).toHaveText("1〜8小節（8コード）・ループもこの範囲");
  const wordsBox = (await words.boundingBox())!;
  const nameBox = (await form.getByTestId("correction-save-name").boundingBox())!;
  expect(wordsBox.y + wordsBox.height).toBeLessThanOrEqual(nameBox.y);
  await workspace.getByTestId("correction-range-clear").click();
  await expect(workspace.getByTestId("correction-range-band")).toHaveCount(0);
  await expect(form.getByTestId("correction-save-range")).toHaveText("曲全体（1〜8小節）");
});

test("P10.3 the range's words are one line in the save form; × or Esc drops it and that is announced", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await importScenario(page, "plain-8");
  const workspace = page.getByTestId("correction-workspace");
  const announce = workspace.getByTestId("correction-announce");
  await dragSaveRange(page, 6, 7);
  await expect(workspace.getByTestId("correction-save-range")).toHaveText("6〜7小節（2コード）・ループもこの範囲");
  await expect(page.locator(".lv-toast")).toHaveCount(0); // nothing written in the bar
  await expect(announce).toHaveText("保存する範囲を 6〜7小節（2コード）にしました");
  await expect(announce).toHaveClass(/sr-only/); // read out, not shown

  await workspace.getByTestId("correction-range-clear").click();
  await expect(workspace.getByTestId("correction-range-band")).toHaveCount(0);
  await expect(announce).toHaveText("保存する範囲を外しました");
  await expect(page.locator(".lv-toast")).toHaveCount(0);

  // Esc drops it too.
  await workspace.getByTestId("correction-segment").first().click();
  await expect(workspace.getByTestId("correction-range-band")).toBeVisible();
  await page.locator("body").press("Escape");
  await expect(workspace.getByTestId("correction-range-band")).toHaveCount(0);

  // C9c: the words live in the save form (not the bar), so a narrow window keeps them whole.
  await page.setViewportSize({ width: 1280, height: 800 });
  await workspace.getByTestId("correction-segment").first().click();
  await expect(workspace.getByTestId("correction-save-range")).toBeVisible();
  await expect(workspace.getByTestId("correction-save-range")).toContainText("ループもこの範囲");
});

test("P10.3 other notices go to the toast and go away by themselves (V430-W6)", async ({ page }) => {
  await importScenario(page, "plain-8");
  const workspace = page.getByTestId("correction-workspace");
  await selectCard(page, 0);
  await workspace.getByTestId("correction-mode-edit").click();
  await workspace.getByTestId("correction-note-list").getByRole("button", { name: "外す" }).first().click();
  await openSettings(page);
  await workspace.getByTestId("correction-restart").click();
  await page.getByRole("dialog", { name: "最初からやり直しますか？" }).getByRole("button", { name: "最初からやり直す" }).click();
  const toast = page.locator(".lv-toast").filter({ hasText: "最初からやり直しました" });
  await expect(toast).toBeVisible();
  await expect(toast).toHaveCount(0, { timeout: 7000 });
});

test("P10.3 the workspace menu is a gear named 「この画面の設定」; the sidebar's 設定 keeps its icon", async ({ page }) => {
  await importScenario(page, "plain-8");
  const gear = page.getByTestId("correction-settings");
  await expect(gear).toHaveAttribute("aria-label", "この画面の設定");
  const gearIcon = await gear.locator("svg").innerHTML();
  await gear.click();
  await expect(page.getByTestId("correction-settings-menu")).toBeVisible();
  // The sidebar's 設定 keeps its own icon: it is not the workspace gear.
  const sidebar = await page.locator('[data-nav="settings"] svg').innerHTML();
  expect(sidebar).not.toBe("");
  expect(sidebar).not.toBe(gearIcon);
});

// ---- P26-C7h (1-8): the 「曲全体」 strip names a segment only where the name fits whole -------------

test("P26-C7h at 1440x900 a 96-bar, 22-segment song names only the segments the name fits in, each inside its own", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  // 20 segments of 4 bars, then 8 and 8; every other segment adds a bass part, so each is its own section.
  const loop = [[60, 64, 67], [57, 60, 64], [53, 57, 60, 65], [55, 59, 62, 65]];
  const piano: { pitch: number; start: number; dur: number }[] = [];
  const bass: { pitch: number; start: number; dur: number }[] = [];
  let bar = 0;
  [...Array<number>(20).fill(4), 8, 8].forEach((length, segment) => {
    for (let index = 0; index < length; index += 1, bar += 1) {
      for (const pitch of loop[bar % 4]!) piano.push({ pitch, start: bar * 4, dur: 4 });
      if (segment % 2) bass.push({ pitch: 36, start: bar * 4, dur: 1 }, { pitch: 36, start: bar * 4 + 2, dur: 1 });
    }
  });
  await openApp(page);
  await openCapture(page);
  await dropMidi(page, buildScenarioMidi({ id: "segments-96", about: "", parts: [{ name: "Piano", program: 0, channel: 0, notes: piano }, { name: "Bass", program: 33, channel: 1, notes: bass }] }), "segments-96.mid");
  await page.getByTestId("pre-analysis-analyze").click();
  const overview = page.getByTestId("correction-overview");
  await expect(overview.locator(".lv-cw-ov-seg")).toHaveCount(22);
  const names = await overview.locator(".lv-cw-ov-seg").evaluateAll((segments) => segments.map((segment) => {
    const name = segment.querySelector<HTMLElement>(".lv-cw-ov-seg-name")!;
    const box = segment.getBoundingClientRect();
    const text = name.getBoundingClientRect();
    return { shown: name.checkVisibility(), left: text.left, right: text.right, segmentLeft: box.left, segmentRight: box.right - parseFloat(getComputedStyle(segment).borderRightWidth) };
  }));
  // Every shown name (with its 4px each side) lies inside its own segment: none is cut off.
  for (const name of names.filter((entry) => entry.shown)) {
    expect(name.left).toBeGreaterThanOrEqual(name.segmentLeft - 0.5);
    expect(name.right).toBeLessThanOrEqual(name.segmentRight + 0.5);
  }
  // The wide segments (8 bars each) show their names; the 4-bar ones are too narrow for theirs.
  expect(names.slice(20).every((entry) => entry.shown)).toBe(true);
  expect(names.some((entry) => !entry.shown)).toBe(true);
  // The lines, the needs-check dots and the view frame stay.
  await expect(overview.locator(".lv-cw-ov-view")).toHaveCount(1);
});

test("C9l: the MIDI capture keys and roll start together, the body does not scroll, and the fitted keys are the R9-11 ends", async ({ page }) => {
  test.setTimeout(180_000);
  await importScenario(page, "melody-track-8");
  const workspace = page.getByTestId("correction-workspace");
  for (const [width, height] of [[1440, 900], [1280, 720]] as const) {
    await page.setViewportSize({ width, height });
    for (const zoom of ["全体", "8小節", "4小節"] as const) {
      await workspace.getByRole("radio", { name: zoom, exact: true }).click();
      await page.waitForTimeout(200);
      const measured = await page.evaluate(() => {
        const body = document.querySelector<HTMLElement>(".lv-cw-body")!;
        const roll = document.querySelector<HTMLElement>(".lv-cw-roll")!;
        const keys = document.querySelector<HTMLElement>(".lv-cw-keys")!;
        const note = document.querySelector<HTMLElement>(".lv-cw-note")!;
        const pitch = Number(note.dataset.pitch);
        const key = document.querySelector<HTMLElement>(`.lv-cw-key[data-midi-note="${pitch}"]`)!;
        const all = [...document.querySelectorAll<HTMLElement>(".lv-cw-key")];
        const center = (element: Element) => { const box = element.getBoundingClientRect(); return (box.top + box.bottom) / 2; };
        return {
          topDiff: Math.abs(keys.getBoundingClientRect().top - roll.getBoundingClientRect().top),
          scrollDiff: body.scrollHeight - body.clientHeight,
          midDiff: Math.abs(center(note) - center(key)),
          count: all.length,
          range: [Number(roll.dataset.rangeMin), Number(roll.dataset.rangeMax)] as const,
          ends: [Number(all[0]!.dataset.midiNote), Number(all[all.length - 1]!.dataset.midiNote)] as const,
        };
      });
      expect(measured.topDiff).toBeLessThanOrEqual(0.5);
      expect(measured.scrollDiff).toBeLessThanOrEqual(1);
      expect(measured.midDiff).toBeLessThanOrEqual(1);
      expect(measured.count).toBe(measured.range[1] - measured.range[0] + 1);
      expect(measured.ends).toEqual([measured.range[1], measured.range[0]]);
    }
  }
});

test("C9k: the MIDI capture roll has the same −/+ (a pitch row grows 2px and returns to 合わせた高さ)", async ({ page }) => {
  test.setTimeout(120_000);
  await importScenario(page, "melody-track-8");
  const workspace = page.getByTestId("correction-workspace");
  const key = workspace.locator(".lv-cw-key").first();
  const grow = workspace.getByTestId("correction-roll-grow");
  const shrink = workspace.getByTestId("correction-roll-shrink");
  await expect(shrink).toBeDisabled();
  const base = (await key.boundingBox())!.height;
  await grow.click();
  await expect.poll(async () => (await key.boundingBox())!.height).toBeCloseTo(base + 2, 0);
  await shrink.click();
  await expect.poll(async () => (await key.boundingBox())!.height).toBeCloseTo(base, 1);
  await expect(shrink).toBeDisabled();
});

test("V410-01-fix-2: a MIDI that cannot be read keeps the edits and the undo history", async ({ page }) => {
  await importScenario(page, "plain-8");
  const workspace = page.getByTestId("correction-workspace");
  await selectCard(page, 0);
  await workspace.getByTestId("correction-mode-edit").click();
  await workspace.getByTestId("correction-add-note").click();
  await workspace.getByRole("group", { name: "足す音を選ぶ" }).getByRole("button").nth(1).click();
  await editCount(page, 1);
  await dropMidi(page, new Uint8Array([1, 2, 3, 4, 5]), "broken.mid");
  // V431b §1: a drop with a result loaded asks; 入れ替える is the old read-it-now path, and it fails.
  await page.getByRole("button", { name: /入れ替える/ }).click();
  // The failed read closes its cover without unmounting the workspace or its history.
  await expect(page.getByTestId("capture-analysis-progress")).toHaveCount(0);
  await expect(workspace).toBeVisible();
  await editCount(page, 1);
  await expect(workspace.getByTestId("correction-note-list")).toContainText("手動で足した音");
  await workspace.getByTestId("correction-undo").click();
  await editCount(page, 0);
});
test("V410-01-fix-2: a later low bass leaves air above the roll's bottom, not a bar on the scrollbar", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await importScenario(page, "plain-8");
  // plain-8's second bar bass is A1, below the first card's C2; the old first-card range stuck it to the bottom.
  const measured = await page.evaluate(() => {
    const notes = [...document.querySelectorAll<HTMLElement>(".lv-cw-note")];
    const low = notes.reduce((left, right) => Number(left.dataset.pitch) <= Number(right.dataset.pitch) ? left : right);
    const bar = low.getBoundingClientRect();
    const body = document.querySelector<HTMLElement>(".lv-cw-body")!.getBoundingClientRect();
    const scroll = document.querySelector<HTMLElement>(".lv-cw-scroll")!.getBoundingClientRect();
    const roll = document.querySelector<HTMLElement>("[data-testid='correction-piano-roll']")!;
    return {
      pitch: Number(low.dataset.pitch),
      barBottom: bar.bottom,
      bodyBottom: body.bottom,
      scrollBottom: scroll.bottom,
      rangeMin: Number(roll.dataset.rangeMin),
      rangeMax: Number(roll.dataset.rangeMax),
      barHeight: bar.height,
    };
  });
  console.log("ROLL_LOW_BASS:", JSON.stringify(measured));
  expect(measured.rangeMin).toBeLessThanOrEqual(measured.pitch - 5);
  expect(measured.rangeMax - measured.rangeMin).toBeGreaterThanOrEqual(24);
  // The lowest bar stays wholly above both the roll's visible bottom and the horizontal scrollbar.
  expect(measured.barBottom).toBeLessThanOrEqual(measured.bodyBottom - 2);
  expect(measured.barBottom).toBeLessThanOrEqual(measured.scrollBottom - 2);
});
// ---- V430-FIX1 §2: a section press goes there, plays it and loops it -----------------------------------------

test("V430-FIX1 §2: a section press scrolls its head one bar from the left, turns the loop on, and ▶ starts at its first card", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  // Two four-bar sections: the bass enters at bar 5, so the analysis finds 区切り1 = 1〜4 and 区切り2 = 5〜8.
  const loop = [[60, 64, 67], [57, 60, 64], [53, 57, 60, 65], [55, 59, 62, 65]];
  const piano = Array.from({ length: 8 }, (_, bar) => loop[bar % 4]!.map((pitch) => ({ pitch, start: bar * 4, dur: 4 }))).flat();
  const bass = [4, 5, 6, 7].map((bar) => ({ pitch: [36, 33, 41, 43][bar % 4]!, start: bar * 4, dur: 4 }));
  await openApp(page);
  await openCapture(page);
  await dropMidi(page, buildScenarioMidi({ id: "v430-fix1-sections-8", about: "", parts: [
    { name: "Piano", program: 0, channel: 0, notes: piano },
    { name: "Bass", program: 33, channel: 1, notes: bass },
  ] }), "v430-fix1-sections-8.mid");
  await expect(page.locator('[data-capture-stage="pre-analysis"]')).toBeVisible();
  await page.getByTestId("pre-analysis-analyze").click();
  await expect(page.locator('[data-capture-stage="result"]')).toBeVisible();
  const workspace = page.getByTestId("correction-workspace");
  const segments = workspace.getByTestId("correction-segment");
  await expect(segments).toHaveCount(2);
  await workspace.getByTestId("correction-zoom-4").click();

  const scroll = workspace.getByTestId("correction-timeline-scroll");
  // The range's first bar sits one bar from the left: bar 5 heads at 4 bars, so scroll to 3 bars (clamped).
  const expected = await scroll.evaluate((element) => {
    const barPx = parseFloat(getComputedStyle(element.querySelector<HTMLElement>(".lv-cw-canvas")!).getPropertyValue("--lv-cw-bar"));
    return Math.min(element.scrollWidth - element.clientWidth, Math.max(0, (5 - 2) * barPx));
  });
  expect(expected).toBeGreaterThan(0);
  await segments.nth(1).click();
  await expect(workspace.getByTestId("correction-save-range")).toHaveText("5〜8小節（4コード）・ループもこの範囲");
  await expect(workspace.getByTestId("correction-loop")).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => scroll.evaluate((element) => element.scrollLeft)).toBeCloseTo(expected, 0);

  // Keep every song request so the wrap can be read: the first lap, then the same head again.
  await page.evaluate(() => {
    const target = window as unknown as { __lvWorkspaceSong?: { fromBeat: number }; __lvV430Starts?: number[] };
    const starts: number[] = [];
    target.__lvV430Starts = starts;
    let current = target.__lvWorkspaceSong;
    Object.defineProperty(target, "__lvWorkspaceSong", {
      configurable: true,
      get: () => current,
      set: (value: { fromBeat: number }) => { starts.push(value.fromBeat); current = value; },
    });
  });
  const cards = workspace.getByTestId("correction-card");
  const play = workspace.getByTestId("correction-play-song");
  await play.click();
  expect((await songRequest(page)).fromBeat).toBe(16); // bar 5 = beat 16
  await expect(cards.nth(4)).toHaveAttribute("aria-label", /^5小節1拍/);
  await expect(cards.nth(4)).toHaveAttribute("data-playing", "");
  // The section is four bars at 120 BPM (8 s); its end brings the song back to its head.
  await expect.poll(async () => page.evaluate(() => (window as unknown as { __lvV430Starts?: number[] }).__lvV430Starts?.length ?? 0), { timeout: 15_000 }).toBeGreaterThanOrEqual(2);
  const starts = await page.evaluate(() => (window as unknown as { __lvV430Starts?: number[] }).__lvV430Starts);
  expect(starts!.slice(0, 2)).toEqual([16, 16]);
  // §2-1: the range's head is where ▶ starts even with ↻ ループ switched off; the range needs no loop for that.
  await play.click();
  await page.evaluate(() => { (window as unknown as { __lvV430Starts?: number[] }).__lvV430Starts!.length = 0; });
  await workspace.getByTestId("correction-loop").click();
  await expect(workspace.getByTestId("correction-loop")).toHaveAttribute("aria-pressed", "false");
  await play.click();
  await expect.poll(async () => page.evaluate(() => (window as unknown as { __lvV430Starts?: number[] }).__lvV430Starts?.[0] ?? -1)).toBe(16);
  await play.click();
});

test("V430-FIX1 §4: in the capture's 確かめる a note dragged up still changes its pitch", async ({ page }) => {
  await importScenario(page, "plain-8");
  const workspace = page.getByTestId("correction-workspace");
  await expect(workspace).toHaveAttribute("data-mode", "check");
  const note = workspace.locator(".lv-cw-note").first();
  await note.scrollIntoViewIfNeeded();
  const before = (await note.getAttribute("data-pitch"))!;
  const box = (await note.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 30, { steps: 5 });
  await page.mouse.up();
  // V430 restored the capture's 確かめる pitch drag; V430-FIX1 §4 keeps it there.
  await expect(note).not.toHaveAttribute("data-pitch", before);
  await expect(note).toHaveAttribute("data-moved", "true");
});
