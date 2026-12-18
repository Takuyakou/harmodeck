import { test, expect, type Page } from "@playwright/test";
import { openDojo, type MidiControl } from "./helpers/p12";

/**
 * v5.1 クイック練習 (コード即応・譜読み) on the Chord Dojo home, and 登録した音 reached from 自分の進行.
 * All input is the synthetic MIDI fixture (`?p12=midi`); the answers are read from the question's data-answer.
 */
const midi = (page: Page, notes: readonly number[], on = true) =>
  page.evaluate(({ notes, on }) => (window as typeof window & { __p12Midi: MidiControl }).__p12Midi.emit(notes, on), { notes: [...notes], on });
const tap = async (page: Page, notes: readonly number[]) => { await midi(page, notes); await midi(page, notes, false); };
const answer = async (page: Page) => JSON.parse((await page.getByTestId("quick-question").getAttribute("data-answer"))!) as number[][];
const view = (page: Page) => page.getByTestId("quick-practice");

/** Plays every pitch class of the current chord, one key at a time (any octave counts). */
async function playChord(page: Page) {
  const id = await page.getByTestId("quick-question").getAttribute("data-question");
  for (const pc of (await answer(page))[0]!) await tap(page, [60 + (pc % 12)]);
  await expect(page.getByTestId("quick-question")).not.toHaveAttribute("data-question", id!);
}

async function openSettingsFromHome(page: Page, mode: "chord" | "read") {
  await page.getByTestId(`home-quick-${mode}`).hover();
  await page.getByTestId(`home-quick-${mode}-options`).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  return dialog;
}

test("コード即応: home → ready → start → answers, pass, pause → result → review and back", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openDojo(page);
  await expect(page.getByTestId("home-quick-chord-secs")).toHaveText("60 秒");
  await page.getByTestId("home-quick-chord").click();
  await expect(view(page)).toHaveAttribute("data-quick-phase", "ready");
  // Before the start, playing only sounds: nothing is counted and the clock stays.
  await tap(page, [60, 64, 67]);
  await expect(page.getByTestId("quick-correct")).toHaveText("—");
  await expect(page.getByTestId("quick-remaining")).toHaveText("1:00");
  await page.keyboard.press("Space");
  await expect(view(page)).toHaveAttribute("data-quick-phase", "run");
  await expect(page.getByTestId("quick-begin")).toHaveCount(0);
  for (let i = 0; i < 3; i++) await playChord(page);
  await expect(page.getByTestId("quick-correct")).toHaveText("3");
  await expect(page.getByTestId("quick-streak")).toHaveText("3");
  await expect(page.getByTestId("quick-rate")).toHaveText("100%");
  await expect(page.getByTestId("quick-streak")).toHaveAttribute("data-burst", "true");
  // A wrong key says so and does not move on.
  const id = await page.getByTestId("quick-question").getAttribute("data-question");
  const tones = (await answer(page))[0]!.map((pc) => pc % 12);
  const wrong = [...Array(12).keys()].find((pc) => !tones.includes(pc))!;
  await tap(page, [60 + wrong]);
  await expect(page.getByTestId("quick-status")).toHaveAttribute("data-kind", "oops");
  await expect(page.getByTestId("quick-streak")).toHaveText("0");
  await expect(page.getByTestId("quick-question")).toHaveAttribute("data-question", id!);
  await page.keyboard.press("ArrowRight");
  await expect(page.getByTestId("quick-question")).not.toHaveAttribute("data-question", id!);
  // Space pauses; the clock stops while paused.
  await page.keyboard.press("Space");
  await expect(view(page)).toHaveAttribute("data-paused", "true");
  const frozen = await page.getByTestId("quick-remaining").textContent();
  await page.waitForTimeout(1200);
  await expect(page.getByTestId("quick-remaining")).toHaveText(frozen!);
  await page.keyboard.press("Space");
  await expect(view(page)).not.toHaveAttribute("data-paused", "true");
  await page.getByTestId("quick-finish").click();
  await expect(view(page)).toHaveAttribute("data-quick-phase", "result");
  await expect(page.getByTestId("quick-result-correct")).toHaveText("3");
  await expect(page.getByTestId("quick-result-skipped")).toHaveText("1");
  await expect(page.getByTestId("quick-result-streak")).toHaveText("3");
  await expect(page.getByTestId("quick-result-rate")).toHaveText("75%");
  await expect(page.getByTestId("quick-award")).toHaveCount(0);
  // Stopped early: no personal best.
  await expect(page.getByTestId("quick-result-best")).toHaveText("—");
  await expect(page.getByTestId("quick-result-note")).toContainText("自己ベストに含めません");
  await expect(page.getByTestId("quick-review-item").first()).toBeVisible();
  await page.getByTestId("quick-review-all").click();
  await expect(view(page)).toHaveAttribute("data-quick-phase", "run");
  await expect(page.getByTestId("quick-remaining")).toHaveText(/^1 \/ \d+$/);
  await page.getByTestId("quick-finish").click();
  await page.getByTestId("quick-again").click();
  await expect(view(page)).toHaveAttribute("data-quick-phase", "ready");
  await page.getByTestId("dojo-back").click();
  await expect(page.getByTestId("dojo-home")).toBeVisible();
  await expect(page.getByTestId("home-quick-chord")).toBeFocused();
});

