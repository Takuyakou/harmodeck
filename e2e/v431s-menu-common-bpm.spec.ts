import { expect, test, type Page } from "@playwright/test";
import { arrivalAt } from "../src/testing/lineArrival";
import { chooseTextSetting, openTextCapture } from "./helpers/app";

/**
 * V431s D: the Vault list and the Voicing Loop picker play their ▶ at the header's common BPM, and the line,
 * the light and the roll count at that same value — never the song's own BPM.
 *
 * The progression's song BPM is 100 while the header's common BPM is 60 and 180, so a screen that still used
 * `row.bpm` / `candidate.bpm` for the sound or the line fails the bar-length check. Each chord sounds one beat
 * and then rests (`_`), so every chord head is a clean rise at the audio tap.
 *
 * Measured the way V431h and the V431i audit measure: the line is sampled every frame, a crossing is
 * interpolated between the two frames around it, and the sound is the tap's rise at that head (the one nearest
 * the booking time the preview announced). These two screens do not publish `__lvPlayheadFrame` (that is the
 * editor's); the loop roll's line is the same measurement.
 *
 * While playing, the common BPM is changed 120 → 90 → 180: the sound restarts from the head of the chord it is
 * sounding and the line must jump back to that head (never forward or elsewhere) and adopt the new booking time.
 */

declare global {
  interface Window {
    __lvAudioTap?: {
      start(fftSize?: number): boolean;
      rms(ms: number): Promise<number>;
      sample(): number;
      info(): {
        currentTime: number;
        baseLatency: number;
        outputLatency: number;
        stampContextTime: number;
        nativeContext: boolean;
      };
    };
  }
}

/** The probe also stamps the performance clock and the audible context time (audioTapProbe.ts). */
interface TapClock {
  readonly performanceNow: number;
  readonly audibleTime: number;
  readonly outputLatency: number;
}

const PROGRESSION = "| Cmaj7 _ _ _ | Am7 _ _ _ | Fmaj7 _ _ _ | G7 _ _ _ |";
const TITLE = "V431s 共通 BPM";
/** The song's own BPM — deliberately different from both common BPMs. */
const SONG_BPM = 100;
/**
 * V431z7 2: the Voicing Loop half reads the picker's own list — the fixture's progressions (`vl15-picker`), which
 * the picker can practise. The row is four chords, so the same reading as the Vault's applies.
 */
const VOICING_FIXTURE = "?p527Status=vl15-picker";
const VOICING_ROW = "Public plain loop";
/** That row's own BPM (the song's), deliberately different from both common BPMs. */
const VOICING_ROW_BPM = 120;
const BAR_BEATS = 4;
const barMs = (bpm: number) => (BAR_BEATS * 60_000) / bpm;

interface Frame {
  /** Milliseconds since the recording started. */
  readonly t: number;
  /** The loop roll's line, or null while it is not drawn. */
  readonly x: number | null;
  /** The audio tap's RMS at this frame. */
  readonly level: number;
  /** The header's common BPM as shown at this frame. */
  readonly bpm: number;
  /** The lit chord card (index), or null. */
  readonly lit: number | null;
  /** The Vault rows playing at this frame. */
  readonly playing: readonly string[];
  /** The ▶/■ button's `aria-pressed`. */
  readonly pressed: boolean;
}

/** One playback the preview announced: the booking time mapped onto the performance clock. */
interface Start {
  readonly t: number;
  readonly bookingAt: number;
}

interface Recording {
  /** The page's performance clock when the frames' `t` was 0. */
  readonly startedAt: number;
  readonly frames: readonly Frame[];
  /** Each roll cell's left edge (px), the line's own coordinate. */
  readonly cells: readonly number[];
  readonly starts: readonly Start[];
  /**
   * V431z7 1: when each card's light went on (the observer's own times). V433 34: `audible` is the app's audible
   * context time read at that same moment, the clock the light itself follows.
   */
  readonly lights: readonly { readonly chord: number; readonly t: number; readonly audible: number }[];
  /** V431z3 ①: the raw PCM the same playback sent, for the chord heads' onsets (the analyser runs late). */
  readonly pcm: RawRecording;
  /** V431z9 1: when the recorder counted the last chord's head + 1 bar (booking clock), and the last frame's x. */
  readonly end: { readonly songEndAt: number | null; readonly lastX: number | null };
  /** V432-R I: a break in the raw PCM tap's numbered quanta ("" when they follow on); such a recording is taken again. */
  readonly gap: string;
}

/** The raw PCM tap's own coordinates: audio clock at its first sample, its rate, and a clock pair read at the end. */
interface RawRecording {
  readonly startedAt: number;
  /** V431z5 1: the frames the worklet reported, to place the first recorded sample on the app's clock. */
  readonly firstFrame: number;
  readonly startFrame: number;
  readonly sampleRate: number;
  readonly durationMs: number;
  readonly clock: { readonly audibleTime: number; readonly performanceNow: number };
}

