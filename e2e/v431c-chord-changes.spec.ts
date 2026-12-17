import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { openDojo, selectDojoCategory } from "./helpers/p12";
import { openTextCapture } from "./helpers/app";
import { getDrillSpec } from "../src/domain/harmonyLab/curriculum/allUnits";
import { readDrillChart } from "../src/domain/customDrill/chart";
import { buildDrillTimeline } from "../src/domain/customDrill/timeline";
import { SAMPLE_PACKS } from "../src/domain/customDrill/samples";

/**
 * V431-C: the chord changes of a plain run-through, in every place a progression is played, in both sounds.
 *
 * The recorder is put in by an init script, not by the app: it sits between every node and the AudioContext's
 * destination, and it notes every AudioBufferSourceNode start. So the same spec runs on v4.3.0 and every later tree,
 * and the versions are compared on the same numbers (`V431C ROW` lines; LV_V431C_COLLECT=1 only prints them).
 *
 * At each change (a start time shared by two or more notes), the reading is:
 *  - dip: the RMS of the 50 ms before the change, over the RMS of the whole chord before it (0 = the old chord had
 *    died away before the next one came in);
 *  - clicks: second differences within 20 ms either side of the change over 0.02 and over the new chord's own
 *    (its 20–60 ms);
 *  - common tones: for a pitch in both chords, its band (Goertzel, 100 ms) after the change over before it.
 */

type Sound = "piano" | "electric-piano";
type Scene = "editor" | "voicing-loop" | "voicing-loop-keep" | "home" | "vault-menu" | "midi-keyboard"
  // V432-R J: the other places a progression is played through, measured the same way.
  | "jazz" | "ear" | "custom-drill" | "harmony-lab" | "capture-text";

const SOUND_KEY = "loop-vault:preview-sound:v1";
const COLLECT = process.env.LV_V431C_COLLECT === "1";
const LABEL = process.env.LV_V431C_LABEL ?? "current";
/** The P10.4 song's own voicings (C, F, G, Am), the same in every version's fixture. */
const P104_VOICINGS = [[48, 60, 64, 67], [53, 60, 65, 69], [43, 59, 62, 67], [45, 60, 64, 69]] as const;
/** The Voicing Loop's default fixture: Cmaj7 and Dm7 voicings (no common tone). */
const VOICING_VOICINGS = [[48, 55, 59], [50, 57, 60]] as const;
/** The Voicing Loop's vl10-keep fixture: card 2 keeps card 1's voicing (every note a common tone), then cards 3 and 4. */
const KEEP_VOICINGS = [[57, 65, 72, 75, 77, 79, 84], [57, 65, 72, 75, 77, 79, 84], [42, 52, 56, 59], [50, 57, 60]] as const;
/** V432-R J: the first Jazz progression's cards, in its own key (the listening sounds every note of each card). */
const JAZZ_001_VOICINGS = (JSON.parse(readFileSync(fileURLToPath(new URL("../src/domain/chordDojo/jazzProgressions.json", import.meta.url)), "utf-8")) as { progressions: { id: string; events: { expectedPitches: number[] }[] }[] })
  .progressions.find((progression) => progression.id === "jazz-progressions-001")!.events.map((event) => event.expectedPitches);
/** V432-R J: the pad chords of Custom Drill's sequence sample at its own tempo (stage 1). */
const CUSTOM_DRILL_PADS = (() => {
  const pack = SAMPLE_PACKS.find((sample) => sample.id === "sample-thirds")!.pack;
  const chart = readDrillChart(pack.chart, pack.timeSignature, pack.slotsPerBeat, { minBars: 1, maxBars: 16 });
  if (!("chords" in chart)) throw new Error("the sample's chart reads");
  return buildDrillTimeline(pack, chart, { bpm: pack.bpm }).sounds.filter((sound) => sound.part === "pad").map((sound) => [...sound.notes]);
})();
/** V432-R J: the Harmony Lab's first unit, I-IV-V-I in the drill's first key. */
const HARMONY_LAB_VOICINGS = getDrillSpec("triad-foundation", "i-iv-v-i", 0)!.steps.map((step) => [...step.expectedVoicing]);