test("設定: the home gear opens only the settings; cancel keeps, save remembers per mode, focus returns", async ({ page }) => {
  await openDojo(page);
  let dialog = await openSettingsFromHome(page, "chord");
  await dialog.getByRole("radio", { name: "30秒" }).click();
  await dialog.getByRole("button", { name: "キャンセル" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId("home-quick-chord-options")).toBeFocused();
  await expect(page.getByTestId("home-quick-chord-secs")).toHaveText("60 秒");
  dialog = await openSettingsFromHome(page, "chord");
  await expect(dialog.getByRole("radio", { name: "60秒" })).toBeChecked();
  await dialog.getByRole("radio", { name: "30秒" }).click();
  await page.getByTestId("quick-settings-save").click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId("dojo-home")).toBeVisible();
  await expect(page.getByTestId("home-quick-chord-secs")).toHaveText("30 秒");
  await expect(page.getByTestId("home-quick-read-secs")).toHaveText("60 秒");
  dialog = await openSettingsFromHome(page, "read");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId("home-quick-read-options")).toBeFocused();
  // Opened during a run, the settings pause it; cancel goes on, save goes back to the ready screen.
  await page.getByTestId("home-quick-chord").click();
  await expect(page.getByTestId("quick-remaining")).toHaveText("0:30");
  await page.getByTestId("quick-begin").click();
  await page.getByTestId("quick-options").click();
  await expect(view(page)).toHaveAttribute("data-paused", "true");
  await page.getByRole("dialog").getByRole("button", { name: "キャンセル" }).click();
  await expect(view(page)).not.toHaveAttribute("data-paused", "true");
  await page.getByTestId("quick-options").click();
  await page.getByTestId("quick-settings-save").click();
  await expect(view(page)).toHaveAttribute("data-quick-phase", "ready");
});

test("譜読み: a full 30-second run with no hint becomes the personal best for its condition", async ({ page }) => {
  test.setTimeout(90_000);
  await openDojo(page);
  const dialog = await openSettingsFromHome(page, "read");
  await dialog.getByRole("radio", { name: "30秒" }).click();
  await dialog.getByRole("radio", { name: "単音" }).click();
  await page.getByTestId("quick-key-10").click();
  await page.getByTestId("quick-settings-save").click();
  await page.getByTestId("home-quick-read").click();
  await expect(page.getByTestId("quick-ready-key")).toContainText("B♭");
  await page.getByTestId("quick-begin").click();
  for (let i = 0; i < 2; i++) {
    const id = await page.getByTestId("quick-question").getAttribute("data-question");
    for (const group of await answer(page)) await tap(page, group);
    await expect(page.getByTestId("quick-question")).not.toHaveAttribute("data-question", id!);
  }
  await expect(view(page)).toHaveAttribute("data-quick-phase", "result", { timeout: 40_000 });
  await expect(page.getByTestId("quick-result-correct")).toHaveText("2");
  await expect(page.getByTestId("quick-result-best")).toHaveText("2");
  await page.getByTestId("quick-again").click();
  await expect(page.getByTestId("quick-ready-best")).toContainText("2");
});

