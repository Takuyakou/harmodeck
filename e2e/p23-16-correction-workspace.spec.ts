import AxeBuilder from "@axe-core/playwright";
import { writeMidi, type MidiEvent } from "midi-file";
import { expect, test, type Page } from "@playwright/test";
import { buildScenarioMidi, p10Scenario } from "../src/testing/p10SyntheticSongs";
import { analyzeCurrentMidi, assertNoHorizontalOverflow, dragSaveRange, dropMidi, openApp, openCapture, chooseTextSetting, waitForSidebarSettled } from "./helpers/app";

/** P23-16: the correction workspace's four points (W1–W7, C1–C5). */

const SIZES = [[1440, 900], [1280, 720], [1024, 768], [768, 640]] as const;
type SongRequest = { fromBeat: number; bpm: number; notes: { startBeat: number }[] };
const songRequest = (page: Page) => page.evaluate(() => (window as unknown as { __lvWorkspaceSong?: SongRequest }).__lvWorkspaceSong);

async function settle(page: Page) {
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await expect(page.locator("[data-sidebar-animating]")).toHaveCount(0);
  await page.evaluate(() => Promise.all((document.getElementById("main-content")?.getAnimations() ?? []).map((animation) => animation.finished.catch(() => undefined))));
}

async function importScenario(page: Page, id: string) {
  await openApp(page);
  await openCapture(page);
  await dropMidi(page, buildScenarioMidi(p10Scenario(id)), `${id}.mid`);
  await page.getByTestId("pre-analysis-analyze").click();
  await expect(page.getByTestId("correction-workspace")).toBeVisible();
}

async function saveText(page: Page, text: string, key: string, name: string) {
  await page.locator('[data-nav="capture"]').click();
  await page.getByTestId("capture-input-mode").getByRole("button", { name: /テキスト/ }).click();
  const capture = page.getByTestId("text-progression-capture");
  await capture.getByTestId("text-progression-input").fill(text);
  await chooseTextSetting(capture, "text-progression-key", key);
  await capture.getByTestId("text-progression-name").fill(name);
  await capture.getByTestId("text-progression-save").click();
  // V410-01: a text save lands in the Vault with the new progression chosen.
  await expect(page.locator("#main-content")).toHaveAttribute("aria-label", "Deck"); // V432-2 U16: the screen word is Deck now (was Vault)
  await expect(page.getByTestId("vault-preview")).toBeVisible();
}

async function openProgressionPage(page: Page) {
  await openApp(page);
  await saveText(page, "| Ebmaj7 | Cm7 | Fm7 Bb7 | Ebmaj7 | Abmaj7 | Gm7 C7 | Fm7 | Bb7 |", "Eb major", "夜のループ");
  await page.locator('[data-nav="vault"]').click();
  await page.locator(".lv-vault-row").first().getByRole("button", { name: /開いて編集/ }).click();
  await expect(page.getByTestId("progression-title")).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
});

test("W1: the playback row is ▶ 再生 · |◀ 最初から · ↻ ループ; ↻ ループ needs a range and then loops it", async ({ page }) => {
  await importScenario(page, "plain-8");
  const workspace = page.getByTestId("correction-workspace");
  const row = workspace.getByRole("group", { name: "再生" });
  const play = row.getByTestId("correction-play-song");
  await expect(play).toHaveText("▶ 再生");
  await expect(row.getByTestId("correction-go-start")).toHaveText("|◀ 最初から");
  const loop = row.getByTestId("correction-loop");
  await expect(loop).toHaveText("↻ ループ");
  await expect(loop).toBeDisabled(); // no range chosen yet
  await expect(loop).toHaveAttribute("aria-pressed", "false"); // off at first in capture, as before (no loop)

  await play.click();
  await expect(play).toHaveText("■ 停止");
  await play.click();
  await expect(play).toHaveText("▶ 再生");

  // A one-bar range (bar 2): V430-FIX1 §2 turns the loop on with the range, and it plays from the range's head
  // and starts over at its end.
  await dragSaveRange(page, 2, 2);
  await expect(workspace.getByTestId("correction-save-range")).toContainText("2小節（1コード）・ループもこの範囲");
  await expect(loop).toBeEnabled();
  await expect(loop).toHaveAttribute("aria-pressed", "true");
  await expect(workspace.getByTestId("correction-range-band")).toBeVisible();
  await play.click();
  const first = (await songRequest(page))!;
  expect(first.fromBeat).toBe(4);
  expect(Math.max(...first.notes.map((note) => note.startBeat))).toBeLessThan(4); // only up to the range's end
  await page.evaluate(() => { (window as unknown as { __lvWorkspaceSong?: unknown }).__lvWorkspaceSong = undefined; });
  await expect.poll(async () => (await songRequest(page))?.fromBeat, { timeout: 6000 }).toBe(4); // started over
  await expect(play).toHaveAttribute("aria-pressed", "true");
  await play.click();
  await expect(play).toHaveAttribute("aria-pressed", "false");
});

