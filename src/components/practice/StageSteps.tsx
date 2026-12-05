import "./stageSteps.css";

/**
 * V420-REL 1-1: the numbered stages of a practice, drawn the same way in Harmony Lab and Custom Drill
 * (the mock's A/B/C: one framed row, a 20px round mark, the name and a small sub beside it).
 */
export interface StageStep {
  /** 1〜5 */
  readonly n: number;
  /** 「見本で弾く」など（番号は付けない） */
  readonly label: string;
  /** 右に小さく（キー名・日時） */
  readonly sub?: string;
  readonly state: "done" | "current" | "todo" | "locked";
  /** 無い時は押せない */
  readonly onSelect?: () => void;
}

const MARK_DONE = "✓";

export function StageSteps({ steps, label, disabled = false, testId }: {
  readonly steps: readonly StageStep[];
  readonly label: string;
  readonly disabled?: boolean;
  readonly testId?: string;
}) {
  return (
    <div className="lv-stage-steps" role="group" aria-label={label}>
      {steps.map((step) => {
        const content = (
          <>
            <span className="lv-stage-n" aria-hidden="true">{step.state === "done" ? MARK_DONE : step.n}</span>
            <span className="lv-stage-label">{step.label}</span>
            {step.sub ? <span className="lv-stage-sub">{step.sub}</span> : null}
          </>
        );
        const testIdOf = testId ? `${testId}-${step.n}` : undefined;
        if (!step.onSelect) {
          return (
            <span key={step.n} className="lv-stage-step" data-state={step.state} data-testid={testIdOf} aria-current={step.state === "current" ? "step" : undefined}>
              {content}
            </span>
          );
        }
        return (
          <button
            key={step.n}
            type="button"
            className="lv-stage-step"
            data-state={step.state}
            aria-current={step.state === "current" ? "step" : undefined}
            data-testid={testIdOf}
            disabled={disabled || step.state === "locked"}
            onClick={step.onSelect}
          >
            {content}
          </button>
        );
      })}
    </div>
  );
}