interface HeadReading {
  readonly chord: number;
  readonly line: number;
  readonly sound: number | null;
  readonly diff: number | null;
}

interface ScreenReading {
  readonly screen: string;
  readonly bpm: number;
  readonly bar: number;
  readonly heads: readonly HeadReading[];
  readonly lit: readonly { readonly chord: number; readonly t: number; readonly head: number }[];
}

async function seedProgression(page: Page, query = ""): Promise<void> {
  const capture = await openTextCapture(page, query);
  await capture.getByTestId("text-progression-input").fill(PROGRESSION);
  await chooseTextSetting(capture, "text-progression-key", "C major");
  await capture.getByTestId("text-progression-name").fill(TITLE);
  const bpm = capture.getByTestId("text-progression-bpm");
  await bpm.fill(String(SONG_BPM));
  await bpm.press("Enter");
  await expect(bpm).toHaveValue(String(SONG_BPM));
  await capture.getByTestId("text-progression-save").click();
  await expect(page.locator("#main-content")).toHaveAttribute("aria-label", "Deck"); // V432-2 U16: the screen word is Deck now (was Vault)
  await expect(page.getByTestId("vault-preview")).toBeVisible();
}

/** The one app-wide BPM in the header: double-click, type the number, Enter. */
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

/** V431z9 1: how long the recording runs on past the last chord's head + 1 bar. */
const END_TAIL_MS = 150;
/** V431z9 1: a recording that never learns when its song ends gives up here. */
const RECORD_CAP_MS = 30_000;

/**
 * Clicks ▶ and records every frame: the line's x, the tap's level, the header's BPM, the lit card and the
 * playing rows/button. V431z9 1: it runs for at least `durationMs` and until one bar after the last chord's head,
 * then `END_TAIL_MS` more — the frames, the lights and the raw PCM alike. The end is counted from the latest
 * playback's booking time at the BPM shown when it started, from the chord its line starts at (a restart begins
 * at the sounding chord). The Vault's playback ends one beat after the last head, so the line cannot mark it.
 */
