// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useVaultKeyboardSelection, type VaultScreenItem } from "./useVaultKeyboardSelection";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const visible = ["c1", "c2", "b1", "b2", "a1", "a2"];
let chosen = -1;
let chosenFolder: string | undefined;
const onPlay = vi.fn();
const rowItems = (order: readonly number[]): VaultScreenItem[] => order.map((index) => ({ kind: "row", index }));
function Harness({ screenItems, initialIndex, onFolderToggle = vi.fn(), onFolderMenu = vi.fn() }: {
  screenItems: readonly VaultScreenItem[]; initialIndex: number; onFolderToggle?: (id: string) => void; onFolderMenu?: (id: string) => void;
}) {
  const { selectedIndex, selectedFolder } = useVaultKeyboardSelection({
    visible, screenItems, enabled: true, onPlay, onOpen: vi.fn(), onCopy: vi.fn(), onPin: vi.fn(),
    onFolderToggle, onFolderMenu, initialIndex: () => initialIndex,
  });
  chosen = selectedIndex;
  chosenFolder = selectedFolder;
  return null;
}
const press = (key: string, init: KeyboardEventInit = {}) => act(() => { document.body.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, ...init })); });

describe("V432-2 U17: ↑↓ walk the rows on screen", () => {
  afterEach(() => { document.body.innerHTML = ""; onPlay.mockReset(); });

  it("moves in screen order (open A, then 未分類; B closed), stops at both ends, and a hidden choice does not play", async () => {
    const root = createRoot(document.body.appendChild(document.createElement("div")));
    // The screen: A's a1, a2, then 未分類's c1, c2. B (b1, b2) is closed.
    await act(async () => root.render(<Harness screenItems={rowItems([4, 5, 0, 1])} initialIndex={2} />));
    // b1 (closed B) is chosen on entry: Space does nothing, ↓ goes to the top row on screen.
    press(" ");
    expect(onPlay).not.toHaveBeenCalled();
    press("ArrowDown");
    const walk = [visible[chosen]];
    for (let step = 0; step < 4; step += 1) { press("ArrowDown"); walk.push(visible[chosen]); }
    for (let step = 0; step < 4; step += 1) { press("ArrowUp"); walk.push(visible[chosen]); }
    expect(walk).toEqual(["a1", "a2", "c1", "c2", "c2", "c1", "a2", "a1", "a1"]);
    await act(async () => root.unmount());
  });
});

describe("V433 U26: the folder headers take the selection too", () => {
  afterEach(() => { document.body.innerHTML = ""; onPlay.mockReset(); });

  // The screen: folder A (open) → a1, a2; folder B (closed); a progression in 未分類.
  const items: VaultScreenItem[] = [
    { kind: "folder", id: "A", open: true },
    { kind: "row", index: 4, folderId: "A" },
    { kind: "row", index: 5, folderId: "A" },
    { kind: "folder", id: "B", open: false },
    { kind: "row", index: 0 },
  ];

  async function render(initialIndex: number, onFolderToggle = vi.fn(), onFolderMenu = vi.fn()) {
    const root = createRoot(document.body.appendChild(document.createElement("div")));
    await act(async () => root.render(<Harness screenItems={items} initialIndex={initialIndex} onFolderToggle={onFolderToggle} onFolderMenu={onFolderMenu} />));
    return { root, onFolderToggle, onFolderMenu };
  }

  it("stops on a folder header, opens it with → and closes it with ←", async () => {
    const { root, onFolderToggle } = await render(4); // a1
    expect(chosenFolder).toBeUndefined();
    press("ArrowUp");
    expect(chosenFolder).toBe("A"); // the header above it
    expect(chosen).toBe(4); // a1 is still the chosen progression; its mark is off while the folder is chosen
    press("ArrowUp"); // the top: it stays on the header
    expect(chosenFolder).toBe("A");
    press("ArrowLeft"); // A is open: close
    expect(onFolderToggle.mock.calls[onFolderToggle.mock.calls.length - 1]?.[0]).toBe("A");
    press("ArrowDown");
    expect(chosenFolder).toBeUndefined();
    expect(chosen).toBe(4);
    press("ArrowDown");
    expect(chosen).toBe(5); // a2
    press("ArrowDown");
    expect(chosenFolder).toBe("B"); // B is closed
    press("ArrowRight"); // B is closed: open
    expect(onFolderToggle.mock.calls[onFolderToggle.mock.calls.length - 1]?.[0]).toBe("B");
    press("ArrowDown");
    expect(chosenFolder).toBeUndefined();
    expect(chosen).toBe(0); // the 未分類 row
    press("ArrowDown"); // the end
    expect(chosen).toBe(0);
    await act(async () => root.unmount());
  });

  it("toggles with Enter and Space, and C, S, Space and Alt+↑↓ do not play or move on a header", async () => {
    const { root, onFolderToggle } = await render(4);
    press("ArrowUp");
    press("Enter");
    press(" ");
    expect(onFolderToggle.mock.calls.map((call) => call[0])).toEqual(["A", "A"]);
    onPlay.mockReset();
    press("c");
    press("s");
    expect(onPlay).not.toHaveBeenCalled();
    press("ArrowDown"); // a1
    expect(chosen).toBe(4);
    press("ArrowDown"); // a2
    expect(chosen).toBe(5);
    press("ArrowDown"); // B
    expect(chosenFolder).toBe("B");
    press("ArrowDown", { altKey: true });
    expect(chosenFolder).toBe("B");
    await act(async () => root.unmount());
  });

  it("Alt+↑↓ on a progression still chooses the neighbour row when nothing can reorder (onMove is not given)", async () => {
    const { root } = await render(4); // a1
    press("ArrowDown", { altKey: true });
    expect(chosen).toBe(5); // a2
    press("ArrowUp", { altKey: true });
    expect(chosen).toBe(4);
    await act(async () => root.unmount());
  });

  it("moves from a progression to its folder with ←, and Shift+F10 opens that folder's menu", async () => {
    const { root, onFolderMenu } = await render(4);
    press("ArrowRight"); // a row: nothing
    expect(chosenFolder).toBeUndefined();
    press("ArrowLeft");
    expect(chosenFolder).toBe("A");
    press("F10", { shiftKey: true });
    expect(onFolderMenu).toHaveBeenCalledWith("A");
    await act(async () => root.unmount());
  });
});

describe("review #39: C and S are the Vault's own keys only without Ctrl, Alt or the Windows key", () => {
  afterEach(() => { document.body.innerHTML = ""; });

  it("Ctrl+C, Ctrl+S, Alt+S and Win+C neither copy nor favorite the chosen row; plain C and S still do", async () => {
    const onCopy = vi.fn();
    const onPin = vi.fn();
    function Keys() {
      useVaultKeyboardSelection({ visible, screenItems: rowItems([0, 1]), enabled: true, onPlay: vi.fn(), onOpen: vi.fn(), onCopy, onPin, initialIndex: () => 0 });
      return null;
    }
    const root = createRoot(document.body.appendChild(document.createElement("div")));
    await act(async () => root.render(<Keys />));
    const chord = (key: string, init: KeyboardEventInit) => act(() => { document.body.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, ...init })); });
    chord("c", { ctrlKey: true });
    chord("s", { ctrlKey: true });
    chord("s", { altKey: true });
    chord("c", { metaKey: true });
    expect(onCopy).not.toHaveBeenCalled();
    expect(onPin).not.toHaveBeenCalled();
    press("c");
    press("s");
    expect(onCopy).toHaveBeenCalledOnce();
    expect(onPin).toHaveBeenCalledOnce();
    await act(async () => root.unmount());
  });
});
