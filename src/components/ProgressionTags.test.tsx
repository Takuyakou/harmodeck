// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProgressionTagPills, type ProgressionTagEntry } from "./ProgressionTags";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const tags: ProgressionTagEntry[] = [
  { id: "mine", label: "夜", mine: true },
  { id: "source.midi", label: "MIDI採集", mine: false },
  { id: "feature.diatonic", label: "ダイアトニック", mine: false },
  { id: "use.loop", label: "ループ", mine: false },
  { id: "mood.calm", label: "静か", mine: false },
];

const roots: Root[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await act(async () => root.unmount());
  document.body.replaceChildren();
});

async function mount(onRemove = vi.fn(), onAdd = vi.fn(() => true)) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  roots.push(root);
  await act(async () => root.render(<ProgressionTagPills tags={tags} onRemove={onRemove} onAdd={onAdd} />));
  return { container, onRemove, onAdd };
}

const pills = (container: HTMLElement) => [...container.querySelectorAll<HTMLElement>(".lv-progression-tag:not(.lv-tag-more):not([data-add])")];
const type = (input: HTMLInputElement, value: string) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
});

describe("P26 C3 R10 ProgressionTagPills", () => {
  it("shows three pills; ＋N opens all of them, each with a ✖", async () => {
    const { container } = await mount();
    expect(pills(container)).toHaveLength(3);
    expect(container.querySelector(".lv-tag-more")?.textContent).toBe("＋2");
    await act(async () => container.querySelector<HTMLElement>(".lv-tag-more")!.click());
    const dialog = document.querySelector("[role='dialog'][aria-label='すべてのタグ']")!;
    expect(dialog.querySelectorAll(".lv-progression-tag")).toHaveLength(5);
    expect(dialog.querySelectorAll(".lv-tag-x")).toHaveLength(5);
  });

  it("the ✖ and Delete remove the tag", async () => {
    const { container, onRemove } = await mount();
    const first = pills(container)[0]!;
    await act(async () => first.querySelector<HTMLButtonElement>(".lv-tag-x")!.click());
    expect(onRemove).toHaveBeenLastCalledWith(tags[0]);
    await act(async () => first.querySelector<HTMLButtonElement>(".lv-tag-x")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", bubbles: true, cancelable: true })));
    expect(onRemove).toHaveBeenCalledTimes(2);
  });

  it("＋ タグ adds with Enter; empty and duplicate names add nothing; Esc closes and drops the draft", async () => {
    const { container, onAdd } = await mount();
    await act(async () => container.querySelector<HTMLElement>("[data-testid='progression-tag-add']")!.click());
    const input = () => document.querySelector<HTMLInputElement>("input[aria-label='タグの名前']");
    expect(input()).not.toBeNull();
    expect(document.activeElement).toBe(input());
    await type(input()!, "新曲");
    await act(async () => input()!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })));
    expect(onAdd).toHaveBeenCalledWith("新曲");
    expect(input()).toBeNull();
    expect(inputDraft()).toBeUndefined();

    await act(async () => container.querySelector<HTMLElement>("[data-testid='progression-tag-add']")!.click());
    await type(input()!, "夜");
    onAdd.mockReturnValue(false);
    await act(async () => input()!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })));
    expect(input()).not.toBeNull();
    await act(async () => input()!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })));
    expect(input()).toBeNull();

    await act(async () => container.querySelector<HTMLElement>("[data-testid='progression-tag-add']")!.click());
    await type(input()!, "   ");
    await act(async () => input()!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })));
    expect(input()).not.toBeNull();
    await act(async () => document.dispatchEvent(new Event("pointerdown", { bubbles: true })));
    expect(input()).toBeNull();
  });
});

function inputDraft(): string | undefined {
  return document.querySelector<HTMLInputElement>("input[aria-label='タグの名前']")?.value;
}