test("W1/W2 (answer 1): at 1280 the bar keeps one line; the one 曲 BPM field keeps its number", async ({ page }) => {
  await importScenario(page, "plain-8");
  const workspace = page.getByTestId("correction-workspace");
  const bar = workspace.getByTestId("correction-control-bar");
  const row = workspace.getByRole("group", { name: "再生" });
  const start = row.getByRole("button", { name: "曲の先頭へ（Home）", exact: true });
  const loop = row.getByRole("button", { name: "ループ OFF", exact: true });
  const tempo = row.getByTestId("correction-tempo");
  const oneLine = async () => {
    const middles = await bar.locator("button, input, .lv-cw-time").evaluateAll((items) => items.filter((item) => item.getBoundingClientRect().height > 0).map((item) => item.getBoundingClientRect().top + item.getBoundingClientRect().height / 2));
    expect(Math.max(...middles) - Math.min(...middles)).toBeLessThan(6);
  };

  // 1440: the words as the instruction has them (only 「／ 8小節」 steps aside).
  await expect(start.locator(".lv-playback-word")).toBeVisible();
  await expect(loop.locator(".lv-playback-word")).toBeVisible();
  await expect(tempo).toHaveValue(/^\d+$/);
  await expect(row.locator(".lv-cw-tempo[data-look='header']")).toBeVisible();
  await oneLine();

  for (const height of [800, 720]) {
    await page.setViewportSize({ width: 1280, height });
    await settle(page);
    await expect(start.locator(".lv-playback-word")).toBeVisible();
    await expect(loop.locator(".lv-playback-word")).toBeVisible();
    await expect(start).toContainText("|◀");
    await expect(loop).toContainText("↻");
    await expect(tempo).toBeVisible();
    // R7 keeps its words on the 32×18 switch even in the tight 1280 row.
    await expect(row.getByText("押したら鳴らす", { exact: true })).toBeVisible();
    await expect(workspace.getByTestId("card-preview-sound-toggle")).toBeVisible();
    await expect(workspace.getByTestId("correction-position").locator(".lv-cw-time-total")).toBeHidden();
    await expect(start).toHaveAttribute("aria-label", "曲の先頭へ（Home）");
    // V411-02 3-1 / 3-4-2: no native titles; the loop's words are the shared chip.
    expect(await start.getAttribute("title")).toBeNull();
    expect(await loop.getAttribute("title")).toBeNull();
    await oneLine();
  }
  // V434-RUN C: pressing the one field opens no list; the old 曲/共通 choice is gone.
  await row.locator(".lv-cw-tempo[data-look='header']").click();
  await expect(page.getByTestId("global-bpm-popover")).toHaveCount(0);
  await expect(row.getByTestId("correction-bpm-global")).toHaveCount(0);
  await oneLine();
});

test("W2: a song without a BPM of its own plays at the app-wide BPM, its field shows that BPM, and a typed number becomes the song's", async ({ page }) => {
  await openProgressionPage(page); // a text progression saved without a BPM
  const workspace = page.getByTestId("correction-workspace");
  const tempo = workspace.getByTestId("correction-tempo");
  const play = workspace.getByTestId("correction-play-song");
  const played = () => page.evaluate(() => (window as unknown as { __lvProgressionPlayback?: { request: { bpm: number } } }).__lvProgressionPlayback?.request.bpm);
  await expect(workspace.getByTestId("correction-bpm-global")).toHaveCount(0);
  await expect(tempo).toHaveValue("120"); // the speed it plays at, not 96
  await play.click();
  expect(await played()).toBe(120);
  await play.click();

  // The app-wide BPM changes: the field and the sound follow (answer 2).
  await page.getByTestId("global-bpm-value").dblclick();
  await page.getByTestId("global-bpm-input").fill("100");
  await page.getByTestId("global-bpm-input").press("Enter");
  await expect(tempo).toHaveValue("100");
  await play.click();
  expect(await played()).toBe(100);
  await play.click();

  // A BPM typed in the field becomes the song's: the number stays 90 even as the header moves, and it plays at 90.
  await tempo.fill("90");
  await tempo.press("Enter");
  await expect(tempo).toHaveValue("90");
  await expect(workspace.getByTestId("correction-bpm-global")).toHaveCount(0);
  await page.getByTestId("global-bpm-value").dblclick();
  await page.getByTestId("global-bpm-input").fill("110");
  await page.getByTestId("global-bpm-input").press("Enter");
  await expect(tempo).toHaveValue("90");
  await play.click();
  expect(await played()).toBe(90);
  await play.click();
});

