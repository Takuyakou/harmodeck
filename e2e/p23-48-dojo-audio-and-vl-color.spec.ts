import { expect, test, type Page } from "@playwright/test";
import { openApp, chooseTextSetting } from "./helpers/app";
import { openDojo, type MidiControl } from "./helpers/p12";

/** P23-48: one key press sounds once in Chord Dojo. P23-48-fix-1: Voicing Loop uses Moss; Bass Practice's entry is purple. */

const MOSS = "rgb(183, 206, 172)";
const RIGHT_HAND = "rgb(101, 212, 226)";

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
});

async function countPianoStarts(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as typeof window & { __p48Starts: number };
    w.__p48Starts = 0;
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args: Parameters<typeof start>) {
      if (this.buffer && this.buffer.duration > 0.1) w.__p48Starts++;
      return start.apply(this, args);
    };
  });
}
const starts = (page: Page) => page.evaluate(() => (window as typeof window & { __p48Starts: number }).__p48Starts);
const emit = (page: Page, notes: number[], on = true) =>
  page.evaluate(({ notes, on }) => (window as typeof window & { __p12Midi: MidiControl }).__p12Midi.emit(notes, on), { notes, on });

// V430-FIX3 §1: the app-wide keyboard sound answers on every screen, the dojo's list included; a key still
// sounds once (the screen's own monitor steps aside), and the guided course keeps its single sound.
test("the guided course sounds a key once, and a list screen sounds it once too", async ({ page }) => {
  await countPianoStarts(page);
  await openDojo(page);
  await page.locator('[data-focus-key="home:guide:open"]').click();
  await expect(page.getByTestId("course-map")).toBeVisible();
  await page.getByTestId("course-map-go").click();
  await expect(page.getByTestId("guided-course")).toBeVisible();
  await expect.poll(async () => {
    const before = await starts(page);
    await emit(page, [60]);
    await page.waitForTimeout(150);
    await emit(page, [60], false);
    return (await starts(page)) - before;
  }, { message: "the piano is ready in the guided course" }).toBe(1);
  const before = await starts(page);
  await emit(page, [64]);
  await page.waitForTimeout(300);
  expect(await starts(page) - before).toBe(1);
  await emit(page, [64], false);

  await page.reload();
  // P23-48: a reload lands on Home; the list screen is reached through the sidebar again.
  await page.locator('[data-nav="chord-dojo"]').click();
  await expect(page.getByTestId("dojo-home")).toBeVisible();
  await page.evaluate(async () => { await (window as typeof window & { __p12Midi: MidiControl }).__p12Midi.connect(); });
  await page.getByRole("button", { name: "コードの型の一覧", exact: true }).click();
  await expect(page.locator(".dojo")).toHaveAttribute("data-dojo-screen", "choose");
  await expect(page.locator(".dojo")).toHaveAttribute("data-dojo-midi-audio", "off");
  await expect.poll(async () => {
    const before = await starts(page);
    await emit(page, [62]);
    await page.waitForTimeout(150);
    const count = (await starts(page)) - before;
    await emit(page, [62], false);
    return count;
  }, { message: "the app-wide piano answers on the list screen" }).toBe(1);
});

test("the horizontal underline follows the active skin across modes", async ({ page }) => {
  await openApp(page);
  const marker = page.locator(".lv-nav-marker");
  for (const [route, accent] of [
    ["voicing-loop", "--lv-accent"],
    ["chord-dojo", "--lv-accent"],
    ["bass-practice", "--lv-accent"],
    ["custom-drill", "--lv-accent"],
  ]) {
    await page.locator(`[data-nav="${route}"]`).click();
    await expect(marker).toHaveAttribute("data-marker-nav", route);
    const expected = await marker.evaluate((element, token) => {
      const probe = document.createElement("span");
      probe.style.color = `var(${token})`;
      element.parentElement!.append(probe);
      const rgb = getComputedStyle(probe).color;
      probe.remove();
      return rgb;
    }, accent);
    await expect(marker).toHaveCSS("background-color", expected);
  }
});

test("Voicing Loop uses Moss and the right hand is the keyboard's cyan", async ({ page }) => {
  // P23-48: the real picker with this saved progression, not the fixture's practice snapshot (P23-29's p528Direct).
  await page.goto("/?p528Direct=1");
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator("#main-content")).toBeVisible();
  await page.locator('[data-nav="capture"]').click();
  await page.getByTestId("capture-input-mode").getByRole("button", { name: /テキスト/ }).click();
  const capture = page.getByTestId("text-progression-capture");
  await capture.getByTestId("text-progression-input").fill("| Cmaj7 | Am7 | Dm7 | G7 |");
  await chooseTextSetting(capture, "text-progression-key", "C major");
  await capture.getByTestId("text-progression-name").fill("明るい循環");
  await capture.getByTestId("text-progression-save").click();
  await page.locator('[data-nav="voicing-loop"]').click();
  const workspace = page.getByTestId("voicing-loop-workspace");
  await expect(workspace).toBeVisible();
  const accent = () => workspace.evaluate((element) => getComputedStyle(element).getPropertyValue("--lv-accent").trim());
  expect(await accent()).toBe("#b7ceac");
  const primary = workspace.locator(".lv-button-primary").first();
  await expect(primary).toBeVisible();
  expect(await primary.evaluate((element) => getComputedStyle(element).backgroundImage)).toBe("none");
  await page.keyboard.press("Enter");
  await expect(page.locator(".voicing-hand-right .voicing-hand-name").first()).toHaveCSS("color", RIGHT_HAND);
  await expect(page.locator(".voicing-hand-left .voicing-hand-name").first()).toHaveCSS("color", "rgb(246, 181, 83)");
  const topbarAccent = await page.locator(".lv-app-header").evaluate((element) => getComputedStyle(element).getPropertyValue("--lv-accent").trim());
  expect(topbarAccent).toBe("#b7ceac");
});

test("the Deck launch marks share one skin accent", async ({ page }) => {
  await openApp(page);
  await page.locator('[data-nav="capture"]').click();
  await page.getByTestId("capture-input-mode").getByRole("button", { name: /テキスト/ }).click();
  const capture = page.getByTestId("text-progression-capture");
  await capture.getByTestId("text-progression-input").fill("| Dm7 | G7 | Cmaj7 |");
  await chooseTextSetting(capture, "text-progression-key", "C major");
  await capture.getByTestId("text-progression-name").fill("ツーファイブ");
  await capture.getByTestId("text-progression-save").click();
  await page.locator('[data-nav="vault"]').click();
  // The new entry is selected after save. A second click opens the editor.
  await expect(page.locator(".lv-vault-preview-head")).toContainText("ツーファイブ");
  await expect(page.locator('.lv-vault-go-mark[data-kind="vl"]')).toHaveCSS("color", MOSS);
  await expect(page.locator('.lv-vault-go-mark[data-kind="cd"]')).toHaveCSS("color", MOSS);
});
