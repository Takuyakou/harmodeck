import { openHarmonyWarmupProgress } from "./helpers/harmonyLabProgress";
import { expect, test, type Page } from "@playwright/test";
import { openDojo, type MidiControl } from "./helpers/p12";

type Screen = "tt" | "lp";
async function open(page: Page, screen: Screen) {
  await openDojo(page);
  await page.getByTestId("home-harmony-lab").getByRole("button", { name: "和声ラボ", exact: true }).click();
  await openHarmonyWarmupProgress(page, screen === "tt" ? "tt" : "lp");
  await page.getByTestId(screen === "tt" ? "map-tt-key-0" : "map-lp-pair-0").click();
  await expect(page.locator(".hl-model")).toHaveAttribute("aria-pressed", "false");
}

async function tempo(page: Page, bpm: number) {
  await page.getByTestId("global-bpm-value").dblclick();
  const input = page.getByTestId("global-bpm-input");
  await input.fill(String(bpm));
  await input.press("Enter");
  await expect(page.getByTestId("global-bpm-value")).toHaveText(bpm + "BPM");
}

// First transient from raw PCM as in v431-playhead-audit. For overlapping notes, compare
// each frame with the actual attack booked by the instrument on that same audio clock.
async function measure(page: Page, screen: Screen) {
  return page.evaluate(async tt => {
    const scope = window as unknown as {
      __lvPcmTap: {
        start(): Promise<boolean>;
        stop(): Promise<{ ms: number; quanta: { startedAt: number; firstFrame: number; startFrame: number; sampleRate: number } }>;
        rawWindow(from: number, to: number): readonly number[];
      };
      __lvAudioTap: { start(size: number): void; info(): { audibleTime: number; performanceNow: number } };
      __lvAttackTrace: { at: number; notes: string[] }[];
    };
    const pcm = scope.__lvPcmTap;
    if (!await pcm.start()) throw new Error("no PCM tap");
    scope.__lvAudioTap.start(128);
    scope.__lvAttackTrace = [];
    const trigger = document.querySelector<HTMLButtonElement>(".hl-model")!;
    const frames: { t: number; card: number; mark: number; dot: number; keys: string[] }[] = [];
    const before = performance.now();
    trigger.click();
    await new Promise<void>((resolve) => {
      const tick = (t: number) => setTimeout(() => {
        const keys = Array.from(document.querySelectorAll("[data-model] [data-midi-note]:has([data-next-guide])"), key => {
          const n = Number(key.getAttribute("data-midi-note"));
          return ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"][n % 12]! + (Math.floor(n / 12) - 1);
        }).sort();
        const card = Array.from(document.querySelectorAll(tt ? ".tt-card" : ".lp-card"))
          .findIndex(e => e.hasAttribute(tt ? "data-active" : "data-current"));
        const mark = Array.from(document.querySelectorAll(tt ? ".tt-note-chip" : ".lp-card[data-current] .lp-card-name span"))
          .findIndex(e => e.getAttribute("data-state") === (tt ? "now" : "current"));
        const dot = tt ? document.querySelectorAll(".tt-card[data-active] .tt-dots [data-on]").length - 1
          : Array.from(document.querySelectorAll(".lp-card[data-current] .lp-contour i")).findIndex(e => e.getAttribute("data-state") === "current");
        const prev = frames[frames.length - 1];
        if (keys.length && (prev?.card !== card || prev.mark !== mark)) frames.push({ t, card, mark, dot, keys });
        if (frames.length >= 8 || t - before > 8000) resolve();
        else requestAnimationFrame(tick);
      }, 0);
      requestAnimationFrame(tick);
    });
    const { ms, quanta } = await pcm.stop();
    const clock = scope.__lvAudioTap.info();
    const atMs = (time: number) => clock.performanceNow + (time - clock.audibleTime) * 1000;
    const { startedAt, firstFrame, startFrame, sampleRate: rate } = quanta;
    const samples: number[] = [];
    for (let from = 0; from < ms; from += 500) samples.push(...pcm.rawWindow(from, Math.min(from + 500, ms)));
    const sharp = (i: number) => Math.abs(samples[i]! - 2 * samples[i - 1]! + samples[i - 2]!);
    let onset: number | undefined;
    for (let i = 2; i < samples.length; i++) {
      if (sharp(i) <= 0.003) continue;
      let j = i;
      while (j > 2 && i - j < rate * 0.005 && sharp(j - 1) > 0.0002) j--;
      onset = atMs(startedAt + (firstFrame - startFrame + j) / rate);
      break;
    }
    const attacks = new Map<number, string[]>();
    for (const { at, notes } of scope.__lvAttackTrace) attacks.set(at, [...(attacks.get(at) ?? []), ...notes].sort());
    return {
      frames, attacks: Array.from(attacks, ([at, notes]) => ({ t: atMs(at), notes })),
      onset,
    };
  }, screen === "tt");
}