async function record(page: Page, options: {
  readonly roll: string;
  readonly button: string;
  readonly durationMs: number;
}): Promise<Recording> {
  return page.evaluate(({ roll, button, durationMs, tailMs, capMs }) => new Promise<Recording>((resolve, reject) => {
    const tap = window.__lvAudioTap;
    if (!tap) throw new Error("no audio tap");
    const pcm = window.__lvPcmTap;
    if (!pcm) throw new Error("no raw PCM tap");
    tap.start(128);
    void pcm.start().then((began) => {
      if (!began) reject(new Error("the raw PCM tap did not start"));
      const container = document.querySelector<HTMLElement>(roll);
      if (!container) throw new Error(`no roll: ${roll}`);
      const trigger = document.querySelector<HTMLElement>(button);
      if (!trigger) throw new Error(`no play button: ${button}`);
      const cells = [...container.querySelectorAll<HTMLElement>("[data-roll-chord]")].map((cell) => cell.offsetLeft);
      // When the latest playback's last chord head + 1 bar is due, once its first drawn frame shows its chord.
      let songEndAt: number | undefined;
      let pendingBooking: { bookingAt: number; bpm: number } | undefined;
      const head = () =>container.querySelector<HTMLElement>('[data-testid="home-loop-roll-head"]');
      const frames: Frame[] = [];
      const starts: Start[] = [];
      let seenStart: number | undefined;
      const started = performance.now();
      // V431z7 1: the moment a card's light goes on, read by an observer rather than by the 16.7 ms frame poll.
      const lights: { chord: number; at: number; audible: number }[] = [];
      const seen = new Set<HTMLElement>();
      const readLights = () => {
        const at = performance.now() - started;
        [...document.querySelectorAll<HTMLElement>(".lv-progression-chord")].forEach((card, chord) => {
          const on = card.getAttribute("data-current") === "true" || card.hasAttribute("data-playing");
          if (on && !seen.has(card)) {
            seen.add(card);
            lights.push({ chord, at, audible: (tap.info() as unknown as TapClock).audibleTime });
          } else if (!on && seen.has(card)) seen.delete(card);
        });
      };
      const observer = new MutationObserver(readLights);
      observer.observe(document.body, {
        subtree: true,
        attributes: true,
        attributeFilter: ["data-current", "data-playing"],
        childList: true,
      });
      readLights();
      trigger.click();
      const tick = (frameTime: number) => {
        const now = frameTime;
        const element = head();
        const raw = element !== null && !element.hidden
          ? Number(/translateX\((-?[\d.]+)px\)/.exec(element.style.transform)?.[1])
          : Number.NaN;
        const cards = [...document.querySelectorAll<HTMLElement>(".lv-progression-chord")];
        const lit = cards.findIndex((card) => card.getAttribute("data-current") === "true");
        const info = (window as typeof window & { __lvPreviewStartInfo?: { audioStartTime?: number } }).__lvPreviewStartInfo;
        if (info?.audioStartTime !== undefined && info.audioStartTime !== seenStart) {
          seenStart = info.audioStartTime;
          const clock = tap.info() as unknown as TapClock;
          // V431z3 §2-1, V431z4 ①: when the booking is *heard*, on the performance clock. `audibleTime` is the
          // context time of the sample leaving the speakers, so an audio time maps to the performance clock as
          // below — the same map the raw PCM onsets use, and the one the line itself follows.
          starts.push({
            t: now - started,
            bookingAt: clock.performanceNow + (info.audioStartTime - clock.audibleTime) * 1000 - started,
          });
          const shown = Number(document.querySelector('[data-testid="global-bpm-value"]')?.getAttribute("aria-valuenow") ?? 0);
          pendingBooking = { bookingAt: starts[starts.length - 1]!.bookingAt, bpm: shown };
          songEndAt = undefined;
        }
        if (pendingBooking && Number.isFinite(raw)) {
          let chord = 0;
          for (let index = 0; index < cells.length; index += 1) if (raw >= cells[index]! - 0.5) chord = index;
          songEndAt = pendingBooking.bookingAt + (cells.length - chord) * (4 * 60_000) / pendingBooking.bpm;
          pendingBooking = undefined;
        }
        frames.push({
          t: now - started,
          x: Number.isFinite(raw) ? raw : null,
          level: tap.sample(),
          bpm: Number(document.querySelector('[data-testid="global-bpm-value"]')?.getAttribute("aria-valuenow") ?? 0),
          lit: lit < 0 ? null : lit,
          playing: [...document.querySelectorAll<HTMLElement>('.lv-vault-row[data-playing="true"]')].map((row) => row.dataset.rowId ?? ""),
          pressed: trigger.getAttribute("aria-pressed") === "true",
        });
        const done = now - started >= durationMs && songEndAt !== undefined && now - started >= songEndAt + tailMs;
        if (!done && now - started > capMs) {
          observer.disconnect();
          void pcm.stop();
          reject(new Error(`no song end was known within ${capMs} ms`));
          return;
        }
        if (!done) requestAnimationFrame(tick);
        else {
          observer.disconnect();
          void pcm.stop().then((recorded) => {
            const clock = tap.info() as unknown as TapClock;
            resolve({
              startedAt: started,
              frames,
              cells,
              starts,
              lights: lights.map((light) => ({ chord: light.chord, t: light.at, audible: light.audible })),
              end: { songEndAt: songEndAt ?? null, lastX: frames.at(-1)?.x ?? null },
              gap: recorded.quanta.gap,
              pcm: {
                startedAt: recorded.quanta.startedAt,
                firstFrame: recorded.quanta.firstFrame,
                startFrame: recorded.quanta.startFrame,
                sampleRate: recorded.quanta.sampleRate,
                durationMs: recorded.ms,
                clock: { audibleTime: clock.audibleTime, performanceNow: clock.performanceNow },
              },
            });
          });
        }
      };
      requestAnimationFrame(tick);
    });
  }), { ...options, tailMs: END_TAIL_MS, capMs: RECORD_CAP_MS });
}

/** V431z9 1: the frames reach one bar past the last chord's sounded head (nothing at the end is cut off). */
function expectLastBarRecorded(recording: Recording, lastSound: number, bpm: number, label: string): void {
  const lastT = recording.frames[recording.frames.length - 1]!.t;
  expect(lastT, `${label}: the recording runs to one bar after the last chord's head (end ${JSON.stringify(recording.end)}, cells ${JSON.stringify(recording.cells)})`).toBeGreaterThanOrEqual(lastSound + barMs(bpm));
}

/**
 * V431z8 3: the frames that actually *move* between two heads. The line waits at a head until the next note is
 * due, and it stops at the end of the playback; those frames carry no direction and flatten a straight-line fit,
 * so they are left out. A point is kept only when x has advanced past the last kept one.
 */
function movingPoints(frames: readonly Frame[], from: number, to: number): { t: number; x: number }[] {
  const points: { t: number; x: number }[] = [];
  for (const frame of frames) {
    if (frame.x === null || frame.x <= from + 0.5 || frame.x > to) continue;
    const last = points[points.length - 1];
    if (last !== undefined && frame.x <= last.x + 0.02) continue;
    points.push({ t: frame.t, x: frame.x });
  }
  return points;
}

