// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { TextProgressionCapturePanel } from "./TextProgressionCapturePanel";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function write(element: HTMLTextAreaElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(element, value);
    element.dispatchEvent(new InputEvent("input", { bubbles: true, data: value }));
  });
}

/** The reader steps with timers; wait for it to finish (the button appears once it has). */
async function settle(container: HTMLElement) {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (container.querySelector('[data-testid="text-batch-save"]') !== null) return;
    await act(async () => { await new Promise<void>((resolve) => setTimeout(resolve, 10)); });
  }
}

const CHART = [
  "# 夜の 2-5-1",
  "Key: C  BPM: 92",
  "| Dm9 | G13 | Cmaj9 | Cmaj9 |",
  "---",
  "# 切ないやつ",
  "Key: Am",
  "| Fmaj7 | E7 | Am9 | C7 |",
  "---",
  "# 壊れたやつ",
  "BPM: 999",
  "| C | G |",
].join("\n");

function mount() {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const onSaveBatch = vi.fn(() => ({
    ids: ["a", "b"],
    ideas: [{ id: "a", updatedAt: "2026-12-10T00:00:00.000Z" }, { id: "b", updatedAt: "2026-12-10T00:00:00.000Z" }],
    createdAt: "2026-12-10T00:00:00.000Z",
  }));
  const onUndoBatch = vi.fn(() => ({ removed: 2, kept: 0 }));
  const render = async () => act(async () => root.render(
    <TextProgressionCapturePanel showRomanNumerals={false} onPreview={vi.fn()} onStop={vi.fn()}
      onSaveExtended={vi.fn(() => true)} onSaveBatch={onSaveBatch} onUndoBatch={onUndoBatch}
      folders={[]} textBatchRoom={(bytesEach) => ({ over: false, maxIdeas: Math.floor(16 * 1024 * 1024 / bytesEach) })} />));
  return {
    container, onSaveBatch, onUndoBatch, render,
    async unmount() { await act(async () => root.unmount()); container.remove(); },
    input: () => container.querySelector<HTMLTextAreaElement>('[data-testid="text-progression-input"]')!,
    save: () => container.querySelector<HTMLButtonElement>('[data-testid="text-batch-save"]')!,
    rows: () => container.querySelectorAll('[data-batch-row]'),
  };
}

const keydown = async (init: KeyboardEventInit) => {
  await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, ...init })); });
};

