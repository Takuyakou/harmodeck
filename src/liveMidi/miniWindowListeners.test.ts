import { describe, expect, it, vi } from "vitest";

/** review #35: the small window's adapter listens for its "created" and "error" events only until one of them comes. */
const tauri = vi.hoisted(() => {
  const unlistened: string[] = [];
  const handlers = new Map<string, (event: { payload: unknown }) => void>();
  class FakeWebviewWindow {
    constructor(readonly label: string, readonly options: unknown) {
      queueMicrotask(() => handlers.get("tauri://created")?.({ payload: undefined }));
    }
    static async getByLabel() { return null; }
    async listen(event: string, handler: (event: { payload: unknown }) => void) {
      handlers.set(event, handler);
      return () => { unlistened.push(event); };
    }
    async once(event: string, handler: (event: { payload: unknown }) => void) {
      handlers.set(event, (payload) => { unlistened.push(event); handler(payload); });
      return () => { unlistened.push(event); };
    }
  }
  return { unlistened, handlers, FakeWebviewWindow };
});
vi.mock("@tauri-apps/api/core", () => ({ isTauri: () => true }));
vi.mock("@tauri-apps/api/window", () => ({ availableMonitors: async () => [], getCurrentWindow: () => ({}) }));
vi.mock("@tauri-apps/api/webviewWindow", () => ({ WebviewWindow: tauri.FakeWebviewWindow }));

import { createTauriMiniWindowAdapter } from "./miniWindowController";

describe("review #35: the small window's creation listeners", () => {
  it("lets go of both the created and the error listener once the window is created (the error one stayed for good)", async () => {
    const adapter = createTauriMiniWindowAdapter()!;
    await adapter.create({ x: 0, y: 0, width: 420, height: 260 }, true);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect([...tauri.unlistened].sort()).toEqual(["tauri://created", "tauri://error"]);
  });
});