/** Runs of drawn frames: the line leaves view between playbacks, and jumps back at a restart. */
function lineRuns(frames: readonly Frame[]): Frame[][] {
  const runs: Frame[][] = [];
  let current: Frame[] = [];
  let previous: number | undefined;
  for (const frame of frames) {
    if (frame.x === null || (previous !== undefined && frame.x < previous - 1)) {
      if (current.length) runs.push(current);
      current = [];
    }
    if (frame.x !== null) current.push(frame);
    previous = frame.x ?? undefined;
  }
  if (current.length) runs.push(current);
  return runs;
}

/** When the line reaches `target` px, interpolated between the two frames around it (the line is straight). */
function crossingAt(run: readonly Frame[], target: number): number | undefined {
  for (let index = 1; index < run.length; index += 1) {
    const before = run[index - 1]!;
    const here = run[index]!;
    if (before.x! >= target - 0.01 || here.x! < target - 0.01) continue;
    const delta = here.x! - before.x!;
    return delta > 0 ? before.t + ((target - before.x!) / delta) * (here.t - before.t) : here.t;
  }
  return undefined;
}

/**
 * V431z3 ①, V431z6 ①: the chords' onsets, read from the raw PCM the playback sent (`__lvPcmTap`).
 *
 * A chord's head is a *transient*: the wave moves sharply. The analyser's level was one output latency late; a
 * level threshold is not enough either, because the menu screens' chords overlap legato and the electric piano
 * pans slowly, which swings the level of one channel with no new note at all. The 2nd difference spikes only
 * where a note starts (measured: 0.005-0.011 at every head, 0.0001 at the pan's swings).
 */
async function pcmOnsets(page: Page, recording: Recording): Promise<number[]> {
  return page.evaluate(({ pcm, startedAt }) => {
    const tap = (window as typeof window & { __lvPcmTap?: { rawWindow: (from?: number, to?: number) => readonly number[] } }).__lvPcmTap;
    if (!tap) return [];
    const rate = pcm.sampleRate;
    const transient = 0.003;
    const quiet = 0.0002;
    const gapSamples = Math.round(rate * 0.15);
    const backSamples = Math.round(rate * 0.005);
    const onsetMs: number[] = [];
    let previous2 = 0;
    let previous1 = 0;
    let index = 0;
    let lastOnset = -Infinity;
    let recent: number[] = [];
    for (let fromMs = 0; fromMs < pcm.durationMs; fromMs += 1000) {
      const chunk = tap.rawWindow(fromMs, Math.min(pcm.durationMs, fromMs + 1000));
      for (let probe = 0; probe < chunk.length; probe += 1, index += 1) {
        const sample = chunk[probe]!;
        if (index >= 2) {
          const value = sample - 2 * previous1 + previous2;
          recent.push(Math.abs(value));
          if (recent.length > backSamples) recent.shift();
          if (Math.abs(value) > transient && index - lastOnset > gapSamples) {
            // The attack's first sharp move; step back over the soft part of the same transient, so a quieter
            // chord does not report its head later than a loud one.
            let at = 0;
            for (let back = recent.length - 2; back >= 0; back -= 1) {
              if (recent[back]! <= quiet) break;
              at = back;
            }
            onsetMs.push(((index - (recent.length - 1 - at)) / rate) * 1000);
            lastOnset = index;
            recent = [];
          }
        }
        previous2 = previous1;
        previous1 = sample;
      }
    }
    // Recording time -> the frames' performance clock, on the same map the booking uses: the tap's audible
    // context time pairs with the performance clock (a head is compared with the line on the ear's clock). The
    // first recorded sample's place on the app's clock is its own frame number (`firstFrame`): the worklet's
    // `currentFrame / sampleRate` is the context time. V433 34: `startedAt` is `currentTime` read when the start
    // message *arrived* on the main thread, up to a quantum or more after `startFrame`; it put every onset that late.
    const origin = pcm.firstFrame / rate;
    const perfOf = (ms: number) => pcm.clock.performanceNow + (origin + ms / 1000 - pcm.clock.audibleTime) * 1000 - startedAt;
    return onsetMs.map(perfOf);
  }, { pcm: recording.pcm, startedAt: recording.startedAt });
}

function nearestOnset(onsets: readonly number[], target: number, windowMs: number): number | undefined {
  let best: number | undefined;
  let bestDistance = windowMs;
  for (const onset of onsets) {
    const distance = Math.abs(onset - target);
    if (distance <= bestDistance) { best = onset; bestDistance = distance; }
  }
  return best;
}

/** The chord cell a line x is inside. */
function chordAt(cells: readonly number[], x: number): number {
  let chord = 0;
  for (let index = 0; index < cells.length; index += 1) if (x >= cells[index]! - 0.5) chord = index;
  return chord;
}