/**
 * The lowest dip v4.3.0 (ea78f0b8's src) gave in each scene, cut to two places (LV_V431C_COLLECT=1 runs of the
 * same spec; the per-version table is in V431-report.md). Home and the Vault menu play the same song through the
 * same previewChordTimeline, so they share home's floor. A run-through may not dip deeper than v4.3.0 did.
 */
const V430_DIP_FLOOR: Record<Scene, Record<Sound, number>> = {
  editor: { "electric-piano": 0.14, piano: 0.12 },
  "voicing-loop": { "electric-piano": 0.8, piano: 0.28 },
  "voicing-loop-keep": { "electric-piano": 0.48, piano: 0.11 },
  home: { "electric-piano": 0.7, piano: 0.21 },
  "vault-menu": { "electric-piano": 0.7, piano: 0.21 },
  // MIDI: the lowest of four v4.3.0 runs (0.701 and 0.219). The piano's F→G gives 0.216–0.22 from ecdfb067 on
  // (before V431-C; the keyboard's struck velocity and soft clip of v4.3.1), against 0.219–0.241 in v4.3.0.
  "midi-keyboard": { "electric-piano": 0.7, piano: 0.21 },
  // V432-R J: the lowest dip of each new scene in v4.3.0 (8f97e84f); the Jazz listening's in v4.3.1 (6311b674), the
  // version the author heard it in (LV_V431C_COLLECT=1 runs; the table is in V432-RUN-report.md, J).
  // Jazz (v4.3.1: 0.605 / 0.155) and the ear practice (v4.3.0: 0.007 / 0.043; its chords died away at 92%), Custom Drill
  // (0.593 / 0.375), the Harmony Lab (0: each chord was cut by the next one's playback) and the text intake's loop turn (0).
  jazz: { "electric-piano": 0.6, piano: 0.15 },
  ear: { "electric-piano": 0, piano: 0.04 },
  "custom-drill": { "electric-piano": 0.59, piano: 0.37 },
  "harmony-lab": { "electric-piano": 0, piano: 0 },
  "capture-text": { "electric-piano": 0, piano: 0 },
};
/**
 * A common tone 250–350 ms after the change, over its level just before. A held tone gave 0.72 or more in every
 * tree (0.72 when the keyboard's first electric-piano chord comes up quieter, as it did at ecdfb067 too); a tone cut
 * by the old chord's release gave 0.055 (v4.3.0, the MIDI keyboard's piano, C→F). Under half is a cut.
 */
const COMMON_TONE_FLOOR = 0.5;