test("W3/C3: the save box has the new song's name; a changed name makes that song; an empty name cannot be saved", async ({ page }) => {
  await importScenario(page, "plain-8");
  const form = page.getByTestId("correction-workspace").getByTestId("correction-save-form");
  const name = form.getByTestId("correction-save-name");
  await expect(name).toHaveAccessibleName("新しい曲の名前");
  await expect(name).toHaveValue("plain-8 · 1–8小節");
  const save = form.getByRole("button", { name: /曲全体を保存/ });
  await name.fill("");
  await expect(save).toBeDisabled();
  // V411-02 3-4-4: the save buttons keep no chip at all; the sr-only note still says it.
  await expect(save.locator(".lv-tip")).toHaveCount(0);
  await expect(form.getByTestId("save-progression-note")).toHaveText("保存すると、外した音は戻せなくなります");
  await name.fill("夜の取り込み");
  await save.click();
  // The form's own name is used; the save lands in the Vault with that progression chosen.
  await expect(page.locator("#main-content")).toHaveAttribute("aria-label", "Deck"); // V432-2 U16: the screen word is Deck now (was Vault)
  await expect(page.getByTestId("vault-preview")).toContainText("夜の取り込み");
  await expect(page.locator(".lv-vault-row").filter({ hasText: "夜の取り込み" })).toHaveCount(1);
});

test("W4: the keys in one line; 「?」 shows them all, Esc and a click outside close it", async ({ page }) => {
  await importScenario(page, "plain-8");
  const help = page.getByTestId("correction-keys-help");
  expect((await help.boundingBox())!.height).toBeLessThan(44);
  const more = help.getByTestId("correction-keys-more");
  await more.click();
  const all = page.getByRole("dialog", { name: "キーの操作" });
  await expect(all).toContainText("小節の行の右クリック：その小節を消して詰める");
  await expect(all).toContainText("ショートカット一覧");
  await page.keyboard.press("Escape");
  await expect(all).toHaveCount(0);
  await expect(more).toBeFocused();
  await more.click();
  await expect(all).toBeVisible();
  await page.getByTestId("correction-piano-roll").click({ position: { x: 5, y: 5 } });
  await expect(all).toHaveCount(0);
});

test("W5/W7/C4: on the progression page — the same row and help, ♯ ♭ candidate names, no name field, whole names at 1280 and no page scroll", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openProgressionPage(page);
  await settle(page);
  const workspace = page.getByTestId("correction-workspace");
  await expect(workspace.getByRole("group", { name: "再生" }).getByTestId("correction-go-start")).toHaveText("|◀ 最初から");
  // V411-01 §3-3: the editor opens with ↻ ループ off, and offers it without a range.
  await expect(workspace.getByTestId("correction-loop")).toHaveAttribute("aria-pressed", "false");
  await expect(workspace.getByTestId("correction-loop")).toBeEnabled();
  await expect(workspace.getByTestId("correction-keys-more")).toBeVisible();
  await expect(workspace.getByTestId("correction-save-name")).toHaveCount(0);
  // W7 ①: a one-bar card's whole name; nothing clipped.
  await expect(workspace.getByTestId("correction-card").first().locator(".lv-cw-card-name")).toHaveText("E♭maj7");
  const clipped = await workspace.locator(".lv-cw-card-name").evaluateAll((names) => names.filter((name) => (name as HTMLElement).offsetWidth > 0 && name.scrollWidth > name.clientWidth + 0.5).map((name) => name.textContent));
  expect(clipped).toEqual([]);
  // P26 C3: the legend's last item stays inside the timeline at 1280 (the 340px panel leaves 660px).
  const legend = workspace.locator(".lv-cw-legend");
  expect(await legend.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
  await expect(legend).toContainText("外した音（破線）");
  // W7 ②: the page does not scroll up and down.
  const main = await page.locator("#main-content").evaluate((element) => [element.scrollHeight, element.clientHeight]);
  expect(main[0]).toBeLessThanOrEqual(main[1]!);
  // W5: the names to change to, shown as chord names (♭, no 「b」).
  await workspace.getByTestId("correction-card").first().click();
  const names = workspace.getByTestId("correction-name-candidates").locator(".lv-cw-alt-name");
  await expect(names.first()).toHaveClass(/lv-chordname/);
  const texts = await names.allTextContents();
  expect(texts.length).toBeGreaterThan(0);
  for (const text of texts) expect(text, text).not.toMatch(/[A-G]b|#/);
  expect(texts.some((text) => text.includes("♭"))).toBe(true);
});

test("V411-01 §3-3: ↻ ループ starts off, loops a two-bar progression with no range, and the stop reads rose", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp(page);
  await saveText(page, "| Ebmaj7 | Cm7 |", "Eb major", "短いループ");
  await page.locator('[data-nav="vault"]').click();
  await page.locator(".lv-vault-row").first().getByRole("button", { name: /開いて編集/ }).click();
  const workspace = page.getByTestId("correction-workspace");
  const loop = workspace.getByTestId("correction-loop");
  const play = workspace.getByTestId("correction-play-song");
  await expect(loop).toHaveAttribute("aria-pressed", "false");
  await expect(loop).toBeEnabled();
  await loop.click();
  await expect(loop).toHaveAttribute("aria-pressed", "true");
  await play.click();
  await expect(play).toHaveText("■ 停止");
  // V411-01 §3-1: the workspace's stop action is the Vault's rose, not the teal play colour. Step off the button
  // first: its hover shade is a different rose.
  await page.mouse.move(2, 2);
  await expect(play).toHaveCSS("color", "rgb(254, 205, 211)");
  const first = (await songRequest(page))!;
  expect(first.fromBeat).toBe(0);
  await page.evaluate(() => { (window as unknown as { __lvWorkspaceSong?: unknown }).__lvWorkspaceSong = undefined; });
  // The span wraps at its own end (2 bars at 120 BPM = 4 s), without waiting for the 1.1 s release tail.
  await expect.poll(async () => (await songRequest(page))?.fromBeat, { timeout: 10_000 }).toBe(0);
  await play.click();
  await expect(play).toHaveAttribute("aria-pressed", "false");
});

