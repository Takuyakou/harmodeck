// @vitest-environment jsdom

import { afterEach, describe, expect, it } from "vitest";
import { canCancelAfterModalHandoff, isBackgroundKeyBlocked } from "./backgroundKeys";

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

describe("Escape after an explicit modal focus handoff", () => {
  it("allows only focused form cancel during the sole released exit, never another modal or active IME", () => {
    const container = document.createElement("div");
    container.innerHTML = '<div role="dialog" data-presence="exit" data-exit-focus-handoff="true"></div><form><input></form><button type="button">Outside</button>';
    document.body.append(container);
    const form = container.querySelector("form")!, input = form.querySelector("input")!;
    const backdrop = container.querySelector<HTMLElement>('[role="dialog"]')!;
    const evaluate = (target: HTMLElement, options: KeyboardEventInit = {}, selected = form) => {
      const event = new KeyboardEvent("keydown", {key:"Escape",bubbles:true,cancelable:true,...options});
      let actual = false;
      target.addEventListener("keydown", e=>{actual=canCancelAfterModalHandoff(e,selected);},{once:true});
      target.dispatchEvent(event);
      return {actual, event};
    };
    try {
      input.focus();
      const allowed = evaluate(input);
      expect(allowed.actual).toBe(true);
      expect(isBackgroundKeyBlocked(allowed.event)).toBe(true);
      expect(evaluate(input,{isComposing:true}).actual).toBe(false);
      expect(evaluate(container.querySelector("button")!).actual).toBe(false);
      backdrop.dataset.presence="shown";
      expect(evaluate(input).actual).toBe(false);
      backdrop.dataset.presence="exit";
      const concurrent=document.createElement("div");concurrent.setAttribute("role","alertdialog");container.append(concurrent);
      expect(evaluate(input).actual).toBe(false);
    } finally { container.remove(); }
  });
});
