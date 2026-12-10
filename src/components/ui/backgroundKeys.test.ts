// @vitest-environment jsdom

import { afterEach, describe, expect, it } from "vitest";
import { isBackgroundKeyBlocked } from "./backgroundKeys";

describe("review #29: isBackgroundKeyBlocked", () => {
  afterEach(() => { document.body.innerHTML = ""; });

  it("lets a plain key through when nothing is open", () => {
    expect(isBackgroundKeyBlocked(new KeyboardEvent("keydown", { key: "Delete" }))).toBe(false);
  });

  it("blocks while the IME is composing", () => {
    expect(isBackgroundKeyBlocked(new KeyboardEvent("keydown", { key: "Backspace", isComposing: true }))).toBe(true);
    expect(isBackgroundKeyBlocked(new KeyboardEvent("keydown", { key: "Process", keyCode: 229 }))).toBe(true);
  });

  it.each(["role='dialog'", "role='alertdialog'", "aria-modal='true'"])("blocks while a dialog (%s) is open", (attribute) => {
    document.body.innerHTML = `<div ${attribute}></div>`;
    expect(isBackgroundKeyBlocked(new KeyboardEvent("keydown", { key: "Delete" }))).toBe(true);
  });
});