test("W6: a thin card's middle selects it; no 「＋」 is drawn beside a thin card", async ({ page }) => {
  await page.goto("/?p104=long");
  await page.locator('[data-nav="vault"]').click();
  await page.locator(".lv-vault-row").filter({ hasText: "P10.4 合成曲" }).first().getByRole("button", { name: /開いて編集/ }).click();
  const workspace = page.getByTestId("correction-workspace");
  await workspace.getByRole("radio", { name: "全体", exact: true }).click();
  await settle(page);
  const thin = workspace.locator('[data-chord-card][data-size="bare"], [data-chord-card][data-size="tiny"]');
  expect(await thin.count()).toBeGreaterThan(0);
  const blocked = await thin.evaluateAll((cards) => cards.filter((card) => {
    const box = card.getBoundingClientRect();
    if (box.right <= 0 || box.left >= window.innerWidth) return false;
    return document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2) !== card;
  }).length);
  expect(blocked).toBe(0);
  const last = workspace.locator("[data-progression-card-stage] [data-chord-card]").last();
  await last.click();
  await expect(last).toHaveAttribute("aria-pressed", "true");
  const insertsOverThin = await workspace.locator(".lv-cw-insert").evaluateAll((buttons) => buttons.filter((button) => {
    const box = button.getBoundingClientRect();
    return [...document.querySelectorAll<HTMLElement>('[data-chord-card][data-size="bare"], [data-chord-card][data-size="tiny"]')]
      .some((card) => { const c = card.getBoundingClientRect(); return box.right > c.left && box.left < c.right; });
  }).length);
  expect(insertsOverThin).toBe(0);
});

