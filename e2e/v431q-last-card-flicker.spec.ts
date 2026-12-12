import { expect, test, type Page } from "@playwright/test";
import { analyzeCurrentMidi, loadMidiForPreAnalysis } from "./helpers/app";
import { createMidiFixture } from "./helpers/midiFixture";

/** V431q B: record every frame of the editor playing to its end, with the last card chosen. */

interface FrameProbe {
  readonly wall: number;
  readonly at: { readonly ms: number; readonly sounding: boolean };
  readonly beat: number;
  readonly sounding: boolean;
  readonly card: string | null;
  readonly scrollLeft: number;
}

interface Frame {
  readonly wall: number;
  readonly beat: number;
  readonly atMs: number;
  readonly sounding: boolean;
  readonly card: string | null;
  readonly playing: string[];
  readonly scrollLeft: number;
  readonly x: number;
}

interface Recording {
  readonly frames: Frame[];
  readonly recorded: number;
  readonly sampled: number;
  readonly expected: number;
  readonly stoppedAt: number | null;
  readonly beatBack: number[];
  readonly playingChanges: Array<{ wall: number; from: string[]; to: string[] }>;
  readonly mutations: Array<{ wall: number; target: string; attribute: string; value: string }>;
  readonly lastCardToggles: number;
  readonly wrap: number;
  readonly pxPerBeat: number;
}

async function openEditor(page: Page): Promise<void> {
  await page.goto("/?p104=normal");
  await page.locator('[data-nav="vault"]').click();
  const row = page.locator(".lv-vault-row").filter({ hasText: "P10.4 合成曲" }).first();
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: /開いて編集/ }).click();
  await expect(page.getByTestId("correction-piano-roll")).toBeVisible();
  await expect(page.getByTestId("correction-card")).toHaveCount(8);
}

async function record(page: Page, durationMs: number): Promise<Recording> {
  return page.evaluate((duration) => new Promise<Recording>((resolve) => {
    const frames: Frame[] = [];
    const playingChanges: Array<{ wall: number; from: string[]; to: string[] }> = [];
    const mutations: Array<{ wall: number; target: string; attribute: string; value: string }> = [];
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        const target = record.target as HTMLElement;
        mutations.push({
          wall: performance.now() - started,
          target: target.dataset.cardId ?? target.dataset.testid ?? target.className,
          attribute: record.attributeName ?? "",
          value: target.getAttribute(record.attributeName ?? "") ?? "",
        });
      }
    });
    observer.observe(document.querySelector('[data-testid="correction-piano-roll"]') ?? document.body, {
      subtree: true,
      attributes: true,
      attributeFilter: ["data-playing", "class", "style"],
    });
    let lastPlaying: string[] = [];
    let stoppedAt: number | null = null;
    let sawPlaying = false;
    const started = performance.now();
    const readX = (element: HTMLElement | null): number => {
      const transform = element?.style.transform ?? "";
      return Number(/translateX\((-?[\d.]+)px\)/.exec(transform)?.[1] ?? Number.NaN);
    };
    const cards = Array.from(document.querySelectorAll<HTMLElement>(".lv-cw-card"));
    const pxPerBeat = (cards[0]?.offsetWidth ?? 88) / 4;
    const playhead = document.querySelector<HTMLElement>('[data-testid="correction-playhead"]');
    const scroll = document.querySelector<HTMLElement>('[data-testid="correction-piano-roll"]');
    const button = document.querySelector<HTMLElement>('[data-testid="correction-play-song"]');
    const tick = () => {
      const wall = performance.now() - started;
      const frame = (window as typeof window & { __lvPlayheadFrame?: FrameProbe }).__lvPlayheadFrame;
      const x = readX(playhead);
      const playing = Array.from(document.querySelectorAll<HTMLElement>(".lv-cw-card[data-playing]")).map((card) => card.dataset.cardId ?? "");
      const beat = frame?.beat ?? (Number.isFinite(x) ? x / pxPerBeat : Number.NaN);
      frames.push({
        wall,
        beat,
        atMs: frame?.at.ms ?? 0,
        sounding: frame?.sounding ?? false,
        card: frame?.card ?? null,
        playing,
        scrollLeft: scroll?.scrollLeft ?? 0,
        x,
      });
      if (playing.join(",") !== lastPlaying.join(",")) {
        playingChanges.push({ wall, from: lastPlaying, to: playing });
        lastPlaying = playing;
      }
      if (button?.getAttribute("aria-pressed") === "true") sawPlaying = true;
      if (stoppedAt === null && sawPlaying && button?.getAttribute("aria-pressed") === "false" && wall > 300) stoppedAt = wall;
      if (wall < duration) requestAnimationFrame(tick);
      else resolve(finish());
    };
    const finish = (): Recording => {
      observer.disconnect();
      // V431r B: use the probe's full array, not the frames this test happened to sample.
      const probe = ((window as typeof window & { __lvPlayheadFrames?: FrameProbe[] }).__lvPlayheadFrames ?? []);
      const full: Frame[] = probe.map((entry) => ({
        wall: entry.wall - started,
        beat: entry.beat,
        atMs: entry.at.ms,
        sounding: entry.sounding,
        card: entry.card,
        playing: entry.card ? [entry.card] : [],
        scrollLeft: entry.scrollLeft,
        x: entry.beat * pxPerBeat,
      }));
      const recorded = full.length;
      const measured = recorded >= frames.length ? full : frames;
      let lastCardToggles = 0;
      let previous = false;
      let wrap = 0;
      let previousHead = false;
      let previousBeat = -Infinity;
      const beatBack: number[] = [];
      for (const frame of measured) {
        const now = frame.playing.includes("p104-7");
        if (now && !previous) lastCardToggles += 1;
        previous = now;
        const head = frame.playing.includes("p104-0");
        if (head && !previousHead && previous) wrap += 1;
        previousHead = head;
        if (Number.isFinite(frame.beat) && frame.beat < previousBeat - 1e-6) beatBack.push(frame.wall);
        if (Number.isFinite(frame.beat)) previousBeat = frame.beat;
      }
      return {
        frames: measured,
        recorded,
        sampled: frames.length,
        expected: Math.round(duration / 16.7),
        stoppedAt,
        beatBack,
        playingChanges,
        mutations,
        lastCardToggles,
        wrap,
        pxPerBeat,
      };
    };
    requestAnimationFrame(tick);
  }), durationMs);
}

