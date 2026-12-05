// @vitest-environment jsdom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConfirmDialog, type ConfirmDialogProps } from "./ConfirmDialog";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
let host: HTMLDivElement | undefined;

afterEach(async () => {
  if (root) await act(async () => root?.unmount());
  root = undefined;
  host?.remove();
  host = undefined;
  document.body.replaceChildren();
});

const base: ConfirmDialogProps = {
  open: true,
  title: "「Sweet Detour」を削除しますか？",
  description: "この進行は Vault から消えます。",
  confirmLabel: "削除する",
  cancelLabel: "取り消す",
  onConfirm: vi.fn(),
  onCancel: vi.fn(),
};

async function render(props: ConfirmDialogProps) {
  host ??= document.createElement("div");
  if (!host.isConnected) document.body.append(host);
  root ??= createRoot(host);
  await act(async () => root!.render(<ConfirmDialog {...props} />));
  return host;
}

const text = () => document.body.textContent ?? "";

describe("V411-02 §1-4: the confirm window keeps its face while it leaves", () => {
  it("never shows the emptied title during the leaving motion, and its buttons stop working", async () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    await render({ ...base, onConfirm, onCancel });
    expect(text()).toContain("「Sweet Detour」を削除しますか？");

    // The caller clears its own state as it closes: the title becomes 「」 and the buttons lose their words.
    await render({
      ...base,
      open: false,
      title: "「」を削除しますか？",
      description: "",
      confirmLabel: "",
      cancelLabel: "",
      onConfirm,
      onCancel,
    });

    // Still drawn (the 120ms leaving motion), and still the words from while it was open.
    expect(document.querySelector("[role='dialog']")).not.toBeNull();
    expect(text()).toContain("「Sweet Detour」を削除しますか？");
    expect(text()).not.toContain("「」を削除しますか？");

    const buttons = [...document.querySelectorAll<HTMLButtonElement>("[role='dialog'] button")];
    expect(buttons.length).toBeGreaterThan(0);
    for (const button of buttons) {
      expect(button.disabled).toBe(true);
      await act(async () => button.click());
    }
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
  });
});
