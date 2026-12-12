// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ResumeBand } from "./ResumeBand";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement;
let root: Root;
const resume = vi.fn();

function render(disabled = false) {
  act(() => root.render(<ResumeBand screen="cd" label="続きから" testId="resume" title="課題"
    tags={["C"]} when="きょう" note={<input />}>
    <button onClick={resume} disabled={disabled}><span>続ける</span></button>
  </ResumeBand>));
}

beforeEach(() => {
  resume.mockClear();
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
  render();
});
afterEach(() => {
  window.getSelection()?.removeAllRanges();
  act(() => root.unmount());
  container.remove();
});

const get = (selector: string) => container.querySelector<HTMLElement>(selector)!;

it.each([".lv-resume-band-title", ".lv-resume-band-tag", ".lv-resume-band-when", "button", "button span"])(
  "opens once from %s", selector => {
    get(selector).click();
    expect(resume).toHaveBeenCalledTimes(1);
  },
);

it("tracks the button without adding another tab stop", () => {
  expect(get("section").tabIndex).toBe(-1);
  expect(get("section").style.cursor).toBe("pointer");
  render(true);
  expect(get("section").style.cursor).toBe("default");
  get("section").click();
  expect(resume).not.toHaveBeenCalled();
});

it("leaves input and text selection alone", () => {
  get("input").click();
  window.getSelection()!.selectAllChildren(get(".lv-resume-band-title"));
  get("section").click();
  expect(resume).not.toHaveBeenCalled();
});