function report(label: string, recording: Recording): void {
  const compact = {
    frames: recording.frames.length,
    recorded: recording.recorded,
    sampled: recording.sampled,
    expected: recording.expected,
    stoppedAt: recording.stoppedAt,
    beatBack: recording.beatBack.length,
    playingChanges: recording.playingChanges.length,
    lastCardToggles: recording.lastCardToggles,
    wrap: recording.wrap,
    mutations: recording.mutations.length,
    lastCardMutations: recording.mutations.filter((mutation) => mutation.target === "p104-7").length,
    playingMutations: recording.mutations.filter((mutation) => mutation.attribute === "data-playing").length,
    changes: recording.playingChanges.slice(-6),
  };
  console.log(`V431Q B ${label} ${JSON.stringify(compact)}`);
}

async function startFromCard(page: Page, cardId: string): Promise<void> {
  await page.locator(`.lv-cw-card[data-card-id='${cardId}']`).click();
  await page.waitForTimeout(250);
  const play = page.getByTestId("correction-play-song");
  if (await play.getAttribute("aria-pressed") === "true") {
    await play.click();
    await page.waitForTimeout(250);
  }
  await play.click();
}

test("V431q B: the whole song to the end with the last card focused", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openEditor(page);
  await page.locator(".lv-cw-card[data-card-id='p104-7']").focus();
  await page.getByTestId("correction-play-song").click();
  const recording = await record(page, 9_000);
  report("vault-whole-last-focused", recording);
  expect(recording.frames.length).toBeGreaterThan(100);
  expect(recording.beatBack).toHaveLength(0);
  expect(recording.lastCardToggles).toBe(1);
  expect(recording.stoppedAt).not.toBeNull();
});

test("V431q B: the whole song at a typed 120 BPM, with the last card focused", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openEditor(page);
  // V434-RUN C: the one 曲 field replaces the old 共通 cell.
  const tempo = page.getByTestId("correction-tempo");
  await tempo.fill("120");
  await tempo.press("Enter");
  await expect(tempo).toHaveValue("120");
  await page.locator(".lv-cw-card[data-card-id='p104-7']").focus();
  await page.getByTestId("correction-play-song").click();
  const recording = await record(page, 17_000);
  report("vault-whole-common", recording);
  expect(recording.beatBack).toHaveLength(0);
  expect(recording.lastCardToggles).toBe(1);
  expect(recording.stoppedAt).not.toBeNull();
});

test("V431q B: the whole song with loop on, last card focused", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openEditor(page);
  await page.getByTestId("correction-loop").click();
  await page.locator(".lv-cw-card[data-card-id='p104-7']").focus();
  await page.getByTestId("correction-play-song").click();
  const recording = await record(page, 17_000);
  report("vault-whole-loop", recording);
  expect(recording.beatBack.length).toBeLessThanOrEqual(2);
  expect(recording.lastCardToggles).toBeGreaterThanOrEqual(1);
  expect(recording.playingChanges.some((change) => change.to.includes("p104-0"))).toBe(true);
});

test("V431q B: last card to the end, Vault editor, song tempo", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openEditor(page);
  await startFromCard(page, "p104-7");
  const recording = await record(page, 9_000);
  report("vault-last-song", recording);
  expect(recording.frames.length).toBeGreaterThan(100);
});

test("V431q B: middle card to the end, Vault editor, song tempo", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openEditor(page);
  await startFromCard(page, "p104-3");
  const recording = await record(page, 9_000);
  report("vault-middle-song", recording);
});

test("V431q B: last card to the end, capture result, song tempo", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await loadMidiForPreAnalysis(page, createMidiFixture({ bars: 8, voiceCount: 3 }), "v431q.mid");
  await analyzeCurrentMidi(page);
  await expect(page.getByTestId("correction-piano-roll")).toBeVisible();
  const cards = page.locator(".lv-cw-card");
  await cards.last().click();
  await page.waitForTimeout(250);
  const play = page.getByTestId("correction-play-song");
  if (await play.getAttribute("aria-pressed") === "true") {
    await play.click();
    await page.waitForTimeout(250);
  }
  await play.click();
  const recording = await record(page, 17_000);
  report("capture-last-song", recording);
});
