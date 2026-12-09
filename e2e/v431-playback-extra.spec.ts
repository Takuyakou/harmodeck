import { expect, test } from "@playwright/test";
import { analyzeCurrentMidi, loadMidiForPreAnalysis, openApp } from "./helpers/app";
import { createMidiFixture } from "./helpers/midiFixture";

/**
 * V431g: the rest of what V431b and V431f ask to measure — the picture against the sound, and five quick
 * stop-start presses on the e-piano. The values go to the report; this spec only says they were measured.
 */
declare global {
  interface Window {
    __lvAudioTap?: {
      start(fftSize?: number): boolean;
      rms(ms: number): Promise<number>;
      sample(): number;
      info(): { currentTime: number; baseLatency: number; outputLatency: number; stampContextTime: number; nativeContext: boolean };
    };
  }
}

const PLAY = '[data-testid="correction-play-song"]';

test("V431g: the picture meets the sound, and five quick presses do not stumble", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp(page);
  await loadMidiForPreAnalysis(page, createMidiFixture({ voiceCount: 3 }), "timing-extra.mid");
  await analyzeCurrentMidi(page);

  // 1. The moment a card wears [data-playing] against the moment its sound crosses the tap's floor.
  const offset = await page.evaluate(async (selector) => {
    const tap = window.__lvAudioTap;
    if (!tap) throw new Error("no audio tap");
    tap.start();
    const button = document.querySelector<HTMLButtonElement>(selector);
    if (!button) throw new Error("no play button");
    button.click();
    let drawn: number | null = null;
    let heard: number | null = null;
    const startedAt = performance.now();
    while (performance.now() - startedAt < 3_000) {
      if (drawn === null && document.querySelector("[data-playing]")) drawn = performance.now() - startedAt;
      const level = await tap.rms(16);
      if (heard === null && level > 0.004) heard = performance.now() - startedAt;
      if (drawn !== null && heard !== null) break;
    }
    return { drawn, heard, offset: drawn !== null && heard !== null ? drawn - heard : null };
  }, PLAY);
  console.log(`PICTURE ${JSON.stringify(offset)}`);
  expect(offset.heard, "a note is heard").not.toBeNull();
  expect(offset.drawn, "a card is drawn as playing").not.toBeNull();

  // 2. Five stop-and-play presses on the e-piano: the wait each time, and the biggest jump in the wave.
  await page.getByRole("radio", { name: "エレピ", exact: true }).click();
  const quick = await page.evaluate(async (selector) => {
    const tap = window.__lvAudioTap;
    if (!tap) throw new Error("no audio tap");
    const button = document.querySelector<HTMLButtonElement>(selector);
    if (!button) throw new Error("no play button");
    const onsets: number[] = [];
    const jumps: number[] = [];
    for (let round = 0; round < 5; round += 1) {
      if (button.getAttribute("aria-pressed") === "true") button.click();
      await new Promise((resolve) => setTimeout(resolve, 350));
      const pressedAt = performance.now();
      button.click();
      let onset: number | null = null;
      let previous = 0;
      let jump = 0;
      while (performance.now() - pressedAt < 1_200) {
        const level = await tap.rms(16);
        jump = Math.max(jump, Math.abs(level - previous));
        previous = level;
        if (onset === null && level > 0.004) onset = performance.now() - pressedAt;
      }
      onsets.push(onset ?? -1);
      jumps.push(jump);
      button.click();
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    return { onsets, jumps };
  }, PLAY);
  console.log(`QUICK ${JSON.stringify(quick)}`);
  expect(quick.onsets.filter((value) => value >= 0)).toHaveLength(5);
});
