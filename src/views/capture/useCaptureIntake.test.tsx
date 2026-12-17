// @vitest-environment jsdom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PlaybackController } from "../../audio/playbackController";
import type { AppCopy } from "../../i18n";
import { captureSessionStore } from "./captureSessionStore";
import { useCaptureIntake } from "./useCaptureIntake";

vi.mock("@tauri-apps/api/webview", () => ({ getCurrentWebview: vi.fn() }));
vi.mock("@tauri-apps/plugin-dialog", () => ({ open: vi.fn() }));
vi.mock("../../domain/midi", () => ({
  addMidiSources: vi.fn(),
  createAnalysisSession: (inputs: { displayName: string }[]) => ({
    session: { sources: inputs.map(({ displayName }) => ({ displayName })) },
    issues: [],
  }),
}));
vi.mock("../../storage/preAnalysisSettings", () => ({
  getPreAnalysisSourceSelectionSettings: () => ({ enablePreAnalysisSourceSelection: true }),
  shouldOpenPreAnalysis: () => true,
}));
vi.mock("./captureRuntime", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./captureRuntime")>()),
  waitForNextPaint: () => Promise.resolve(),
  stopCapturePlayback: () => undefined,
}));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
let host: HTMLDivElement | undefined;

afterEach(async () => {
  if (root) await act(async () => root?.unmount());
  host?.remove();
  root = undefined;
  host = undefined;
});

function deferredFile(name: string) {
  let release!: () => void;
  const ready = new Promise<void>((resolve) => { release = resolve; });
  const file = new File([new Uint8Array([1])], name);
  Object.defineProperty(file, "arrayBuffer", { value: async () => { await ready; return new ArrayBuffer(1); } });
  return { file, release };
}

function drop(handlers: { onDrop: (event: never) => void }, file: File) {
  handlers.onDrop({
    preventDefault: () => undefined,
    dataTransfer: { types: ["Files"], files: [file] },
  } as never);
}

describe("useCaptureIntake", () => {
  it("R6: canceling initial MIDI reading discards the late read without affecting the next file", async () => {
    captureSessionStore.getState().setPreAnalysisSession(undefined);
    captureSessionStore.getState().setSourcePath(undefined);
    captureSessionStore.getState().setCompletedAnalysisSummary(undefined);
    const analyze = vi.fn();
    const notify = vi.fn();
    let current: ReturnType<typeof useCaptureIntake> | undefined;
    const mountedRef = { current: true };
    function Harness() {
      current=useCaptureIntake({
        controller: {} as PlaybackController,
        analyzeMidiBytes:analyze, clearAnalysis: vi.fn(), setToast:notify,
        copy: { toast: { midiFailed: "", midiReadFailed: "", midiDropInvalid: "", desktopMidiOnly: "" } } as unknown as AppCopy,
        mountedRef, onAnalysisReset:vi.fn(),
      });
      return null;
    }
    host=document.createElement("div");
    document.body.append(host);
    root=createRoot(host);
    await act(async () => root!.render(<Harness />));
    const old=deferredFile("cancelled.mid");
    const next=deferredFile("keep.mid");
    await act(async () => drop(current!.dropHandlers as never,old.file));
    expect(current?.analysisProgress).toBe("reading");
    await act(async () => expect(current!.cancelInitialMidiRead()).toBe(true));
    expect(current?.analysisProgress).toBeUndefined();
    await act(async () => drop(current!.dropHandlers as never,next.file));
    await act(async () => { next.release(); await new Promise(resolve=>setTimeout(resolve,0)); });
    const selected=captureSessionStore.getState().preAnalysisSession;
    expect(selected?.sources.map(s=>s.displayName)).toEqual(["keep.mid"]);
    await act(async () => { old.release(); await new Promise(resolve=>setTimeout(resolve,0)); });
    expect(captureSessionStore.getState().preAnalysisSession).toBe(selected);
    expect(analyze).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
    captureSessionStore.getState().setPreAnalysisSession(undefined);
  });

  it("review #39: when a second file is chosen while the first is still reading, the first one's late read is dropped", async () => {
    const analyzed: string[] = [];
    const analyzeMidiBytes = vi.fn((_bytes: Uint8Array, options?: { fileName?: string }) => {
      analyzed.push(options?.fileName ?? "");
      return undefined;
    });
    let handlers: { onDrop: (event: never) => void } | undefined;
    const mountedRef = { current: true };
    function Harness() {
      handlers = useCaptureIntake({
        controller: {} as PlaybackController,
        analyzeMidiBytes,
        clearAnalysis: () => undefined,
        setToast: (message: string) => { analyzed.push(`toast:${message}`); },
        copy: { toast: { midiFailed: "", midiReadFailed: "", midiDropInvalid: "", desktopMidiOnly: "" } } as unknown as AppCopy,
        mountedRef,
        onAnalysisReset: () => undefined,
      }).dropHandlers as never;
      return null;
    }
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(<Harness />));

    const first = deferredFile("first.mid");
    const second = deferredFile("second.mid");
    await act(async () => drop(handlers!, first.file));
    await act(async () => drop(handlers!, second.file));
    await act(async () => { second.release(); await new Promise((resolve) => setTimeout(resolve, 0)); });
    await act(async () => { first.release(); await new Promise((resolve) => setTimeout(resolve, 0)); });

    expect(analyzed).toEqual([]);
    expect(captureSessionStore.getState().preAnalysisSession?.sources.map((source) => source.displayName)).toEqual(["second.mid"]);
  });
});