/**
 * Reads one steady playback at `bpm`: every chord head's line crossing against the tap's rise at the same head,
 * and the bar length the line moves at. Fails when the line follows the song's BPM instead of the header's.
 */
function readSteady(recording: Recording, onsets: readonly number[], screen: string, bpm: number, expectLight: boolean): ScreenReading {
  const { frames, cells } = recording;
  const runs = lineRuns(frames);
  expect(runs.length, `${screen} ${bpm}: one playback is drawn`).toBeGreaterThan(0);
  const run = runs[runs.length - 1]!;
  expect(run.length, `${screen} ${bpm}: the line is drawn for the song`).toBeGreaterThan(60);
  expect(Math.abs(run[0]!.x! - cells[0]!), `${screen} ${bpm}: the line starts at the first cell`).toBeLessThanOrEqual(2);

  const booking = recording.starts[recording.starts.length - 1];
  expect(booking, `${screen} ${bpm}: the preview announced its booking time`).toBeDefined();
  const expected = (chord: number) => booking!.bookingAt + chord * barMs(bpm);

  // V431z5 §1: the heads' sounds come from the raw PCM only, and the line's arrival at a head comes from a
  // straight line through *every* frame drawn during that chord — one frame's x carries the 16.7 ms jitter.
  const heads: HeadReading[] = [];
  for (let chord = 0; chord < cells.length; chord += 1) {
    const sound = nearestOnset(onsets, expected(chord), 150);
    const from = cells[chord]!;
    // The last chord has no next cell: its bar is as wide as the first one (the roll's cells are even).
    const to = cells[chord + 1] ?? cells[chord]! + (cells[1]! - cells[0]!);
    const line = arrivalAt(movingPoints(run, from, to), from);
    expect(line, `${screen} ${bpm}: the line reaches chord ${chord + 1}'s head`).not.toBeUndefined();
    heads.push({ chord, line: line!, sound: sound ?? null, diff: sound === undefined ? null : line! - sound });
  }

  for (const head of heads) {
    expect(head.sound, `${screen} ${bpm}: chord ${head.chord + 1} is heard at its head`).not.toBeNull();
    // V432-R I: every head and light is measured and printed before a run is judged (soft), the limit is the same.
    expect.soft(Math.abs(head.diff!), `${screen} ${bpm}: chord ${head.chord + 1} line vs sound (±20ms)`).toBeLessThanOrEqual(20);
    // The bar length is a fact about the sound: the drawn frames jitter by one 16.7 ms frame either way.
    if (head.chord > 0) {
      const previous = heads[head.chord - 1]!;
      expect(Math.abs(head.sound! - previous.sound! - barMs(bpm)), `${screen} ${bpm}: chord ${head.chord + 1} is one bar at ${bpm} after the one before (±10ms)`)
        .toBeLessThanOrEqual(10);
    }
  }
  expectLastBarRecorded(recording, heads[heads.length - 1]!.sound!, bpm, `${screen} ${bpm}`);
  // The line must not drift away from the sound toward the end.
  expect(Math.abs(heads[heads.length - 1]!.diff!), `${screen} ${bpm}: the difference does not grow`)
    .toBeLessThanOrEqual(Math.abs(heads[0]!.diff!) + 10);

  const lights: { chord: number; t: number; head: number }[] = [];
  if (expectLight) {
    // V431z7 1: the light's own moment, from the observer that saw the attribute go on — not the 16.7 ms frame
    // poll. It is compared with the chord's sound (the raw PCM onset), on the same basis as the line (±20 ms).
    const changes = recording.lights;
    expect(changes.map((change) => change.chord), `${screen} ${bpm}: each card lights in turn`).toEqual([0, 1, 2, 3]);
    for (const change of changes) {
      const head = heads[change.chord]!;
      // V433 34: the light is compared with the sound on the audio clock. The light is read from that clock, and the
      // raw PCM is on it exactly; mapping both onto the page clock went through one clock pair read at the end of
      // the recording, whose own error (measured: up to 25 ms, one value per recording) moved every sound at once.
      const soundCtx = head.sound === null ? null
        : (head.sound + recording.startedAt - recording.pcm.clock.performanceNow) / 1000 + recording.pcm.clock.audibleTime;
      const lightVsSound = soundCtx === null ? null : (change.audible - soundCtx) * 1000;
      console.log(`V431Z7 LIGHT ${JSON.stringify({ screen, bpm, chord: change.chord, lightAt: Number(change.t.toFixed(1)), soundAt: head.sound === null ? null : Number(head.sound.toFixed(1)), pageClockDiff: head.sound === null ? null : Number((change.t - head.sound).toFixed(1)), diff: lightVsSound === null ? null : Number(lightVsSound.toFixed(1)) })}`);
      lights.push({ chord: change.chord, t: change.t, head: head.line });
      expect(head.sound, `${screen} ${bpm}: card ${change.chord + 1} lights where its chord is heard`).not.toBeNull();
      // V431z7 1: the first card is marked current as the playback starts (before its note is due, which the line
      // itself waits for), so only the cards that change with the music are compared with the sound's head.
      if (change.chord === 0) continue;
      expect.soft(Math.abs(lightVsSound!), `${screen} ${bpm}: card ${change.chord + 1} lights with its chord (±20ms)`)
        .toBeLessThanOrEqual(20);
    }
  }
  const reading: ScreenReading = { screen, bpm, bar: barMs(bpm), heads, lit: lights };
  console.log(`V431S D ${JSON.stringify(reading)}`);
  return reading;
}