for (const screen of ["tt", "lp"] as const) {
  const tt = screen === "tt";
  const perCard = tt ? 6 : 4;
  const card = tt ? ".tt-card" : ".lp-card";

  for (const bpm of [120, 60]) {
    test(screen + " keyboard and card follow audio at " + bpm, async ({ page }) => {
      await open(page, screen);
      await tempo(page, bpm);
      const { frames, attacks, onset } = await measure(page, screen);
      expect(frames).toHaveLength(8);
      expect(onset).toBeDefined();
      const head = frames[0]!.t - onset!;
      const offsets = frames.map((f, i) => f.t - attacks[i]!.t);
      console.log("MODEL", screen, bpm, "PCM", head.toFixed(1), "attacks", offsets.map(v => v.toFixed(1)).join(","));
      expect(Math.abs(head)).toBeLessThanOrEqual(30);
      frames.forEach((f, i) => {
        expect(f.keys).toHaveLength(2);
        expect(f.keys).toEqual(attacks[i]!.notes);
        expect([f.card, f.mark, f.dot]).toEqual([Math.floor(i / perCard), i % perCard, i % perCard]);
        expect(Math.abs(offsets[i]!)).toBeLessThanOrEqual(30);
        if (i) expect(attacks[i]!.t - attacks[i - 1]!.t).toBeCloseTo(60000 / bpm / (tt ? 3 : 4), 3);
      });
      await page.locator(".hl-model").click();
    });
  }

  test(screen + " stops, changes tempo in place and hands MIDI back to practice", async ({ page }) => {
    await open(page, screen);
    const button = page.locator(".hl-model");
    const progress = page.getByTestId(screen + "-inputs");
    const initial = await progress.textContent();
    const box = await button.boundingBox();
    await button.click();
    await expect(button).toHaveAccessibleName("止める");
    const hover = await button.evaluate(el => {
      const probe = document.createElement("span");
      probe.style.backgroundColor = "var(--press-hover)";
      el.appendChild(probe);
      const color = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return color;
    });
    expect(hover).not.toBe("rgba(0, 0, 0, 0)");
    await expect(button).toHaveCSS("background-color", hover);
    await expect(button).toHaveAttribute("aria-pressed", "true");
    expect(await button.boundingBox()).toEqual(box);
    await button.click();
    await expect(button).toHaveAccessibleName("お手本を聴く");
    await button.click();
    const second = page.locator(card).nth(1);
    const attr = tt ? "data-active" : "data-current";
    await expect(second).toHaveAttribute(attr, "true");
    await tempo(page, 60);
    await expect(second).toHaveAttribute(attr, "true");
    await expect(page.locator(card).nth(2)).toHaveAttribute(attr, "true");
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await expect(progress).toHaveText(initial!);
    await page.evaluate(() => (window as typeof window & { __p12Midi: MidiControl }).__p12Midi.emit([48, 60], true));
    await expect(button).toHaveAttribute("aria-pressed", "false");
    await expect(progress).toContainText("1 /");
    await page.evaluate(() => (window as typeof window & { __p12Midi: MidiControl }).__p12Midi.emit([48, 60], false));
    await button.click();
    await page.locator(card).nth(3).click();
    await expect(page.locator(card).nth(3)).toHaveAttribute(attr, "true");
    const light = page.locator("[data-model] [data-next-guide]");
    await expect(light).toHaveCount(2);
    await expect(light.first()).toHaveCSS("stroke-width", "3px");
    await page.locator(card).nth(3).click();
    await expect(button).toHaveAttribute("aria-pressed", "false");
    await expect(progress).toContainText("1 /");
    await expect(page.locator(card).first()).toHaveAttribute(attr, "true");
    await button.click();
    await page.getByTestId(screen + "-key-1").click();
    await expect(button).toHaveAttribute("aria-pressed", "false");
    await button.click();
    await page.getByRole("radio", { name: "左手", exact: true }).click();
    await expect(button).toHaveAttribute("aria-pressed", "false");
    await button.click();
    await expect(page.locator("[data-model] [data-next-guide]")).toHaveCount(1);
    await page.getByRole("button", { name: "最初から", exact: true }).click();
    await expect(button).toHaveAttribute("aria-pressed", "false");
  });

  test(screen + " finishes naturally without recording a clear", async ({ page }) => {
    await open(page, screen);
    await tempo(page, 240);
    const button = page.locator(".hl-model");
    const progress = page.getByTestId(screen + "-inputs");
    const initial = await progress.textContent();
    const saved = () => page.evaluate(() => localStorage.getItem("loop-vault:harmony-lab-v1:data"));
    const before = await saved();
    await button.click();
    await expect(page.locator(card).last()).toHaveAttribute(tt ? "data-active" : "data-current", "true", { timeout: 12000 });
    await expect(button).toHaveAttribute("aria-pressed", "false");
    await expect(button).toHaveAccessibleName("お手本を聴く");
    await expect(progress).toHaveText(initial!);
    expect(await saved()).toBe(before);
  });
}
