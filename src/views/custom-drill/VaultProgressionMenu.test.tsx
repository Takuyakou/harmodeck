// @vitest-environment jsdom
import { act, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DrillVaultProgression } from "../../domain/customDrill/vaultChart";
import { placeVaultProgressionMenu, VaultProgressionMenu } from "./VaultProgressionMenu";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const item: DrillVaultProgression = {
  id: "synthetic-vault-block", title: "テスト：長い名前の Deck 進行を同じ行で最後まで表示することを確かめます",
  key: "C", timeSignature: "4/4", chart: "| Cmaj7 |", bars: 1,
};
const row = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, bottom });
const inside = (origin: ReturnType<typeof row>, view: ReturnType<typeof row>, desired: number) => {
  const p = placeVaultProgressionMenu(origin, desired, view);
  expect(p.left).toBeGreaterThanOrEqual(view.left + 8);
  expect(p.left + p.width).toBeLessThanOrEqual(view.right - 8);
  expect(p.top).toBeGreaterThanOrEqual(view.top + 8);
  expect(p.top + Math.min(p.maxHeight, desired)).toBeLessThanOrEqual(view.bottom - 8);
  return p;
};

describe("Deck menu sizing for the actual Create and Stage anchor positions", () => {
  it.each([
    [1440, 900, row(34, 417.796875, 143, 439.796875), 34, "below"],
    [768, 640, row(18, 344.953125, 127, 366.953125), 18, "below"],
    [1440, 900, row(1124, 629, 1266, 651), 906, "below"],
    [768, 640, row(456, 459.1875, 598, 481.1875), 238, "above"],
  ] as const)("keeps all three 210px menu rows on %dx%d", (width, height, origin, expectedX, side) => {
    const p = inside(origin, row(0, 80, width, height), 210);
    expect(p).toMatchObject({ left: expectedX, width: 360, side });
    expect(p.maxHeight).toBeGreaterThanOrEqual(210);
  });
  it("shrinks within a narrow scrolling work area and caps a very long list without stretching the popup", () => {
    const p = inside(row(244, 129, 300, 161), row(12, 45, 312, 226), 450);
    expect(p.width).toBe(284);
    expect(p.maxHeight).toBeLessThan(320);
    expect(p.side).toBe("above");
  });
});

