// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { FakeCaptureDeviceRepository, FakePracticeRecorder, FakeRecordingCapability, InMemoryRecordingTakeRepository } from "../recording/application/fakes";
import { setRecordChannel } from "../recording/application/recordChannelStore";
import { RecordingSessionController } from "../recording/application/recordingSessionController";
import { useJudgedTake, type JudgedTakeOptions } from "./useJudgedTake";

type Start = (notes: readonly unknown[], accompaniment: readonly unknown[], bpm: number, beats: number, click: boolean,
  beat: (value: number) => void, end: () => void, additionalDelayMs: number, beatsPerBar: number) => number;
const doubles = vi.hoisted(() => ({
  controller: vi.fn(), prepare: vi.fn<() => Promise<boolean>>(), start: vi.fn<Start>(), stop: vi.fn(),
}));
vi.mock("../recording/application/createController", () => ({
  createBrowserRecordingController: doubles.controller,
}));
vi.mock("../midi/playback", () => ({
  MidiBassPlayback: class {
    prepare = doubles.prepare;
    start = doubles.start;
    stop = doubles.stop;
    countIn() { /* the unit test uses a fake recording input and no device */ }
  },
}));
vi.mock("../midi/analyzeRecording", () => ({ analyzeMidiBassRecording: vi.fn(async () => ({ marks: [], extras: [] })) }));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const options: JudgedTakeOptions = {
  mode: "bassline", resetKey: "compare-fixture", practiceSessionId: "compare-fixture",
  target: [{ pitch: 42, startBeat: 0, durationBeats: 1, velocity: 0.7 }],
  bpm: 120, lengthBeats: 4, beatsPerBar: 4, pitchRule: "exact",
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((ok, fail) => { resolve = ok; reject = fail; });
  return { promise, resolve, reject };
}
class MediaDouble {
  readonly startup = deferred<void>();
  readonly play = vi.fn(() => this.startup.promise);
  readonly pause = vi.fn();
  onended?: () => void;
  constructor() { media.push(this); }
}
const media: MediaDouble[] = [];
function Surface({ resetKey = options.resetKey }: { readonly resetKey?: string }) {
  const take = useJudgedTake({ ...options, resetKey });
  return <div data-phase={take.phase} data-recorder={take.recorderStatus} data-playing={take.playing ?? ""} data-beat={take.beat ?? ""}>
    {take.recorder}
    <button data-act="record" onClick={take.start}>Record</button>
    <button data-act="target" aria-pressed={take.playing === "target"} onClick={take.playTarget}>Target</button>
    <button data-act="take" aria-pressed={take.playing === "take"} onClick={take.playTake}>My Take</button>
    <button data-act="overlay" aria-pressed={take.playing === "overlay"} onClick={take.playOverlay}>Overlay</button>
    <button data-act="stop" onClick={take.stopPlayback}>Stop playback</button>
    <button data-act="keep" onClick={take.keep}>Keep</button>
  </div>;
}
let root: Root;
let host: HTMLDivElement;
let controller: RecordingSessionController;
let store: InMemoryRecordingTakeRepository;
const state = () => (host.firstElementChild as HTMLElement).dataset;
const press = (action: string) => host.querySelector(`[data-act="${action}"]`)?.getAttribute("aria-pressed");
async function click(action: string) {
  await act(async () => (host.querySelector(`[data-act="${action}"]`) as HTMLButtonElement).click());
}
async function tick(ms: number) {
  await act(async () => vi.advanceTimersByTimeAsync(ms));
}
async function record() {
  await click("record");
  await tick(2000); // real Recorder count-in
  expect(state().phase).toBe("recording");
  await tick(2025); // real timeout plus the unchanged 25ms offset stops and analyzes the synthetic take
  expect(state()).toMatchObject({ phase: "done", recorder: "recorded", playing: "", beat: "" });
}
async function startTake() {
  await click("take");
  const own = media[media.length - 1]!;
  expect(own.play).toHaveBeenCalledTimes(1);
  expect(press("take")).toBe("false");
  await act(async () => own.startup.resolve());
  expect(press("take")).toBe("true");
  return own;
}
beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetAllMocks(); media.length = 0;
  vi.stubGlobal("Audio", MediaDouble);
  vi.stubGlobal("URL", { createObjectURL: vi.fn(() => "blob:synthetic-compare"), revokeObjectURL: vi.fn() });
  setRecordChannel("mono-sum");
  store = new InMemoryRecordingTakeRepository();
  controller = new RecordingSessionController({ capability: FakeRecordingCapability.available(), devices: new FakeCaptureDeviceRepository(),
    recorder: new FakePracticeRecorder(), takes: store }, "mono-sum");
  doubles.controller.mockReturnValue(controller);
  doubles.prepare.mockResolvedValue(true);
  doubles.start.mockReturnValue(75).mockReturnValueOnce(25);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root.render(<Surface />));
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
  localStorage.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test("switching My Take to Overlay waits for prepared target and native blob start, then follows the real beat until end", async () => {
  await record();
  const own = await startTake();
  const gate = deferred<boolean>();
  doubles.prepare.mockReturnValueOnce(gate.promise);
  await click("overlay");
  expect(own.pause).toHaveBeenCalledTimes(1);
  expect(state()).toMatchObject({ recorder: "recorded", playing: "", beat: "" });
  expect(doubles.start).toHaveBeenCalledTimes(1); // just the initial recording
  await act(async () => gate.resolve(true));
  const overlay = media[1]!;
  const start = doubles.start.mock.calls[1]!;
  expect(start.slice(0, 5)).toEqual([options.target, [], 120, 4, false]);
  expect(start.slice(7)).toEqual([25, 4]); // original sound clock and meter
  expect(press("overlay")).toBe("false");
  await tick(49);
  expect(overlay.play).not.toHaveBeenCalled();
  await tick(1);
  expect(overlay.play).toHaveBeenCalledTimes(1);
  await act(async () => { overlay.startup.resolve(); start[5](1.25); });
  expect(press("overlay")).toBe("true");
  expect(state().beat).toBe("1.25");
  await act(async () => own.onended?.()); // canceled old request must not end Overlay
  expect(state()).toMatchObject({ playing: "overlay", beat: "1.25" });
  const previousStops = doubles.stop.mock.calls.length;
  await act(async () => overlay.onended?.());
  expect(state()).toMatchObject({ recorder: "recorded", playing: "", beat: "" });
  expect(overlay.pause).toHaveBeenCalledTimes(1);
  expect(doubles.stop).toHaveBeenCalledTimes(previousStops + 1);
  expect(store.size).toBe(0);
});