function recorderInit(): void {
  const scope = window as unknown as Record<string, unknown>;
  if (scope.__v431cTap) return;
  const nativeConnect = AudioNode.prototype.connect as (this: AudioNode, destination: AudioNode) => AudioNode;
  const nativeDisconnect = AudioNode.prototype.disconnect;
  const nativeStart = AudioBufferSourceNode.prototype.start;
  const buses = new WeakMap<BaseAudioContext, GainNode>();
  const source = `class V431cTap extends AudioWorkletProcessor {
    constructor() { super(); this.on = false; this.port.onmessage = (event) => {
      if (event.data === "start") { this.on = true; this.port.postMessage({ type: "started", frame: currentFrame, rate: sampleRate }); }
      else if (event.data === "stop") { this.on = false; this.port.postMessage({ type: "stopped", frame: currentFrame }); }
    }; }
    process(inputs) {
      if (this.on) {
        const input = inputs[0] || [];
        const left = input[0] ? input[0].slice() : new Float32Array(128);
        const right = input[1] ? input[1].slice() : left.slice();
        this.port.postMessage({ type: "quantum", frame: currentFrame, left, right }, [left.buffer, right.buffer]);
      }
      return true;
    }
  }
  registerProcessor("v431c-tap", V431cTap);`;
  const state = {
    context: undefined as AudioContext | undefined,
    node: undefined as AudioWorkletNode | undefined,
    ready: undefined as Promise<void> | undefined,
    tracing: false,
    firstFrame: -1,
    sampleRate: 48_000,
    left: [] as Float32Array[],
    right: [] as Float32Array[],
    starts: [] as { when: number; now: number }[],
    waiter: undefined as (() => void) | undefined,
  };
  const busOf = (context: AudioContext): GainNode => {
    const known = buses.get(context);
    if (known) return known;
    const bus = context.createGain();
    nativeConnect.call(bus, context.destination);
    buses.set(context, bus);
    state.context = context;
    const url = URL.createObjectURL(new Blob([source], { type: "application/javascript" }));
    state.ready = context.audioWorklet.addModule(url).then(() => {
      const node = new AudioWorkletNode(context, "v431c-tap", {
        numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2],
        channelCount: 2, channelCountMode: "explicit", channelInterpretation: "speakers",
      });
      const sink = context.createGain();
      sink.gain.value = 0;
      nativeConnect.call(bus, node);
      nativeConnect.call(node, sink);
      nativeConnect.call(sink, context.destination);
      node.port.onmessage = (event: MessageEvent) => {
        const data = event.data as { type: string; frame: number; rate?: number; left?: Float32Array; right?: Float32Array };
        if (data.type === "started") { if (data.rate) state.sampleRate = data.rate; state.waiter?.(); state.waiter = undefined; return; }
        if (data.type === "stopped") { state.waiter?.(); state.waiter = undefined; return; }
        if (data.type !== "quantum" || !data.left || !data.right) return;
        if (state.firstFrame < 0) state.firstFrame = data.frame;
        state.left.push(data.left);
        state.right.push(data.right);
      };
      state.node = node;
    });
    return bus;
  };
  const isLive = (node: unknown): node is AudioDestinationNode =>
    node instanceof AudioDestinationNode && typeof AudioContext !== "undefined" && node.context instanceof AudioContext;
  AudioNode.prototype.connect = function connect(this: AudioNode, destination: unknown, ...rest: unknown[]) {
    if (isLive(destination)) return (nativeConnect as (...args: unknown[]) => unknown).call(this, busOf(destination.context as AudioContext), ...rest);
    return (nativeConnect as (...args: unknown[]) => unknown).call(this, destination, ...rest);
  } as typeof AudioNode.prototype.connect;
  AudioNode.prototype.disconnect = function disconnect(this: AudioNode, ...args: unknown[]) {
    const [destination, ...rest] = args;
    if (isLive(destination) && buses.has(destination.context)) {
      return (nativeDisconnect as (...values: unknown[]) => unknown).call(this, buses.get(destination.context), ...rest);
    }
    return (nativeDisconnect as (...values: unknown[]) => unknown).apply(this, args);
  } as typeof AudioNode.prototype.disconnect;
  AudioBufferSourceNode.prototype.start = function start(this: AudioBufferSourceNode, ...args: unknown[]) {
    if (state.tracing && this.context === state.context) {
      state.starts.push({ when: typeof args[0] === "number" ? args[0] : 0, now: this.context.currentTime });
    }
    return (nativeStart as (...values: unknown[]) => void).apply(this, args);
  } as typeof AudioBufferSourceNode.prototype.start;
  scope.__v431cTap = {
    async start(): Promise<boolean> {
      if (!state.ready) return false;
      await state.ready;
      if (!state.node) return false;
      state.left = []; state.right = []; state.starts = []; state.firstFrame = -1; state.tracing = true;
      await new Promise<void>((resolve) => { state.waiter = resolve; state.node!.port.postMessage("start"); });
      return true;
    },
    async stop(): Promise<void> {
      state.tracing = false;
      if (!state.node) return;
      await new Promise<void>((resolve) => { state.waiter = resolve; state.node!.port.postMessage("stop"); });
    },
    result() {
      return { sampleRate: state.sampleRate, firstFrame: state.firstFrame, left: state.left, right: state.right, starts: state.starts };
    },
  };
}

interface Change {
  readonly index: number;
  readonly atMs: number;
  readonly dip: number;
  readonly clicks: number;
  readonly maxD: number;
  /** Where the largest second difference is, from the change (ms). */
  readonly maxAtMs: number;
  /** The largest second difference 20–60 ms after the change: the new chord's own sound, for comparison. */
  readonly steadyD: number;
  readonly common: readonly { readonly pitch: number; readonly early: number; readonly late: number }[];
}

