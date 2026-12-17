import { writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { parseMidi, writeMidi } from "midi-file";
import { dropMidi, openApp, openCapture } from "./helpers/app";
import { createMidiFixture } from "./helpers/midiFixture";

const names = ["Stage Piano", "Electric Bass", "Lead", "Drums"];
const bass = [36, 33, 29, 31, 36, 33, 29, 31];
const midi = parseMidi([...createMidiFixture({ bars: 8, voiceCount: 4, bpm: 104 })]);
for (const [index, track] of midi.tracks.slice(1).entries()) {
  const name = track.find(event => event.type === "trackName");
  if (name?.type === "trackName") name.text = names[index]!;
}

for (const skin of ["moss", "paper"] as const) {
  test(`${skin} 768: four actual MIDI tracks keep all eight bass notes in view before zoom`, async ({ page }, info) => {
    await page.setViewportSize({ width: 768, height: 640 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.addInitScript(name => localStorage.setItem("loop-vault:app-skin:v1", name), skin);
    await openApp(page, "?p104=vault");
    await openCapture(page);
    await dropMidi(page, Uint8Array.from(writeMidi(midi)), "synthetic-104-bpm.mid");
    const stage = page.getByTestId("pre-analysis-workspace");
    const roll = stage.getByTestId("pre-analysis-piano-roll");
    const scroller = stage.getByTestId("pre-analysis-roll-scroll");
    const analyze = stage.getByTestId("pre-analysis-analyze");
    for (const name of names) await expect(stage.getByText(name, { exact: true }).first()).toBeAttached();
    await expect(roll).toHaveAttribute("data-visible-note-count", "48");
    await expect(analyze).toBeInViewport({ ratio: 1 });
    // Wait for the actual observed plot size and canvas paint, not the component's initial dimensions.
    await expect.poll(() => roll.evaluate((canvas: HTMLCanvasElement) => {
      const pixelsPerBeat = Number(canvas.dataset.pixelsPerBeat);
      return (canvas.getBoundingClientRect().width - 38) / pixelsPerBeat;
    })).toBeCloseTo(32);
    const inspect = () => roll.evaluate((canvas: HTMLCanvasElement, { bass, gutter, ruler }) => {
      const attributes = canvas.dataset;
      const box = canvas.getBoundingClientRect();
      let bottom = window.innerHeight;
      for (let parent = canvas.parentElement; parent; parent = parent.parentElement) {
        if (/auto|scroll|hidden|clip/.test(getComputedStyle(parent).overflowY)) {
          bottom = Math.min(bottom, parent.getBoundingClientRect().top + parent.clientTop + parent.clientHeight);
        }
      }
      const height = Number(attributes.rowHeight);
      const max = Number(attributes.maxPitch);
      const scaleX = canvas.width / box.width;
      const scaleY = canvas.height / box.height;
      return {
        ratio: (Math.min(box.bottom, bottom) - box.top) / box.height,
        rowHeight: height, min: Number(attributes.minPitch), max,
        canvasHeight: box.height, bottom, top: box.top, notes: bass.map((pitch, index) => {
          const x = gutter + (index * 4 + 2) * Number(attributes.pixelsPerBeat);
          const y = ruler + (max - pitch) * height + Math.floor(height / 2);
          const [r, g, b] = canvas.getContext("2d")!.getImageData(Math.floor(x * scaleX), Math.floor(y * scaleY), 1, 1).data;
          return { pitch, visible: box.top + y < bottom, purple: r! > g! + 8 && b! > g! + 15 };
        })
      };
    }, { bass, gutter: 38, ruler: 22 });
    const initial = await inspect();
    await page.screenshot({ path: info.outputPath("initial.png") });
    writeFileSync(info.outputPath("geometry.json"), JSON.stringify(initial, null, 2));
    expect(initial.notes.filter(note => note.visible).map(note => note.pitch)).toEqual(bass);
    // The fixture's drum and bass both use pitch 36. Hide the drums to assert the pixels of all eight bass notes.
    await stage.getByRole("button", { name: "Drumsを非表示" }).click();
    await page.mouse.move(0, 0);
    await expect(roll).toHaveAttribute("data-visible-note-count", "40");
    await expect.poll(async () => (await inspect()).notes.filter(note => note.visible && note.purple).map(note => note.pitch)).toEqual(bass);
    expect(initial.ratio).toBeGreaterThan(0.995);
    const zoom = stage.getByTestId("pre-analysis-vzoom-in");
    await zoom.click();
    await expect.poll(async () => (await inspect()).rowHeight).toBeGreaterThan(initial.rowHeight);
    await expect.poll(() => scroller.evaluate(element => element.scrollHeight > element.clientHeight)).toBe(true);
    await expect(analyze).toBeInViewport({ ratio: 1 });
    await stage.getByTestId("pre-analysis-vzoom-out").click();
    await expect.poll(async () => (await inspect()).notes.every(note => note.visible && note.purple)).toBe(true);
  });
}
