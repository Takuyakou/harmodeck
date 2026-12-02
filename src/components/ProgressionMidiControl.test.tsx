// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { ProgressionMidiExportResult } from "../domain/midiExport";
import { ProgressionMidiControl } from "./ProgressionMidiControl";

const tauriMocks = vi.hoisted(() => ({
  showSaveDialog: vi.fn(),
  invoke: vi.fn(),
}));
vi.mock("@tauri-apps/plugin-dialog", () => ({ save: tauriMocks.showSaveDialog }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: tauriMocks.invoke }));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean })
  .IS_REACT_ACT_ENVIRONMENT = true;

const result: ProgressionMidiExportResult = {
  bytes: new Uint8Array([0x4d, 0x54, 0x68, 0x64]),
  ppq: 480,
  bpm: 120,
  timeSignature: { numerator: 4, denominator: 4 },
  durationTicks: 1920,
  events: [],
  voicingSummary: "saved",
  warnings: [],
};

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

function pointerEvent(
  type: string,
  values: { pointerId: number; clientX: number; clientY: number; button?: number },
) {
  const event = new MouseEvent(type, {
    bubbles: true,
    clientX: values.clientX,
    clientY: values.clientY,
    button: values.button ?? 0,
  });
  Object.defineProperty(event, "pointerId", { value: values.pointerId });
  return event;
}

