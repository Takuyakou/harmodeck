// @vitest-environment jsdom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import type { VoicingLoopShapeOptions } from "../../domain/voicingShapes/loopShape";
import { ShapeMenu } from "./ShapeMenu";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = undefined;
  document.body.replaceChildren();
});

const BASE_OPTIONS: VoicingLoopShapeOptions = { shape: "basic", tension: false, spread: false, rootlessOrder: "auto" };

async function render(enabled = true) {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(
    <ShapeMenu value={BASE_OPTIONS} enabled={enabled} onChange={() => undefined} smooth={false} onSmooth={() => undefined} />,
  ));
  return { host, trigger: host.querySelector<HTMLButtonElement>("[data-testid='voicing-loop-shape-button']")! };
}

async function openMenu() {
  const view = await render();
  await act(async () => view.trigger.click());
  return { ...view, menu: view.host.querySelector<HTMLElement>("[data-testid='voicing-loop-shape-menu']")! };
}

const styleOf = (element: HTMLElement) => element.getAttribute("style") ?? "";
const itemOf = (menu: HTMLElement, id: string) => menu.querySelector<HTMLElement>(`[data-shape='${id}']`)!;
const trackOf = (menu: HTMLElement, id: string) => {
  const spans = [...itemOf(menu, id).querySelectorAll<HTMLElement>("span[aria-hidden='true']")];
  return spans[spans.length - 1]!;
};
const dotsOf = (menu: HTMLElement, id: string) => [...trackOf(menu, id).querySelectorAll<HTMLElement>("span")];

describe("V411-01 §4-2: the shape menu's preview dots", () => {
  it("基本 draws a dashed track with muted skin dots (no shape is decided)", async () => {
    const { menu } = await openMenu();
    expect(styleOf(trackOf(menu, "basic"))).toMatch(/dashed/);
    const dots = dotsOf(menu, "basic");
    expect(dots.length).toBeGreaterThan(0);
    for (const dot of dots) expect(styleOf(dot)).toContain("var(--lv-text-muted)");
  });

  it("トップライン keeps the chord dots in soft teal and marks only the highest note in 8px gold", async () => {
    const { menu } = await openMenu();
    const dots = dotsOf(menu, "topline");
    expect(dots.length).toBeGreaterThan(1);
    const gold = dots.filter((dot) => /f2c66d|242, 198, 109/.test(styleOf(dot)));
    expect(gold).toHaveLength(1);
    expect(styleOf(gold[0]!)).toMatch(/width: 8px/);
    expect(styleOf(gold[0]!)).toMatch(/box-shadow/);
    for (const dot of dots.filter((entry) => entry !== gold[0])) expect(styleOf(dot)).toMatch(/66, 216, 198|42d8c6/);
  });

  it("the four forms keep the crisp 6px accent dots", async () => {
    const { menu } = await openMenu();
    for (const id of ["shell", "rootless", "triad", "quartal"]) {
      for (const dot of dotsOf(menu, id)) {
        expect(styleOf(dot), id).toContain("var(--lv-accent)");
        expect(styleOf(dot), id).toMatch(/width: 6px/);
      }
    }
  });
});

describe("V411-01 §4-1: the shape menu's words", () => {
  it("no Windows title is left in the menu; the trigger carries the shared chip", async () => {
    const { host, menu, trigger } = await openMenu();
    expect(trigger.hasAttribute("title")).toBe(false);
    expect(trigger.querySelector(".lv-tip")?.getAttribute("data-tip")).toBe("自動生成で作る形");
    // V411-01 §4-1: 「テンションを足す」「広げる」 show their sentence under the row, so no title is needed.
    expect(menu.querySelectorAll("[title]")).toHaveLength(0);
    expect(host.querySelector("[data-testid='voicing-loop-shape']")?.textContent).toContain("テンションを足す");
  });

  it("a disabled trigger hands the chip to its wrapper, which can still be hovered", async () => {
    const { host, trigger } = await render(false);
    expect(trigger.disabled).toBe(true);
    expect(trigger.hasAttribute("title")).toBe(false);
    const wrapper = host.querySelector("[data-testid='voicing-loop-shape']")!;
    expect(wrapper.classList.contains("lv-tip-host")).toBe(true);
    expect(wrapper.querySelector(".lv-tip")?.getAttribute("data-tip")).toBe("自動生成を選択すると設定できます");
  });
});
