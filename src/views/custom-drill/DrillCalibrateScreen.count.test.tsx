// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DrillAudioRun } from "../../features/custom-drill/application/drillAudio";
import type { DrillInputNote } from "../../features/custom-drill/application/drillInput";
import * as calibration from "../../domain/customDrill/calibration";
import { DRILL_RULES } from "../../domain/customDrill/rules";
import { DrillCalibrateScreen, type DrillCalibrateScreenProps } from "./DrillCalibrateScreen";

const fake = vi.hoisted(() => ({
  pending: [] as {
    config: DrillAudioRun;
    resolve: (value: { firstLapEpochMs: number }) => void;
    reject: (error: Error) => void;
  }[],
  input: undefined as ((note: DrillInputNote) => void) | undefined,
}));
vi.mock("../../features/custom-drill/application/drillAudio", () => ({
  ToneDrillAudio: class {
    start(config: DrillAudioRun) {
      return new Promise((resolve, reject) => fake.pending.push({ config, resolve, reject }));
    }
    stop() { /* the real DrillRunner still owns the input subscription and the result clock */ }
    dispose() { /* no WebAudio in jsdom */ }
  },
}));
vi.mock("../../features/custom-drill/application/drillInput", () => ({
  subscribeDrillNotes(handler: (note: DrillInputNote) => void) {
    fake.input = handler;
    return () => { if (fake.input === handler) fake.input = undefined; };
  },
}));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLElement;
let root: Root;
let now: number;
let frames: Map<number, FrameRequestCallback>;
let onSave: ReturnType<typeof vi.fn<DrillCalibrateScreenProps["onSave"]>>;
beforeEach(async () => {
  fake.pending = [];
  fake.input = undefined;
  now = 1000;
  frames = new Map();
  let nextFrame = 0;
  vi.spyOn(performance, "now").mockImplementation(() => now);
  vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => { const id = ++nextFrame; frames.set(id, fn); return id; });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  onSave = vi.fn();
  await act(async () => root.render(<DrillCalibrateScreen connected sound="piano" returnLabel="一覧" onBack={vi.fn()} onSave={onSave} />));
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
});
const progress = () => host.querySelector<HTMLElement>("[data-testid='cd-calibrate-progress']")!;
const button = (text: string) => [...host.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.includes(text));
const click = async (text: string) => { const b = button(text); expect(b).toBeDefined(); await act(async () => b!.click()); };
const frameAt = async (when: number) => {
  now = when;
  const current = [...frames];
  frames.clear();
  await act(async () => current.forEach(([, fn]) => fn(now)));
};
const startAudio = async (i: number, lap: number) => act(async () => fake.pending[i]!.resolve({ firstLapEpochMs: performance.timeOrigin + lap }));
const hits = () => [...host.querySelectorAll(".cd-calib-dots i")].filter((el) => el.getAttribute("data-state")==="hit").map((el) => el.textContent);
const noteAt = (time: number) => { expect(fake.input).toBeDefined(); fake.input!({ epochMs: performance.timeOrigin + time, pitch: 60, velocity: 82 }); };

