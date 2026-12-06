// @vitest-environment jsdom

import { readFileSync } from "node:fs";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Button, Chip, IconButton, Kbd, PlayingMark, Popover, ProgressBar, SegmentedControl, Select, Switch, Tooltip } from "./index";
import { placeTopLayerPopover } from "./controls";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function key(target: Element, keyName: string) {
  act(() => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key: keyName, bubbles: true }));
  });
}

describe("P8.9 buttons", () => {
  it("keeps the legacy secondary level as the default and adds neutral / state", () => {
    expect(renderToStaticMarkup(<Button>Go</Button>)).toContain("lv-button-secondary");
    expect(renderToStaticMarkup(<Button variant="neutral">Go</Button>)).toContain("lv-button-neutral");
    const state = renderToStaticMarkup(<Button variant="state" aria-pressed>Loop</Button>);
    expect(state).toContain("lv-button-state");
    expect(state).toContain('aria-pressed="true"');
  });

  it("never explains why a button is disabled with a native tooltip", () => {
    const markup = renderToStaticMarkup(<Button disabled>再生</Button>);
    expect(markup).not.toContain("role=\"tooltip\"");
    expect(markup).not.toContain("aria-describedby");
  });

  it("gives icon buttons the shared hover chip and no native title", () => {
    const markup = renderToStaticMarkup(<IconButton label="閉じる">x</IconButton>);
    expect(markup).toContain('aria-label="閉じる"');
    expect(markup).not.toContain("title=");
    expect(markup).toContain("lv-tip-host");
    expect(markup).toContain('data-tip="閉じる"');
    // An icon button that draws its own chip turns this one off.
    expect(renderToStaticMarkup(<IconButton label="閉じる" title="">x</IconButton>)).not.toContain("data-tip");
  });
});

