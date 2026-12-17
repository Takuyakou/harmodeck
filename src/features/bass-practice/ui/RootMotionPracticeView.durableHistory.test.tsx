// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { SavedProgressionBlock } from "../../../domain/types";
import { PracticeDataController } from "../application/practiceData";
import { buildVaultChordContextSnapshot, type VaultChordContextSnapshot } from "../domain/chordContextSnapshot";
import type { RootMotionHistoryEntry } from "../domain";
import { JsonPracticeRepository, MemoryPracticeStorage } from "../infra/repository";
import type { BassAnalysis } from "../midi/analysis";
import type { MidiBassNote } from "../midi/model";
import { FakeCaptureDeviceRepository, FakePracticeRecorder, FakeRecordingCapability, InMemoryRecordingTakeRepository } from "../recording/application/fakes";
import { setRecordChannel } from "../recording/application/recordChannelStore";
import { RecordingSessionController } from "../recording/application/recordingSessionController";
import { StageToolsSlot } from "../stage/Stage";
import { RootMotionPracticeView, type RootMotionPlayback } from "./RootMotionPracticeView";

const doubles = vi.hoisted(() => ({ create: vi.fn(), partial: false }));
vi.mock("../recording/application/createController", () => ({ createBrowserRecordingController: doubles.create }));
vi.mock("../midi/playback", () => ({
  MidiBassPlayback: class {
    async prepare() { return true; }
    start() { return 0; }
    stop() { /* analyzer/recording test, no browser audio device */ }
    countIn() { /* recorder clock still runs */ }
  },
}));
vi.mock("../midi/analyzeRecording", () => ({
  analyzeMidiBassRecording: async (_take: unknown, notes: readonly MidiBassNote[], bpm: number): Promise<BassAnalysis> => ({
    marks: notes.map((n, targetIndex) => doubles.partial && targetIndex > 0 ? { kind: "miss", targetIndex }
      : { kind: "ok", targetIndex, played: { pitch: n.pitch, onsetMs: n.startBeat * 60_000 / bpm, offsetMs: (n.startBeat + n.durationBeats) * 60_000 / bpm }, offsetMs: 0 }),
    extras: [], counts: { total: notes.length, correct: doubles.partial ? 1 : notes.length, extra: 0, missed: doubles.partial ? notes.length - 1 : 0, wrongPitch: 0, timing: 0 },
    meanOffsetMs: 0, latencyCorrectionMs: 0,
  }),
}));
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const playback: RootMotionPlayback = async (_notes, _bpm, callbacks) => callbacks.onEnded("completed");
const settings = { version: 1 as const, singEnabled: true, singingReferenceMode: "auto" as const, stringCount: 4 as const,
  handedness: "right" as const, fretRange: { min: 0, max: 12 }, sessionTargetCount: 8, rootMotionNoteCount: 2 as const };
