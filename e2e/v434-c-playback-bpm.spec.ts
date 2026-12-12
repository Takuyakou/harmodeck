import { expect, test, type Page } from "@playwright/test";
import { writeMidi, type MidiEvent } from "midi-file";
import { chooseTextSetting, dropMidi, openApp, openCapture } from "./helpers/app";
import { createMidiFixture } from "./helpers/midiFixture";

/**
 * V434-RUN C: the correction screen's BPM is one 曲 field in the header's look — no 曲/共通 choice, no preset
 * list — and ▶ always plays at that number. Both the Deck's progression page and the screen after a MIDI import
 * use the same field; a progression without its own BPM follows the header until the field is edited.
 */

const workspace = (page: Page) => page.getByTestId("correction-workspace");
const tempo = (page: Page) => workspace(page).getByTestId("correction-tempo");
const field = (page: Page) => workspace(page).locator(".lv-cw-tempo[data-look='header']");
const playedSong = (page: Page) => page.evaluate(() => (window as unknown as { __lvProgressionPlayback?: { request: { bpm: number } } }).__lvProgressionPlayback?.request.bpm);
const playedCapture = (page: Page) => page.evaluate(() => (window as unknown as { __lvWorkspaceSong?: { bpm: number } }).__lvWorkspaceSong?.bpm);

/** Drag the field's box up by `dy` px (4px a BPM) and let go, as the author changes the number. */
async function dragTempo(page: Page, dy: number): Promise<void> {
  const box = (await field(page).locator(".lv-cw-tempo-box").boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 - dy, { steps: 4 });
  await page.mouse.up();
}

async function expectOneField(page: Page): Promise<void> {
  await expect(tempo(page)).toBeVisible();
  await expect(field(page).locator(".lv-cw-tempo-label")).toHaveText("曲");
  await expect(field(page).locator(".lv-cw-tempo-arrows svg")).toHaveCount(1);
  await expect(workspace(page).getByTestId("correction-bpm-global")).toHaveCount(0);
  await expect(workspace(page).getByTestId("correction-bpm-song")).toHaveCount(0);
  // A press is not a list.
  await field(page).click();
  await expect(page.getByTestId("global-bpm-popover")).toHaveCount(0);
}

/** An import whose file has no tempo event: the analyser has no BPM of its own to use. */
function midiWithoutTempo(bars = 8): Uint8Array {
  const ticksPerBeat = 480;
  const ticksPerBar = ticksPerBeat * 4;
  const conductor: MidiEvent[] = [
    { deltaTime: 0, meta: true, type: "trackName", text: "No tempo" },
    { deltaTime: 0, meta: true, type: "timeSignature", numerator: 4, denominator: 4, metronome: 24, thirtyseconds: 8 },
    { deltaTime: bars * ticksPerBar, meta: true, type: "endOfTrack" },
  ];
  const notes: MidiEvent[] = [{ deltaTime: 0, meta: true, type: "trackName", text: "Piano" }];
  for (let bar = 0; bar < bars; bar += 1) {
    const pitches = [60, 64, 67];
    for (const pitch of pitches) notes.push({ deltaTime: 0, type: "noteOn", channel: 0, noteNumber: pitch, velocity: 96 });
    pitches.forEach((pitch, index) => notes.push({ deltaTime: index === 0 ? ticksPerBar : 0, type: "noteOff", channel: 0, noteNumber: pitch, velocity: 0 }));
  }
  notes.push({ deltaTime: 0, meta: true, type: "endOfTrack" });
  return Uint8Array.from(writeMidi({ header: { format: 1, numTracks: 2, ticksPerBeat }, tracks: [conductor, notes] }));
}

async function importMidi(page: Page, bytes: Uint8Array, name: string): Promise<void> {
  await openApp(page);
  await openCapture(page);
  await dropMidi(page, bytes, name);
  await page.getByTestId("pre-analysis-analyze").click();
  await expect(workspace(page)).toBeVisible();
}

async function saveImport(page: Page, name: string): Promise<void> {
  const form = workspace(page).getByTestId("correction-save-form");
  await form.getByTestId("correction-save-name").fill(name);
  await form.getByRole("button", { name: /曲全体を保存/ }).click();
  await expect(page.locator("#main-content")).toHaveAttribute("aria-label", "Deck");
}

async function openSavedProgression(page: Page, name: string): Promise<void> {
  await page.locator('[data-nav="vault"]').click();
  const row = page.locator(".lv-vault-row").filter({ hasText: name }).first();
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: /開いて編集/ }).click();
  await expect(workspace(page)).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
});