describe("P8.9 controls", () => {
  it("moves and selects a segment with the arrow keys and skips disabled options", () => {
    function Harness() {
      const [value, setValue] = useState<"step" | "flow" | "free">("step");
      return (
        <SegmentedControl
          label="進み方"
          value={value}
          onChange={setValue}
          options={[{ value: "step", label: "1つずつ" }, { value: "flow", label: "テンポ", disabled: true }, { value: "free", label: "自由" }]}
        />
      );
    }
    act(() => root.render(<Harness />));
    const radios = [...container.querySelectorAll<HTMLButtonElement>('[role="radio"]')];
    expect(container.querySelector('[role="radiogroup"]')?.getAttribute("aria-label")).toBe("進み方");
    expect(radios.map((radio) => radio.tabIndex)).toEqual([0, -1, -1]);
    key(radios[0], "ArrowRight");
    expect(radios[2].getAttribute("aria-checked")).toBe("true");
    expect(document.activeElement).toBe(radios[2]);
    key(radios[2], "ArrowRight");
    expect(radios[0].getAttribute("aria-checked")).toBe("true");
  });

  it("V411-02 §R5: each option carries its own test id and accessible name, and the group says its value", () => {
    const markup = renderToStaticMarkup(
      <SegmentedControl
        label="表示"
        value="16"
        onChange={() => undefined}
        options={[
          { value: "all", label: "全体", ariaLabel: "全体", testId: "correction-zoom-all" },
          { value: "16", label: "16", ariaLabel: "16小節", testId: "correction-zoom-16" },
        ]}
      />,
    );
    expect(markup).toContain('data-value="16"');
    expect(markup).toContain('data-testid="correction-zoom-all"');
    expect(markup).toContain('data-testid="correction-zoom-16"');
    expect(markup).toContain('aria-label="全体"');
    expect(markup).toContain('aria-label="16小節"');
    // Still the radio contract: aria-checked, not aria-pressed.
    expect(markup).toContain('aria-checked="true"');
    expect(markup).not.toContain("aria-pressed");
  });

  it("V411-01 §2-2: a styled tooltip replaces the segments' native title with the shared chip", () => {
    const native = renderToStaticMarkup(
      <SegmentedControl label="試聴音色" value="piano" onChange={() => undefined} options={[{ value: "piano", label: "ピアノ", title: "試聴音色: ピアノ" }]} />,
    );
    expect(native).not.toContain("title=");
    expect(native).not.toContain("lv-tip");
    const styled = renderToStaticMarkup(
      <SegmentedControl
        label="試聴音色"
        value="piano"
        onChange={() => undefined}
        tooltip="styled"
        tipPlacement="bottom"
        options={[
          { value: "piano", label: "ピアノ", title: "試聴音色: ピアノ" },
          { value: "electric-piano", label: "エレピ", title: "試聴音色: エレピ" },
        ]}
      />,
    );
    expect(styled).not.toContain("title=");
    expect(styled).toContain('class="lv-segment lv-tip-host"');
    expect(styled).toContain('data-tip="試聴音色: ピアノ"');
    // The last option opens its chip to the left so the header's right edge cannot clip it.
    expect(styled).toContain("lv-tip lv-tip-bottom lv-tip-end");
  });

  it("describes the tooltip target and exposes chip, progress and select semantics", () => {
    const tip = renderToStaticMarkup(<Tooltip content="ループ再生"><button type="button">L</button></Tooltip>);
    const id = /aria-describedby="([^"]+)"/.exec(tip)?.[1];
    expect(tip).toContain(`id="${id}" role="tooltip"`);
    expect(renderToStaticMarkup(<Chip selected>夜</Chip>)).toContain('aria-pressed="true"');
    const progress = renderToStaticMarkup(<ProgressBar label="今日の練習" value={2} max={3} tone="record" />);
    expect(progress).toContain('role="progressbar"');
    expect(progress).toContain('aria-valuenow="2"');
    expect(progress).toContain('data-tone="record"');
    const select = renderToStaticMarkup(<Select aria-label="判定" defaultValue="b"><option value="a">A</option><option value="b">B</option></Select>);
    expect(select).toContain("<select");
    expect(select).toContain('aria-label="判定"');
  });

  it("opens a popover from its trigger and closes it with Escape, returning focus", () => {
    act(() => root.render(
      <Popover label="音量" trigger={(props) => <button type="button" {...props}>音量</button>}>
        <input aria-label="音量の値" />
      </Popover>,
    ));
    const trigger = container.querySelector("button")!;
    act(() => trigger.click());
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    const panel = container.querySelector('[role="dialog"]')!;
    expect(panel.getAttribute("aria-label")).toBe("音量");
    key(container.querySelector("input")!, "Escape");
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});

