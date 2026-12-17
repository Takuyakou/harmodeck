// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  FakeCaptureDeviceRepository,
  FakePracticeRecorder,
  FakeRecordingCapability,
  InMemoryRecordingTakeRepository,
} from "../recording/application/fakes";
import { setRecordChannel } from "../recording/application/recordChannelStore";
import { RecordingSessionController } from "../recording/application/recordingSessionController";
import { useJudgedTake, type JudgedTakeOptions } from "./useJudgedTake";

const doubles = vi.hoisted(() => ({
  createController: vi.fn(),
  prepare: vi.fn<() => Promise<boolean>>(),
  countIn: vi.fn(),
  playbackStart: vi.fn(() => 0),
}));
vi.mock("../recording/application/createController", () => ({
  createBrowserRecordingController: doubles.createController,
}));
vi.mock("../midi/playback", () => ({
  MidiBassPlayback: class {
    prepare = doubles.prepare;
    countIn = doubles.countIn;
    start = doubles.playbackStart;
    stop() { /* no device */ }
  },
}));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const options: JudgedTakeOptions = {
  mode: "degree", resetKey: "qa-prepare", practiceSessionId: "qa-prepare", target: [],
  bpm: 120, lengthBeats: 4, beatsPerBar: 4, pitchRule: "exact",
};

function Surface() {
  const take = useJudgedTake(options);
  return <div data-phase={take.phase} data-recorder={take.recorderStatus} data-unavailable={take.unavailable}>
    {take.recorder}
    {take.error ? <p role="alert">{take.error}</p> : null}
    <button type="button" data-act="start" onClick={take.start}>Record</button>
    <button type="button" data-act="stop" onClick={take.stop}>Stop</button>
  </div>;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((ok, fail) => { resolve = ok; reject = fail; });
  return { promise, resolve, reject };
}

let root: Root | undefined;
let container: HTMLDivElement;
let devices: FakeCaptureDeviceRepository;
let recorder: FakePracticeRecorder;
let controller: RecordingSessionController;
let takes: InMemoryRecordingTakeRepository;
let permissionRequest: { readonly mock: { readonly calls: readonly unknown[] } };
function current() {
  const node = container.firstElementChild as HTMLElement;
  return { phase: node.dataset.phase, recorder: node.dataset.recorder, alert: container.querySelector("[role=alert]")?.textContent, unavailable: node.dataset.unavailable };
}
async function click(action: "start" | "stop") {
  await act(async () => (container.querySelector(`[data-act="${action}"]`) as HTMLButtonElement).click());
}
async function screen(permission: "prompt" | "denied" = "prompt") {
  devices = new FakeCaptureDeviceRepository({ permission });
  permissionRequest = vi.spyOn(devices, "requestPermission");
  recorder = new FakePracticeRecorder();
  takes = new InMemoryRecordingTakeRepository();
  controller = new RecordingSessionController({ capability: FakeRecordingCapability.available(), devices, recorder, takes }, "mono-sum");
  doubles.createController.mockReturnValue(controller);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root!.render(<Surface />));
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  doubles.prepare.mockReset();
  setRecordChannel("mono-sum");
});
afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = undefined;
  document.body.replaceChildren();
  localStorage.clear();
  vi.useRealTimers();
});

test.each(["returns false", "rejects"] as const)("a judged recording whose preparation %s offers a recoverable visible failure", async (kind) => {
  const prep = deferred<boolean>();
  doubles.prepare.mockReturnValueOnce(prep.promise).mockResolvedValueOnce(true);
  await screen();
  expect(permissionRequest).not.toHaveBeenCalled();
  await click("start");
  expect(current()).toMatchObject({ phase: "preparing", recorder: "preparing", unavailable: "false" });
  expect(controller.getState().status).toBe("ready");
  await act(async () => {
    if (kind === "returns false") prep.resolve(false);
    else prep.reject(new Error("simulated accompaniment or audio initialization failure"));
  });
  expect(controller.getState().status).toBe("ready");
  expect(recorder.startCount).toBe(0);
  expect(takes.size).toBe(0);
  expect(doubles.countIn).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
  expect(doubles.prepare).toHaveBeenCalledTimes(1);
  expect(current()).toMatchObject({ phase: "failed", recorder: "ready", unavailable: "false", alert: "録音の準備ができませんでした。" });
  await click("start");
  expect(current()).toMatchObject({ phase: "counting", recorder: "counting-in", alert: undefined });
  expect(permissionRequest).toHaveBeenCalledTimes(1);
  expect(doubles.countIn).toHaveBeenCalledTimes(1);
  await act(async () => vi.advanceTimersByTimeAsync(2000));
  expect(current().phase).toBe("recording");
  expect(recorder.startCount).toBe(1);
  await click("stop");
  expect(current().phase).toBe("idle");
  expect(takes.size).toBe(0);
});

test.each([false, true])("a canceled preparation that later resolves %s cannot affect an explicitly started new take", async (prepared) => {
  const older = deferred<boolean>(), newer = deferred<boolean>();
  doubles.prepare.mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise);
  await screen();
  await click("start");
  expect(current().phase).toBe("preparing");
  await click("stop");
  expect(current().phase).toBe("idle");
  await click("start");
  expect(current().phase).toBe("preparing");
  await act(async () => older.resolve(prepared));
  expect(current()).toMatchObject({ phase: "preparing", recorder: "preparing", alert: undefined });
  expect(recorder.startCount).toBe(0);
  await act(async () => newer.resolve(true));
  expect(current().phase).toBe("counting");
  expect(doubles.countIn).toHaveBeenCalledTimes(1);
  await click("stop");
  expect(current().phase).toBe("idle");
  expect(recorder.startCount).toBe(0);
});

test("permission denial still reports its actual cause and never enters preparation", async () => {
  await screen("denied");
  await click("start");
  expect(current()).toMatchObject({ phase: "failed", recorder: "permission-denied", unavailable: "true", alert: "マイクの使用が許可されませんでした。" });
  expect(doubles.prepare).not.toHaveBeenCalled();
  expect(recorder.startCount).toBe(0);
  expect(takes.size).toBe(0);
});


test("an immediate refusal also reports preparation failure if React batches out the intermediate state", async () => {
  doubles.prepare.mockResolvedValueOnce(false);
  await screen();
  await click("start");
  expect(current()).toMatchObject({ phase: "failed", recorder: "ready", unavailable: "false", alert: "録音の準備ができませんでした。" });
  expect(recorder.startCount).toBe(0);
  expect(vi.getTimerCount()).toBe(0);
});

test("losing the device during preparation keeps the concrete recorder error when the prep rejects", async () => {
  const prep = deferred<boolean>();
  doubles.prepare.mockReturnValueOnce(prep.promise);
  await screen();
  await click("start");
  await act(async () => devices.emitDeviceChange([]));
  await act(async () => prep.reject(new Error("simulated audio prep failure")));
  expect(current()).toMatchObject({ phase: "failed", recorder: "device-missing", unavailable: "true", alert: "入力の機器が見つかりません。" });
  expect(doubles.countIn).not.toHaveBeenCalled();
  expect(recorder.startCount).toBe(0);
});