describe("ProgressionMidiControl", () => {
  test("a click save sends the progression's name as the dialog's default path", async () => {
    tauriMocks.showSaveDialog.mockResolvedValue(null);
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(
        <ProgressionMidiControl
          result={result}
          setToast={vi.fn()}
          progressionName="夜の進行"
        />,
      );
    });
    const button = container.querySelector<HTMLButtonElement>("button")!;
    await act(async () => {
      button.click();
      await Promise.resolve();
    });
    expect(tauriMocks.showSaveDialog).toHaveBeenCalledWith(expect.objectContaining({
      defaultPath: "夜の進行.mid",
    }));
    expect(tauriMocks.invoke).not.toHaveBeenCalled();
    await act(async () => root.unmount());
  });

  test("click and context menu use the accessible save path", async () => {
    const save = vi.fn().mockResolvedValue({ status: "saved", bytesLength: 4 });
    const prepare = vi.fn().mockResolvedValue(preparedArtifact());
    const actions = {
      save,
      prepare,
      startDrag: vi.fn(),
    };
    const setToast = vi.fn();
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(
        <ProgressionMidiControl
          result={result}
          setToast={setToast}
          actions={actions}
        />,
      );
    });
    const button = container.querySelector<HTMLButtonElement>("button")!;

    expect(button.getAttribute("aria-label")).toContain("MIDIとして保存");
    expect(container.textContent).toContain("保存ボイシング");
    await act(async () => button.click());
    expect(save).toHaveBeenCalledWith(result, "harmodeck-progression.mid");
    expect(setToast).toHaveBeenCalledWith("MIDIファイルを保存しました。", "success");

    await act(async () => {
      button.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true }));
    });
    expect(save).toHaveBeenCalledTimes(2);
    await act(async () => root.unmount());
  });

  test("starts one native drag only after the pointer crosses the threshold", async () => {
    const prepare = vi.fn().mockResolvedValue(preparedArtifact());
    const startDrag = vi
      .fn()
      .mockResolvedValue({ status: "dropped", effect: 1 });
    const save = vi.fn();
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(
        <ProgressionMidiControl
          result={result}
          setToast={vi.fn()}
          actions={{ save, prepare, startDrag }}
        />,
      );
    });
    const button = container.querySelector<HTMLButtonElement>("button")!;

    await act(async () => {
      button.dispatchEvent(pointerEvent("pointerdown", {
        pointerId: 7,
        clientX: 10,
        clientY: 10,
      }));
      button.dispatchEvent(pointerEvent("pointermove", {
        pointerId: 7,
        clientX: 13,
        clientY: 13,
      }));
    });
    expect(startDrag).not.toHaveBeenCalled();

    await act(async () => {
      button.dispatchEvent(pointerEvent("pointermove", {
        pointerId: 7,
        clientX: 20,
        clientY: 10,
      }));
      await Promise.resolve();
    });
    expect(prepare).toHaveBeenCalledTimes(1);
    expect(startDrag).toHaveBeenCalledTimes(1);
    expect(startDrag).toHaveBeenCalledWith(preparedArtifact());

    await act(async () => {
      button.dispatchEvent(pointerEvent("pointermove", {
        pointerId: 7,
        clientX: 30,
        clientY: 10,
      }));
      button.dispatchEvent(pointerEvent("pointerup", {
        pointerId: 7,
        clientX: 30,
        clientY: 10,
      }));
      button.click();
    });
    expect(startDrag).toHaveBeenCalledTimes(1);
    expect(save).not.toHaveBeenCalled();
    await act(async () => root.unmount());
  });

  test("R14: shows the ghost while the file is prepared, then hands over to the OS drag and clears it", async () => {
    let releasePrepare!: (value: ReturnType<typeof preparedArtifact>) => void;
    let release!: (value: { status: "dropped"; effect: number }) => void;
    const prepare = vi.fn().mockReturnValue(new Promise((resolve) => { releasePrepare = resolve; }));
    const startDrag = vi.fn().mockReturnValue(new Promise((resolve) => { release = resolve; }));
    const setToast = vi.fn();
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(
        <ProgressionMidiControl
          result={result}
          setToast={setToast}
          actions={{ save: vi.fn(), prepare, startDrag }}
        />,
      );
    });
    const button = container.querySelector<HTMLButtonElement>("button")!;
    await act(async () => {
      button.dispatchEvent(pointerEvent("pointerdown", { pointerId: 11, clientX: 10, clientY: 10 }));
      button.dispatchEvent(pointerEvent("pointermove", { pointerId: 11, clientX: 20, clientY: 10 }));
      await Promise.resolve();
    });
    expect(container.querySelector("[data-midi-export-control]")?.getAttribute("data-dragging")).toBe("true");
    expect(container.querySelector("[role='status']")?.textContent).toBe("");
    const ghost = container.querySelector(".lv-midi-drag-ghost");
    expect(ghost?.textContent).toBe("MIDIharmodeck-progression.mid");
    expect(ghost?.getAttribute("style")).toContain("left: 34px");
    expect(ghost?.getAttribute("style")).toContain("top: 22px");
    expect(button.className).toContain("lv-midi-export-button");

    // The prepared file hands over to the OS drag: the app ghost goes away, the dashed button stays.
    await act(async () => { releasePrepare(preparedArtifact()); await Promise.resolve(); await Promise.resolve(); });
    expect(startDrag).toHaveBeenCalledWith(preparedArtifact());
    expect(container.querySelector(".lv-midi-drag-ghost")).toBeNull();
    expect(container.querySelector("[data-midi-export-control]")?.getAttribute("data-dragging")).toBe("true");
    await act(async () => { release({ status: "dropped", effect: 1 }); await Promise.resolve(); });
    expect(container.querySelector("[data-midi-export-control]")?.getAttribute("data-dragging")).toBeNull();
    // P26 C12c: a successful hand-off is visible in the DAW, so the app says nothing.
    expect(setToast).not.toHaveBeenCalled();
    await act(async () => root.unmount());
  });

  test("R14 C7i: after handing over to the OS drag, a pointermove without pointerup shows no ghost, and the button returns when startDrag ends", async () => {
    let release!: (value: { status: "dropped"; effect: number }) => void;
    const prepare = vi.fn().mockResolvedValue(preparedArtifact());
    const startDrag = vi.fn().mockReturnValue(new Promise((resolve) => { release = resolve; }));
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(
        <ProgressionMidiControl
          result={result}
          setToast={vi.fn()}
          actions={{ save: vi.fn(), prepare, startDrag }}
        />,
      );
    });
    const button = container.querySelector<HTMLButtonElement>("button")!;
    const control = () => container.querySelector("[data-midi-export-control]");
    await act(async () => {
      button.dispatchEvent(pointerEvent("pointerdown", { pointerId: 13, clientX: 10, clientY: 10 }));
      button.dispatchEvent(pointerEvent("pointermove", { pointerId: 13, clientX: 20, clientY: 10 }));
      await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
    });
    expect(startDrag).toHaveBeenCalledTimes(1);
    expect(container.querySelector(".lv-midi-drag-ghost")).toBeNull();

    // No pointerup reaches the app during the OS drag; the pointer keeps moving.
    await act(async () => {
      button.dispatchEvent(pointerEvent("pointermove", { pointerId: 13, clientX: 40, clientY: 30 }));
    });
    expect(container.querySelector(".lv-midi-drag-ghost")).toBeNull();
    expect(control()?.getAttribute("data-dragging")).toBe("true");

    await act(async () => { release({ status: "dropped", effect: 1 }); await Promise.resolve(); });
    expect(control()?.getAttribute("data-dragging")).toBeNull();
    expect(button.disabled).toBe(false);

    // Back in the app after the drop, still without a pointerup: moving the pointer brings nothing back.
    await act(async () => {
      button.dispatchEvent(pointerEvent("pointermove", { pointerId: 13, clientX: 60, clientY: 40 }));
    });
    expect(container.querySelector(".lv-midi-drag-ghost")).toBeNull();
    expect(control()?.getAttribute("data-dragging")).toBeNull();
    expect(startDrag).toHaveBeenCalledTimes(1);
    await act(async () => root.unmount());
  });

  test("C9f: the file handed to the DAW and the drag label are the progression name + .mid (sanitised); the prepared name wins once known", async () => {
    let releasePrepare!: (value: ReturnType<typeof preparedArtifact>) => void;
    const prepare = vi.fn()
      .mockReturnValueOnce(new Promise((resolve) => { releasePrepare = resolve; }))
      .mockResolvedValue({ ...preparedArtifact(), fileName: "handed-to-daw.mid" });
    const startDrag = vi.fn().mockResolvedValue({ status: "cancelled" });
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(
        <ProgressionMidiControl
          result={result}
          progressionName="夜の進行: Sunset"
          setToast={vi.fn()}
          actions={{ save: vi.fn(), prepare, startDrag }}
        />,
      );
    });
    const button = container.querySelector<HTMLButtonElement>("button")!;
    const name = () => container.querySelector(".lv-midi-drag-ghost-name")?.textContent;
    await act(async () => {
      button.dispatchEvent(pointerEvent("pointerdown", { pointerId: 21, clientX: 10, clientY: 10 }));
      button.dispatchEvent(pointerEvent("pointermove", { pointerId: 21, clientX: 20, clientY: 10 }));
      await Promise.resolve();
    });
    expect(name()).toBe("夜の進行-Sunset.mid");
    expect(prepare).toHaveBeenCalledWith(result, "夜の進行-Sunset.mid");
    await act(async () => { releasePrepare({ ...preparedArtifact(), fileName: "handed-to-daw.mid" }); await Promise.resolve(); await Promise.resolve(); });
    expect(container.querySelector("[data-midi-export-control]")?.getAttribute("data-dragging")).toBeNull();

    // The second drag already knows the file's name: the label shows it.
    await act(async () => {
      button.dispatchEvent(pointerEvent("pointerdown", { pointerId: 22, clientX: 10, clientY: 10 }));
      await Promise.resolve(); await Promise.resolve();
    });
    act(() => {
      button.dispatchEvent(pointerEvent("pointermove", { pointerId: 22, clientX: 20, clientY: 10 }));
    });
    expect(name()).toBe("handed-to-daw.mid");
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    await act(async () => root.unmount());
  });

  test("R14: clamps the ghost inside the viewport at the right and bottom edges", async () => {
    const width = vi.spyOn(window, "innerWidth", "get").mockReturnValue(400);
    const height = vi.spyOn(window, "innerHeight", "get").mockReturnValue(300);
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(
        <ProgressionMidiControl
          result={result}
          setToast={vi.fn()}
          actions={{ save: vi.fn(), prepare: vi.fn().mockReturnValue(new Promise(() => {})), startDrag: vi.fn() }}
        />,
      );
    });
    const button = container.querySelector<HTMLButtonElement>("button")!;
    await act(async () => {
      button.dispatchEvent(pointerEvent("pointerdown", { pointerId: 12, clientX: 390, clientY: 290 }));
      button.dispatchEvent(pointerEvent("pointermove", { pointerId: 12, clientX: 396, clientY: 296 }));
      await Promise.resolve();
    });
    const ghost = container.querySelector<HTMLElement>(".lv-midi-drag-ghost")!;
    expect(ghost.style.left).toBe("224px"); // 400 - 176
    expect(ghost.style.top).toBe("248px"); // 300 - 52
    width.mockRestore();
    height.mockRestore();
    await act(async () => root.unmount());
  });

  test("shows a recovery action and keeps the alternative save path discoverable", async () => {
    const setToast = vi.fn();
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(
        <ProgressionMidiControl
          result={result}
          setToast={setToast}
          actions={{
            save: vi.fn(),
            prepare: vi.fn().mockRejectedValue(new Error("private detail")),
            startDrag: vi.fn(),
          }}
        />,
      );
    });
    const button = container.querySelector<HTMLButtonElement>("button")!;
    await act(async () => {
      button.dispatchEvent(pointerEvent("pointerdown", {
        pointerId: 8,
        clientX: 0,
        clientY: 0,
      }));
      button.dispatchEvent(pointerEvent("pointermove", {
        pointerId: 8,
        clientX: 10,
        clientY: 0,
      }));
      await Promise.resolve();
    });
    expect(container.textContent).toContain("クリックしてMIDI保存をお試しください");
    expect(container.textContent).not.toContain("private detail");
    // P26 C12c: only the failure keeps its notice.
    expect(setToast).toHaveBeenCalledWith("DAWへのドラッグを開始できませんでした。クリックしてMIDI保存をお試しください。", "error");
    await act(async () => root.unmount());
  });
});

function preparedArtifact() {
  return {
    dragToken: "token",
    fileName: "loop-vault-progression.mid",
    tempPath: "private",
    bytesLength: 4,
    preparedAt: 1,
    expiresAt: 2,
    contentHash: "hash",
    reused: false,
  };
}