describe("V430-FIX1c shared switches", () => {
  it("no value leaves every option unchecked and no pill, and Tab lands on the first usable option", () => {
    act(() => root.render(
      <SegmentedControl
        label="弦"
        onChange={() => undefined}
        options={[{ value: "4", label: "4弦" }, { value: "5", label: "5弦" }, { value: "6", label: "6弦" }]}
      />,
    ));
    let radios = [...container.querySelectorAll<HTMLButtonElement>('[role="radio"]')];
    expect(radios.map((radio) => radio.getAttribute("aria-checked"))).toEqual(["false", "false", "false"]);
    // jsdom has no sequential focus navigation: the single tab stop is what Tab reaches first.
    expect(radios.map((radio) => radio.tabIndex)).toEqual([0, -1, -1]);
    expect(container.querySelector("[data-segment-pill]")).toBeNull();
    expect(container.querySelector('[role="radiogroup"]')?.getAttribute("data-has-pill")).toBeNull();

    // A disabled option before it is skipped: the first usable button carries the tab stop.
    act(() => root.render(
      <SegmentedControl
        label="弦"
        onChange={() => undefined}
        options={[{ value: "4", label: "4弦", disabled: true }, { value: "5", label: "5弦" }, { value: "6", label: "6弦" }]}
      />,
    ));
    radios = [...container.querySelectorAll<HTMLButtonElement>('[role="radio"]')];
    expect(radios.map((radio) => radio.getAttribute("aria-checked"))).toEqual(["false", "false", "false"]);
    expect(radios.map((radio) => radio.tabIndex)).toEqual([-1, 0, -1]);
    expect(container.querySelector("[data-segment-pill]")).toBeNull();
  });

  it("puts each option's data-* attributes and its description on the button", () => {
    act(() => root.render(
      <SegmentedControl
        label="評価"
        value="2"
        onChange={() => undefined}
        options={[
          { value: "1", label: "1", data: { "data-review-rating": "1" } },
          { value: "2", label: "2", data: { "data-review-rating": "2" }, description: "ふつう" },
        ]}
      />,
    ));
    const radios = [...container.querySelectorAll<HTMLButtonElement>('[role="radio"]')];
    expect(radios.map((radio) => radio.getAttribute("data-review-rating"))).toEqual(["1", "2"]);
    expect(radios.map((radio) => radio.getAttribute("aria-description"))).toEqual([null, "ふつう"]);
    // The radio contract and the component's own data-* stay as they were.
    expect(radios.map((radio) => radio.getAttribute("data-value"))).toEqual(["1", "2"]);
    expect(radios.map((radio) => radio.getAttribute("aria-checked"))).toEqual(["false", "true"]);
  });

  it("fill marks the group for the equal-width layout and leaves the options alone", () => {
    const options = [
      { value: "0-7", label: "0〜7" },
      { value: "0-12", label: "0〜12" },
      { value: "5-17", label: "5〜17" },
    ] as const;
    act(() => root.render(<SegmentedControl label="フレット" value="0-7" fill onChange={() => undefined} options={options} />));
    const group = container.querySelector<HTMLElement>('[role="radiogroup"]')!;
    expect(group.getAttribute("data-fill")).toBe("true");
    const buttons = [...group.children].filter((child): child is HTMLButtonElement => child.tagName === "BUTTON");
    expect(buttons).toHaveLength(3);
    expect(buttons.map((button) => button.className)).toEqual(["lv-segment", "lv-segment", "lv-segment"]);
    // jsdom lays nothing out, so the equal widths themselves are checked in the browser; here we
    // pin the hook the shared CSS reads and that the buttons stay one flat row of radios.
    expect(buttons.map((button) => button.getAttribute("role"))).toEqual(["radio", "radio", "radio"]);
    expect(buttons.map((button) => button.getAttribute("data-value"))).toEqual(["0-7", "0-12", "5-17"]);

    act(() => root.render(<SegmentedControl label="フレット" value="0-7" onChange={() => undefined} options={options} />));
    expect(group.getAttribute("data-fill")).toBeNull();
  });
});

