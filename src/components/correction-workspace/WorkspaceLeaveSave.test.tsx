// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { buildCorrectionModel } from "../../domain/correction/correctionModel";
import { reviewThresholds } from "../../domain/correction/reviewThresholds";
import { appCopy } from "../../i18n";
import { analyzeScenario, p10Scenario } from "../../testing/p10SyntheticCapture";
import { WorkspaceSaveForm, type WorkspaceLeaveSave } from "./WorkspaceSaveForm";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const input = analyzeScenario(p10Scenario("plain-8"));
const model = buildCorrectionModel(input, reviewThresholds);

describe("real Capture save form during navigation review", () => {
  it("shows a durable error without clearing the validated draft or firing normal/duplicate save, then retries", async () => {
    const div = document.createElement("div");
    document.body.append(div);
    const root = createRoot(div);
    let reject!: (result: { ok: false; message: string }) => void;
    const deferred = new Promise<{ ok: false; message: string }>((resolve) => { reject = resolve; });
    const commit = vi.fn<WorkspaceLeaveSave["commit"]>().mockReturnValueOnce(deferred).mockResolvedValueOnce({ ok: true });
    const cancel = vi.fn(), acknowledge = vi.fn(), onCreate = vi.fn(), onSaved = vi.fn();
    try {
      await act(async () => {
        root.render(<WorkspaceSaveForm model={model} timeline={input.result.fullTimeline} range={{ startBar: 1, endBar: 8 }}
          whole saved={false} actions={{ ideas: [], copy: appCopy.ja, defaultNextAction: "", titleFor: () => "合成の範囲",
            onCreate, onAppend: () => false, onCopyMemo: () => false }}
          onGoToCard={() => undefined} onSaved={onSaved} leaveSave={{ commit, cancel, acknowledge }} />);
      });
      const title = div.querySelector<HTMLInputElement>('input[name="workspace-save-name"]')!;
      const save = div.querySelector<HTMLButtonElement>('[data-testid="correction-save-direct"]')!;
      const exactTitle = "合成: 手入力した名前";
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(title, exactTitle);
        title.dispatchEvent(new InputEvent("input", { bubbles: true }));
      });
      expect(save.textContent).toContain("曲全体を保存して移る");
      await act(async () => { save.click(); save.click(); });
      expect(save.disabled).toBe(true);
      expect(document.querySelector('[role="dialog"]')?.textContent).toContain("保存を確認しています");
      await act(async () => {
        title.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, bubbles: true, cancelable: true }));
        title.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
      });
      expect(commit).toHaveBeenCalledTimes(1);
      expect(onSaved).not.toHaveBeenCalled();
      expect(acknowledge).not.toHaveBeenCalled();
      expect(cancel).not.toHaveBeenCalled();
      await act(async () => reject({ ok: false, message: "合成書込エラー" }));
      expect(div.querySelector('[data-testid="capture-leave-save-error"]')?.textContent).toBe("合成書込エラー");
      const prompt = div.querySelector('[data-testid="capture-leave-save-prompt"]')!;
      expect(prompt.textContent).not.toContain("曲全体の保存を確認できたら移ります。");
      expect(prompt.querySelector('[role="alert"]')?.getAttribute("tabindex")).toBe("0");
      expect(prompt.querySelector("button")?.textContent).toBe("移動を取り消す");
      expect(prompt.querySelector("button")?.disabled).toBe(false);
      expect(title.value).toBe(exactTitle);
      expect(save.disabled).toBe(false);
      expect(save.textContent).not.toContain("保存しました");
      await act(async () => { save.click(); });
      expect(commit).toHaveBeenCalledTimes(2);
      expect(commit.mock.calls[0]).toEqual(commit.mock.calls[1]);
      expect(commit.mock.calls[1]?.[1]).toBe(exactTitle);
      expect(onCreate).not.toHaveBeenCalled();
      expect(onSaved).toHaveBeenCalledTimes(1);
      expect(acknowledge).toHaveBeenCalledExactlyOnceWith(true);
    } finally {
      await act(async () => root.unmount());
      div.remove();
    }
  });
});
