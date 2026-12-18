// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { BassKeyboardHelp } from "./BassKeyboardHelp";
import type { BassPracticeMode } from "./BassPracticeModeView";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

const dialog = () => host.querySelector('[role="dialog"][aria-label="キー操作"]');
const opener = () => host.querySelector<HTMLButtonElement>('[aria-label="キー操作"][aria-controls]')!;
const closeButton = () => dialog()!.querySelector<HTMLButtonElement>('[aria-label="キー操作を閉じる"]')!;
const rows = () => [...dialog()!.querySelectorAll("[data-stage-keys] > div")].map((row) =>
  [row.querySelector("dt kbd")?.textContent, row.querySelector("dd")?.textContent],
);
const dismissed = () => {
  expect(dialog()).toBeNull();
  expect(opener().getAttribute("aria-expanded")).toBe("false");
};
const open = async (mode: BassPracticeMode) => {
  await act(async () => root.render(<><BassKeyboardHelp mode={mode} /><button id="outside">別の操作</button></>));
  opener().focus();
  await act(async () => opener().click());
};

describe("Bass keyboard shortcut help", () => {
  test.each([
    ["degree", ["Space", "R", "Esc", "N", "H", "1–4", "T"], "次のフレーズ"],
    ["rhythm", ["Space", "R", "Esc", "N", "H", "1–4"], "次のリズム"],
    ["root-motion", ["Space", "R", "Esc", "N", "H", "1–4"], "次の動き"],
    ["bassline", ["Space", "R", "Esc", "N", "H"], "記録して次へ"],
    ["midi", ["Space", "L", "← →", "R", "Esc", "N"], "次の区間"],
  ] as const)("%s exposes precisely its real shortcut rows", async (mode, keys, next) => {
    await open(mode);
    expect(dialog()?.querySelector("h2")?.textContent).toBe("キー操作");
    expect(dialog()?.id).toBe(opener().getAttribute("aria-controls"));
    expect(opener().getAttribute("aria-expanded")).toBe("true");
    expect(rows().map(([key]) => key)).toEqual(keys);
    expect(rows().find(([key]) => key === "N")).toEqual(["N", next]);
    expect(rows().every(([, action]) => Boolean(action))).toBe(true);
    expect(closeButton().querySelector("svg")).not.toBeNull();
  });

  test("Degree has all seven key/action pairs without presentation-only separators", async () => {
    await open("degree");
    expect(rows()).toEqual([
      ["Space", "聴く・止める"], ["R", "録って弾く・録り直す"], ["Esc", "止める"], ["N", "次のフレーズ"],
      ["H", "ヒント"], ["1–4", "評価を変える"], ["T", "別のキーで"],
    ]);
  });

  test("Escape from the close button and explicit Close each restore the trigger", async () => {
    await open("degree");
    closeButton().focus();
    const esc = new KeyboardEvent("keydown", { key: "Escape", bubbles: true });
    const bubble = () => { throw new Error("Help Escape must not reach the practice handler"); };
    window.addEventListener("keydown", bubble);
    try { await act(async () => { closeButton().dispatchEvent(esc); }); }
    finally { window.removeEventListener("keydown", bubble); }
    dismissed();
    expect(document.activeElement).toBe(opener());
    await act(async () => opener().click());
    closeButton().focus();
    await act(async () => closeButton().click());
    dismissed();
    expect(document.activeElement).toBe(opener());
  });

  test("outside dismissal does not compete with the outside target for focus", async () => {
    await open("degree");
    const other = host.querySelector<HTMLButtonElement>("#outside")!;
    other.focus();
    await act(async () => { other.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true })); });
    dismissed();
    expect(document.activeElement).toBe(other);
  });
});
