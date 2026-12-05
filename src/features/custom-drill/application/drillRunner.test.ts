import { describe, expect, it } from "vitest";
import { calibrationClicks, calibrationTimeline, computeCalibration } from "../../../domain/customDrill/calibration";
import type { ReadChart } from "../../../domain/customDrill/chart";
import { SAMPLE_PACKS } from "../../../domain/customDrill/samples";
import { buildDrillTimeline } from "../../../domain/customDrill/timeline";
import { readPastedPack } from "../../../domain/customDrill/validate";
import type { DrillLapResult, DrillNoteOn } from "../../../domain/customDrill/judge";
import type { DrillAudio, DrillAudioRun } from "./drillAudio";
import type { DrillInputNote } from "./drillInput";
import { DrillRunner, lapGraceMs } from "./drillRunner";

const PACK = SAMPLE_PACKS[0]!.pack;
const chart = (() => { const result = readPastedPack(JSON.stringify(PACK), PACK.kind); if (!result.ok || result.kind === "progression") throw new Error(); return result.chart as ReadChart; })();

function harness(run: Omit<DrillAudioRun, "sound" | "countInBeats" | "clickInBar" | "sounds"> & Partial<DrillAudioRun>, offsetMs?: number) {
  let clock = 0;
  const timers: { at: number; callback: () => void; id: number }[] = [];
  let emit: (note: DrillInputNote) => void = () => undefined;
  const audio: DrillAudio = { start: async () => ({ firstLapEpochMs: 10_000 }), stop: () => undefined, dispose: () => undefined };
  const laps: [number, DrillLapResult | undefined, readonly DrillNoteOn[]][] = [];
  let done = false;
  const runner = new DrillRunner({
    audio,
    subscribe: (onNote) => { emit = onNote; return () => { emit = () => undefined; }; },
    run: { sound: "piano", countInBeats: 4, clickInBar: () => true, sounds: new Set(), ...run } as DrillAudioRun,
    ...(offsetMs === undefined ? {} : { judge: { offsetMs, sequence: false } }),
    onLap: (index, result, notes) => laps.push([index, result, notes]),
    onDone: () => { done = true; },
    now: () => clock,
    setTimeout: (callback, ms) => { const id = timers.length; timers.push({ at: clock + ms, callback, id }); return id; },
    clearTimeout: (handle) => { const timer = timers.find((entry) => entry.id === handle); if (timer) timer.at = Infinity; },
  });
  const advance = (to: number) => {
    clock = to;
    for (;;) {
      const next = timers.filter((timer) => timer.at <= clock).sort((a, b) => a.at - b.at)[0];
      if (!next) break;
      next.at = Infinity;
      next.callback();
    }
  };
  return { runner, emit: (note: DrillInputNote) => emit(note), advance, laps, isDone: () => done };
}

describe("DrillRunner", () => {
  it("judges each lap after it is heard, with the calibration taken off", async () => {
    const timeline = buildDrillTimeline(PACK, chart, { bpm: 96 });
    const h = harness({ timeline, laps: 2 }, 25);
    await h.runner.start();
    for (const lap of [0, 1]) {
      for (const target of timeline.targets) {
        const expect = target.expect;
        const pitches = expect.kind === "chord" ? expect.model : expect.kind === "pc" ? [expect.model] : [expect.pitch];
        for (const pitch of pitches) h.emit({ epochMs: 10_000 + lap * timeline.lapMs + target.atMs + 25, pitch, velocity: 80 });
      }
    }
    h.advance(10_000 + timeline.lapMs + lapGraceMs(timeline) - 1);
    expect(h.laps).toEqual([]);
    h.advance(10_000 + timeline.lapMs + lapGraceMs(timeline));
    expect(h.laps.map(([index, result]) => [index, result?.passed, result?.just])).toEqual([[0, true, timeline.targets.length]]);
    h.advance(10_000 + 2 * timeline.lapMs + lapGraceMs(timeline));
    expect(h.laps.map(([index]) => index)).toEqual([0, 1]);
    expect(h.isDone()).toBe(true);
  });

  it("shows only the misses already passed, and every extra so far", async () => {
    const timeline = buildDrillTimeline(PACK, chart, { bpm: 96 });
    const h = harness({ timeline, laps: "loop" }, 0);
    await h.runner.start();
    h.emit({ epochMs: 10_000 + timeline.slotMs * 1, pitch: 72, velocity: 80 });
    h.advance(10_000 + timeline.slotMs * 2.6);
    const marks = h.runner.liveMarks();
    // The left hand's bass on beat 1 and the chord on beat 2 are past by half a slot: both missed.
    expect(marks.map((mark) => mark.kind).sort()).toEqual(["extra", "miss", "miss"]);
    expect(h.runner.position()).toEqual({ lapIndex: 0, elapsedMs: timeline.slotMs * 2.6 });
    h.runner.stop();
  });

  it("runs the calibration: 16 clicks, the taps compared with them", async () => {
    const timeline = calibrationTimeline();
    const h = harness({ timeline, laps: 1 });
    await h.runner.start();
    timeline.clicks.forEach((click, index) => h.emit({ epochMs: 10_000 + click.atMs + (index < 4 ? 150 : 30), pitch: 60, velocity: 80 }));
    h.advance(10_000 + timeline.lapMs + lapGraceMs(timeline));
    expect(h.isDone()).toBe(true);
    const taps = h.laps[0]![2].map((note) => note.atMs);
    expect(computeCalibration(calibrationClicks(0).taps.map((time) => time - calibrationClicks(0).taps[0]!), taps)).toMatchObject({ ok: true, offsetMs: 30 });
  });
});