test("C5: four sizes, no horizontal overflow, no serious or critical axe findings; Space still plays and stops", async ({ page }) => {
  await importScenario(page, "plain-8");
  const workspace = page.getByTestId("correction-workspace");
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height });
    await settle(page);
    await assertNoHorizontalOverflow(page);
    const result = await new AxeBuilder({ page: page as never }).include('[data-testid="correction-workspace"]').withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    const blocking = result.violations.filter((violation) => violation.impact === "serious" || violation.impact === "critical");
    expect(blocking.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(" ")).slice(0, 3).join(", ")}`), `${width}x${height}`).toEqual([]);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await workspace.getByTestId("correction-follow").focus();
  await page.keyboard.press("Space");
  await expect(workspace.getByTestId("correction-play-song")).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Space");
  await expect(workspace.getByTestId("correction-play-song")).toHaveAttribute("aria-pressed", "false");
});

// ---- P15-02, P25-07 F1 and P25-08 L4: moved here from their own spec files (P26 B3). ----

/**
 * P15-02 「このパートを線で分ける」 through the product: chords and a melody far above them in one
 * track; the line is drawn, the analysis leaves the notes above it out, and the correction workspace
 * shows them again as unused melody.
 */
const CHORDS = [
  { lh: [48, 55], rh: [64, 71], top: [86, 89, 93, 89] },
  { lh: [45, 52], rh: [60, 67], top: [83, 86, 89, 86] },
  { lh: [50, 57], rh: [65, 72], top: [88, 91, 95, 91] },
  { lh: [43, 50], rh: [59, 65], top: [81, 84, 88, 84] },
];

function song(): Uint8Array {
  const events: Array<{ at: number; e: MidiEvent }> = [];
  const add = (pitch: number, start: number, dur: number, vel: number) => {
    events.push({ at: Math.round(start * 480), e: { deltaTime: 0, type: "noteOn", channel: 0, noteNumber: pitch, velocity: vel } });
    events.push({ at: Math.round((start + dur) * 480) - 1, e: { deltaTime: 0, type: "noteOff", channel: 0, noteNumber: pitch, velocity: 0 } });
  };
  for (let bar = 0; bar < 8; bar += 1) {
    const chord = CHORDS[bar % 4]!;
    for (const pitch of [...chord.lh, ...chord.rh]) add(pitch, bar * 4, 4, 70);
    chord.top.forEach((pitch, index) => add(pitch, bar * 4 + index, 1, 100 + index));
  }
  events.sort((a, b) => a.at - b.at);
  let last = 0;
  const track: MidiEvent[] = [
    { deltaTime: 0, meta: true, type: "setTempo", microsecondsPerBeat: 500_000 },
    { deltaTime: 0, meta: true, type: "timeSignature", numerator: 4, denominator: 4, metronome: 24, thirtyseconds: 8 },
    { deltaTime: 0, type: "programChange", channel: 0, programNumber: 0 },
  ];
  for (const { at, e } of events) {
    track.push({ ...e, deltaTime: at - last } as MidiEvent);
    last = at;
  }
  track.push({ deltaTime: 0, meta: true, type: "endOfTrack" });
  return Uint8Array.from(writeMidi({ header: { format: 0, numTracks: 1, ticksPerBeat: 480 }, tracks: [track] }));
}

test("線を引いて解析すると、線より上の音が「使わない」メロディとして進行エディタに出る", async ({ page }) => {
  await openApp(page);
  await openCapture(page);
  await dropMidi(page, song(), "chords-and-melody.mid");
  await expect(page.getByTestId("pre-analysis-workspace")).toBeVisible();

  await page.getByTestId("pre-analysis-split-start").click();
  await expect(page.getByTestId("pre-analysis-split-pitch")).toHaveText("A5");
  await expect(page.getByTestId("pre-analysis-split-none")).toHaveCount(0);
  // P23-12 A5: the row of chips counts the parts; what the line does is the chip's tooltip.
  await expect(page.getByTestId("pre-analysis-summary")).toContainText("コード 1");
  await expect(page.getByTestId("pre-analysis-summary")).toContainText("メロディ 1");
  // V411-02 §5-3-1: the names behind the chip are the shared chip now.
  const chipTitles = await page.getByTestId("pre-analysis-summary").locator("[data-role]").evaluateAll(
    (chips) => chips.map((chip) => chip.querySelector(".lv-tip")?.getAttribute("data-tip") ?? chip.getAttribute("title") ?? "").join(" "),
  );
  expect(chipTitles).toContain("解析には使わない");

  await analyzeCurrentMidi(page);
  await expect(page.getByTestId("capture-analysis-preset-summary")).toContainText("線で分けたパートあり");
  // The notes above the line are back, as unused melody notes.
  await expect.poll(() => page.locator('.lv-cw-note[data-kind="melody"]').count()).toBeGreaterThan(0);
  // …and the chords are the chords of the song, not the melody's tensions.
  await expect(page.getByTestId("correction-workspace")).toContainText("Cmaj7");
});

test("線を引かなければ、これまでと同じ（線の道具は出ているだけ）", async ({ page }) => {
  await openApp(page);
  await openCapture(page);
  await dropMidi(page, song(), "no-line.mid");
  await expect(page.getByTestId("pre-analysis-split-start")).toBeVisible();
  await analyzeCurrentMidi(page);
  await expect(page.getByTestId("capture-analysis-preset-summary")).not.toContainText("線で分けたパートあり");
  await expect(page.locator('.lv-cw-note[data-kind="melody"]')).toHaveCount(0);
});

/**
 * R6 groups can differ in height. Compare centers, not top edges.
 */
async function rowsOf(page: Page) {
  return page.evaluate(() => {
    const bar = document.querySelector(".lv-cw-bar") as HTMLElement | null;
    if (!bar) return undefined;
    const groups = [...bar.querySelectorAll(".lv-cw-group")].map((group) => group.getBoundingClientRect()).filter((box) => box.height > 0);
    const centers = groups.map((box) => box.top + box.height / 2);
    const frame = bar.getBoundingClientRect();
    return {
      spread: Math.max(...centers) - Math.min(...centers),
      fits: groups.length > 0 && groups.every((box) => box.left >= frame.left && box.right <= frame.right + 1 && box.bottom <= frame.bottom + 1),
      height: Math.round(bar.getBoundingClientRect().height),
      positionVisible: (() => {
        const time = bar.querySelector(".lv-cw-time") as HTMLElement | null;
        const box = time?.getBoundingClientRect();
        return Boolean(box && box.width > 0 && box.height > 0);
      })(),
    };
  });
}

async function openWorkspace(page: Page) {
  await openApp(page);
  await openCapture(page);
  await dropMidi(page, buildScenarioMidi(p10Scenario("melody-track-8")), "p25-f1.mid");
  await page.getByTestId("pre-analysis-analyze").click();
  await expect(page.getByTestId("correction-workspace")).toBeVisible();
  const closeButtons = page.locator("[data-toast-tone] .lv-toast-close");
  while (await closeButtons.count() > 0) await closeButtons.first().click();
}

test("P25-07 F1: tools fit in two rows at 1280×720, with the review buttons or a range chip", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await openWorkspace(page);
  await waitForSidebarSettled(page);

  // With the 要確認 buttons (the fixture has review cards).
  await page.getByTestId("correction-control-bar").getByRole("button", { name: "次の要確認" }).click();
  await expect(page.locator('[data-testid="correction-card"][data-review][aria-pressed="true"]')).toHaveCount(1);
  const review = await rowsOf(page);
  expect(review!.fits).toBe(true);
  expect(review!.spread).toBeLessThan(43);

  // With a save range as well (V430-W5: the band, not a chip in the bar).
  const panelToggle = page.getByTestId("correction-panel-toggle");
  if (await panelToggle.isVisible()) await panelToggle.click();
  const recoToggle = page.getByTestId("correction-recommended-toggle");
  if (await recoToggle.getAttribute("aria-expanded") !== "true") await recoToggle.click();
  await page.getByTestId("correction-recommended").getByRole("button").first().click();
  await expect(page.getByTestId("correction-range-band")).toBeVisible();
  const chip = await rowsOf(page);
  expect(chip!.fits).toBe(true);
  expect(chip!.height).toBe(review!.height);
  // The wider R6 transport and review tools wrap once.
  expect(chip!.height).toBeLessThanOrEqual(92);
});

test("P25-07 F1: 1440 keeps the reading it had (one row)", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  // The compressed step belongs to 1280 only: at 1440 the bar keeps its full words and the position.
  await openApp(page);
  await openCapture(page);
  await dropMidi(page, buildScenarioMidi(p10Scenario("plain-8")), "p25-f1-1440.mid");
  await page.getByTestId("pre-analysis-analyze").click();
  await expect(page.getByTestId("correction-workspace")).toBeVisible();
  await waitForSidebarSettled(page);
  const rows = await rowsOf(page);
  expect(rows!.spread).toBeLessThan(6);
  expect(rows!.height).toBeLessThanOrEqual(50);
});

/** P25-08 L4: the 「音の出どころ」 row with 「形 ▼」 stays one line, without a horizontal scroll. */
for (const [width, height] of [[1280, 720], [1440, 900], [1920, 1080]] as const) {
  test(`L4: the source row is one line at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/?p527Status=p533-rules");
    await page.evaluate(() => document.fonts.ready);
    await page.locator('[data-nav="voicing-loop"]').click();
    const row = page.getByTestId("voicing-loop-controls-row");
    await expect(page.getByTestId("voicing-loop-shape-button")).toBeVisible();
    const lines = await row.evaluate((node) => {
      const box = node.getBoundingClientRect();
      const outside = [...node.children].filter((child) => (child as HTMLElement).offsetParent !== null).filter((child) => {
        const rect = child.getBoundingClientRect();
        const middle = rect.top + rect.height / 2;
        return rect.width > 0 && (middle < box.top || middle > box.bottom);
      }).length;
      return { height: box.height, outside, overflow: node.scrollWidth - node.clientWidth };
    });
    // One line: the row keeps its single-line height (38px) and every part sits inside it.
    expect(lines.height).toBeLessThanOrEqual(40);
    expect(lines.outside).toBe(0);
    expect(lines.overflow).toBeLessThanOrEqual(1);
    await assertNoHorizontalOverflow(page);
    // The words on the row: 覚える / 思い出す (their explanation is the shared hover chip). P25-16 N7 moved なめらかにつなぐ into 「形 ▼」.
    await expect(row.getByRole("button", { name: "覚える（Voicing表示）" })).toHaveText("覚える");
    await expect(row.getByRole("button", { name: "覚える（Voicing表示）" }).locator(".lv-tip")).toHaveAttribute("data-tip", "カードに押さえ方(Voicing)を出して覚える");
    await expect(row.getByRole("button", { name: "思い出す（コード名のみ）" }).locator(".lv-tip")).toHaveAttribute("data-tip", "カードにはコード名だけを出して、押さえ方を思い出す");
  });
}

