// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StoreApi } from "zustand/vanilla";
import { playbackController } from "../audio/playbackController";
import type { VaultStoreState } from "./vaultStore";
import {
  isTauriRuntime,
  registerBrowserCloseGuard,
  registerCloseGuards,
  registerTauriCloseGuard,
  shouldBlockClose,
} from "./closeGuard";
import { registerCloseBlocker, registerCloseDialogHost, type CloseDialogRequest } from "./closeBlocker";
import { registerClosePreparation } from "./closePreparation";

type CloseRequestHandler = (event: { preventDefault(): void }) => Promise<void> | void;

const tauriMocks = vi.hoisted(() => ({
  invoke: vi.fn(),
  isTauri: vi.fn(() => false),
  ask: vi.fn(),
  message: vi.fn(),
  onCloseRequested: vi.fn(),
}));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: tauriMocks.invoke,
  isTauri: tauriMocks.isTauri,
}));

vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => ({ onCloseRequested: tauriMocks.onCloseRequested }),
}));

vi.mock("@tauri-apps/plugin-dialog", () => ({
  ask: tauriMocks.ask,
  message: tauriMocks.message,
}));

function state(overrides: Partial<VaultStoreState>): VaultStoreState {
  return {
    ideas: [],
    folders: [],
    settings: { monthlyGoal: 1, language: "ja" },
    analysis: { status: "idle" },
    loadStatus: "ready",
    quarantine: [],
    unsaved: false,
    saving: false,
    backups: [],
    vaultEpoch: 0,
    initialize: async () => undefined,
    createIdeaFromDraft: () => undefined,
    commitCaptureIdea: async () => ({ ok: false, reason: "blocked", message: "Not available" }),
    createIdeaFromTextProgression: () => undefined,
    createIdeasFromTextProgressions: () => undefined,
    removeTextBatchIdeas: () => ({ removed: 0, kept: 0 }),
    textBatchRoom: () => ({ over: false, maxIdeas: 0 }),
    appendTextProgressionToIdea: () => false,
    addSampleProgressions: () => 0,
    updateIdea: () => true,
    deleteIdea: () => false,
    appendBlockToIdea: () => false,
    updateProgressionBlock: () => false,
    commitProgressionOverwrite: async () => ({ ok: false, message: "Not available" }),
    createFolder: () => ({ ok: false as const, reason: "readonly" as const }),
    renameFolder: () => ({ ok: false as const, reason: "readonly" as const }),
    deleteFolder: () => false,
    moveProgressionToFolder: () => false,
    placeProgression: () => false,
    duplicateProgressionBlock: () => undefined,
    removeProgressionBlock: () => false,
    analyzeMidiBytes: () => undefined,
    clearAnalysis: () => undefined,
    refreshBackups: async () => undefined,
    exportVault: async () => false,
    importVault: async () => false,
    restoreBackup: async () => true,
    flush: async () => undefined,
    ...overrides,
  };
}

function storeFrom(getState: () => VaultStoreState): StoreApi<VaultStoreState> {
  return { getState } as StoreApi<VaultStoreState>;
}