test("登録した音 opens from 自分の進行 (also with none) and comes back to the same place and focus", async ({ page }) => {
  await openDojo(page);
  await page.getByTestId("home-saved").getByRole("button", { name: "自分の進行" }).click();
  await expect(page.locator(".dojo-saved-empty")).toBeVisible();
  const open = page.getByTestId("saved-open-registered");
  await expect(open).toContainText("0 個");
  await open.click();
  await expect(page.getByRole("heading", { name: "登録した音", exact: true })).toBeVisible();
  await expect(page.locator(".dojo-registered-empty")).toBeVisible();
  await expect(page.getByTestId("dojo-back")).toHaveAttribute("aria-label", "自分の進行へ戻る");
  await page.getByTestId("dojo-back").click();
  await expect(page.getByRole("heading", { name: "自分の進行", exact: true })).toBeVisible();
  await expect(open).toBeFocused();
  await page.getByTestId("dojo-back").click();
  await expect(page.getByTestId("dojo-home")).toBeVisible();
  await expect(page.getByTestId("home-saved").getByRole("button", { name: "自分の進行" })).toBeFocused();
});

test("登録した音 with saved sounds: the list, a practice and back again; narrow widths do not overflow", async ({ page }) => {
  await page.goto("/?p12=midi&p104=normal");
  await page.locator('[data-nav="chord-dojo"]').click();
  await page.getByTestId("home-saved").getByRole("button", { name: "自分の進行" }).click();
  await page.getByTestId("saved-open-registered").click();
  const cards = page.locator(".dojo-list .dojo-card");
  await expect(cards).toHaveCount(4);
  await cards.nth(1).getByRole("button", { name: "これを練習する" }).click();
  await expect(page.locator("[data-dojo-screen=practice]")).toBeVisible();
  await page.getByTestId("dojo-back").click();
  await expect(cards).toHaveCount(4);
  await expect(cards.nth(1).getByRole("button", { name: "これを練習する" })).toBeFocused();
  for (const width of [768, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await page.getByTestId("dojo-back").click();
    await expect(page.getByTestId("saved-open-registered")).toBeVisible();
    expect(await page.locator(".dojo").evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0);
    await page.getByTestId("saved-open-registered").click();
    await expect(cards).toHaveCount(4);
  }
});

test("Space held down starts once; the settings close by ×, Esc and the backdrop and give focus back", async ({ page }) => {
  await openDojo(page);
  await page.getByTestId("home-quick-chord").click();
  await expect(view(page)).toHaveAttribute("data-quick-phase", "ready");
  // A held Space repeats keydown; only the first one starts, the repeats neither pause nor restart.
  await page.keyboard.down("Space");
  await page.keyboard.down("Space");
  await page.keyboard.down("Space");
  await page.keyboard.up("Space");
  await expect(view(page)).toHaveAttribute("data-quick-phase", "run");
  await expect(view(page)).not.toHaveAttribute("data-paused", "true");
  const options = page.getByTestId("quick-options");
  for (const close of ["×", "Escape", "backdrop"] as const) {
    await options.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    if (close === "×") await dialog.getByRole("button", { name: "閉じる" }).click();
    else if (close === "Escape") await page.keyboard.press("Escape");
    else await page.mouse.click(8, 8);
    await expect(dialog).toBeHidden();
    await expect(options, close).toBeFocused();
    await expect(view(page), close).toHaveAttribute("data-quick-phase", "run");
    await expect(view(page), close).not.toHaveAttribute("data-paused", "true");
  }
});

test("譜読み: a clean take earns a record and the next round starts fresh", async ({ page }, info) => {
  await page.clock.install();
  await page.setViewportSize({ width: 768, height: 640 });
  await openDojo(page);
  await page.getByTestId("home-quick-read").click();
  await page.getByTestId("quick-begin").click();
  await expect(page.getByTestId("quick-rate")).toHaveText("—");
  for (let i = 0; i < 5; i++) {
    for (const group of await answer(page)) await tap(page, group);
    await expect(page.getByTestId("quick-streak")).toHaveText(String(i+1));
    await page.clock.runFor(500);
  }
  await expect(page.getByTestId("quick-rate")).toHaveText("100%");
  await expect(page.getByTestId("quick-options")).toBeInViewport({ ratio: 1 });
  await page.screenshot({path: info.outputPath("reading-5.png"), animations:"disabled"});
  await page.clock.fastForward(121000);
  await expect(page.getByTestId("quick-award")).toContainText("PERFECT RECORD");
  await expect(page.getByTestId("quick-result-streak")).toHaveText("5");
  await expect(page.getByTestId("quick-result-rate")).toHaveText("100%");
  await page.screenshot({path: info.outputPath("reading-record.png"), animations:"disabled"});
  await page.getByTestId("quick-again").click();
  await page.getByTestId("quick-begin").click();
  await expect(page.getByTestId("quick-streak")).toHaveText("0");
  await expect(page.getByTestId("quick-rate")).toHaveText("—");
});

test("コード即応: optional chord audio plays on the first and next question only", async ({page},info)=>{
  const level=(ms:number)=>page.evaluate(ms=>(window as unknown as {
    __lvAudioTap:{rms(ms:number):Promise<number>};
  }).__lvAudioTap.rms(ms),ms);
  await page.setViewportSize({width:768,height:640});
  await openDojo(page);
  await page.getByTestId("home-quick-chord").click();
  await page.getByTestId("quick-begin").click();
  expect(await level(420)).toBeLessThan(0.0001);
  await page.getByTestId("quick-options").click();
  const dialog=page.getByRole("dialog");
  await expect(dialog.getByRole("radio",{name:"オフ",exact:true})).toBeChecked();
  await dialog.getByRole("radio",{name:"オン",exact:true}).click();
  await expect(page.getByTestId("quick-settings-save")).toBeInViewport({ratio:1});
  await page.screenshot({path:info.outputPath("chord-audio.png"),animations:"disabled"});
  await page.getByTestId("quick-settings-save").click();
  await expect(dialog).toBeHidden();
  await openDojo(page);
  await openSettingsFromHome(page,"read");
  await expect(dialog.getByText("出題時にコードを鳴らす")).toHaveCount(0);
  await dialog.getByRole("button",{name:"キャンセル"}).click();
  await expect(dialog).toBeHidden();
  await openSettingsFromHome(page,"chord");
  await expect(dialog.getByRole("radio",{name:"オン",exact:true})).toBeChecked();
  await dialog.getByRole("button",{name:"キャンセル"}).click();
  await expect(dialog).toBeHidden();
  await page.getByTestId("home-quick-chord").click();
  await page.getByTestId("quick-begin").click();
  await expect.poll(()=>level(160)).toBeGreaterThan(0.0001);
  await expect(page.getByTestId("quick-correct")).toHaveText("0");
  await page.getByTestId("quick-pause").click();
  await expect.poll(()=>level(100)).toBeLessThan(0.0001);
  await page.getByTestId("quick-pause").click();
  expect(await level(350)).toBeLessThan(0.0001);
  await page.getByTestId("quick-skip").click();
  await expect.poll(()=>level(120)).toBeGreaterThan(0.0001);
  await expect(page.getByTestId("quick-correct")).toHaveText("0");
});