test("C9k: the roll's −/+ add 2px to a pitch row (the note stops at 24px), taller rows scroll, and 最初から returns to the fitted height", async ({ page }) => {
  test.setTimeout(120_000);
  await importScenario(page, "plain-8");
  const workspace = page.getByTestId("correction-workspace");
  const key = workspace.locator(".lv-cw-key").first();
  const note = workspace.locator(".lv-cw-note").first();
  const grow = workspace.getByTestId("correction-roll-grow");
  const shrink = workspace.getByTestId("correction-roll-shrink");
  const zoomGroup = workspace.locator(".lv-cw-roll-zoom");
  const label = workspace.locator(".lv-cw-legend-lead > span").last();
  const zoomBox = (await zoomGroup.boundingBox())!;
  const labelBox = (await label.boundingBox())!;
  expect(Math.round(labelBox.x - (zoomBox.x + zoomBox.width))).toBe(12);
  await expect(shrink).toBeDisabled();
  const baseKey = (await key.boundingBox())!.height;
  const baseNote = (await note.boundingBox())!.height;
  await grow.click();
  await expect.poll(async () => (await key.boundingBox())!.height).toBeCloseTo(baseKey + 2, 0);
  await expect.poll(async () => (await note.boundingBox())!.height).toBeCloseTo(baseNote + 2, 0);
  const body = workspace.locator(".lv-cw-body");
  const start = await body.evaluate((element) => element.scrollTop);
  await workspace.getByTestId("correction-piano-roll").hover();
  await page.mouse.wheel(0, 160);
  await expect.poll(() => body.evaluate((element) => element.scrollTop)).toBeGreaterThan(start);
  for (let index = 0; index < 20 && !(await grow.isDisabled()); index += 1) await grow.click();
  expect((await note.boundingBox())!.height).toBeCloseTo(24, 0);
  for (let index = 0; index < 20 && !(await shrink.isDisabled()); index += 1) await shrink.click();
  await expect(shrink).toBeDisabled();
  expect((await key.boundingBox())!.height).toBeCloseTo(baseKey, 1);
  expect((await note.boundingBox())!.height).toBeCloseTo(baseNote, 1);
  await grow.click();
  await workspace.getByTestId("correction-mode-edit").click();
  await note.click();
  // A real edit enables 「最初からやり直す」 (the capture workspace has no saved page to reset by itself).
  await workspace.getByTestId("correction-add-note").click();
  await workspace.getByRole("group", { name: "足す音を選ぶ" }).getByRole("button").nth(2).click();
  await workspace.getByTestId("correction-settings").click();
  await workspace.getByTestId("correction-restart").click();
  await page.getByRole("dialog").getByRole("button", { name: "最初からやり直す" }).click();
  await expect.poll(async () => (await key.boundingBox())!.height).toBeCloseTo(baseKey, 1);
  expect((await note.boundingBox())!.height).toBeCloseTo(baseNote, 1);
});