describe("close guards", () => {
  beforeEach(() => {
    tauriMocks.invoke.mockReset();
    tauriMocks.isTauri.mockReset().mockReturnValue(false);
    tauriMocks.ask.mockReset();
    tauriMocks.message.mockReset();
    tauriMocks.onCloseRequested.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("warns on beforeunload without stopping playback before close is confirmed", () => {
    const stop = vi.spyOn(playbackController, "stop").mockImplementation(() => undefined);
    const cleanup = registerBrowserCloseGuard(storeFrom(() => state({ unsaved: true })));
    const event = new Event("beforeunload", { cancelable: true });

    window.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(stop).not.toHaveBeenCalled();
    cleanup();
  });

  it("warns on beforeunload when an editor has unsaved local changes", () => {
    const cleanupBlocker = registerCloseBlocker({
      title: "Unsaved",
      message: "Discard changes?",
      confirmLabel: "Discard",
      cancelLabel: "Cancel",
    });
    const cleanup = registerBrowserCloseGuard(storeFrom(() => state({ unsaved: false })));
    const event = new Event("beforeunload", { cancelable: true });

    window.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    cleanup();
    cleanupBlocker();
  });

  it("stops playback once page navigation is committed", () => {
    const stop = vi.spyOn(playbackController, "stop").mockImplementation(() => undefined);
    const cleanup = registerBrowserCloseGuard(storeFrom(() => state({ unsaved: false })));
    const pageHide = new Event("pagehide");
    Object.defineProperty(pageHide, "persisted", { value: false });

    // V420-REL 第 2 部: the browser blocks `unload` now (Chromium 159 logs a permissions-policy violation),
    // so `pagehide` alone stops the sound; it fires on the same close and navigation.
    window.dispatchEvent(pageHide);
    window.dispatchEvent(new Event("unload"));

    expect(stop).toHaveBeenCalledOnce();
    cleanup();
  });

  it("review #28: a Tauri close listener that arrives after the cleanup is removed at once", async () => {
    tauriMocks.isTauri.mockReturnValue(true);
    const unlisten = vi.fn();
    let resolve: ((value: () => void) => void) | undefined;
    tauriMocks.onCloseRequested.mockImplementation(() => new Promise<() => void>((done) => { resolve = done; }));
    const cleanup = registerCloseGuards(storeFrom(() => state({})));
    cleanup();
    await vi.waitFor(() => expect(resolve).toBeDefined());
    resolve?.(unlisten);
    await vi.waitFor(() => expect(unlisten).toHaveBeenCalledOnce());
  });

  it("keeps playback running when a Tauri close is aborted after flush failure", async () => {
    tauriMocks.isTauri.mockReturnValue(true);
    let closeHandler: CloseRequestHandler | undefined;
    tauriMocks.onCloseRequested.mockImplementation(async (handler: CloseRequestHandler) => {
      closeHandler = handler;
      return () => undefined;
    });
    const stop = vi.spyOn(playbackController, "stop").mockImplementation(() => undefined);
    const flush = vi.fn(async () => undefined);
    const store = storeFrom(() => state({ unsaved: true, flush }));
    await registerTauriCloseGuard(store);
    const preventDefault = vi.fn();

    await closeHandler?.({ preventDefault });

    expect(preventDefault).toHaveBeenCalledOnce();
    expect(flush).toHaveBeenCalledTimes(2);
    expect(tauriMocks.message).toHaveBeenCalledOnce();
    expect(stop).not.toHaveBeenCalled();
    expect(tauriMocks.invoke).not.toHaveBeenCalled();
  });

  it("stops playback after flush succeeds and immediately before Tauri exit", async () => {
    tauriMocks.isTauri.mockReturnValue(true);
    let closeHandler: CloseRequestHandler | undefined;
    tauriMocks.onCloseRequested.mockImplementation(async (handler: CloseRequestHandler) => {
      closeHandler = handler;
      return () => undefined;
    });
    const order: string[] = [];
    vi.spyOn(playbackController, "stop").mockImplementation(() => {
      order.push("stop");
    });
    tauriMocks.invoke.mockImplementation(async (command: string) => {
      order.push(command === "exit_app" ? "exit" : "midi-stop");
    });
    let currentState = state({ unsaved: true });
    const flush = vi.fn(async () => {
      currentState = state({ unsaved: false, flush });
    });
    currentState = state({ unsaved: true, flush });
    await registerTauriCloseGuard(storeFrom(() => currentState));

    await closeHandler?.({ preventDefault: vi.fn() });

    expect(flush).toHaveBeenCalledOnce();
    expect(order).toEqual(["stop", "midi-stop", "exit"]);
    expect(tauriMocks.invoke).toHaveBeenCalledWith("close_live_midi_input");
    expect(tauriMocks.invoke).toHaveBeenCalledWith("exit_app");
  });

  it("keeps the desktop app open when local edits are not discarded", async () => {
    tauriMocks.isTauri.mockReturnValue(true);
    tauriMocks.ask.mockResolvedValue(false);
    let closeHandler: CloseRequestHandler | undefined;
    tauriMocks.onCloseRequested.mockImplementation(async (handler: CloseRequestHandler) => {
      closeHandler = handler;
      return () => undefined;
    });
    const cleanupBlocker = registerCloseBlocker({
      title: "Unsaved",
      message: "Discard changes?",
      confirmLabel: "Discard",
      cancelLabel: "Cancel",
    });
    await registerTauriCloseGuard(storeFrom(() => state({ unsaved: false })));

    await closeHandler?.({ preventDefault: vi.fn() });

    expect(tauriMocks.ask).toHaveBeenCalledWith("Discard changes?", {
      title: "Unsaved",
      kind: "warning",
      okLabel: "Discard",
      cancelLabel: "Cancel",
    });
    expect(tauriMocks.invoke).not.toHaveBeenCalled();
    cleanupBlocker();
  });

  it("closes the desktop app after local edits are explicitly discarded", async () => {
    tauriMocks.isTauri.mockReturnValue(true);
    tauriMocks.ask.mockResolvedValue(true);
    let closeHandler: CloseRequestHandler | undefined;
    tauriMocks.onCloseRequested.mockImplementation(async (handler: CloseRequestHandler) => {
      closeHandler = handler;
      return () => undefined;
    });
    vi.spyOn(playbackController, "stop").mockImplementation(() => undefined);
    const cleanupBlocker = registerCloseBlocker({
      title: "Unsaved",
      message: "Discard changes?",
      confirmLabel: "Discard",
      cancelLabel: "Cancel",
    });
    await registerTauriCloseGuard(storeFrom(() => state({ unsaved: false })));

    await closeHandler?.({ preventDefault: vi.fn() });

    expect(tauriMocks.invoke).toHaveBeenCalledWith("exit_app");
    cleanupBlocker();
  });

  it("P10.0-07 asks inside the app when the App's host is mounted: 戻る keeps it open, the other button closes", async () => {
    tauriMocks.isTauri.mockReturnValue(true);
    let closeHandler: CloseRequestHandler | undefined;
    tauriMocks.onCloseRequested.mockImplementation(async (handler: CloseRequestHandler) => {
      closeHandler = handler;
      return () => undefined;
    });
    vi.spyOn(playbackController, "stop").mockImplementation(() => undefined);
    const requests: CloseDialogRequest[] = [];
    let answer = false;
    const unhost = registerCloseDialogHost(async (request) => { requests.push(request); return answer; });
    const blocker = { title: "保存していない変更があります", message: "N 件", confirmLabel: "保存しない", cancelLabel: "戻る" };
    const cleanupBlocker = registerCloseBlocker(blocker);
    await registerTauriCloseGuard(storeFrom(() => state({ unsaved: false })));

    await closeHandler?.({ preventDefault: vi.fn() });
    expect(requests).toEqual([{ kind: "confirm", blocker }]);
    expect(tauriMocks.ask).not.toHaveBeenCalled();
    expect(tauriMocks.invoke).not.toHaveBeenCalled();

    answer = true;
    await closeHandler?.({ preventDefault: vi.fn() });
    expect(requests).toHaveLength(2);
    expect(tauriMocks.ask).not.toHaveBeenCalled();
    expect(tauriMocks.invoke).toHaveBeenCalledWith("exit_app");
    cleanupBlocker();
    unhost();
  });

  it("P10.0-07 shows the close-save error inside the app when the host is mounted", async () => {
    tauriMocks.isTauri.mockReturnValue(true);
    let closeHandler: CloseRequestHandler | undefined;
    tauriMocks.onCloseRequested.mockImplementation(async (handler: CloseRequestHandler) => {
      closeHandler = handler;
      return () => undefined;
    });
    const requests: CloseDialogRequest[] = [];
    const unhost = registerCloseDialogHost(async (request) => { requests.push(request); return false; });
    await registerTauriCloseGuard(storeFrom(() => state({ unsaved: true, flush: vi.fn(async () => undefined) })));

    await closeHandler?.({ preventDefault: vi.fn() });
    expect(requests).toEqual([{ kind: "error", message: expect.stringContaining("閉じませんでした") }]);
    expect(tauriMocks.message).not.toHaveBeenCalled();
    expect(tauriMocks.invoke).not.toHaveBeenCalled();
    unhost();
  });

  it("commits mounted view changes before flushing and closing", async () => {
    tauriMocks.isTauri.mockReturnValue(true);
    let closeHandler: CloseRequestHandler | undefined;
    tauriMocks.onCloseRequested.mockImplementation(async (handler: CloseRequestHandler) => {
      closeHandler = handler;
      return () => undefined;
    });
    vi.spyOn(playbackController, "stop").mockImplementation(() => undefined);
    const order: string[] = [];
    let currentState = state({ unsaved: false });
    const flush = vi.fn(async () => {
      order.push("flush");
      currentState = state({ unsaved: false, flush });
    });
    currentState = state({ unsaved: false, flush });
    const unregister = registerClosePreparation(() => {
      order.push("prepare");
      currentState = state({ unsaved: true, flush });
    });
    await registerTauriCloseGuard(storeFrom(() => currentState));

    await closeHandler?.({ preventDefault: vi.fn() });

    expect(order.slice(0, 2)).toEqual(["prepare", "flush"]);
    expect(flush).toHaveBeenCalledOnce();
    expect(tauriMocks.message).not.toHaveBeenCalled();
    expect(tauriMocks.invoke).toHaveBeenCalledWith("exit_app");
    unregister();
  });

  it("flushes one late revision instead of reporting a storage failure", async () => {
    tauriMocks.isTauri.mockReturnValue(true);
    let closeHandler: CloseRequestHandler | undefined;
    tauriMocks.onCloseRequested.mockImplementation(async (handler: CloseRequestHandler) => {
      closeHandler = handler;
      return () => undefined;
    });
    vi.spyOn(playbackController, "stop").mockImplementation(() => undefined);
    let flushCount = 0;
    let currentState = state({ unsaved: true });
    const flush = vi.fn(async () => {
      flushCount += 1;
      currentState = state({ unsaved: flushCount === 1, flush });
    });
    currentState = state({ unsaved: true, flush });
    await registerTauriCloseGuard(storeFrom(() => currentState));

    await closeHandler?.({ preventDefault: vi.fn() });

    expect(flush).toHaveBeenCalledTimes(2);
    expect(tauriMocks.message).not.toHaveBeenCalled();
    expect(tauriMocks.invoke).toHaveBeenCalledWith("exit_app");
  });
  it.each([
    [[true, true], true],
    [[true, false], false],
  ])("review #34 asks every screen with unsaved edits in turn before closing (answers %j, exits %s)", async (answers, exits) => {
    tauriMocks.isTauri.mockReturnValue(true);
    for (const answer of answers) tauriMocks.ask.mockResolvedValueOnce(answer);
    let closeHandler: CloseRequestHandler | undefined;
    tauriMocks.onCloseRequested.mockImplementation(async (handler: CloseRequestHandler) => {
      closeHandler = handler;
      return () => undefined;
    });
    vi.spyOn(playbackController, "stop").mockImplementation(() => undefined);
    const cleanups = ["First screen", "Second screen"].map((title) => registerCloseBlocker({
      title,
      message: `${title}: discard?`,
      confirmLabel: "Discard",
      cancelLabel: "Cancel",
    }));
    await registerTauriCloseGuard(storeFrom(() => state({ unsaved: false })));

    await closeHandler?.({ preventDefault: vi.fn() });

    expect(tauriMocks.ask.mock.calls.map(([message]) => message)).toEqual(["First screen: discard?", "Second screen: discard?"]);
    if (exits) expect(tauriMocks.invoke).toHaveBeenCalledWith("exit_app");
    else expect(tauriMocks.invoke).not.toHaveBeenCalled();
    for (const cleanup of cleanups) cleanup();
  });

  it("review #15 a close confirm that fails does not leave the window unable to close", async () => {
    tauriMocks.isTauri.mockReturnValue(true);
    tauriMocks.ask.mockRejectedValueOnce(new Error("synthetic dialog failure")).mockResolvedValue(false);
    let closeHandler: CloseRequestHandler | undefined;
    tauriMocks.onCloseRequested.mockImplementation(async (handler: CloseRequestHandler) => {
      closeHandler = handler;
      return () => undefined;
    });
    const cleanupBlocker = registerCloseBlocker({
      title: "Unsaved",
      message: "Discard changes?",
      confirmLabel: "Discard",
      cancelLabel: "Cancel",
    });
    await registerTauriCloseGuard(storeFrom(() => state({ unsaved: false })));

    await expect(closeHandler?.({ preventDefault: vi.fn() })).rejects.toThrow("synthetic dialog failure");
    await closeHandler?.({ preventDefault: vi.fn() });

    expect(tauriMocks.ask).toHaveBeenCalledTimes(2);
    expect(tauriMocks.invoke).not.toHaveBeenCalled();
    cleanupBlocker();
  });

  it("review #3 waits for a save still being written before it exits the desktop app", async () => {
    tauriMocks.isTauri.mockReturnValue(true);
    let closeHandler: CloseRequestHandler | undefined;
    tauriMocks.onCloseRequested.mockImplementation(async (handler: CloseRequestHandler) => {
      closeHandler = handler;
      return () => undefined;
    });
    vi.spyOn(playbackController, "stop").mockImplementation(() => undefined);
    const order: string[] = [];
    tauriMocks.invoke.mockImplementation(async (command: string) => {
      if (command === "exit_app") order.push("exit");
    });
    let releaseWrite!: () => void;
    const write = new Promise<void>((resolve) => { releaseWrite = resolve; });
    // The size-recovery commit writes with `saving` on and `unsaved` off.
    let currentState = state({ saving: true, unsaved: false });
    const flush = vi.fn(async () => {
      await write;
      order.push("written");
      currentState = state({ saving: false, unsaved: false, flush });
    });
    currentState = state({ saving: true, unsaved: false, flush });
    await registerTauriCloseGuard(storeFrom(() => currentState));

    const closing = closeHandler?.({ preventDefault: vi.fn() });
    await Promise.resolve();
    await Promise.resolve();
    expect(order).toEqual([]);
    releaseWrite();
    await closing;

    expect(order).toEqual(["written", "exit"]);
    expect(tauriMocks.message).not.toHaveBeenCalled();
  });

  it.each([false,true])('flushes edits saved by the close dialog and keeps the window open on failure: %s',async(fail)=>{
    tauriMocks.isTauri.mockReturnValue(true);
    let closeHandler:CloseRequestHandler|undefined;
    tauriMocks.onCloseRequested.mockImplementation(async(handler:CloseRequestHandler)=>{closeHandler=handler;return()=>undefined;});
    vi.spyOn(playbackController,'stop').mockImplementation(()=>undefined);
    let current=state({unsaved:false});
    const flush=vi.fn(async()=>{if(fail)throw new Error('synthetic disk failure');current=state({unsaved:false,flush});});
    const onSave=()=>{current=state({unsaved:true,flush});return true;};
    const unBlock=registerCloseBlocker({title:'Save?',message:'Synthetic edits',confirmLabel:'Discard',cancelLabel:'Back',saveLabel:'Save',onSave});
    const requests:CloseDialogRequest[]=[];
    const unHost=registerCloseDialogHost(async(request)=>{requests.push(request);return request.kind==='confirm'?request.blocker.onSave!():false;});
    await registerTauriCloseGuard(storeFrom(()=>current));await closeHandler?.({preventDefault:vi.fn()});
    expect(flush).toHaveBeenCalled();
    if(fail){expect(requests.some(request=>request.kind==='error')).toBe(true);expect(tauriMocks.invoke).not.toHaveBeenCalledWith('exit_app');}
    else expect(tauriMocks.invoke).toHaveBeenCalledWith('exit_app');
    unHost();unBlock();
  });


});

describe("shouldBlockClose", () => {
  it("blocks close when there are unsaved changes", () => {
    expect(shouldBlockClose(state({ unsaved: true }))).toBe(true);
  });

  // review #3 (V432-R): a write still in flight blocks the close too (it used to be `unsaved` alone).
  it("blocks close while a save is still being written", () => {
    expect(shouldBlockClose(state({ saving: true, unsaved: false }))).toBe(true);
  });
});

describe("isTauriRuntime", () => {
  it("uses the Tauri runtime predicate", () => {
    expect(isTauriRuntime(() => true)).toBe(true);
  });
});