/**
 * Reads a playback whose common BPM changed while it played. Each change must restart the sound at the head of
 * the chord it was sounding: the line jumps back to that head (never forward or elsewhere), starts moving at the
 * new playback's booking time, and its next heads stay within ±20 ms of the sound.
 */
function readChanges(recording: Recording, onsets: readonly number[], screen: string, bpms: readonly number[]): ScreenReading[] {
  const { frames, cells } = recording;
  const segments: { bpm: number; frames: Frame[] }[] = [];
  for (const frame of frames) {
    const last = segments[segments.length - 1];
    if (!last || last.bpm !== frame.bpm) segments.push({ bpm: frame.bpm, frames: [frame] });
    else last.frames.push(frame);
  }
  expect(segments.map((segment) => segment.bpm), `${screen}: the common BPM changes 120 → 90 → 180`).toEqual([...bpms]);

  const readings: ScreenReading[] = [];
  for (let index = 1; index < segments.length; index += 1) {
    const bpm = segments[index]!.bpm;
    const previous = segments[index - 1]!.frames;
    const lastDrawn = [...previous].reverse().find((frame) => frame.x !== null);
    expect(lastDrawn, `${screen} ${bpm}: the line was drawn before the change`).toBeDefined();
    const current = chordAt(cells, lastDrawn!.x!);
    const run = lineRuns(segments[index]!.frames).at(-1);
    expect(run, `${screen} ${bpm}: the restarted playback draws the line`).toBeDefined();
    const restart = run!;
    const first = restart[0]!;

    // Back to the head of the chord that was sounding, and nowhere else.
    expect(Math.abs(first.x! - cells[current]!), `${screen} ${bpm}: the line goes back to chord ${current + 1}'s head`)
      .toBeLessThanOrEqual(2);
    expect(first.x!, `${screen} ${bpm}: the line does not jump forward`).toBeLessThanOrEqual(lastDrawn!.x! + 1);
    // Nothing in the changed segment jumps before that head, or past the next one.
    const nextLeft = cells[current + 1] ?? cells[cells.length - 1]! + 1_000;
    for (const frame of segments[index]!.frames) {
      if (frame.x === null) continue;
      expect(frame.x, `${screen} ${bpm}: the line never jumps before chord ${current + 1}'s head`).toBeGreaterThanOrEqual(cells[current]! - 2);
      if (frame.t <= first.t + 300) {
        expect(frame.x, `${screen} ${bpm}: the line never jumps past the next head`).toBeLessThanOrEqual(nextLeft + 2);
      }
    }

    // The new playback's own booking time, adopted by the line.
    const booking = recording.starts.find((start) => Math.abs(start.t - first.t) <= 120);
    expect(booking, `${screen} ${bpm}: the restarted playback announced its booking time`).toBeDefined();
    // V431z5 §1, V431z8 3: the line's arrival at the head, from a straight line through the frames that *move*
    // during that bar. The frames that sit still at the head (the line waits there until the new playback's first
    // note is due) carry no direction and are left out. The arrival is compared with the new playback's own raw
    // PCM onset — the sound itself — not with the announced booking time.
    const restartPoints = movingPoints(restart, cells[current]!, cells[current + 1] ?? cells[current]! + (cells[1]! - cells[0]!));
    const lineStart = arrivalAt(restartPoints, cells[current]!);
    expect(lineStart, `${screen} ${bpm}: the line starts at the restarted head`).not.toBeUndefined();

    const heads: HeadReading[] = [];
    const firstSound = nearestOnset(onsets, booking!.bookingAt, 150);
    expect(firstSound, `${screen} ${bpm}: the restarted head is heard`).not.toBeUndefined();
    expect.soft(Math.abs(lineStart! - firstSound!), `${screen} ${bpm}: the line counts from the new playback's sound (±20ms)`)
      .toBeLessThanOrEqual(20);
    heads.push({ chord: current, line: lineStart!, sound: firstSound!, diff: lineStart! - firstSound! });
    let chord = current + 1;
    while (chord < cells.length) {
      const expected = booking!.bookingAt + (chord - current) * barMs(bpm);
      // Stop before the next change: only the heads this segment really contains.
      if (crossingAt(restart, cells[chord]!) === undefined) break;
      // V432-R I: the arrival is the fit through the chord's moving frames, as in the steady reading. The frame
      // crossing read late here: the roll's cells have a gap, so the line jumps over it at the head and the
      // interpolation across that jump lands near the later frame (10 runs: +4 to +11 ms against the fit).
      const line = arrivalAt(movingPoints(restart, cells[chord]!, cells[chord + 1] ?? cells[chord]! + (cells[1]! - cells[0]!)), cells[chord]!);
      if (line === undefined) break;
      const sound = nearestOnset(onsets, expected, 150);
      heads.push({ chord, line, sound: sound ?? null, diff: sound === undefined ? null : line - sound });
      chord += 1;
    }

    for (let position = 0; position < heads.length; position += 1) {
      const head = heads[position]!;
      expect(head.sound, `${screen} ${bpm}: chord ${head.chord + 1} is heard at its head`).not.toBeNull();
      expect.soft(Math.abs(head.diff!), `${screen} ${bpm}: chord ${head.chord + 1} line vs sound (±20ms)`).toBeLessThanOrEqual(20);
      if (position > 0) {
        // V431z6 ①: the bar is a fact about the sound; the drawn line jitters by a frame either way.
        const previous = heads[position - 1]!;
        expect(Math.abs(head.sound! - previous.sound! - barMs(bpm)),
          `${screen} ${bpm}: chord ${head.chord + 1} is one bar at ${bpm} after the one before (±10ms)`).toBeLessThanOrEqual(10);
      }
    }
    // V431z9 1: the last segment plays on to the end of the song; its last chord is recorded for a whole bar.
    const lastHead = heads[heads.length - 1]!;
    if (index === segments.length - 1 && lastHead.chord === cells.length - 1) {
      expectLastBarRecorded(recording, lastHead.sound!, bpm, `${screen} ${bpm}`);
    }
    const reading: ScreenReading = { screen, bpm, bar: barMs(bpm), heads, lit: [] };
    readings.push(reading);
    console.log(`V431S D ${JSON.stringify(reading)}`);
  }
  return readings;
}

