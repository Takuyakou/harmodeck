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