describe("Calibration countdown from the real DrillRunner position", () => {
  it("counts the audio beats, excludes pre-count input and switches to one genuine kept tap", async () => {
    await click("始める");
    expect(progress().getAttribute("role")).toBe("status");
    expect(progress().getAttribute("aria-atomic")).toBe("true");
    expect(progress().textContent).toBe("準備中…");
    const { config } = fake.pending[0]!;
    const beat = config.timeline.beatMs;
    const firstLap = now + 4 * beat + 120;
    expect(config.countInBeats).toBe(DRILL_RULES.calibrationCountIn);
    expect(config.timeline.clicks).toHaveLength(16);
    await startAudio(0, firstLap);
    await frameAt(now);
    expect(progress().textContent).toBe("カウント 4");
    noteAt(firstLap - 250);
    for (const n of [3, 2, 1]) {
      await frameAt(firstLap - n * beat + 1);
      expect(progress().getAttribute("data-phase")).toBe("count-in");
      expect(progress().textContent).toBe(`カウント ${n}`);
      expect(hits()).toEqual([]);
    }
    await frameAt(firstLap);
    expect(progress().getAttribute("data-phase")).toBe("tapping");
    expect(progress().textContent).toBe("0 / 16");
    expect(hits()).toEqual([]);
    await frameAt(firstLap + config.timeline.clicks[4]!.atMs + 1);
    noteAt(now);
    await frameAt(now + 16);
    expect(hits()).toEqual(["5"]);
    expect(onSave).not.toHaveBeenCalled();
  });
  it("cancels the active clock and clears old dots before restarting from the fresh countdown", async () => {
    await click("始める");
    const beat = fake.pending[0]!.config.timeline.beatMs;
    const firstLap = now + 4 * beat;
    await startAudio(0, firstLap);
    await frameAt(firstLap - beat + 1);
    expect(progress().textContent).toBe("カウント 1");
    await click("止める");
    expect(progress().textContent).toBe("");
    expect(frames.size).toBe(0);
    expect(fake.input).toBeUndefined();
    await click("始める");
    const secondLap = now + 4 * beat;
    await startAudio(1, secondLap);
    await frameAt(now);
    expect(progress().textContent).toBe("カウント 4");
    expect(hits()).toEqual([]);
    expect(onSave).not.toHaveBeenCalled();
  });
});

it("keeps a fresh run active if the canceled audio preparation rejects late", async () => {
  await click("始める");
  expect(fake.pending).toHaveLength(1);
  await click("止める");
  await click("始める");
  const beat = fake.pending[1]!.config.timeline.beatMs;
  await startAudio(1, now + 4 * beat + 120);
  await frameAt(now);
  expect(progress().textContent).toBe("カウント 4");
  await act(async () => fake.pending[0]!.reject(new Error("stale audio failure after Stop")));
  expect(button("止める")).toBeDefined();
  await frameAt(now + beat * 1.3);
  expect(progress().textContent).toBe("カウント 3");
  expect(onSave).not.toHaveBeenCalled();
});


async function finishCalibration(spread: number) {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  await click("始める");
  const { config } = fake.pending[0]!;
  const firstLap = now + config.countInBeats * config.timeline.beatMs;
  await startAudio(0, firstLap);
  config.timeline.clicks.forEach((beat, i) => noteAt(firstLap + beat.atMs + (i % 2 === 0 ? -spread : spread)));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(Math.ceil(firstLap - now + config.timeline.lapMs + config.timeline.beatMs));
  });
}

describe("Calibration spread display at the acceptance boundary", () => {
  it.each([[39.4, 39.4], [40, 40], [40.01, 40]])("shows the accepted domain measurement for raw ±%d milliseconds", async (raw, shown) => {
    await finishCalibration(raw);
    const result = host.querySelector(".cd-calib-done");
    expect(result?.querySelectorAll("dd")[1]?.textContent).toBe(`${shown} ms`);
    expect(onSave).toHaveBeenCalledOnce();
    const saved = onSave.mock.calls[0]![0];
    expect(saved).toMatchObject({ sdMs: shown, kept: 12 });
    expect(Math.abs(saved.offsetMs)).toBe(0);
    expect(host.querySelector("[data-testid='cd-calib-fail']")).toBeNull();
  });

  it.each([40.1, 40.4, 53])("displays rejected %d milliseconds without understating the spread", async (spread) => {
    await finishCalibration(spread);
    expect(host.querySelector("[data-testid='cd-calib-fail'] p")?.textContent?.trim()).toBe(
      `ばらつきが ${spread}ms あります。40ms 以下で使えます。もう一度叩いてください。`,
    );
    expect(onSave).not.toHaveBeenCalled();
  });

  it("does not turn an explicitly rejected finer measurement into an apparent 40ms pass", async () => {
    // The current calculator rounds to a tenth before adjudication. This test
    // supplies an already rejected finer result to exercise the display separately.
    vi.spyOn(calibration, "computeCalibration").mockReturnValueOnce({ ok: false, reason: "too-spread", sdMs: 40.01, offsetMs: 0, kept: 12 });
    await finishCalibration(40.01);
    expect(host.querySelector("[data-testid='cd-calib-fail'] p")?.textContent).toContain("ばらつきが 40.01ms あります。40ms 以下で使えます。");
    expect(onSave).not.toHaveBeenCalled();
  });
});