test("a superseded Overlay cannot start after a new Target, and stopping Target invalidates its last beat", async () => {
  await record();
  const gate = deferred<boolean>();
  doubles.prepare.mockReturnValueOnce(gate.promise);
  await click("overlay");
  expect(press("overlay")).toBe("false");
  await click("target");
  expect(press("target")).toBe("true");
  const target = doubles.start.mock.calls[doubles.start.mock.calls.length - 1]!;
  expect(target.slice(7)).toEqual([0, 4]);
  await act(async () => gate.resolve(true));
  expect(media).toHaveLength(0);
  expect(doubles.start).toHaveBeenCalledTimes(2);
  const count = doubles.stop.mock.calls.length;
  await click("stop");
  expect(doubles.stop).toHaveBeenCalledTimes(count + 1);
  await act(async () => { target[5](3); target[6](); });
  expect(state()).toMatchObject({ playing: "", beat: "" });
});

test("replacing active Overlay with My Take actually stops both, and a second own click stops the new native handle", async () => {
  await record();
  await click("overlay");
  await tick(50);
  const overlay = media[0]!;
  await act(async () => overlay.startup.resolve());
  expect(press("overlay")).toBe("true");
  const previousStops = doubles.stop.mock.calls.length;
  const own = await startTake();
  expect(overlay.pause).toHaveBeenCalledTimes(1);
  expect(doubles.stop.mock.calls.length).toBeGreaterThan(previousStops);
  await act(async () => overlay.onended?.());
  expect(press("take")).toBe("true");
  await click("take");
  expect(own.pause).toHaveBeenCalledTimes(1);
  expect(state()).toMatchObject({ recorder: "recorded", playing: "", beat: "" });
  expect(media).toHaveLength(2);
});

test("rejected native blob playback stops the scheduled model; retry and Keep preserve the take", async () => {
  await record();
  await click("overlay");
  await tick(50);
  const previousStops = doubles.stop.mock.calls.length;
  await act(async () => media[0]!.startup.reject(new Error("synthetic browser media start refusal")));
  expect(state()).toMatchObject({ recorder: "recorded", playing: "", beat: "" });
  expect(doubles.stop).toHaveBeenCalledTimes(previousStops + 1);
  const own = await startTake();
  await click("keep");
  expect(own.pause).toHaveBeenCalledTimes(1);
  expect(store.size).toBe(1);
  expect(state()).toMatchObject({ recorder: "saved", playing: "", beat: "" });
});

test.each(["rejected", "reset"] as const)("a %s overlay preparation schedules neither a model nor a native take", async (kind) => {
  await record();
  const gate = deferred<boolean>();
  doubles.prepare.mockReturnValueOnce(gate.promise);
  await click("overlay");
  if (kind === "reset") {
    await act(async () => root.render(<Surface resetKey="new-phrase" />));
    await act(async () => gate.resolve(true));
  } else {
    await act(async () => gate.reject(new Error("synthetic warmup refusal")));
    expect(controller.getState().status).toBe("recorded");
  }
  expect(state()).toMatchObject({ playing: "", beat: "" });
  expect(media).toHaveLength(0);
  expect(doubles.start).toHaveBeenCalledTimes(1);
});
