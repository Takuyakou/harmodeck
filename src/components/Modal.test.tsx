// @vitest-environment jsdom

import { act, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConfirmDialog } from "./ConfirmDialog";
import { Modal } from "./Modal";
import { ShortcutSheet } from "./correction-workspace/CorrectionShortcutSheet";
import { LevelRestartDialog } from "../views/chord-dojo/LevelRestartDialog";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean })
  .IS_REACT_ACT_ENVIRONMENT = true;

let mountedRoot: Root | undefined;
let host: HTMLDivElement | undefined;

afterEach(async () => {
  if (mountedRoot) {
    await act(async () => mountedRoot?.unmount());
  }
  host?.remove();
  mountedRoot = undefined;
  host = undefined;
  document.body.innerHTML = "";
  document.body.style.overflow = "";
});

describe("Modal", () => {
  it("sets dialog semantics, initial focus, traps Tab, locks scrolling, and restores focus", async () => {
    const trigger = document.createElement("button");
    trigger.textContent = "Open";
    document.body.append(trigger);
    trigger.focus();
    const initialFocus = { current: null as HTMLButtonElement | null };

    await mount(
      <Modal
        ariaLabelledBy="test-modal-title"
        initialFocusRef={initialFocus}
        onClose={vi.fn()}
      >
        <h2 id="test-modal-title">Test modal</h2>
        <button ref={(element) => { initialFocus.current = element; }}>First</button>
        <button>Last</button>
      </Modal>,
    );

    const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
    const buttons = [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')];
    expect(dialog?.getAttribute("aria-modal")).toBe("true");
    expect(dialog?.getAttribute("aria-labelledby")).toBe("test-modal-title");
    expect(document.activeElement).toBe(buttons[0]);
    expect(document.body.style.overflow).toBe("hidden");

    buttons[1]?.focus();
    await keyDown(buttons[1], "Tab");
    expect(document.activeElement).toBe(buttons[0]);

    await keyDown(buttons[0], "Tab", { shiftKey: true });
    expect(document.activeElement).toBe(buttons[1]);

    await act(async () => mountedRoot?.unmount());
    mountedRoot = undefined;
    expect(document.body.style.overflow).toBe("");
    expect(document.activeElement).toBe(trigger);
  });

  it("hands off focus to the confirmed workflow only when releasing the dialog lock", async () => {
    const name = document.createElement("input");
    const trigger = document.createElement("button");
    document.body.append(name, trigger);
    trigger.focus();
    function ConfirmOnce() {
      const [open, setOpen] = useState(true);
      const handoff = useRef(false);
      return <ConfirmDialog open={open} title="Save review" description="Check your name"
        confirmLabel="Review" cancelLabel="Back"
        onConfirm={() => { handoff.current = true; setOpen(false); }}
        onCancel={() => setOpen(false)}
        restoreFocusTarget={() => {
          if (!handoff.current) return undefined;
          handoff.current = false;
          return name;
        }} />;
    }
    await mount(<ConfirmOnce />);
    const review = [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')]
      .find((button) => button.textContent === "Review")!;
    expect(document.activeElement).not.toBe(name);
    await act(async () => review.click());
    expect(document.body.style.overflow).toBe("");
    expect(document.activeElement).toBe(name);
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 220)); });
    expect(document.activeElement).toBe(name);
  });

  it("closes on Escape except while composing with IME", async () => {
    const onClose = vi.fn();
    await mount(
      <Modal ariaLabel="Keyboard dialog" onClose={onClose}>
        <input data-autofocus />
      </Modal>,
    );
    const input = document.querySelector<HTMLInputElement>('[role="dialog"] input');

    await keyDown(input, "Escape", { isComposing: true });
    expect(onClose).not.toHaveBeenCalled();
    await keyDown(input, "Escape");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("honors backdrop close control", async () => {
    const onClose = vi.fn();
    await mount(
      <Modal ariaLabel="Dirty form" onClose={onClose} closeOnBackdrop={false}>
        <input />
      </Modal>,
    );
    const backdrop = document.querySelector<HTMLElement>("[data-modal-backdrop]");
    await act(async () => backdrop?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })));
    expect(onClose).not.toHaveBeenCalled();

    await act(async () => mountedRoot?.render(
      <Modal ariaLabel="Clean form" onClose={onClose}>
        <input />
      </Modal>,
    ));
    const enabledBackdrop = document.querySelector<HTMLElement>("[data-modal-backdrop]");
    await act(async () => enabledBackdrop?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("makes only the top modal active and restores the lower modal when it closes", async () => {
    const trigger = document.createElement("button");
    trigger.textContent = "Open dialogs";
    document.body.append(trigger);
    trigger.focus();

    await mount(
      <>
        <Modal ariaLabel="Lower dialog" onClose={vi.fn()}>
          <button data-autofocus>Lower action</button>
        </Modal>
        <Modal ariaLabel="Upper dialog" onClose={vi.fn()}>
          <button data-autofocus>Upper action</button>
        </Modal>
      </>,
    );

    let backdrops = [...document.querySelectorAll<HTMLElement>("[data-modal-backdrop]")];
    let dialogs = [...document.querySelectorAll<HTMLElement>('[role="dialog"]')];
    expect(backdrops[0]?.inert).toBe(true);
    expect(backdrops[0]?.getAttribute("aria-hidden")).toBe("true");
    expect(dialogs[0]?.hasAttribute("aria-modal")).toBe(false);
    expect(backdrops[1]?.inert).toBe(false);
    expect(backdrops[1]?.hasAttribute("aria-hidden")).toBe(false);
    expect(dialogs[1]?.getAttribute("aria-modal")).toBe("true");
    expect(document.activeElement?.textContent).toBe("Upper action");

    await act(async () => mountedRoot?.render(
      <Modal ariaLabel="Lower dialog" onClose={vi.fn()}>
        <button data-autofocus>Lower action</button>
      </Modal>,
    ));

    backdrops = [...document.querySelectorAll<HTMLElement>("[data-modal-backdrop]")];
    dialogs = [...document.querySelectorAll<HTMLElement>('[role="dialog"]')];
    expect(backdrops).toHaveLength(1);
    expect(backdrops[0]?.inert).toBe(false);
    expect(backdrops[0]?.hasAttribute("aria-hidden")).toBe(false);
    expect(dialogs[0]?.getAttribute("aria-modal")).toBe("true");
    expect(document.activeElement?.textContent).toBe("Lower action");
    expect(document.body.style.overflow).toBe("hidden");

    await act(async () => mountedRoot?.unmount());
    mountedRoot = undefined;
    expect(document.body.style.overflow).toBe("");
    expect(document.activeElement).toBe(trigger);
  });
});