/** Runs in the page (the samples never leave it): the readings at every chord change. */
function analyzeInPage(input: { voicings: number[][]; minNotes: number }): { changes: Change[]; heads: number; sampleRate: number; levelDb?: number; strikeDb?: number; error?: string } {
  const tap = (window as unknown as { __v431cTap: { result(): { sampleRate: number; firstFrame: number; left: Float32Array[]; right: Float32Array[]; starts: { when: number; now: number }[] } } }).__v431cTap.result();
  const join = (parts: Float32Array[]): Float32Array => {
    const out = new Float32Array(parts.length * 128);
    parts.forEach((part, index) => out.set(part, index * 128));
    return out;
  };
  const left = join(tap.left);
  const right = join(tap.right);
  const rate = tap.sampleRate;
  if (tap.firstFrame < 0 || left.length === 0) return { changes: [], heads: 0, sampleRate: rate, error: "no recording" };
  // A chord head: two or more starts booked within 20 ms of each other (a start booked in the past plays at once;
  // a MIDI chord's keys reach the monitor one message at a time).
  const times = tap.starts.map((entry) => Math.max(entry.when, entry.now)).sort((a, b) => a - b);
  const heads: { time: number; count: number }[] = [];
  for (const time of times) {
    const last = heads[heads.length - 1];
    if (last && time - last.time < 0.02) last.count += 1;
    else heads.push({ time, count: 1 });
  }
  // A head under 300 ms before the next is not a chord of the run (a play start books one, then the run begins).
  const chords = heads.filter((head) => head.count >= input.minNotes)
    .filter((head, index, list) => !list[index + 1] || list[index + 1]!.time - head.time >= 0.3);
  const frameOf = (seconds: number): number => Math.round(seconds * rate) - tap.firstFrame;
  const rms = (from: number, to: number): number => {
    let sum = 0; let count = 0;
    for (let index = Math.max(0, from); index < Math.min(left.length, to); index += 1) {
      sum += left[index]! * left[index]! + right[index]! * right[index]!; count += 2;
    }
    return count ? Math.sqrt(sum / count) : 0;
  };
  const band = (pitch: number, from: number, to: number): number => {
    const frequency = 440 * 2 ** ((pitch - 69) / 12);
    const omega = (2 * Math.PI * frequency) / rate;
    const coefficient = 2 * Math.cos(omega);
    let total = 0;
    for (const channel of [left, right]) {
      let s1 = 0; let s2 = 0; let n = 0;
      for (let index = Math.max(0, from); index < Math.min(channel.length, to); index += 1) {
        const window = 0.5 - 0.5 * Math.cos((2 * Math.PI * n) / Math.max(1, to - from - 1));
        const s0 = channel[index]! * window + coefficient * s1 - s2; s2 = s1; s1 = s0; n += 1;
      }
      total += Math.sqrt(Math.max(0, s1 * s1 + s2 * s2 - coefficient * s1 * s2));
    }
    return total;
  };
  const ms = (value: number): number => Math.round((value * rate) / 1000);
  const changes: Change[] = [];
  for (let index = 1; index < chords.length; index += 1) {
    const at = frameOf(chords[index]!.time);
    const previous = frameOf(chords[index - 1]!.time);
    if (at + ms(400) > left.length || previous < 0) continue;
    const dip = rms(at - ms(50), at) / Math.max(1e-9, rms(previous, at));
    // A click is a step the new chord's own sound does not have: over 0.02 and over the largest second difference
    // of its first 20–60 ms (a high, bright voicing passes 0.02 by itself, struck from silence as well).
    let steadyD = 0;
    for (const channel of [left, right]) {
      for (let sample = at + ms(20); sample < at + ms(60); sample += 1) {
        steadyD = Math.max(steadyD, Math.abs(channel[sample]! - 2 * channel[sample - 1]! + channel[sample - 2]!));
      }
    }
    let clicks = 0; let maxD = 0; let maxAt = 0;
    for (const channel of [left, right]) {
      for (let sample = Math.max(2, at - ms(20)); sample < at + ms(20); sample += 1) {
        const second = Math.abs(channel[sample]! - 2 * channel[sample - 1]! + channel[sample - 2]!);
        if (second > maxD) { maxD = second; maxAt = sample - at; }
        if (second > Math.max(0.02, steadyD)) clicks += 1;
      }
    }
    const before = input.voicings[(index - 1) % input.voicings.length]!;
    const after = input.voicings[index % input.voicings.length]!;
    const common = before.filter((pitch) => after.includes(pitch)).map((pitch) => {
      const base = band(pitch, at - ms(120), at - ms(20));
      return {
        pitch,
        early: Number((band(pitch, at + ms(20), at + ms(120)) / Math.max(1e-9, base)).toFixed(3)),
        late: Number((band(pitch, at + ms(250), at + ms(350)) / Math.max(1e-9, base)).toFixed(3)),
      };
    });
    changes.push({ index, atMs: Math.round((at / rate) * 1000), dip: Number(dip.toFixed(3)), clicks, maxD: Number(maxD.toFixed(4)), maxAtMs: Number(((maxAt / rate) * 1000).toFixed(1)), steadyD: Number(steadyD.toFixed(4)), common });
  }
  // V432-R J: the loudness, the RMS from the first chord head to the last (dBFS).
  const levelDb = chords.length >= 2
    ? Number((20 * Math.log10(Math.max(1e-9, rms(frameOf(chords[0]!.time), frameOf(chords[chords.length - 1]!.time))))).toFixed(3))
    : undefined;
  // The strike: the RMS of every chord's first 100 ms (dBFS), what a longer hold of the chord before adds least to.
  let strikeSum = 0; let strikeCount = 0;
  for (const chord of chords) {
    const from = Math.max(0, frameOf(chord.time));
    for (let index = from; index < Math.min(left.length, from + ms(100)); index += 1) {
      strikeSum += left[index]! * left[index]! + right[index]! * right[index]!; strikeCount += 2;
    }
  }
  const strikeDb = strikeCount ? Number((20 * Math.log10(Math.max(1e-9, Math.sqrt(strikeSum / strikeCount)))).toFixed(3)) : undefined;
  return { changes, heads: chords.length, sampleRate: rate, ...(levelDb === undefined ? {} : { levelDb }), ...(strikeDb === undefined ? {} : { strikeDb }) };
}

