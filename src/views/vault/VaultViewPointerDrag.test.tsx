// @vitest-environment jsdom
import { act, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { playbackController } from "../../audio/playbackController";
import { makeIdea } from "../../domain/testFactory";
import type { SavedProgressionBlock, VaultFolder } from "../../domain/types";
import { appCopy } from "../../i18n";
import { VaultView } from "../VaultView";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean })
  .IS_REACT_ACT_ENVIRONMENT = true;

/** P26 C12a: the Vault's rows move by pointer (Windows WebView2 stops in-page HTML5 drags). */

const FOLDER: VaultFolder = { id: "folder-a", name: "フォルダ A", createdAt: "2026-11-01T00:00:00.000Z" };

function block(id: string, folderId?: string, capturedAt = "2026-11-20T00:00:00.000Z"): SavedProgressionBlock {
  return {
    id,
    summaryText: id,
    chords: [{
      bar: 1,
      beat: 1,
      durationBeats: 4,
      chord: { root: 0, quality: "maj7", tensions: [], label: "Cmaj7" },
      confidence: 0.9,
      alternatives: [],
      warnings: [],
    }],
    tags: [],
    capturedAt,
    analyzerVersion: "test",
    ...(folderId ? { folderId } : {}),
  };
}

const ideas = [
  makeIdea({ id: "idea-a", title: "Folder one", progressionBlocks: [block("block-a", FOLDER.id, "2026-11-20T00:00:00.000Z")] }),
  makeIdea({ id: "idea-b", title: "Folder two", progressionBlocks: [block("block-b", FOLDER.id, "2026-11-19T00:00:00.000Z")] }),
  makeIdea({ id: "idea-c", title: "Folder three", progressionBlocks: [block("block-c", FOLDER.id, "2026-11-18T00:00:00.000Z")] }),
  makeIdea({ id: "idea-d", title: "Free four", progressionBlocks: [block("block-d", undefined, "2026-11-17T00:00:00.000Z")] }),
];

type Props = ComponentProps<typeof VaultView>;

async function renderVault(overrides: Partial<Props> = {}) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const props: Props = {
    ideas,
    folders: [FOLDER],
    openDetail: vi.fn(),
    openProgression: vi.fn(),
    openCapture: vi.fn(),
    updateIdea: vi.fn(),
    updateProgressionBlock: vi.fn(),
    moveProgressionToFolder: vi.fn(),
    placeProgression: vi.fn(),
    setToast: vi.fn(),
    copy: appCopy.ja,
    showRomanNumerals: false,
    ...overrides,
  };
  await act(async () => root.render(<VaultView {...props} />));
  return {
    container,
    root,
    unmount: async () => act(async () => root.unmount()),
  };
}

/** The row id is `<idea id>:<block id>` (VaultRow.id). */
function row(container: HTMLElement, ideaId: string, blockId: string): HTMLElement {
  const found = [...container.querySelectorAll<HTMLElement>(".lv-vault-row")]
    .find((candidate) => candidate.dataset.rowId === `${ideaId}:${blockId}`);
  if (!found) throw new Error(`row ${ideaId}:${blockId} not found`);
  return found;
}

function pointerEvent(type: string, values: { pointerId: number; clientX: number; clientY: number; button?: number }) {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: values.clientX,
    clientY: values.clientY,
    button: values.button ?? 0,
  });
  Object.defineProperty(event, "pointerId", { value: values.pointerId });
  return event;
}

async function pointer(target: Element, type: string, x: number, y: number, pointerId = 1) {
  await act(async () => {
    target.dispatchEvent(pointerEvent(type, { pointerId, clientX: x, clientY: y }));
  });
}

/** elementFromPoint is driven by the test: jsdom has no layout. */
let elementAtPoint: Element | null = null;
const originalElementFromPoint = document.elementFromPoint;
function setElementAtPoint(element: Element | null) { elementAtPoint = element; }
Object.defineProperty(document, "elementFromPoint", {
  configurable: true,
  value: () => elementAtPoint,
});