describe("ConfirmDialog", () => {
  it("focuses the safer cancel action and invokes the selected action", async () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    await mount(
      <ConfirmDialog
        open
        title="Delete data"
        description="This cannot be undone."
        confirmLabel="Delete"
        cancelLabel="Cancel"
        onConfirm={onConfirm}
        onCancel={onCancel}
        tone="danger"
      />,
    );

    const buttons = [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')];
    expect(document.activeElement).toBe(buttons[0]);
    await act(async () => buttons[1]?.click());
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("pairs back with the main action and keeps the alternative separate", async () => {
    const onConfirm = vi.fn();
    const onSecondary = vi.fn();
    await mount(
      <ConfirmDialog
        open
        title="変更を保存しますか？"
        description="保存して移るか、保存しないか選んでください。"
        confirmLabel="保存して移る"
        cancelLabel="戻る"
        secondaryLabel="保存しない"
        onSecondary={onSecondary}
        onConfirm={onConfirm}
        onCancel={vi.fn()}
      />,
    );

    const buttons = [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')];
    // P23-30 D3: the cancel button carries the Esc badge inside it.
    expect(buttons.map((button) => button.textContent)).toEqual(["保存しない", "戻るEsc", "保存して移る"]);
    expect(document.activeElement).toBe(buttons[1]);
    expect(buttons[1]?.parentElement).toBe(buttons[2]?.parentElement);
    expect(buttons[0]?.parentElement).not.toBe(buttons[1]?.parentElement);
    await act(async () => buttons[2]?.click());
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onSecondary).not.toHaveBeenCalled();
    await act(async () => buttons[0]?.click());
    expect(onSecondary).toHaveBeenCalledTimes(1);
  });

  it("C12n: keeps the window in its leaving motion for 120ms, then removes it", async () => {
    const dialog = (open: boolean) => (
      <ConfirmDialog
        open={open}
        title="Delete data"
        description="This cannot be undone."
        confirmLabel="Delete"
        cancelLabel="Cancel"
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />
    );
    await mount(dialog(true));
    expect(document.body.style.overflow).toBe("hidden");
    await act(async () => mountedRoot?.render(dialog(false)));
    expect(document.querySelector("[data-modal-backdrop]")?.getAttribute("data-presence")).toBe("exit");
    expect(document.querySelector('[role="dialog"]')?.getAttribute("data-presence")).toBe("exit");
    // The focus and the page scroll are already free while the window fades.
    expect(document.body.style.overflow).toBe("");
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(document.querySelector("[data-modal-backdrop]")).not.toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(document.querySelector("[data-modal-backdrop]")).toBeNull();
  });

  it("draws the second choice red only when secondaryTone is danger (P23-03 M2)", async () => {
    const dialog = (secondaryTone?: "default" | "danger") => (
      <ConfirmDialog
        open
        title="変更を保存しますか？"
        description="保存して閉じるか、保存しないか選んでください。"
        confirmLabel="保存して閉じる"
        cancelLabel="戻る"
        secondaryLabel="保存しない"
        onSecondary={vi.fn()}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
        {...(secondaryTone ? { secondaryTone } : {})}
      />
    );
    const second = () => document.querySelector<HTMLButtonElement>(".lv-confirm-alternative")!;
    await mount(dialog("danger"));
    expect(second().className).toContain("lv-button-danger");
    await act(async () => mountedRoot?.render(dialog()));
    expect(second().className).toContain("lv-button-neutral");
    expect(second().className).not.toContain("lv-button-danger");
  });

  it("review #39: one Escape closes only the top window, once, whether or not the focus is inside it", async () => {
    const lower = vi.fn();
    const upperCancel = vi.fn();
    const upperClose = vi.fn();
    const dialogs = (
      <>
        <ConfirmDialog open title="Lower" description="d" confirmLabel="OK" cancelLabel="Cancel" onConfirm={vi.fn()} onCancel={lower} />
        <ConfirmDialog open title="Upper" description="d" confirmLabel="OK" cancelLabel="Cancel" onConfirm={vi.fn()} onCancel={upperCancel} onClose={upperClose} />
      </>
    );
    await mount(dialogs);
    // Focus inside the top window.
    await keyDown(document.activeElement, "Escape");
    expect(upperClose).toHaveBeenCalledTimes(1);
    expect(upperCancel).not.toHaveBeenCalled();
    expect(lower).not.toHaveBeenCalled();
    // Focus outside every window (a drop opened it from the drop zone).
    (document.activeElement as HTMLElement | null)?.blur();
    await keyDown(document.body, "Escape");
    expect(upperClose).toHaveBeenCalledTimes(2);
    expect(upperCancel).not.toHaveBeenCalled();
    expect(lower).not.toHaveBeenCalled();
    await keyDown(document.body, "Escape", { isComposing: true });
    expect(upperClose).toHaveBeenCalledTimes(2);
  });

  it("V433: a window opened by the Escape press itself is not closed by that same press", async () => {
    // The quick chord editor: Escape opens 「編集したコードをどうしますか？」. The window's own window-level
    // Escape listener is registered before the press reaches the window and must leave it standing.
    function Panel() {
      const [open, setOpen] = useState(false);
      return <div data-testid="panel" onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        setOpen(true);
      }}>
        <button>edit</button>
        {open ? <Modal ariaLabel="ask" onClose={() => setOpen(false)}><p>ask</p></Modal> : null}
      </div>;
    }
    await mount(<Panel />);
    const panel = document.querySelector<HTMLElement>('[data-testid="panel"]')!;
    await act(async () => {
      panel.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    });
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
  });

  it("review #39: opened again within its 120ms leaving motion, the window locks the page scroll again", async () => {
    const dialog = (open: boolean) => (
      <ConfirmDialog open={open} title="T" description="d" confirmLabel="OK" cancelLabel="Cancel" onConfirm={vi.fn()} onCancel={vi.fn()} />
    );
    await mount(dialog(true));
    await act(async () => mountedRoot?.render(dialog(false)));
    expect(document.body.style.overflow).toBe("");
    await new Promise((resolve) => setTimeout(resolve, 40));
    await act(async () => mountedRoot?.render(dialog(true)));
    expect(document.querySelector("[data-modal-backdrop]")).not.toBeNull();
    expect(document.body.style.overflow).toBe("hidden");
    await act(async () => mountedRoot?.render(dialog(false)));
    expect(document.body.style.overflow).toBe("");
  });

  it("review #39: the correction shortcut sheet is a Modal — the focus goes in, Esc closes it once", async () => {
    const onClose = vi.fn();
    await mount(<ShortcutSheet onClose={onClose} />);
    const dialog = document.querySelector<HTMLElement>('[role="dialog"][aria-label="ショートカット一覧"]')!;
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(document.body.style.overflow).toBe("hidden");
    await keyDown(document.activeElement, "Escape");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("review #39: the level restart dialog shares the scroll lock — a window closing under it leaves the page locked", async () => {
    const restart = <LevelRestartDialog levelLabel="Lv1" sentence="s" practice={false} continueLabel="続ける" confirmLabel="Lv1を最初から" busy={false} onCancel={vi.fn()} onConfirm={vi.fn()} />;
    await mount(<><Modal ariaLabel="Under" onClose={vi.fn()}><button type="button">x</button></Modal>{restart}</>);
    expect(document.body.style.overflow).toBe("hidden");
    await act(async () => mountedRoot?.render(<>{null}{restart}</>));
    expect(document.body.style.overflow).toBe("hidden");
    expect(document.activeElement?.getAttribute("data-testid")).toBe("level-restart-cancel");
  });
});

async function mount(node: React.ReactNode) {
  host = document.createElement("div");
  document.body.append(host);
  mountedRoot = createRoot(host);
  await act(async () => mountedRoot?.render(node));
}

async function keyDown(
  target: Element | null | undefined,
  key: string,
  options: KeyboardEventInit = {},
) {
  await act(async () => target?.dispatchEvent(new KeyboardEvent("keydown", {
    bubbles: true,
    cancelable: true,
    key,
    ...options,
  })));
}
