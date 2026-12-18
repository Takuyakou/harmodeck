// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { VaultProgression } from "../../domain/chordDojo/collect";
import { parseChordLabel } from "../../domain/chords";
import { SavedProgressionList } from "./SavedProgressionList";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function progression(key: string, title: string, labels: string[], startBar = 1): VaultProgression {
  return {
    key, blockId: `${key}-block`, ideaId: `${key}-idea`, name: title, songTitle: title,
    chords: labels.map((label) => ({ chord: parseChordLabel(label)!, notes: [60, 64, 67], beats: 4, keyContext: "C major" })) as VaultProgression["chords"],
    chordBars: labels.map((_, index) => startBar + index),
    range: { index: 1, startBar, endBar: startBar + labels.length - 1 },
    legacyConfirmed: false, pinned: false, capturedAt: "2026-12-01T00:00:00.000Z",
  };
}

async function render(props: Partial<Parameters<typeof SavedProgressionList>[0]> = {}) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const onPractice = vi.fn();
  const onTheme = vi.fn();
  await act(async () => root.render(
    <SavedProgressionList
      progressions={[progression("a", "Alpha", ["C", "Am", "F", "G", "C", "Am"]), progression("b", "Bravo", ["Dm7", "G7"], 3)]}
      stateLabel={(key) => (key === "b" ? "合格" : "まだ")} themeBusy={false} onPractice={onPractice} onTheme={onTheme} {...props} />,
  ));
  const button = (text: string) => [...container.querySelectorAll<HTMLButtonElement>("button")].find((item) => item.textContent?.trim() === text);
  const input = (label: string) => [...container.querySelectorAll("label")].find((item) => item.textContent?.startsWith(label))!.querySelector("input")!;
  return { container, root, onPractice, onTheme, button, input };
}

async function type(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  await act(async () => {
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

afterEach(() => { document.body.replaceChildren(); });

describe("SavedProgressionList (v5.1 list and detail)", () => {
  it("chooses a row for the one detail, which starts the whole progression and shows the theme once", async () => {
    const view = await render();
    expect(view.container.querySelectorAll(".dojo-saved-card")).toHaveLength(2);
    expect(view.container.querySelector("[data-testid='dojo-saved-detail'] h2")?.textContent).toBe("Alpha");
    await act(async () => view.container.querySelectorAll<HTMLButtonElement>(".dojo-saved-title button")[1]!.click());
    expect(view.container.querySelector("[data-testid='dojo-saved-detail'] h2")?.textContent).toBe("Bravo");
    expect(view.container.querySelectorAll(".dojo-saved-theme button")).toHaveLength(1);
    // Bravo is two bars: no 2小節 / 4小節 that would equal or pass the whole.
    expect(view.button("2小節")).toBeUndefined();
    expect(view.button("4小節")).toBeUndefined();
    await act(async () => view.button("全体を練習する")!.click());
    expect(view.onPractice).toHaveBeenCalledWith({ kind: "progression", key: "b", review: false, roots: [0], seconds: 120 });
  });

  it("keeps 2小節, the fields and the main button in step and refuses a bad range", async () => {
    const view = await render();
    await act(async () => view.button("2小節")!.click());
    expect(view.input("開始小節").value).toBe("1");
    expect(view.input("終了小節").value).toBe("2");
    expect(view.container.querySelectorAll(".lv-pm-bar[data-inside]")).toHaveLength(2);
    await act(async () => view.button("1〜2小節を練習する")!.click());
    expect(view.onPractice).toHaveBeenLastCalledWith(expect.objectContaining({ key: "a", range: { startBar: 1, endBar: 2 } }));

    await type(view.input("開始小節"), "5");
    await type(view.input("終了小節"), "3");
    expect(view.container.querySelector("[data-testid='dojo-saved-detail'] [role='status']")?.textContent).toBe("開始小節は終了小節以下にしてください。");
    expect(view.container.querySelector<HTMLButtonElement>("[data-testid='section-practice:a']")!.disabled).toBe(true);
    await type(view.input("終了小節"), "2.5");
    expect(view.container.querySelector("[data-testid='dojo-saved-detail'] [role='status']")?.textContent).toBe("開始・終了小節を整数で入力してください。");
    await type(view.input("終了小節"), "9");
    expect(view.container.querySelector("[data-testid='dojo-saved-detail'] [role='status']")?.textContent).toBe("1〜6小節の範囲で指定してください。");
    await act(async () => view.button("全体")!.click());
    expect(view.button("全体を練習する")).toBeDefined();
  });

  it("starts a range of a progression saved from bar 3 at its own bar numbers, and a lesson blocks only ranges and the theme", async () => {
    const view = await render({ themeBusy: true, selectedKey: "b" });
    expect(view.input("開始小節").value).toBe("3");
    expect(view.input("終了小節").value).toBe("4");
    expect(view.button("全体を練習する")!.disabled).toBe(false);
    expect(view.container.querySelector<HTMLButtonElement>(".dojo-saved-theme button")!.disabled).toBe(true);
    await type(view.input("終了小節"), "3");
    expect(view.container.querySelector<HTMLButtonElement>("[data-testid='section-practice:b']")!.disabled).toBe(true);
  });

  it("filters by the product's own state words", async () => {
    const view = await render();
    const tabs = view.container.querySelector("[data-testid='dojo-saved-tabs']")!;
    expect([...tabs.querySelectorAll("button")].map((tab) => tab.textContent)).toEqual(["すべて2", "まだ1", "合格1"]);
    await act(async () => [...tabs.querySelectorAll<HTMLButtonElement>("button")][2]!.click());
    expect([...view.container.querySelectorAll(".dojo-saved-title")].map((title) => title.textContent)).toEqual(["Bravo"]);
  });
});
