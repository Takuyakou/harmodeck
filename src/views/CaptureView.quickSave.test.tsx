// @vitest-environment jsdom
// V433 U19: 「解析して保存」 (the pre-analysis screen's button / Ctrl+Enter) and the result screen's Ctrl+Enter.

import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { analyzeMidi } from "../domain/midi/analysis";
import { annotateVoiceRolesV2, buildVoices, normalizeNotes, parseMidi } from "../domain/midi";
import type { AnalyzeMidiOptions } from "../domain/midi/types";
import type { SongIdea } from "../domain/types";
import { appCopy } from "../i18n";
import { createNotificationStore } from "../components/notifications";
import { NotificationProvider } from "../components/notifications/NotificationProvider";
import type { AnalysisState } from "../store/vaultStore";
import { buildScenarioMidi, p10Scenario } from "../testing/p10SyntheticCapture";
import { CaptureView } from "./CaptureView";
import { clearCaptureSession } from "./capture/captureSessionStore";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean })
  .IS_REACT_ACT_ENVIRONMENT = true;

beforeEach(() => {
  localStorage.clear();
  clearCaptureSession();
  vi.clearAllMocks();
});

afterEach(() => {
  document.body.innerHTML = "";
});

async function actWait(ms = 10) {
  await act(async () => {
    await new Promise((resolve) => globalThis.setTimeout(resolve, ms));
  });
}

async function waitFor(predicate: () => boolean, label = "the capture screen") {
  // The screen does its reading on a frame; under a full run the frame can be late (a 5s budget).
  for (let attempt = 0; attempt < 500; attempt += 1) {
    if (predicate()) return;
    await actWait();
  }
  throw new Error(`Timed out waiting for ${label}.`);
}

type Draft = {
  title: string;
  nextAction?: string;
  progressionBlock?: { startBar: number; endBar: number; chords?: unknown[] };
  [key: string]: unknown;
};

function analysisOf(bytes: Uint8Array): AnalysisState {
  const result = analyzeMidi(bytes, { fileName: "plain-8.mid" });
  const sourceData = parseMidi(bytes);
  const sourceVoices = annotateVoiceRolesV2(buildVoices(sourceData), normalizeNotes(sourceData));
  return { status: "done", result, sourceData, sourceVoices };
}

async function renderCapture(saveSucceeds = true, fixedAnalysis?: AnalysisState) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const notifications = createNotificationStore();
  const setToast = vi.fn();
  const drafts: Draft[] = [];
  const analyzerCalls: AnalyzeMidiOptions[] = [];
  const createIdeaFromDraft = vi.fn((draft: Draft): string | undefined => {
    if (!saveSucceeds) return undefined;
    drafts.push(draft);
    return "idea-u19";
  });
  const openSavedProgression = vi.fn();

  function Harness() {
    const [analysis, setAnalysis] = useState<AnalysisState>(fixedAnalysis ?? { status: "idle" });
    return (
      <NotificationProvider store={notifications}>
        <CaptureView
          ideas={[] as SongIdea[]}
          analysis={analysis}
          analyzeMidiBytes={(bytes, options = {}) => {
            analyzerCalls.push(options);
            const result = analyzeMidi(bytes, options);
            // As the store does: the source notes come with the result (the workspace needs them).
            const sourceData = parseMidi(bytes);
            const sourceVoices = annotateVoiceRolesV2(buildVoices(sourceData), normalizeNotes(sourceData));
            setAnalysis({ status: "done", result, sourceData, sourceVoices });
            return result;
          }}
          clearAnalysis={() => setAnalysis({ status: "idle" })}
          createIdeaFromDraft={createIdeaFromDraft}
          appendBlockToIdea={vi.fn()}
          updateIdea={vi.fn()}
          setToast={setToast}
          copy={appCopy.ja}
          showRomanNumerals
          onOpenSavedProgression={openSavedProgression}
        />
      </NotificationProvider>
    );
  }

  await act(async () => root.render(<Harness />));
  return {
    container,
    notifications,
    setToast,
    drafts,
    analyzerCalls,
    createIdeaFromDraft,
    openSavedProgression,
    unmount: async () => {
      await act(async () => root.unmount());
      container.remove();
    },
  };
}

async function dropPlain8(container: HTMLElement, fileName = "plain-8.mid") {
  const bytes = buildScenarioMidi(p10Scenario("plain-8"));
  const file = {
    name: fileName,
    type: "audio/midi",
    size: bytes.byteLength,
    arrayBuffer: async () => bytes.slice().buffer,
  };
  const target = container.querySelector<HTMLElement>("[data-capture-midi-drop-zone]")!;
  const event = new Event("drop", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "dataTransfer", {
    value: { files: [file], types: ["Files"], dropEffect: "copy" },
  });
  await act(async () => target.dispatchEvent(event));
  await waitFor(() => container.querySelector("[data-capture-stage='pre-analysis']") !== null, "the part screen");
}