describe("V430-REL2d compact shared switch", () => {
  // Vitest runs from the repository root; the shared stylesheet is read as text (jsdom has no layout).
  const css = readFileSync("src/styles/components.css", "utf8");

  it("marks the box for the 32px layout only when asked", () => {
    const options = [
      { value: "chord", label: "コード一致" },
      { value: "exact", label: "押さえ方どおり" },
    ] as const;
    const compact = renderToStaticMarkup(
      <SegmentedControl label="判定" size="compact" value="chord" onChange={() => undefined} options={options} />,
    );
    expect(compact).toContain('data-size="compact"');
    expect(compact).toContain('role="radiogroup"');
    const normal = renderToStaticMarkup(
      <SegmentedControl label="判定" value="chord" onChange={() => undefined} options={options} />,
    );
    expect(normal).not.toContain("data-size");
  });

  it("pins the compact box at 32px and its buttons at 26px, and leaves the default alone", () => {
    // jsdom lays nothing out, so the sizes are pinned in the shared rule the browser reads: the box is
    // 32px border-box with 2px of padding, the ground sits 2px in, and the buttons are 26px with 12px words.
    expect(css).toMatch(/\.lv-segmented\[data-size="compact"\]\s*\{[^}]*height:\s*32px;[^}]*box-sizing:\s*border-box;[^}]*padding:\s*2px;/);
    expect(css).toMatch(/\.lv-segmented\[data-size="compact"\] \.lv-segment-pill\s*\{[^}]*top:\s*2px;[^}]*bottom:\s*2px;/);
    expect(css).toMatch(/\.lv-segmented\[data-size="compact"\] \.lv-segment\s*\{[^}]*min-height:\s*26px;[^}]*font-size:\s*12px;/);
    // The default box keeps its 28px buttons and 3px padding.
    expect(css).toMatch(/\.lv-segment\s*\{[^}]*min-height:\s*28px;/);
    expect(css).toMatch(/\.lv-segment-pill\s*\{[^}]*top:\s*3px;[^}]*bottom:\s*3px;/);
  });
});
describe("P26 C7k top-layer popover", () => {
  it("places the panel below the trigger, left-aligned, 6px apart; above it when it does not fit; 8px inside the window", () => {
    const view = { width: 1000, height: 600 };
    expect(placeTopLayerPopover({ top: 100, bottom: 124, left: 300 }, { width: 200, height: 80 }, view)).toEqual({ top: 130, left: 300 });
    expect(placeTopLayerPopover({ top: 540, bottom: 564, left: 300 }, { width: 200, height: 80 }, view)).toEqual({ top: 454, left: 300 });
    expect(placeTopLayerPopover({ top: 100, bottom: 124, left: 900 }, { width: 200, height: 80 }, view)).toEqual({ top: 130, left: 792 });
    expect(placeTopLayerPopover({ top: 100, bottom: 124, left: 2 }, { width: 200, height: 80 }, view)).toEqual({ top: 130, left: 8 });
  });

  it("renders in document.body, stays open on a press inside, closes on an outside press, a scroll and a resize", () => {
    act(() => root.render(
      <Popover topLayer label="タグ" trigger={(props) => <button type="button" {...props}>タグ</button>}>
        <input aria-label="名前" />
      </Popover>,
    ));
    const trigger = container.querySelector("button")!;
    const panel = () => document.body.querySelector<HTMLElement>('[role="dialog"][aria-label="タグ"]');
    const press = (target: EventTarget) => act(() => { target.dispatchEvent(new Event("pointerdown", { bubbles: true })); });
    act(() => trigger.click());
    expect(panel()?.parentElement).toBe(document.body);
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(panel()?.style.position).toBe("fixed");
    press(panel()!.querySelector("input")!);
    expect(panel()).not.toBeNull();
    key(panel()!.querySelector("input")!, "Escape");
    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(trigger);
    act(() => trigger.click());
    press(document.body);
    expect(panel()).toBeNull();
    act(() => trigger.click());
    act(() => { container.dispatchEvent(new Event("scroll")); });
    expect(panel()).toBeNull();
    act(() => trigger.click());
    act(() => { window.dispatchEvent(new Event("resize")); });
    expect(panel()).toBeNull();
  });
});

describe("P23-03 parts", () => {
  it("Switch is a role=switch button that reports the flipped value and stays still when disabled", () => {
    const changes: boolean[] = [];
    act(() => root.render(<Switch checked onChange={(value) => changes.push(value)} label="見本のスイッチ" />));
    const toggle = container.querySelector<HTMLButtonElement>("button")!;
    expect(toggle.getAttribute("role")).toBe("switch");
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    expect(toggle.getAttribute("aria-label")).toBe("見本のスイッチ");
    act(() => toggle.click());
    expect(changes).toEqual([false]);

    act(() => root.render(<Switch checked={false} onChange={(value) => changes.push(value)} label="見本のスイッチ" />));
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    act(() => toggle.click());
    expect(changes).toEqual([false, true]);

    act(() => root.render(<Switch checked={false} disabled onChange={(value) => changes.push(value)} label="見本のスイッチ" />));
    act(() => toggle.click());
    expect(changes).toEqual([false, true]);
  });

  it("Kbd is a kbd with its text", () => {
    act(() => root.render(<Kbd>Ctrl K</Kbd>));
    const cap = container.querySelector("kbd");
    expect(cap?.textContent).toBe("Ctrl K");
    expect(cap?.className).toContain("lv-kbd");
  });

  it("PlayingMark is decorative and has three bars", () => {
    act(() => root.render(<PlayingMark />));
    const mark = container.querySelector<HTMLElement>('[data-testid="playing-mark"]');
    expect(mark?.getAttribute("aria-hidden")).toBe("true");
    expect(mark?.querySelectorAll("i")).toHaveLength(3);
  });
});