/** ▶, warm the audio clock and the samples, stop. The measured play is the one after it. */
async function warmUp(page: Page, button: string, roll: string): Promise<void> {
  await page.locator(button).click();
  await expect(page.locator(`${roll} [data-testid="home-loop-roll-head"]`)).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(500);
  if (await page.locator(button).getAttribute("aria-pressed") === "true") await page.locator(button).click();
  await page.waitForTimeout(500);
}

async function stopPlayback(page: Page, button: string): Promise<void> {
  // V431z7 1: the recording outlasts the timeline, so the playback often ends by itself. Only a playback that is
  // still running is stopped (a click after the end would start a new one, and the next ▶ would then stop it).
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (await page.locator(button).getAttribute("aria-pressed") !== "true") break;
    await page.locator(button).click();
    await page.waitForTimeout(400);
  }
  await expect.poll(async () => await page.locator(button).getAttribute("aria-pressed"), { timeout: 5_000 }).not.toBe("true");
  await page.waitForTimeout(300);
}

/**
 * V432-R I (H's numbered quanta): records and stops; a recording whose quanta break is not measured but taken
 * again, and three in a row mean the tap itself needs fixing.
 */
async function takeValid(page: Page, button: string, label: string, take: () => Promise<Recording>): Promise<Recording> {
  for (let attempt = 1; ; attempt += 1) {
    const recording = await take();
    await stopPlayback(page, button);
    if (recording.gap === "" || attempt === 3) {
      expect(recording.gap, `${label}: three recordings in a row had a break in their quanta`).toBe("");
      return recording;
    }
    console.log(`V432I INVALID ${label}: ${recording.gap}`);
  }
}

/** The common BPM changes 120 → 90 → 180 while one recording runs; it starts ▶ itself. */
async function recordChanges(page: Page, roll: string, button: string): Promise<Recording> {
  await setCommonBpm(page, 120);
  const changed = record(page, { roll, button, durationMs: 9_000 });
  await page.waitForTimeout(2_600);
  await setCommonBpm(page, 90);
  await page.waitForTimeout(3_200);
  await setCommonBpm(page, 180);
  return changed;
}