function pressCtrlEnter(options: { composing?: boolean } = {}) {
  const event = new KeyboardEvent("keydown", {
    key: "Enter",
    ctrlKey: true,
    bubbles: true,
    cancelable: true,
  });
  if (options.composing) Object.defineProperty(event, "isComposing", { value: true });
  document.body.dispatchEvent(event);
}

async function waitForWorkspace(container: HTMLElement) {
  await waitFor(() => container.querySelector("[data-testid='correction-workspace']") !== null, "the workspace");
}

describe("V433 U19 quick save from the pre-analysis screen", () => {
  it("Ctrl+Enter analyses and saves the whole song, says its name with 開く, and returns to the first screen", async () => {
    const view = await renderCapture();
    await dropPlain8(view.container);
    await act(async () => pressCtrlEnter());

    await waitFor(() => view.drafts.length === 1, "the save");
    const draft = view.drafts[0]!;
    expect(draft.title).toBe("plain-8 · 1–8小節");
    expect(draft.progressionBlock).toMatchObject({ startBar: 1, endBar: 8 });
    expect(view.analyzerCalls).toHaveLength(1);
    // Silent: the named notice is the only save notice.
    expect(view.notifications.getSnapshot().some((item) => item.message === appCopy.ja.capture.workspaceSavedToVault)).toBe(false);
    const notice = view.notifications.getSnapshot().find((item) => item.message === "『plain-8 · 1–8小節』を Deck に保存しました");
    expect(notice).toBeDefined();
    expect(notice?.action?.label).toBe("開く");
    await act(async () => notice?.action?.onClick());
    expect(view.openSavedProgression).toHaveBeenCalledWith("idea-u19");
    // Back at the first screen, with nothing of the song left.
    await waitFor(() => view.container.querySelector("[data-capture-stage='empty']") !== null, "the first screen");
    expect(view.container.querySelector("[data-capture-stage='pre-analysis']")).toBeNull();
    await view.unmount();
  }, 20_000);

  it("saves the same contents the result screen's 曲全体を保存 makes", async () => {
    const quickView = await renderCapture();
    await dropPlain8(quickView.container);
    await act(async () => pressCtrlEnter());
    await waitFor(() => quickView.drafts.length === 1, "the quick save");
    const quick = quickView.drafts[0]!;
    await quickView.unmount();
    clearCaptureSession();

    // The same MIDI in a fresh screen, saved by the result screen's own button.
    const handView = await renderCapture();
    await dropPlain8(handView.container);
    await act(async () => handView.container.querySelector<HTMLButtonElement>("[data-testid='pre-analysis-analyze']")!.click());
    await waitForWorkspace(handView.container);
    await act(async () => handView.container.querySelector<HTMLButtonElement>("[data-testid='correction-save-direct']")!.click());
    await waitFor(() => handView.drafts.length === 1, "the result screen's save");
    const hand = handView.drafts[0]!;
    await handView.unmount();

    // id and date aside, the save is the same: bars, chords (with the played voicing), key, BPM and metadata.
    expect(hand.progressionBlock?.startBar).toBe(quick.progressionBlock?.startBar);
    expect(hand.progressionBlock?.endBar).toBe(quick.progressionBlock?.endBar);
    expect(hand.progressionBlock?.chords).toEqual(quick.progressionBlock?.chords);
    expect(hand.bpm).toBe(quick.bpm);
    expect(hand.key).toBe(quick.key);
    expect(hand.progressionMetadata).toMatchObject({
      userVerified: false,
      userEdited: false,
    });
    expect((hand.progressionAnalysis as { detectedKey?: string } | undefined)?.detectedKey)
      .toBe((quick.progressionAnalysis as { detectedKey?: string } | undefined)?.detectedKey);
  }, 30_000);

  it("the 解析して保存 button saves the same thing", async () => {
    const view = await renderCapture();
    await dropPlain8(view.container);
    const button = view.container.querySelector<HTMLButtonElement>("[data-testid='pre-analysis-analyze-and-save']")!;
    expect(button.textContent).toContain("解析して保存");
    expect(button.textContent).toContain("Ctrl+Enter");
    await act(async () => button.click());
    await waitFor(() => view.drafts.length === 1, "the save");
    expect(view.drafts[0]!.title).toBe("plain-8 · 1–8小節");
    await view.unmount();
  }, 20_000);

  it("a second Ctrl+Enter while it saves is not another save", async () => {
    const view = await renderCapture();
    await dropPlain8(view.container);
    await act(async () => {
      pressCtrlEnter();
      pressCtrlEnter();
    });
    await waitFor(() => view.drafts.length === 1, "the save");
    await actWait(30);
    expect(view.drafts).toHaveLength(1);
    expect(view.createIdeaFromDraft).toHaveBeenCalledTimes(1);
    await view.unmount();
  }, 20_000);

  it("an IME conversion and an open dialog do not save", async () => {
    const view = await renderCapture();
    await dropPlain8(view.container);

    // IME conversion: the key belongs to the composition.
    await act(async () => pressCtrlEnter({ composing: true }));
    await actWait(30);
    expect(view.analyzerCalls).toHaveLength(0);
    expect(view.drafts).toHaveLength(0);

    // A dialog over the screen takes the keys.
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    document.body.append(dialog);
    await act(async () => pressCtrlEnter());
    await actWait(30);
    expect(view.analyzerCalls).toHaveLength(0);
    expect(view.drafts).toHaveLength(0);
    dialog.remove();

    // Enter alone is the screen's own 「解析する」, never the save.
    await act(async () => {
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    });
    await waitForWorkspace(view.container);
    expect(view.drafts).toHaveLength(0);
    await view.unmount();
  }, 20_000);

  it("a quick save that cannot be saved opens the result with its reasons and saves nothing", async () => {
    const view = await renderCapture(false);
    await dropPlain8(view.container);
    await act(async () => pressCtrlEnter());
    await waitForWorkspace(view.container);
    const problems = view.container.querySelector("[data-testid='correction-save-problems']");
    expect(problems?.textContent).toContain("保存できませんでした。もう一度お試しください");
    expect(view.container.querySelector("[data-testid='correction-workspace']")).not.toBeNull();
    expect(view.setToast).toHaveBeenCalledWith("そのままでは保存できませんでした。直す所を確かめてください", "warning");
    await view.unmount();
  }, 20_000);
});