function rowBox(top: number): DOMRect {
  return {
    top,
    bottom: top + 58,
    height: 58,
    left: 0,
    right: 320,
    width: 320,
    x: 0,
    y: top,
    toJSON: () => ({}),
  } as DOMRect;
}

async function setSelectValue(select: HTMLSelectElement, value: string) {
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set;
    setter?.call(select, value);
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

afterEach(() => {
  playbackController.stop();
  window.localStorage.clear();
  window.sessionStorage.clear();
  vi.restoreAllMocks();
  document.body.replaceChildren();
  setElementAtPoint(null);
  if (originalElementFromPoint) {
    Object.defineProperty(document, "elementFromPoint", { configurable: true, value: originalElementFromPoint });
  }
});

describe("VaultView pointer drag (C12a)", () => {
  /**
   * V401-01-fix-1: entering the Vault no longer opens the folder that holds the chosen row, so the tests that use
   * rows inside フォルダ A open it themselves, exactly as a player would.
   */
  async function openFolder(container: HTMLElement) {
    const folder = container.querySelector<HTMLElement>(".lv-folder-row")!;
    if (folder.getAttribute("aria-expanded") !== "true") {
      await act(async () => folder.click());
    }
    return folder;
  }

  it("moves a row into a folder, shows the row as dragged and the folder as the drop target", async () => {
    const moveProgressionToFolder = vi.fn();
    const view = await renderVault({ moveProgressionToFolder });
    const folderRow = view.container.querySelector<HTMLElement>(".lv-folder-row")!;
    const source = row(view.container, "idea-d", "block-d");

    await pointer(source, "pointerdown", 10, 10);
    await pointer(source, "pointermove", 10, 16);
    expect(source.getAttribute("data-dragging")).toBe("true");
    expect(document.body.classList.contains("lv-vault-dragging")).toBe(true);
    const ghost = view.container.querySelector(".lv-midi-drag-ghost");
    expect(ghost?.textContent).toBe("Free four");
    expect(ghost?.querySelector(".lv-midi-drag-ghost-badge")).toBeNull();

    setElementAtPoint(folderRow);
    await pointer(source, "pointermove", 200, 200);
    expect(folderRow.getAttribute("data-drop")).toBe("over");
    await pointer(source, "pointerup", 200, 200);

    expect(moveProgressionToFolder).toHaveBeenCalledWith("idea-d", "block-d", FOLDER.id);
    expect(source.getAttribute("data-dragging")).toBeNull();
    expect(folderRow.getAttribute("data-drop")).toBeNull();
    expect(view.container.querySelector(".lv-midi-drag-ghost")).toBeNull();
    expect(document.body.classList.contains("lv-vault-dragging")).toBe(false);
    await view.unmount();
  });

  it("moves a row back to 未分類 and drops it there", async () => {
    const moveProgressionToFolder = vi.fn();
    const view = await renderVault({ moveProgressionToFolder });
    await openFolder(view.container);
    const header = view.container.querySelector<HTMLElement>(".lv-unclassified-head")!;
    const source = row(view.container, "idea-a", "block-a");

    await pointer(source, "pointerdown", 10, 10);
    await pointer(source, "pointermove", 10, 18);
    setElementAtPoint(header);
    await pointer(source, "pointermove", 200, 300);
    expect(header.getAttribute("data-drop")).toBe("over");
    await pointer(source, "pointerup", 200, 300);

    expect(moveProgressionToFolder).toHaveBeenCalledWith("idea-a", "block-a", undefined);
    await view.unmount();
  });

  it("takes a folder's row out by dropping it on an 未分類 row, not only on the 未分類 heading", async () => {
    const moveProgressionToFolder = vi.fn();
    const view = await renderVault({ moveProgressionToFolder });
    await openFolder(view.container);
    const source = row(view.container, "idea-a", "block-a");
    const free = row(view.container, "idea-d", "block-d");
    const lane = free.closest<HTMLElement>("[data-drop-folder='unclassified']");
    expect(lane).not.toBeNull();
    // The row itself stays the wrapper's direct child, as the list's own selectors expect.
    expect(free.parentElement).toBe(lane);

    await pointer(source, "pointerdown", 10, 10);
    await pointer(source, "pointermove", 10, 20);
    setElementAtPoint(free);
    await pointer(source, "pointermove", 200, 300);
    await pointer(source, "pointerup", 200, 300);

    expect(moveProgressionToFolder).toHaveBeenCalledWith("idea-a", "block-a", undefined);
    await view.unmount();
  });

  it("deletes the chosen progression only after the confirmation, from the row menu and from the preview head", async () => {
    const requestDeleteProgression = vi.fn();
    const view = await renderVault({ requestDeleteProgression });
    await openFolder(view.container);
    /** The open window (the shutting one stays a moment in the DOM of its leaving motion). */
    const openDialog = () => [...document.querySelectorAll<HTMLElement>('[role="dialog"]')]
      .find((dialog) => dialog.getAttribute("data-presence") !== "exit");
    const dialogButton = (name: string) => [...(openDialog()?.querySelectorAll<HTMLButtonElement>("button") ?? [])]
      .find((button) => button.textContent?.includes(name));
    const openRowMenu = async () => {
      const target = row(view.container, "idea-a", "block-a");
      await act(async () => {
        target.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 20, clientY: 30 }));
      });
      const items = [...view.container.querySelectorAll<HTMLButtonElement>("[role='menuitem']")];
      const remove = items.find((item) => item.textContent?.includes("進行を削除"));
      expect(remove).toBeDefined();
      expect(remove?.hasAttribute("data-danger")).toBe(true);
      await act(async () => remove?.click());
    };

    // The row menu asks first; nothing is deleted yet.
    await openRowMenu();
    expect(openDialog()).toBeDefined();
    expect(openDialog()?.textContent).toContain("「Folder one」を削除しますか？");
    expect(requestDeleteProgression).not.toHaveBeenCalled();

    // 「戻る」 closes it and the progression stays.
    await act(async () => dialogButton("戻る")?.click());
    expect(openDialog()).toBeUndefined();
    expect(requestDeleteProgression).not.toHaveBeenCalled();

    // Asking again and confirming deletes it once.
    await openRowMenu();
    await act(async () => dialogButton("進行を削除")?.click());
    expect(requestDeleteProgression).toHaveBeenCalledTimes(1);
    expect(requestDeleteProgression).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: "idea-a" }),
      expect.objectContaining({ id: "block-a" }),
    );
    expect(openDialog()).toBeUndefined();

    // The preview head's trash goes through the same window.
    const previewDelete = view.container.querySelector<HTMLButtonElement>("[data-testid='vault-preview-delete']");
    expect(previewDelete?.getAttribute("aria-label")).toBe("この進行を削除");
    await act(async () => previewDelete?.click());
    expect(openDialog()).toBeDefined();
    expect(requestDeleteProgression).toHaveBeenCalledTimes(1);
    await act(async () => dialogButton("進行を削除")?.click());
    expect(requestDeleteProgression).toHaveBeenCalledTimes(2);
    await view.unmount();
  });

  it("keeps a closed folder shut when the Vault opens, even for the chosen progression", async () => {
    const view = await renderVault();
    const folder = view.container.querySelector<HTMLElement>(".lv-folder-row")!;
    // The chosen progression (Folder one) is inside it: the right pane shows it, the folder stays as it was saved.
    expect(folder.getAttribute("aria-expanded")).toBe("false");
    expect(folder.hasAttribute("data-open")).toBe(false);
    expect(view.container.querySelectorAll(".lv-vault-folder-child")).toHaveLength(0);
    expect(view.container.querySelector("[data-row-id='idea-a:block-a']")).toBeNull();
    expect(view.container.querySelector("[data-testid='vault-preview']")?.textContent).toContain("Folder one");

    await act(async () => folder.click());
    expect(folder.getAttribute("aria-expanded")).toBe("true");
    expect(view.container.querySelector("[data-row-id='idea-a:block-a']")).not.toBeNull();
    await view.unmount();
  });

  it("places a row before or after another row of the same folder in 自分で並べた順", async () => {
    const placeProgression = vi.fn();
    const view = await renderVault({ placeProgression });
    await openFolder(view.container);
    await setSelectValue(view.container.querySelector<HTMLSelectElement>("#vault-sort")!, "manual");
    const first = row(view.container, "idea-a", "block-a");
    const second = row(view.container, "idea-b", "block-b");
    const third = row(view.container, "idea-c", "block-c");
    first.getBoundingClientRect = () => rowBox(100);
    second.getBoundingClientRect = () => rowBox(158);
    third.getBoundingClientRect = () => rowBox(216);

    // Folder three above folder one.
    await pointer(third, "pointerdown", 10, 10);
    await pointer(third, "pointermove", 10, 20);
    setElementAtPoint(first);
    await pointer(third, "pointermove", 200, 110);
    expect(first.getAttribute("data-drop-edge")).toBe("before");
    await pointer(third, "pointerup", 200, 110);
    expect(placeProgression).toHaveBeenLastCalledWith("idea-c", "block-c", { ideaId: "idea-a", blockId: "block-a" }, "before");

    // Folder one below folder two.
    await pointer(first, "pointerdown", 10, 10);
    await pointer(first, "pointermove", 10, 20);
    setElementAtPoint(second);
    await pointer(first, "pointermove", 200, 190);
    expect(second.getAttribute("data-drop-edge")).toBe("after");
    await pointer(first, "pointerup", 200, 190);
    expect(placeProgression).toHaveBeenLastCalledWith("idea-a", "block-a", { ideaId: "idea-b", blockId: "block-b" }, "after");
    await view.unmount();
  });

  it("Esc leaves everything as it was and the following click does not open the row", async () => {
    const moveProgressionToFolder = vi.fn();
    const openProgression = vi.fn();
    const view = await renderVault({ moveProgressionToFolder, openProgression });
    const folderRow = view.container.querySelector<HTMLElement>(".lv-folder-row")!;
    const source = row(view.container, "idea-d", "block-d");

    await pointer(source, "pointerdown", 10, 10);
    await pointer(source, "pointermove", 10, 20);
    setElementAtPoint(folderRow);
    await pointer(source, "pointermove", 200, 200);
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    });
    expect(source.getAttribute("data-dragging")).toBeNull();
    expect(folderRow.getAttribute("data-drop")).toBeNull();
    expect(view.container.querySelector(".lv-midi-drag-ghost")).toBeNull();

    await pointer(source, "pointerup", 200, 200);
    await act(async () => { source.click(); });
    expect(moveProgressionToFolder).not.toHaveBeenCalled();
    expect(openProgression).not.toHaveBeenCalled();
    await view.unmount();
  });

  it("treats under 6px as a press: the row opens as usual and no ghost appears", async () => {
    const openProgression = vi.fn();
    const view = await renderVault({ openProgression });
    await openFolder(view.container);
    const source = row(view.container, "idea-a", "block-a");
    expect(source.hasAttribute("draggable")).toBe(false);
    expect(source.getAttribute("ondragstart")).toBeNull();

    await pointer(source, "pointerdown", 10, 10);
    await pointer(source, "pointermove", 10, 15);
    await pointer(source, "pointerup", 10, 15);
    expect(view.container.querySelector(".lv-midi-drag-ghost")).toBeNull();
    expect(source.getAttribute("data-dragging")).toBeNull();
    await act(async () => { source.click(); });
    expect(openProgression).toHaveBeenCalledWith("idea-a", "block-a");
    await view.unmount();
  });
});