test("C1 an imported song with its own tempo: one 曲 field, no list, ▶ at that tempo", async ({ page }) => {
  await importMidi(page, createMidiFixture({ bars: 8, voiceCount: 2, bpm: 96 }), "c1-tempo.mid");
  await expectOneField(page);
  await expect(tempo(page)).toHaveValue("96");
  const play = workspace(page).getByTestId("correction-play-song");
  await play.click();
  await expect.poll(async () => playedCapture(page)).toBe(96);
  await play.click();
});

test("C2 a drag sets the Deck's saved BPM; the saved progression reopens with it and ▶ plays at it", async ({ page }) => {
  await importMidi(page, createMidiFixture({ bars: 8, voiceCount: 2, bpm: 96 }), "c2-tempo.mid");
  await expectOneField(page);
  await expect(tempo(page)).toHaveValue("96");
  await dragTempo(page, 16); // +4 BPM
  await expect(tempo(page)).toHaveValue("100");
  await saveImport(page, "ドラッグの曲");
  await openSavedProgression(page, "ドラッグの曲");
  await expectOneField(page);
  await expect(tempo(page)).toHaveValue("100");
  const play = workspace(page).getByTestId("correction-play-song");
  await play.click();
  await expect.poll(async () => playedSong(page)).toBe(100);
  await play.click();
});

test("C3 a song without its own BPM follows the header, and a typed number becomes the song's and is saved", async ({ page }) => {
  await importMidi(page, midiWithoutTempo(), "c3-no-tempo.mid");
  await expectOneField(page);
  await expect(tempo(page)).toHaveValue("120");
  const play = workspace(page).getByTestId("correction-play-song");
  await play.click();
  await expect.poll(async () => playedCapture(page)).toBe(120);
  await play.click();

  // The header moves: the field and the sound follow, and nothing is saved.
  await page.getByTestId("global-bpm-value").dblclick();
  await page.getByTestId("global-bpm-input").fill("100");
  await page.getByTestId("global-bpm-input").press("Enter");
  await expect(tempo(page)).toHaveValue("100");
  await play.click();
  await expect.poll(async () => playedCapture(page)).toBe(100);
  await play.click();

  // Typing makes it the song's own: the header no longer moves it, and the saved progression keeps it.
  await tempo(page).fill("90");
  await tempo(page).press("Enter");
  await expect(tempo(page)).toHaveValue("90");
  await page.getByTestId("global-bpm-value").dblclick();
  await page.getByTestId("global-bpm-input").fill("110");
  await page.getByTestId("global-bpm-input").press("Enter");
  await expect(tempo(page)).toHaveValue("90");
  await play.click();
  await expect.poll(async () => playedCapture(page)).toBe(90);
  await play.click();
  await saveImport(page, "テンポなしの曲");
  await openSavedProgression(page, "テンポなしの曲");
  await expectOneField(page);
  await expect(tempo(page)).toHaveValue("90");
  await play.click();
  await expect.poll(async () => playedSong(page)).toBe(90);
  await play.click();
});

test("C4 a Deck progression without a BPM: the field shows the header's, and a drag saves the song's own", async ({ page }) => {
  // A text progression is saved without a BPM of its own.
  await openApp(page);
  await page.locator('[data-nav="capture"]').click();
  await page.getByTestId("capture-input-mode").getByRole("button", { name: /テキスト/ }).click();
  const capture = page.getByTestId("text-progression-capture");
  await capture.getByTestId("text-progression-input").fill("| Cmaj7 | Am7 | Dm7 | G7 |");
  await chooseTextSetting(capture, "text-progression-key", "C major");
  await capture.getByTestId("text-progression-name").fill("テンポのない進行");
  await capture.getByTestId("text-progression-save").click();
  await expect(page.getByTestId("vault-preview")).toBeVisible();
  await openSavedProgression(page, "テンポのない進行");

  await expectOneField(page);
  await expect(tempo(page)).toHaveValue("120");
  await dragTempo(page, 8); // +2 BPM
  await expect(tempo(page)).toHaveValue("122");
  await workspace(page).getByTestId("correction-play-song").click();
  await expect.poll(async () => playedSong(page)).toBe(122);
  await workspace(page).getByTestId("correction-play-song").click();
  // 上書き保存 keeps it as the song's own BPM.
  await workspace(page).getByRole("button", { name: "上書き保存" }).click();
  await openSavedProgression(page, "テンポのない進行");
  await expect(tempo(page)).toHaveValue("122");
});