let host: HTMLDivElement;
let rendered: Root;
beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    return this.id === "origin" ? new DOMRect(18, 344, 109, 22) : new DOMRect(0, 0, 100, 100);
  });
  host = document.createElement("div"); document.body.append(host);
  rendered = createRoot(host);
  window.localStorage.setItem("untouched-records", "synthetic");
});
afterEach(async () => {
  await act(async () => rendered.unmount());
  host.remove();
  window.localStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function harness({ items, picked }: { items: readonly DrillVaultProgression[]; picked: (x: DrillVaultProgression) => void }) {
  return function Demo() {
    const [open, setOpen] = useState(false);
    const origin = useRef<HTMLButtonElement>(null);
    return <>
      <button type="button" ref={origin} id="origin" aria-controls={open ? "deck-menu" : undefined}
        aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>Deck の進行を使う</button>
      <VaultProgressionMenu originRef={origin} menuId="deck-menu" open={open} items={items} emptyText="利用できる進行なし"
        onPick={record => { picked(record); setOpen(false); }} onClose={() => setOpen(false)} />
      <button type="button" id="other">外のボタン</button>
    </>;
  };
}
const query = <E extends Element = HTMLElement>(selector: string) => host.querySelector<E>(selector)!;
const tally = (name: string) => host.querySelectorAll(name).length;
const press = (element: HTMLElement) => act(async () => { element.focus(); element.click(); });

describe("Shared Deck picker controls", () => {
  it("retains its menu/menuitem hooks and returns focus to origin on Escape and the explicit Close", async () => {
    const pick = vi.fn(), View = harness({ items: [item], picked: pick });
    await act(async () => rendered.render(<View />));
    const origin = query<HTMLButtonElement>("#origin");
    await press(origin);
    const menu = query("[data-testid='cd-vault-menu']");
    const close = query<HTMLButtonElement>("[data-testid='cd-vault-menu-close']");
    expect(menu.id).toBe(origin.getAttribute("aria-controls"));
    expect(menu.getAttribute("aria-label")).toBe("Deck の進行");
    expect(menu.getAttribute("role")).toBe("menu");
    expect(menu.querySelector("[role=menuitem]")?.textContent).toContain(item.title);
    expect(menu.contains(close)).toBe(false);
    expect(query("[role=heading]").textContent).toBe("Deck の進行");
    expect(close.getAttribute("aria-label")).toBe("Deck の進行を閉じる");
    const choice = query<HTMLButtonElement>("[data-testid='cd-vault-item']");
    await act(async () => { choice.focus(); choice.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); });
    expect(tally("#deck-menu")).toBe(0);
    expect(document.activeElement).toBe(origin);
    await press(origin);
    await press(query("[data-testid='cd-vault-menu-close']"));
    expect(tally("#deck-menu")).toBe(0);
    expect(document.activeElement).toBe(origin);
    expect(pick).not.toHaveBeenCalled();
    expect(window.localStorage.getItem("untouched-records")).toBe("synthetic");
  });

  it.each([false, true])("reopens a single stationary picker after Escape with reduced motion=%s", async (reduce) => {
    vi.stubGlobal("matchMedia", () => ({ matches: reduce }));
    const pick = vi.fn(), View = harness({ items: [item], picked: pick });
    await act(async () => rendered.render(<View />));
    const origin = query<HTMLButtonElement>("#origin");
    const selector = "[data-testid='cd-vault-menu-panel']";
    await press(origin);
    const previous = query<HTMLElement>(selector);
    expect(previous.dataset.presence).toBe("shown");
    expect(previous.classList.contains("lv-motion-pop")).toBe(false);
    await act(async () => {
      const choice = query<HTMLButtonElement>("[data-testid='cd-vault-item']");
      choice.focus();
      choice.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    });
    expect(previous.isConnected).toBe(false);
    expect(document.activeElement).toBe(origin);
    await press(origin);
    expect(tally(selector)).toBe(1);
    const reopened = query<HTMLElement>(selector);
    expect(reopened).not.toBe(previous);
    expect(reopened.dataset.presence).toBe("shown");
    expect(reopened.inert).toBeFalsy();
    const close = query<HTMLButtonElement>("[data-testid='cd-vault-menu-close']");
    expect(reopened.contains(close)).toBe(true);
    await press(close);
    expect(reopened.isConnected).toBe(false);
    expect(origin.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(origin);
    expect(pick).not.toHaveBeenCalled();
    expect(window.localStorage.getItem("untouched-records")).toBe("synthetic");
  });

  it("does not steal focus on outside press or origin toggle; selection still calls the unchanged handler", async () => {
    const pick = vi.fn(), View = harness({ items: [item], picked: pick });
    await act(async () => rendered.render(<View />));
    const origin = query<HTMLButtonElement>("#origin"), other = query<HTMLButtonElement>("#other");
    await press(origin);
    await act(async () => {
      other.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true })); other.focus();
    });
    expect(tally("#deck-menu")).toBe(0);
    expect(document.activeElement).toBe(other);
    await press(origin);
    await press(origin);
    expect(tally("#deck-menu")).toBe(0);
    await press(origin);
    await press(query("[data-testid='cd-vault-item']"));
    expect(tally("#deck-menu")).toBe(0);
    expect(document.activeElement).not.toBe(origin);
    expect(pick).toHaveBeenCalledExactlyOnceWith(item);
    expect(window.localStorage.getItem("untouched-records")).toBe("synthetic");
  });

  it("keeps the empty explanation and a real Close when there are no eligible Deck records", async () => {
    const pick = vi.fn(), View = harness({ items: [], picked: pick });
    await act(async () => rendered.render(<View />));
    const origin = query<HTMLButtonElement>("#origin");
    await press(origin);
    expect(query("#deck-menu").textContent).toContain("利用できる進行なし");
    expect(tally("[role=menuitem]")).toBe(0);
    await press(query("[data-testid='cd-vault-menu-close']"));
    expect(document.activeElement).toBe(origin);
    expect(tally("#deck-menu")).toBe(0);
    expect(pick).not.toHaveBeenCalled();
  });
});