async function seedSound(page: Page, sound: Sound): Promise<void> {
  await page.addInitScript(({ key, value }) => {
    localStorage.setItem(key, JSON.stringify({ version: 1, sound: value }));
  }, { key: SOUND_KEY, value: sound });
}

async function metronomeOff(page: Page): Promise<void> {
  const metronome = page.getByTestId("global-metronome");
  if (await metronome.count() > 0 && await metronome.first().getAttribute("aria-pressed") === "true") await metronome.first().click();
}

async function record(page: Page, play: () => Promise<void>, durationMs: number): Promise<void> {
  // The tap's bus is made by the app's first connection to the speakers; a short wait lets its worklet load.
  await expect.poll(() => page.evaluate(() => (window as unknown as { __v431cTap: { start(): Promise<boolean> } }).__v431cTap.start()), { timeout: 10_000 }).toBe(true);
  await play();
  await page.waitForTimeout(durationMs);
  await page.evaluate(() => (window as unknown as { __v431cTap: { stop(): Promise<void> } }).__v431cTap.stop());
}

async function read(page: Page, scene: Scene, sound: Sound, voicings: readonly (readonly number[])[], minNotes = 2): Promise<Change[]> {
  const reading = await page.evaluate(analyzeInPage, { voicings: voicings.map((chord) => [...chord]), minNotes });
  console.log(`V431C ROW ${JSON.stringify({ label: LABEL, scene, sound, heads: reading.heads, sampleRate: reading.sampleRate, levelDb: reading.levelDb, strikeDb: reading.strikeDb, error: reading.error, changes: reading.changes })}`);
  expect(reading.error, `${scene} ${sound}: the recording`).toBeUndefined();
  expect(reading.changes.length, `${scene} ${sound}: chord changes recorded`).toBeGreaterThanOrEqual(2);
  return reading.changes;
}

/** The Vault menu's ▶ follows the common BPM in later versions; 240 is the song's own, so every version plays alike. */
async function setCommonBpm(page: Page, bpm: number): Promise<void> {
  const value = page.getByTestId("global-bpm-value");
  if (Number(await value.getAttribute("aria-valuenow")) === bpm) return;
  await value.dblclick();
  const input = page.getByTestId("global-bpm-input");
  await expect(input).toBeFocused();
  await input.fill(String(bpm));
  await input.press("Enter");
  await expect.poll(async () => Number(await value.getAttribute("aria-valuenow"))).toBe(bpm);
}

async function wakeAudio(page: Page): Promise<void> {
  // The first click on the page lets the AudioContext start; the tap's bus is made when the app first connects.
  await page.mouse.click(5, 5);
}

