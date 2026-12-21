// @vitest-environment jsdom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { emptyLiveChordDetection } from "../domain/liveMidi";
import type { LiveMidiWindowSnapshot } from "../liveMidi/windowProtocol";
import { LiveMidiWindowRoot } from "./LiveMidiWindowRoot";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** V411-02 §1-3: the small window opens the app's own menu, and Escape closes one thing at a time. */
const listeners = new Map<string, (event: { payload: LiveMidiWindowSnapshot }) => void>();
const emitTo = vi.fn(async (..._args: unknown[]) => undefined);

vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn(async (name: string, handler: (event: { payload: LiveMidiWindowSnapshot }) => void) => {
    listeners.set(name, handler);
    return () => undefined;
  }),
  emitTo: (...args: unknown[]) => emitTo(...args),
}));

vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => ({ onCloseRequested: async () => () => undefined }),
}));

const LIVE_MIDI_COMMAND = "loop-vault://live-midi-command";
const LIVE_MIDI_SNAPSHOT = "loop-vault://live-midi-snapshot";

let root: Root | undefined;
let host: HTMLDivElement | undefined;

beforeEach(() => {
  listeners.clear();
  emitTo.mockClear();
});

afterEach(async () => {
  if (root) await act(async () => root?.unmount());
  root = undefined;
  host?.remove();
  host = undefined;
  document.body.replaceChildren();
});

function snapshot(): LiveMidiWindowSnapshot {
  const device = { backendId: "a", name: "Test Piano", index: 0 };
  return {
    devices: [device],
    selected: device,
    status: "connected",
    kind: "connected",
    label: "Test Piano に接続しました",
    instant: emptyLiveChordDetection(),
    confirmedChord: emptyLiveChordDetection(),
    history: [],
    showHistory: true,
  };
}

const closeCalls = () => emitTo.mock.calls.filter((call) => call[0] === "main" && call[1] === LIVE_MIDI_COMMAND
  && (call[2] as { type?: string } | undefined)?.type === "close");

async function mount() {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(<LiveMidiWindowRoot />);
    await Promise.resolve();
    await Promise.resolve();
  });
  await act(async () => {
    listeners.get(LIVE_MIDI_SNAPSHOT)?.({ payload: snapshot() });
  });
  return host.querySelector<HTMLSelectElement>("select")!;
}

const pressEscape = async () => {
  await act(async () => {
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  });
};

/** The list fades out for 100ms (Presence removes it after that); jsdom fires no transitionend. */
const waitForMenuToGo = async () => {
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 220)); });
};

const menu = () => document.querySelector("#lv-select-menu");

describe("the small Live MIDI window (V411-02 §1-3)", () => {
  it("mounts the app's own menu host, so the device select opens the dark list", async () => {
    const select = await mount();
    expect(select).not.toBeNull();
    expect(menu()).toBeNull();
    await act(async () => {
      select.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }));
    });
    expect(menu()).not.toBeNull();
    expect(select.getAttribute("aria-expanded")).toBe("true");
  });

  it("never dismisses the window while the IME or an overlaid dialog owns Escape", async () => {
    await mount();
    for (const options of [{isComposing:true}, {keyCode:229}]) {
      await act(async () => {
        document.body.dispatchEvent(new KeyboardEvent("keydown", {key:"Escape",bubbles:true,...options}));
      });
    }
    const dialog=document.createElement("div");
    dialog.setAttribute("role","dialog");
    document.body.append(dialog);
    try { await pressEscape(); } finally { dialog.remove(); }
    expect(closeCalls()).toHaveLength(0);
    await pressEscape();
    expect(closeCalls()).toHaveLength(1);
  });

  it("the first Escape closes only the menu; the second closes the window", async () => {
    const select = await mount();
    await act(async () => {
      select.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }));
    });
    expect(menu()).not.toBeNull();
    expect(closeCalls()).toHaveLength(0);

    await pressEscape();
    await waitForMenuToGo();
    expect(menu()).toBeNull();
    expect(closeCalls()).toHaveLength(0);

    await pressEscape();
    expect(closeCalls()).toHaveLength(1);
  });
});