describe("V433 U19 Ctrl+Enter on the result screen", () => {
  async function openWorkspace(view: Awaited<ReturnType<typeof renderCapture>>) {
    await dropPlain8(view.container);
    await act(async () => view.container.querySelector<HTMLButtonElement>("[data-testid='pre-analysis-analyze']")!.click());
    await waitForWorkspace(view.container);
  }

  it("saves the whole song and returns to the first screen", async () => {
    const view = await renderCapture();
    await openWorkspace(view);
    // No range: the form says 「曲全体を保存」 and the shortcut says it goes to the next MIDI.
    const form = view.container.querySelector("[data-testid='correction-save-form']")!;
    expect(form.textContent).toContain("曲全体を保存");
    expect(form.querySelector("[data-testid='correction-save-shortcut']")?.textContent).toContain("Ctrl+Enter 保存して次の MIDI へ");
    await act(async () => pressCtrlEnter());
    await waitFor(() => view.drafts.length === 1, "the save");
    expect(view.drafts[0]!.title).toContain("· 1–8小節");
    await waitFor(() => view.container.querySelector("[data-capture-stage='empty']") !== null, "the first screen");
    expect(view.notifications.getSnapshot().some((item) => item.message.includes("Deck に保存しました"))).toBe(true);
    await view.unmount();
  }, 20_000);

  it("with a range chosen it saves that range and stays on the result screen", async () => {
    const view = await renderCapture();
    await openWorkspace(view);
    await act(async () => view.container.querySelector<HTMLButtonElement>("[data-testid='correction-segment']")!.click());
    const form = view.container.querySelector("[data-testid='correction-save-form']")!;
    expect(form.textContent).toContain("Deck に保存");
    expect(form.querySelector("[data-testid='correction-save-shortcut']")?.textContent).toContain("Ctrl+Enter 保存");
    await act(async () => pressCtrlEnter());
    await waitFor(() => view.drafts.length === 1, "the save");
    expect(view.container.querySelector("[data-testid='correction-workspace']")).not.toBeNull();
    expect(view.container.querySelector("[data-testid='correction-save-range']")?.textContent).toContain("保存済み");
    await view.unmount();
  }, 20_000);

  it("says so when there is no card to save", async () => {
    const bytes = buildScenarioMidi(p10Scenario("plain-8"));
    const analysis = analysisOf(bytes);
    const empty = {
      ...analysis,
      result: { ...analysis.result!, fullTimeline: [], blockCandidates: [], totalBars: 0 },
    };
    const view = await renderCapture(true, empty as AnalysisState);
    await waitForWorkspace(view.container);
    expect(view.container.querySelector("[data-testid='correction-save-form']")?.hasAttribute("data-empty")).toBe(true);
    await act(async () => pressCtrlEnter());
    await actWait(20);
    expect(view.createIdeaFromDraft).not.toHaveBeenCalled();
    expect(view.setToast).toHaveBeenCalledWith("保存できるカードがありません", "warning");
    await view.unmount();
  }, 20_000);
});