test("C9l: the keys and the roll start together, the body does not scroll, and the fitted keys are the R9-11 ends (detail, 1440/1280 × 全体/8/4)", async ({ page }) => {
  test.setTimeout(180_000);
  await openProgressionPage(page);
  for (const [width, height] of [[1440, 900], [1280, 720]] as const) {
    await page.setViewportSize({ width, height });
    for (const zoom of ["全体", "8小節", "4小節"] as const) {
      await page.getByRole("radio", { name: zoom, exact: true }).click();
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

test("C6: the MIDI intake opens at the widest scale where 80% of the card names are whole", async ({ page }) => {
  test.setTimeout(120_000);
  await importScenario(page, "long-64");
  const workspace = page.getByTestId("correction-workspace");
  const zoom = await workspace.getAttribute("data-zoom");
  expect(["16", "8", "4"]).toContain(zoom);
  const names = await workspace.locator("[data-testid='correction-card'] .lv-cw-card-name").evaluateAll((nodes) => {
    const shown = nodes.filter((node) => node.getBoundingClientRect().width > 0);
    return { shown: shown.length, whole: shown.filter((node) => (node.textContent ?? "") !== "" && !(node.textContent ?? "").endsWith("…")).length };
  });
  expect(names.shown).toBeGreaterThan(0);
  expect(names.whole / names.shown).toBeGreaterThanOrEqual(0.8);
  console.log("C6_ZOOM:", zoom, JSON.stringify(names));
  // The narrow cards leave out the degree / 「N拍」 instead of widening the song for them.
  const subPartsHidden = await workspace.locator("[data-testid='correction-card'][data-size='narrow'] .lv-cw-card-sub > span:not(.lv-cw-flag)").evaluateAll((nodes) => nodes.every((node) => getComputedStyle(node).display === "none"));
  expect(subPartsHidden).toBe(true);
});

test("C12v: the reason box's accent button takes the same amber as the suggestion box", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp(page);
  // The analyzer merges the synthetic same-chord split, so the box is probed with the real classes.
  const colours = await page.evaluate(() => {
    const make = (boxClass: string) => {
      const box = document.createElement("div");
      box.className = boxClass;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "lv-cw-btn";
      button.dataset.kind = "accent";
      button.textContent = "次とつなぐ";
      box.append(button);
      document.body.append(box);
      const style = getComputedStyle(button);
      const result = { color: style.color, border: style.borderTopColor };
      box.remove();
      return result;
    };
    const probe = document.createElement("span");
    probe.style.color = "var(--lv-warning)";
    document.body.append(probe);
    const warning = getComputedStyle(probe).color;
    probe.remove();
    return { reason: make("lv-cw-reason"), suggestion: make("lv-cw-suggestion"), warning };
  });
  expect(colours.reason.color).toBe(colours.warning);
  expect(colours.reason.border).toBe("rgba(242, 193, 78, 0.55)");
  expect(colours.reason).toEqual(colours.suggestion);
});

test("C12u: the legend's − lines up with the ? below it", async ({ page }) => {
  test.setTimeout(180_000);
  const measure = async (label: string) => {
    const minus = page.locator(".lv-cw-legend .lv-cw-roll-zoom button").first();
    const more = page.getByTestId("correction-keys-more");
    await expect(minus, label).toBeVisible();
    await expect(more, label).toBeVisible();
    const [left, moreBox] = await Promise.all([minus.boundingBox(), more.boundingBox()]);
    expect(Math.abs(left!.x - moreBox!.x), label).toBeLessThanOrEqual(1);
  };
  for (const [width, height] of [[1440, 900], [1280, 720]] as const) {
    await page.setViewportSize({ width, height });
    await openProgressionPage(page);
    await measure(`progression ${width}`);
  }
  for (const [width, height] of [[1440, 900], [1280, 720]] as const) {
    await page.setViewportSize({ width, height });
    await importScenario(page, "plain-8");
    await measure(`capture detail ${width}`);
  }
});

test("C12t: the align-notes checkbox explains what it does", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openProgressionPage(page);
  const checkbox = page.getByRole("checkbox", { name: "鳴らす音も作り直す" });
  const hint = page.getByTestId("correction-align-notes-hint");
  await expect(checkbox).toBeVisible();
  await expect(checkbox).toBeChecked();
  // V410-01-fix-2: the native blue box is replaced by the app's rounded teal check.
  await expect(checkbox).toHaveCSS("appearance", "none");
  await expect(checkbox).toHaveCSS("border-radius", "4px");
  await expect(hint).toHaveText("候補を選ぶと音も作り直します");
  // V410-02: the mark is always in the box (opacity only), so ON/OFF/ON moves neither row nor hint nor chips.
  const geometry = () => page.evaluate(() => {
    const row = document.querySelector<HTMLElement>(".lv-cw-align .lv-cw-check")!.getBoundingClientRect();
    const hintBox = document.querySelector<HTMLElement>("[data-testid='correction-align-notes-hint']")!.getBoundingClientRect();
    const alts = document.querySelector<HTMLElement>("[data-testid='correction-name-candidates']")!.getBoundingClientRect();
    return { rowTop: row.top, rowWidth: row.width, rowHeight: row.height, hintTop: hintBox.top, hintWidth: hintBox.width, altsWidth: alts.width };
  });
  const on = await geometry();
  await checkbox.click();
  await expect(hint).toHaveText("通常候補は名前だけ替えます");
  const off = await geometry();
  await checkbox.click();
  await expect(hint).toHaveText("候補を選ぶと音も作り直します");
  const again = await geometry();
  for (const key of ["rowTop", "rowWidth", "rowHeight", "hintTop", "hintWidth", "altsWidth"] as const) {
    expect(Math.abs(on[key] - off[key]), `${key} ON→OFF`).toBeLessThan(0.5);
    expect(Math.abs(on[key] - again[key]), `${key} ON→OFF→ON`).toBeLessThan(0.5);
  }
});