let root: Root | undefined;
let host: HTMLDivElement;
let tools: HTMLDivElement;
const get = <T extends HTMLElement = HTMLElement>(selector: string) => host.querySelector<T>(selector)!;
const byId = <T extends HTMLElement = HTMLElement>(id: string) => get<T>(`[data-testid="${id}"]`);
const asButton = (id: string) => byId<HTMLButtonElement>(id);
const step = () => byId("root-motion-echo-view").dataset.stageStep;
const phase = () => byId("root-motion-echo-view").dataset.practiceState;
const facts = () => byId("bp-result-facts").textContent;
const score = () => byId("bp-result-big").querySelector("b")!.textContent;
const ownNotes = () => [...host.querySelectorAll('.bp-lane-row[aria-label="自分の段"] .bp-note')].map(e => [e.getAttribute("aria-label"), e.getAttribute("style")]);
const key = (value: string) => window.dispatchEvent(new KeyboardEvent("keydown", { key: value, cancelable: true, bubbles: true }));
const textButton = (text: string) => [...host.querySelectorAll("button[aria-label],button")].find(button => button.textContent === text || button.getAttribute("aria-label") === text) as HTMLButtonElement;
function deferred() {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((ok, fail) => { resolve = ok; reject = fail; });
  return { promise, resolve, reject };
}
type Save = (entry: RootMotionHistoryEntry) => Promise<void>;
const render = (save?: Save, nextSettings = settings, vaultSnapshots?: readonly VaultChordContextSnapshot[], player = playback) => act(async () => root!.render(
  <StageToolsSlot value={tools}>
    <RootMotionPracticeView initialSettings={nextSettings} playback={player} onHistoryRecorded={save} vaultSnapshots={vaultSnapshots} />
  </StageToolsSlot>,
));
async function review(recorded: boolean) {
  await act(async () => asButton("root-motion-listen").click());
  await act(async () => textButton("下がる").click());
  await act(async () => asButton("root-motion-submit").click());
  expect(phase()).toBe("sing");
  if (recorded) {
    await act(async () => asButton("root-motion-record").click());
    await act(async () => vi.advanceTimersByTimeAsync(2_500));
    expect(step()).toBe("1");
    await act(async () => vi.advanceTimersByTimeAsync(10_000));
    expect(score()).toBe("2 / 2");
    expect(ownNotes()).toHaveLength(2);
  } else {
    await act(async () => textButton("録らずに弾く").click());
    await act(async () => textButton("弾けた・答えを見るSpace").click());
    expect(score()).toBe("答え");
  }
  await act(async () => key("2"));
  expect(get('[data-review-rating="hard"]').getAttribute("aria-checked")).toBe("true");
  expect(phase()).toBe("review");
}
beforeEach(() => {
  vi.useFakeTimers();
  doubles.partial = false;
  vi.setSystemTime(new Date("2026-12-15T08:00:00.000Z"));
  doubles.create.mockImplementation(() => new RecordingSessionController({
    capability: FakeRecordingCapability.available(),
    devices: new FakeCaptureDeviceRepository(),
    recorder: new FakePracticeRecorder(),
    takes: new InMemoryRecordingTakeRepository(),
  }, "mono-sum"));
  setRecordChannel("mono-sum");
  host = document.createElement("div");
  const app = document.createElement("div");
  tools = document.createElement("div");
  host.append(tools, app);
  document.body.append(host);
  root = createRoot(app);
});
afterEach(async () => {
  if (root) await act(async () => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
  localStorage.clear();
  vi.useRealTimers();
});

test("recorded score, judged notes and first answer survive pending/refused Next; pointer and N retry one identical record", async () => {
  const first = deferred(), second = deferred();
  const save = vi.fn<Save>().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  await render(save);
  await review(true);
  const before = { notes: ownNotes(), facts: facts(), score: score() };
  await act(async () => {
    asButton("root-motion-next").click();
    asButton("root-motion-next").click();
    key("n"); // both events are gated even before React commits disabled
  });
  expect(save).toHaveBeenCalledTimes(1);
  expect(asButton("root-motion-next").disabled).toBe(true);
  expect(asButton("root-motion-transfer").disabled).toBe(true);
  expect(byId("root-motion-history-saving")).toBeTruthy();
  expect(phase()).toBe("review");
  expect(score()).toBe(before.score);
  await act(async () => first.reject(new Error("isolated read or write failure")));
  expect(byId("root-motion-history-error").textContent).toContain("再試行");
  expect(score()).toBe(before.score);
  expect(facts()).toBe(before.facts);
  expect(ownNotes()).toEqual(before.notes);
  expect(asButton("root-motion-next").disabled).toBe(false);
  expect(asButton("root-motion-transfer").disabled).toBe(false);
  expect(get<HTMLButtonElement>('[data-review-rating="easy"]').disabled).toBe(true);
  await act(async () => { key("4"); key("r"); });
  expect(get('[data-review-rating="hard"]').getAttribute("aria-checked")).toBe("true");
  expect(phase()).toBe("review");
  vi.setSystemTime(new Date("2026-12-15T08:09:00.000Z"));
  await act(async () => { key("n"); key("n"); });
  expect(save).toHaveBeenCalledTimes(2);
  expect(save.mock.calls[1][0]).toBe(save.mock.calls[0][0]); // same exact ID, time, and payload
  expect(save.mock.calls[0][0].selfRating).toBe("hard");
  expect(save.mock.calls[0][0].firstAnswer.directionCorrect).toBe(true);
  expect(step()).toBe("2");
  await act(async () => second.resolve());
  expect(step()).toBe("0");
  expect(phase()).toBe("ready");
  expect(byId("root-motion-history-error")).toBeFalsy();
});

test("a self-rated Transfer waits for a confirmed identical retry, then creates the different start only once", async () => {
  const first = deferred(), second = deferred();
  const save = vi.fn<Save>().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  await render(save);
  await review(false);
  await act(async () => { asButton("root-motion-transfer").click(); asButton("root-motion-transfer").click(); });
  expect(save).toHaveBeenCalledTimes(1);
  expect(host.querySelector(".bp-banner")).toBeFalsy();
  await act(async () => first.reject(new Error("isolated temporary write rejection")));
  expect(phase()).toBe("review");
  expect(score()).toBe("答え");
  expect(host.querySelector(".bp-banner")).toBeFalsy();
  await act(async () => { asButton("root-motion-transfer").click(); key("n"); });
  expect(save).toHaveBeenCalledTimes(2);
  expect(save.mock.calls[1][0]).toBe(save.mock.calls[0][0]);
  await act(async () => second.resolve());
  expect(host.querySelector(".bp-banner")?.textContent).toMatch(/別の音から：同じ動きを .+ から/u);
  expect(step()).toBe("0");
  expect(save).toHaveBeenCalledTimes(2);
});

test.each(["new exercise success", "new exercise rejection", "unmount"] as const)(
  "a pending result cannot mutate a different review after %s", async (kind) => {
    const reply = deferred();
    const save = vi.fn<Save>().mockReturnValue(reply.promise);
    await render(save);
    await review(false);
    await act(async () => asButton("root-motion-transfer").click());
    if (kind === "unmount") {
      await act(async () => root?.unmount());
      root = undefined;
    } else {
      await render(save, { ...settings, fretRange: { min: 0, max: 7 } });
      expect(step()).toBe("0");
    }
    await act(async () => kind.endsWith("rejection") ? reply.reject(new Error("obsolete failure")) : reply.resolve());
    expect(save).toHaveBeenCalledTimes(1);
    expect(byId("root-motion-history-error")).toBeFalsy();
    expect(host.querySelector(".bp-banner")).toBeFalsy();
    if (kind !== "unmount") expect(phase()).toBe("ready");
  },
);

function deckCToF() {
  const block: SavedProgressionBlock = {
    id: "root-cf-88", capturedAt: "2026-12-15T08:00:00.000Z", detectedKey: "C major", bpm: 88,
    timeSignature: "4/4", summaryText: "C–F", tags: [], analyzerVersion: "test",
    chords: [0, 5].map((root, index) => ({ bar: index + 1, beat: 1, durationBeats: 4, confidence: 1, alternatives: [], warnings: [],
      chord: { root, quality: "maj", tensions: [], label: index === 0 ? "C" : "F" } })),
  };
  const result = buildVaultChordContextSnapshot({ sourceReference: { ideaId: "deck-cf", blockId: block.id }, block, sectionId: "bars:1-2" });
  if (!result.ok) throw new Error(result.error.message);
  return [result.snapshot];
}

async function reviewDeck() {
  await act(async () => asButton("root-motion-listen").click());
  await act(async () => textButton("上がる").click());
  await act(async () => asButton("root-motion-submit").click());
  expect(phase()).toBe("sing");
  await act(async () => asButton("root-motion-record").click());
  await act(async () => vi.advanceTimersByTimeAsync(12_000));
  expect(step()).toBe("2");
  expect(phase()).toBe("review");
  expect(score()).toBe("1 / 2");
  await act(async () => key("3"));
  expect(get('[data-review-rating="good"]').getAttribute("aria-checked")).toBe("true");
}

test.each(["accepted", "temporary write rejected", "committed response lost"] as const)(
  "Deck C–F returns to a fresh 88 BPM attempt after %s, without duplicate history", async outcome => {
    class DeckPracticeStorage extends MemoryPracticeStorage {
      fault?: "temporary write rejected" | "committed response lost";
      override async commit(...args: Parameters<MemoryPracticeStorage["commit"]>) {
        const first = this.fault;
        this.fault = undefined;
        if (first === "temporary write rejected") throw new Error("isolated storage write refused");
        const revision = await super.commit(...args);
        if (first === "committed response lost") throw new Error("isolated write acknowledgment lost after commit");
        return revision;
      }
    }
    const storage = new DeckPracticeStorage();
    const load = async () => new JsonPracticeRepository(storage).load();
    const controller = new PracticeDataController(new JsonPracticeRepository(storage));
    await controller.initialize();
    const player = vi.fn<RootMotionPlayback>(playback);
    const save = vi.fn<Save>((entry) => controller.recordRootMotionHistory(entry));
    doubles.partial = true;
    await render(save, settings, deckCToF(), player);
    await act(async () => asButton("root-motion-conditions").click());
    const source = byId<HTMLSelectElement>("root-motion-source");
    await act(async () => {
      source.value = "vault-root-path";
      source.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await act(async () => asButton("root-motion-conditions").click());
    expect(get(".bp-meta").textContent).toBe("88 BPM · 2 音");
    await reviewDeck();
    const before = { facts: facts(), score: score(), own: ownNotes() };
    const currentControllers = doubles.create.mock.calls.length;

    if (outcome !== "accepted") storage.fault = outcome;
    await act(async () => { const next = asButton("root-motion-next"); next.click(); next.click(); key("n"); });
    expect(save).toHaveBeenCalledTimes(1);
    const first = save.mock.calls[0][0];
    expect(first.configuration.tempo).toBe(88);
    expect(first.source.kind).toBe("vault-root-path");
    expect(first.selfRating).toBe("good");
    expect(first.firstAnswer.directionCorrect).toBe(true);
    if (outcome !== "accepted") {
      expect(phase()).toBe("review");
      expect(score()).toBe(before.score);
      expect(facts()).toBe(before.facts);
      expect(ownNotes()).toEqual(before.own);
      expect(byId("root-motion-history-error")).toBeTruthy();
      expect((await load()).file.rootMotionHistory).toHaveLength(outcome === "committed response lost" ? 1 : 0);
      expect(doubles.create.mock.calls.length).toBe(currentControllers);
      vi.setSystemTime(new Date("2026-12-15T08:09:00.000Z"));
      await act(async () => { key("n"); key("n"); });
      expect(save).toHaveBeenCalledTimes(2);
      expect(save.mock.calls[1][0]).toBe(first);
    }
    expect(phase()).toBe("ready");
    expect(step()).toBe("0");
    expect(byId("root-motion-next")).toBeFalsy();
    expect(byId("bp-result-big")).toBeFalsy();
    expect(byId("root-motion-repeat-ready").textContent).toContain("同じ区間をもう一度");
    expect(doubles.create.mock.calls.length).toBeGreaterThan(currentControllers);
    expect((await load()).file.rootMotionHistory).toEqual([first]);
    expect(storage.operations.filter(op => op === "rename")).toHaveLength(1);
    const callCount = save.mock.calls.length;
    await act(async () => key("n"));
    expect(save).toHaveBeenCalledTimes(callCount);
    expect((await load()).file.rootMotionHistory).toHaveLength(1);

    // A second performance of the same fixed source is a different attempt, not a retry.
    vi.setSystemTime(new Date("2026-12-15T08:12:00.000Z"));
    await reviewDeck();
    const [heard1, heard2] = player.mock.calls;
    expect(heard1[1]).toBe(88);
    expect(heard2.slice(0, 2)).toEqual(heard1.slice(0, 2));
    expect(heard2[0].map(note => note.pitch % 12)).toEqual([0, 5]);
    await act(async () => { key("n"); key("n"); });
    expect(save).toHaveBeenCalledTimes(callCount + 1);
    expect(phase()).toBe("ready");
    const [, second] = (await load()).file.rootMotionHistory;
    expect(second?.id).not.toBe(first.id);
    expect(second?.exerciseSignature).toBe(first.exerciseSignature);
    expect(second?.source).toEqual(first.source);
    expect((await load()).file.rootMotionHistory).toHaveLength(2);
    expect(storage.operations.filter(op => op === "rename")).toHaveLength(2);
  },
);
