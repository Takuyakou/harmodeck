// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useVaultKeyboardSelection } from "./useVaultKeyboardSelection";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const visible = ["c1", "c2", "b1", "b2", "a1", "a2"];
let chosen = -1;
const onPlay = vi.fn();
function Harness({ screenOrder, initialIndex }: { screenOrder: readonly number[]; initialIndex: number }) {
  const { selectedIndex } = useVaultKeyboardSelection({
    visible, screenOrder, enabled: true, onPlay, onOpen: vi.fn(), onCopy: vi.fn(), onPin: vi.fn(), initialIndex: () => initialIndex,
  });
  chosen = selectedIndex;
  return null;
}
const press = (key: string) => act(() => { document.body.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })); });

describe("V432-2 U17: ↑↓ walk the rows on screen", () => {
  afterEach(() => { document.body.innerHTML = ""; onPlay.mockReset(); });

  it("moves in screen order (open A, then 未分類; B closed), stops at both ends, and a hidden choice does not play", async () => {
    const root = createRoot(document.body.appendChild(document.createElement("div")));
    // The screen: A's a1, a2, then 未分類's c1, c2. B (b1, b2) is closed.
    await act(async () => root.render(<Harness screenOrder={[4, 5, 0, 1]} initialIndex={2} />));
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

describe("review #39: C and S are the Vault's own keys only without Ctrl, Alt or the Windows key", () => {
  afterEach(() => { document.body.innerHTML = ""; });

  it("Ctrl+C, Ctrl+S, Alt+S and Win+C neither copy nor favorite the chosen row; plain C and S still do", async () => {
    const onCopy = vi.fn();
    const onPin = vi.fn();
    function Keys() {
      useVaultKeyboardSelection({ visible, screenOrder: [0, 1], enabled: true, onPlay: vi.fn(), onOpen: vi.fn(), onCopy, onPin, initialIndex: () => 0 });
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