/** The Vault: ▶ in the chosen progression's right column; its row must show the song's own BPM throughout. */
async function measureVault(page: Page): Promise<void> {
  const button = '[data-testid="vault-preview"] .lv-vault-preview-play-button[aria-pressed]';
  const roll = '[data-testid="vault-preview"] .lv-home-roll';
  await expect(page.locator(`${roll} [data-roll-chord]`)).toHaveCount(4);
  await expect(page.getByTestId("vault-preview")).toContainText(`${SONG_BPM} BPM`);
  await warmUp(page, button, roll);

  for (const bpm of [60, 180]) {
    await setCommonBpm(page, bpm);
    await expect(page.getByTestId("vault-preview")).toContainText(`${SONG_BPM} BPM`);
    const recording = await takeValid(page, button, `vault ${bpm}`, () => record(page, { roll, button, durationMs: 3 * barMs(bpm) + 1_400 }));
    const reading = readSteady(recording, await pcmOnsets(page, recording), "vault", bpm, true);
    expect(reading.heads).toHaveLength(4);
    // The playing row stays the same one for the whole playback (a restart is not a different source).
    const playing = recording.frames.map((frame) => frame.playing.join(",")).filter(Boolean);
    expect(new Set(playing).size, "vault: one row plays throughout").toBe(1);
  }

  const recording = await takeValid(page, button, "vault changes", () => recordChanges(page, roll, button));
  const readings = readChanges(recording, await pcmOnsets(page, recording), "vault", [120, 90, 180]);
  expect(readings.map((reading) => reading.bpm)).toEqual([90, 180]);
}

/** The Voicing Loop picker: ▶ in the chosen progression's right column (the cards there carry no light). */
async function measureVoicingLoop(page: Page): Promise<void> {
  // V431z7 2: the picker's list is the fixture's own progressions (`vl15-picker`), not the text progression seeded
  // for the Vault half. Its rows are the ones the picker can practise; a saved text progression comes out
  // unavailable there, so it has no preview to measure.
  await page.goto(`/${VOICING_FIXTURE}`);
  await expect(page.locator("#main-content")).toBeVisible();
  await page.locator('[data-nav="voicing-loop"]').click();
  // V431z5 §2: the button that goes back to the list is drawn twice (one copy in the header, one in a zero-size
  // inline slot), so it is picked by role and name and narrowed to the one on screen.
  const back = page.getByRole("button", { name: "練習する進行" }).filter({ visible: true });
  if (await back.count() > 0) await back.click();
  await expect(page.getByTestId("voicing-loop-progression-row").first()).toBeVisible();
  const row = page.getByTestId("voicing-loop-progression-row").filter({ hasText: VOICING_ROW }).first();
  await expect(row).toBeVisible();
  // V431z5 §2: the row is a container; the part that picks the progression is its choice button.
  await row.getByTestId("voicing-loop-progression-choice").click();
  const preview = page.getByTestId("voicing-loop-preview");
  // The row keeps the song's own BPM; only what ▶ plays follows the header's common BPM.
  await expect(preview).toContainText(`${VOICING_ROW_BPM} BPM`);
  const button = '[data-testid="voicing-loop-preview-audition"]';
  const roll = '[data-testid="voicing-loop-preview-roll"] .lv-home-roll';
  await expect(page.locator(`${roll} [data-roll-chord]`)).toHaveCount(4);
  await warmUp(page, button, roll);

  for (const bpm of [60, 180]) {
    await setCommonBpm(page, bpm);
    await expect(preview).toContainText(`${VOICING_ROW_BPM} BPM`);
    const recording = await takeValid(page, button, `voicing-loop ${bpm}`, () => record(page, { roll, button, durationMs: 3 * barMs(bpm) + 1_400 }));
    const reading = readSteady(recording, await pcmOnsets(page, recording), "voicing-loop", bpm, false);
    expect(reading.heads).toHaveLength(4);
    expect(reading.lit, "voicing-loop: the picker's cards carry no light").toHaveLength(0);
    const pressed = recording.frames.filter((frame) => frame.pressed);
    expect(pressed.length, "voicing-loop: the ▶ stays pressed through the playback").toBeGreaterThan(recording.frames.length / 2);
  }

  const recording = await takeValid(page, button, "voicing-loop changes", () => recordChanges(page, roll, button));
  const readings = readChanges(recording, await pcmOnsets(page, recording), "voicing-loop", [120, 90, 180]);
  expect(readings.map((reading) => reading.bpm)).toEqual([90, 180]);
}

test("V431s D: the Vault's ▶ plays and draws at the common BPM, and a change restarts from the sounding chord", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await seedProgression(page);
  await measureVault(page);
});

test("V431s D: the Voicing Loop picker's ▶ plays and draws at the common BPM, and a change restarts from the sounding chord", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  // V431z7 2: no seeding here — the picker's list is the fixture's own (`vl15-picker`), whose rows it can practise.
  await measureVoicingLoop(page);
});