async function runVoicingLoop(page: Page, sound: Sound, scene: Scene, query: string, voicings: readonly (readonly number[])[], durationMs: number): Promise<Change[]> {
  await seedSound(page, sound);
  await page.goto(query);
  const nav = page.locator('[data-nav="voicing-loop"]');
  if (await nav.isVisible().catch(() => false)) await nav.click();
  else {
    await page.locator('[data-nav="chord-dojo"]').click();
    await page.getByRole("tab", { name: "Voicing Loop" }).click();
  }
  await expect(page.getByTestId("voicing-loop-event").first()).toBeVisible();
  await metronomeOff(page);
  const reference = page.getByRole("button", { name: "お手本の音" });
  if (await reference.getAttribute("aria-pressed") !== "true") await reference.click();
  await page.locator("#voicing-loop-count-in").selectOption("0");
  const primary = page.getByTestId("voicing-loop-transport-primary");
  const startButton = primary.getByRole("button", { name: /開始|再開/ });
  const stopButton = primary.getByRole("button", { name: "停止", exact: true });
  await startButton.click(); await page.waitForTimeout(600); await stopButton.click(); await page.waitForTimeout(800);
  await record(page, () => startButton.click(), durationMs);
  await stopButton.click();
  return read(page, scene, sound, voicings, 2);
}

