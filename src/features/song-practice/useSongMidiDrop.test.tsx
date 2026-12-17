// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { useSongMidiDrop } from "./useSongMidiDrop";

type Event = { payload: { type: string; paths?: string[] } };
const subscribe = vi.hoisted(() => vi.fn<(handler: (event: Event) => void) => Promise<() => void>>());
vi.mock("@tauri-apps/api/webview", () => ({ getCurrentWebview: () => ({ onDragDropEvent: subscribe }) }));

it("accepts a Windows drop exactly once and disposes late subscriptions", async () => {
  vi.stubGlobal("__TAURI_INTERNALS__", {});
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const node = document.createElement("div");
  const root = createRoot(node);
  const stop = vi.fn();
  const read = vi.fn(async () => {});
  let resolveLate!: (stop: () => void) => void;
  subscribe.mockResolvedValueOnce(stop).mockImplementationOnce(() => new Promise(resolve => { resolveLate = resolve; }));
  function View({ enabled }: { enabled: boolean }) {
    return useSongMidiDrop(enabled, read) ? "dragging" : "idle";
  }
  const paths = ["synthetic.mid"];
  try {
    await act(async () => root.render(<View enabled />));
    const send = subscribe.mock.calls[0][0];
    act(() => send({payload:{ type:"enter", paths }}));
    expect(node.textContent).toBe("dragging");
    act(() => send({payload:{ type:"leave" }}));
    expect(node.textContent).toBe("idle");
    act(() => send({payload:{ type:"drop", paths }}));
    expect(read).toHaveBeenCalledWith(paths);
    await act(async () => root.render(<View enabled={false} />));
    expect(stop).toHaveBeenCalledTimes(1);
    send({payload:{ type:"drop", paths }});
    await act(async () => root.render(<View enabled />));
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
  resolveLate(stop);
  await Promise.resolve();
  expect(stop).toHaveBeenCalledTimes(2);
  subscribe.mock.calls[1][0]({payload:{ type:"drop", paths }});
  expect(read).toHaveBeenCalledTimes(1);
});
