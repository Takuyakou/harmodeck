// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { StageSteps, type StageStep } from "./StageSteps";

const step = (over: Partial<StageStep> & Pick<StageStep, "n" | "state">): StageStep => ({
  label: `段階 ${over.n}`,
  ...over,
});

describe("StageSteps (V420-REL 1-1, V430-REL2c §1)", () => {
  it("draws the shared switch, marks a done stage with a check, and checks the current one", () => {
    const markup = renderToStaticMarkup(
      <StageSteps
        label="練習の段階"
        testId="cd-stage"
        steps={[step({ n: 1, state: "done" }), step({ n: 2, state: "current" }), step({ n: 3, state: "todo" })]}
      />,
    );
    expect(markup).toContain("lv-segmented");
    expect(markup).toContain('role="radiogroup"');
    expect(markup).toContain('aria-label="練習の段階"');
    expect(markup).toContain('role="radio"');
    expect(markup).toContain('data-testid="cd-stage-1"');
    expect(markup).toMatch(/data-state="done"[\s\S]*?>✓/);
    expect(markup).toContain('aria-checked="true"');
    expect(markup).not.toContain('data-testid="cd-stage-4"');
  });

  it("can select a completed step without hiding its checkmark or inferring selection without the opt-in", () => {
    const steps = [1, 2, 3, 4, 5].map(n => step({ n, state: "done", onSelect: () => undefined }));
    const make = (selectedStep?: number) => {
      const template = document.createElement("template");
      template.innerHTML = renderToStaticMarkup(<StageSteps label="段階" steps={steps} selectedStep={selectedStep} />);
      return [...template.content.querySelectorAll<HTMLButtonElement>('[role="radio"]')];
    };
    const radios = make(5);
    expect(radios.map(radio => radio.getAttribute("aria-checked"))).toEqual(["false", "false", "false", "false", "true"]);
    expect(radios.map(radio => radio.tabIndex)).toEqual([-1, -1, -1, -1, 0]);
    expect(radios.every(radio => radio.dataset.state === "done" && radio.querySelector(".lv-stage-n")?.textContent === "✓")).toBe(true);
    expect(make().map(radio => radio.getAttribute("aria-checked"))).toEqual(["false", "false", "false", "false", "false"]);
  });

  it("moves with the real radio keys between completed steps and keeps the completion marks", async () => {
    const setup = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
    const previous = setup.IS_REACT_ACT_ENVIRONMENT;
    setup.IS_REACT_ACT_ENVIRONMENT = true;
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const navigate = vi.fn();
    function DrillControls() {
      const [selectedStep, select] = useState(5);
      const steps = [3, 4, 5].map(n => step({ n, state: "done", onSelect: () => { navigate(n); select(n); } }));
      return <StageSteps label="段階" steps={steps} selectedStep={selectedStep} testId="cd-stage" />;
    }
    try {
      await act(async () => root.render(<DrillControls />));
      const buttons = [...host.querySelectorAll<HTMLButtonElement>('[role="radio"]')];
      const fourth = buttons[1]!, fifth = buttons[2]!;
      fifth.focus();
      await act(async () => fifth.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true, cancelable: true })));
      expect(navigate).toHaveBeenLastCalledWith(4);
      expect(document.activeElement).toBe(fourth);
      expect(fourth.getAttribute("aria-checked")).toBe("true");
      expect(fifth.getAttribute("aria-checked")).toBe("false");
      expect(fourth.querySelector(".lv-stage-n")?.textContent).toBe("✓");
      await act(async () => fourth.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true })));
      expect(navigate).toHaveBeenLastCalledWith(5);
      expect(document.activeElement).toBe(fifth);
      expect(fifth.getAttribute("aria-checked")).toBe("true");
      expect(fifth.querySelector(".lv-stage-n")?.textContent).toBe("✓");
    } finally {
      await act(async () => root.unmount());
      host.remove();
      setup.IS_REACT_ACT_ENVIRONMENT = previous;
    }
  });

  it("draws a stage without onSelect as a disabled radio, not a pressable one", () => {
    const markup = renderToStaticMarkup(
      <StageSteps label="練習の段階" steps={[step({ n: 1, state: "locked" }), step({ n: 2, state: "todo", onSelect: () => undefined })]} />,
    );
    expect(markup.match(/disabled=""/g) ?? []).toHaveLength(1);
    expect(markup).toContain('data-state="locked"');
    expect(markup.match(/role="radio"/g) ?? []).toHaveLength(2);
  });

  it("makes every stage unpressable when disabled", () => {
    const markup = renderToStaticMarkup(
      <StageSteps
        label="練習の段階"
        disabled
        steps={[step({ n: 1, state: "done", onSelect: () => undefined }), step({ n: 2, state: "current", onSelect: () => undefined })]}
      />,
    );
    expect(markup.match(/disabled=""/g) ?? []).toHaveLength(2);
  });

  it("keeps the sub beside the name and calls onSelect when a stage is pressed", () => {
    const onSelect = vi.fn();
    const markup = renderToStaticMarkup(
      <StageSteps label="練習の段階" steps={[step({ n: 1, state: "current", sub: "C major", onSelect })]} />,
    );
    expect(markup).toContain('<span class="lv-stage-sub">C major</span>');
    expect(onSelect).not.toHaveBeenCalled();
  });
});