const scenes: Record<Scene, (page: Page, sound: Sound) => Promise<Change[]>> = {
  async editor(page, sound) {
    await seedSound(page, sound);
    await page.goto("/?p104=normal");
    await page.locator('[data-nav="vault"]').click();
    const row = page.locator(".lv-vault-row").filter({ hasText: "P10.4 合成曲" }).first();
    await expect(row).toBeVisible();
    await row.getByRole("button", { name: /開いて編集/ }).click();
    await expect(page.getByTestId("correction-card")).toHaveCount(8);
    await metronomeOff(page);
    // A short play first, so the instrument and the tap are ready before the measured run.
    const play = page.getByTestId("correction-play-song");
    await play.click(); await page.waitForTimeout(600); await play.click(); await page.waitForTimeout(800);
    await record(page, () => play.click(), 9_500);
    await play.click();
    return read(page, "editor", sound, P104_VOICINGS, 3);
  },
  // Two times round the loop (2 cards of 2 beats at 96 BPM = 2.5 s), untouched.
  "voicing-loop": (page, sound) => runVoicingLoop(page, sound, "voicing-loop", "/?vl14probe=1", VOICING_VOICINGS, 5_800),
  // Cards 1 and 2 share a voicing (2 s a card at 120 BPM): the struck-again notes must not be cut.
  "voicing-loop-keep": (page, sound) => runVoicingLoop(page, sound, "voicing-loop-keep", "/?p527Status=vl10-keep&vl14probe=1", KEEP_VOICINGS, 6_800),
  async home(page, sound) {
    await seedSound(page, sound);
    await page.goto("/?p104=normal");
    await expect(page.getByTestId("home-today-loop")).toBeVisible({ timeout: 30_000 });
    // Compare decay at the same tempo as the original recording and the Deck preview.
    await setCommonBpm(page, 240);
    await metronomeOff(page);
    const play = page.locator('[data-testid="home-today-loop"] button[aria-label="今日のループを再生"]');
    const stop = page.locator('[data-testid="home-today-loop"] button[aria-label="一時停止"]').first();
    await play.click(); await expect(stop).toBeVisible(); await page.locator(".lv-home-loop-record").press("Escape"); await page.waitForTimeout(800);
    await record(page, () => play.click(), 9_500);
    if (await stop.isVisible()) await stop.click();
    return read(page, "home", sound, P104_VOICINGS, 3);
  },
  async "vault-menu"(page, sound) {
    await seedSound(page, sound);
    await page.goto("/?p104=normal");
    await page.locator('[data-nav="vault"]').click();
    const row = page.locator(".lv-vault-row").filter({ hasText: "P10.4 合成曲" }).first();
    await expect(row).toBeVisible();
    if (await row.getAttribute("data-selected") !== "true") await row.click();
    await setCommonBpm(page, 240);
    const button = page.locator('[data-testid="vault-preview"] .lv-vault-preview-play-button').first();
    await expect(button).toBeVisible();
    await metronomeOff(page);
    await button.click(); await page.waitForTimeout(600); await button.click(); await page.waitForTimeout(800);
    await record(page, () => button.click(), 9_500);
    if (await button.getAttribute("aria-pressed") === "true") await button.click();
    return read(page, "vault-menu", sound, P104_VOICINGS, 3);
  },
  async "midi-keyboard"(page, sound) {
    await page.addInitScript(({ soundKey, value }) => {
      localStorage.setItem("loop-vault:live-midi-preferences:v1", JSON.stringify({ alwaysOnTop: true, showHistory: true, preferredInput: { backendId: "p12-synthetic", name: "synthetic", previousIndex: 0 } }));
      localStorage.setItem("loop-vault:live-midi-connection:v1", JSON.stringify({ autoConnect: true }));
      localStorage.setItem(soundKey, JSON.stringify({ version: 1, sound: value }));
    }, { soundKey: SOUND_KEY, value: sound });
    await page.goto("/?p12=midi");
    await page.evaluate(async () => (window as unknown as { __p12Midi: { connect(): Promise<void> } }).__p12Midi.connect());
    await expect(page.locator('[data-midi-kind="connected"]').first()).toBeVisible({ timeout: 15_000 });
    await metronomeOff(page);
    const emit = (notes: readonly number[], on: boolean) => page.evaluate(({ list, down }) => {
      (window as unknown as { __p12Midi: { emit(notes: number[], on: boolean): void } }).__p12Midi.emit(list, down);
    }, { list: [...notes], down: on });
    // Warm the monitor with one key, then play the four chords as a player re-strikes them: the old chord's keys
    // come up and the next chord's go down in the same moment (a common tone is lifted and struck again).
    await emit([72], true); await page.waitForTimeout(300); await emit([72], false); await page.waitForTimeout(800);
    // The six chords are played by the page's own clock, one a second, so every version gets the same keys at the
    // same times (a round trip to the test per chord moved them by 10–20 ms).
    await record(page, () => page.evaluate(async (voicings) => {
      const midi = (window as unknown as { __p12Midi: { emit(notes: number[], on: boolean): void } }).__p12Midi;
      const origin = performance.now();
      midi.emit(voicings[0]!, true);
      for (let index = 1; index < 6; index += 1) {
        await new Promise((resolve) => setTimeout(resolve, origin + index * 1_000 - performance.now()));
        midi.emit(voicings[(index - 1) % 4]!, false);
        midi.emit(voicings[index % 4]!, true);
      }
    }, P104_VOICINGS.map((chord) => [...chord])), 1_600);
    await emit(P104_VOICINGS[1], false);
    return read(page, "midi-keyboard", sound, P104_VOICINGS, 3);
  },
  // V432-R J: Jazz's 通して聴く of the first progression (three cards of 4 beats at 72 BPM).
  async jazz(page, sound) {
    await seedSound(page, sound);
    await openDojo(page, "midi");
    await page.getByRole("button", { name: "定番の進行", exact: true }).click();
    await selectDojoCategory(page, "jazz-progressions");
    await page.locator("[data-jazz-item=jazz-progressions-001]").getByTestId("jazz-open").click();
    await expect(page.getByTestId("dojo-jazz")).toBeVisible();
    await metronomeOff(page);
    const listen = page.getByTestId("jazz-listen-all");
    await listen.click(); await page.waitForTimeout(600); await listen.click(); await page.waitForTimeout(800);
    await record(page, () => listen.click(), 8_500);
    if (await listen.getAttribute("aria-pressed") === "true") await listen.click();
    return read(page, "jazz", sound, JAZZ_001_VOICINGS, 3);
  },
  // V432-R J: the ear practice's 全体をもう一度 (4 bars at 80 BPM); the question is drawn from a fixed seed.
  async ear(page, sound) {
    await seedSound(page, sound);
    await page.addInitScript(() => {
      let seed = 0x2f6b1a3;
      Math.random = () => { seed = (seed * 1_664_525 + 1_013_904_223) >>> 0; return seed / 2 ** 32; };
    });
    await openDojo(page, "midi");
    await page.getByTestId("ear-open").click();
    await page.getByTestId("ear-start").click();
    await expect(page.getByTestId("ear-run")).toBeVisible();
    await metronomeOff(page);
    // The first lap plays by itself: let it end, so nothing of it sounds under the measured one.
    await page.waitForTimeout(14_000);
    const voicings = await page.evaluate(() => {
      const ask = (window as unknown as { __earAnswer: (index: number) => readonly number[] | undefined }).__earAnswer;
      const all: number[][] = [];
      for (let index = 0; ask(index); index += 1) all.push([...ask(index)!]);
      return all;
    });
    await record(page, () => page.getByTestId("ear-listen-lap").click(), 12_500);
    console.log(`V431C EAR ${JSON.stringify(voicings)}`);
    return read(page, "ear", sound, voicings, 2);
  },
  // V432-R J: Custom Drill's stage 1 (お手本を聴く) of the sequence sample: a pad chord a bar under the line, 88 BPM.
  async "custom-drill"(page, sound) {
    await seedSound(page, sound);
    await page.goto("/?p12&cdprobe");
    await page.locator('[data-nav="custom-drill"]').click();
    await page.getByTestId("cd-card-sample-thirds").click();
    await expect(page.getByTestId("cd-stage")).toBeVisible();
    await metronomeOff(page);
    const start = page.getByTestId("cd-start");
    const stop = page.getByTestId("cd-stop");
    await start.click(); await page.waitForTimeout(600); await stop.click(); await page.waitForTimeout(800);
    await record(page, () => start.click(), 11_500);
    if (await stop.isVisible()) await stop.click();
    return read(page, "custom-drill", sound, CUSTOM_DRILL_PADS, 3);
  },
  // V432-R J: the Harmony Lab's この形をお手本再生 (I-IV-V-I of the first unit, in the drill's first key).
  async "harmony-lab"(page, sound) {
    await seedSound(page, sound);
    await page.addInitScript((key) => localStorage.setItem(key, JSON.stringify({ auto: false })), "loop-vault:harmony-lab-flow:v1");
    await openDojo(page, "midi");
    await page.getByTestId("home-harmony-lab").getByRole("button", { name: "和声ラボ", exact: true }).click();
    if (!(await page.getByTestId("harmony-lab-map").isVisible().catch(() => false))) await page.getByTestId("dojo-back").click();
    await page.getByTestId("harmony-lab-unit-triad-foundation").click();
    const drill = page.getByTestId("harmony-lab-drill-i-iv-v-i");
    if (await drill.isVisible().catch(() => false)) await drill.click();
    const model = page.getByTestId("harmony-lab-play-model");
    await expect(model).toBeEnabled();
    await model.click(); await page.waitForTimeout(4_000);
    await record(page, () => model.click(), 4_000);
    return read(page, "harmony-lab", sound, HARMONY_LAB_VOICINGS, 3);
  },
  // V432-R J: the text intake's ▶ (the shared text transport, which this round does not change), loop on.
  async "capture-text"(page, sound) {
    await seedSound(page, sound);
    const capture = await openTextCapture(page);
    await capture.getByTestId("text-progression-input").fill("| C | F | G | Am |");
    await metronomeOff(page);
    const primary = capture.getByTestId("text-transport-primary");
    const stop = capture.getByTestId("text-transport-stop");
    await primary.click(); await page.waitForTimeout(600); await stop.click(); await page.waitForTimeout(800);
    await record(page, () => primary.click(), 9_500);
    await stop.click();
    // The text voicings are the transport's own: the common tones are not read here.
    return read(page, "capture-text", sound, [[]], 2);
  },
};

for (const scene of Object.keys(scenes) as Scene[]) {
  for (const sound of ["electric-piano", "piano"] as const) {
    test(`V431-C: ${scene} ${sound}: the chord changes of a plain run-through`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.addInitScript(recorderInit);
      await wakeAudio(page).catch(() => undefined);
      const changes = await scenes[scene](page, sound);
      if (COLLECT) return;
      for (const change of changes) {
        expect(change.clicks, `${scene} ${sound} change ${change.index}: clicks (max ${change.maxD})`).toBe(0);
        expect(change.dip, `${scene} ${sound} change ${change.index}: dip, v4.3.0 floor`).toBeGreaterThanOrEqual(V430_DIP_FLOOR[scene][sound]);
        for (const tone of change.common) {
          expect(tone.late, `${scene} ${sound} change ${change.index}: common tone ${tone.pitch}`).toBeGreaterThanOrEqual(COMMON_TONE_FLOOR);
        }
      }
    });
  }
}