describe("V433 U20 the batch list on the one text screen", () => {
  it("lists three blocks, keeps the broken one as an error, and saves only the readable ones", async () => {
    const harness = mount();
    await harness.render();
    try {
      await write(harness.input(), CHART);
      await settle(harness.container);
      expect(harness.rows()).toHaveLength(3);
      expect(harness.container.querySelector('[data-testid="text-batch-count"]')?.textContent)
        .toContain("3 件の進行として読みました（うち 1 件は直す所があります）");
      const error = harness.container.querySelector('[data-testid="text-batch-error"]');
      expect(error?.textContent).toBe("BPM は 30〜240 にしてください。");
      expect(harness.container.querySelector('[data-testid="text-batch-go-to"]')).not.toBeNull();
      // The names, the block's own key and BPM, and the bars are the ones written.
      const names = [...harness.container.querySelectorAll('[data-testid="text-batch-name"]')].map((node) => node.textContent);
      expect(names).toEqual(["夜の 2-5-1", "切ないやつ", "壊れたやつ"]);
      const keys = [...harness.container.querySelectorAll('[data-testid="text-batch-key"]')].map((node) => node.textContent);
      expect(keys[0]).toBe("Cメジャー");
      expect(keys[1]).toBe("Aマイナー");

      expect(harness.save().textContent).toBe("2 件を Deck に保存");
      await act(async () => harness.save().click());
      expect(harness.onSaveBatch).toHaveBeenCalledOnce();
      const [drafts] = harness.onSaveBatch.mock.calls[0]! as unknown as [readonly { title: string; bpm?: number; confirmedKey?: string }[]];
      expect(drafts.map((draft) => draft.title)).toEqual(["夜の 2-5-1", "切ないやつ"]);
      expect(drafts[0]?.bpm).toBe(92);
      expect(drafts[0]?.confirmedKey).toBe("C major");
      // Only the block that could not be read is left in the input.
      const left = harness.input().value;
      expect(left).toContain("# 壊れたやつ");
      expect(left).not.toContain("# 夜の 2-5-1");
      expect(left).not.toContain("---\n# 壊れたやつ");
    } finally {
      await harness.unmount();
    }
  });

  it("marks the real likes exclusions for fixed and custom thresholds without hiding rows or changing the save payload", async () => {
    const harness = mount();
    await harness.render();
    try {
      const names = ["循環進行", "境界の進行", "雨のボサ", "夜の散歩", "いいねなし", "壊れた進行"];
      const likes = [83, 30, 24, 1, undefined, 0];
      const markdown = ["# 検証用コード譜", ...names.flatMap((name, index) => [
        `## No.${101 + index} ${name}`,
        ...(likes[index] === undefined ? [] : [`- 閲覧数: 20 / いいね数: ${likes[index]}`]),
        "```", index === 5 ? "| Qqqz | G7 |" : "| Cmaj7 | G7 |", "```",
      ])].join("\n");
      const node = (id: string) => harness.container.querySelector(`[data-testid="${id}"]`);
      const excluded = () => Array.from(harness.rows()).filter((row) => row.hasAttribute("data-save-excluded"))
        .map((row) => [row.querySelector('[data-testid="text-batch-name"]')?.textContent,
          row.querySelector('[data-testid="text-batch-excluded"]')?.textContent]);
      const select = async (value: string) => act(async () => {
        const choice = node("text-batch-likes") as HTMLSelectElement;
        choice.value = value;
        choice.dispatchEvent(new Event("change", { bubbles: true }));
      });
      await write(harness.input(), markdown);
      await settle(harness.container);
      expect(harness.rows()).toHaveLength(6);
      expect(excluded()).toEqual([]);
      expect(node("text-batch-error")?.textContent).toContain("Qqqz");
      expect(node("text-batch-go-to")).not.toBeNull();
      await select("5");
      expect(node("text-batch-filter-count")?.textContent).toContain("6 件中 3 件");
      expect(excluded()).toEqual([[names[3], "保存対象外"], [names[4], "保存対象外"]]);
      await select("custom");
      await act(async () => {
        const cutoff = node("text-batch-likes-custom") as HTMLInputElement;
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(cutoff, "30");
        cutoff.dispatchEvent(new InputEvent("input", { bubbles: true, data: "30" }));
      });
      expect(node("text-batch-filter-count")?.textContent).toContain("6 件中 2 件");
      expect(excluded()).toEqual(names.slice(2, 5).map((name) => [name, "保存対象外"]));
      expect(harness.rows()).toHaveLength(6);
      expect(harness.input().value).toBe(markdown);
      expect(harness.save().textContent).toBe("2 件を Deck に保存");
      await act(async () => harness.save().click());
      expect(harness.onSaveBatch).toHaveBeenCalledOnce();
      const [drafts] = harness.onSaveBatch.mock.calls[0]! as unknown as [readonly { title: string }[]];
      expect(drafts.map(({ title }) => title)).toEqual(names.slice(0, 2));
      expect(names.slice(2).every((name) => harness.input().value.includes(name))).toBe(true);
    } finally {
      await harness.unmount();
    }
  });

  it("saves with Ctrl+Enter while no dialog is open", async () => {
    const harness = mount();
    await harness.render();
    try {
      await write(harness.input(), "# A\n| C | G |\n---\n# B\n| Am | F |");
      await settle(harness.container);
      await keydown({ key: "Enter", ctrlKey: true });
      expect(harness.onSaveBatch).toHaveBeenCalledOnce();
    } finally {
      await harness.unmount();
    }
  });

  it("does not read a chart above 1,000 blocks (it says the limit instead)", async () => {
    const harness = mount();
    await harness.render();
    try {
      const many = Array.from({ length: 1001 }, (_value, index) => `| C${index % 12} |`).join("\n---\n");
      await write(harness.input(), many);
      await act(async () => { await new Promise<void>((resolve) => setTimeout(resolve, 20)); });
      expect(harness.container.querySelector('[data-testid="text-batch-limit"]')?.textContent)
        .toBe("一度に入れられるのは 1000 件・1 MiB までです。");
      expect(harness.save().disabled).toBe(true);
    } finally {
      await harness.unmount();
    }
  });
});
