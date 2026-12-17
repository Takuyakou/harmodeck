import { SegmentedControl, type SegmentOption } from "../ui/controls";
import "./stageSteps.css";

/**
 * V420-REL 1-1: the numbered stages of a practice, drawn the same way in Harmony Lab and Custom Drill.
 * V430-REL2c §1: the row is the app's shared switch, so the stage buttons look and move like ピアノ｜エレピ; the
 * round mark keeps its own colours (done ✓, current filled, todo grey).
 */
export interface StageStep {
  /** 1〜 */
  readonly n: number;
  /** 「見本で弾く」など（番号は付さない） */
  readonly label: string;
  /** 右に小さく（キー名・日時） */
  readonly sub?: string;
  readonly state: "done" | "current" | "todo" | "locked";
  /** 無い時は押せない */
  readonly onSelect?: () => void;
}

const MARK_DONE = "✓";

export function StageSteps({ steps, label, disabled = false, testId, selectedStep }: {
  readonly steps: readonly StageStep[];
  readonly label: string;
  readonly disabled?: boolean;
  readonly testId?: string;
  /** Optional active step independent of completion; a completed step still gets its checkmark. */
  readonly selectedStep?: number;
}) {
  const current = selectedStep ?? steps.find((step) => step.state === "current")?.n;
  const options: SegmentOption<string>[] = steps.map((step) => ({
    value: String(step.n),
    label: (
      <>
        <span className="lv-stage-n" aria-hidden="true">{step.state === "done" ? MARK_DONE : step.n}</span>
        <span className="lv-stage-label">{step.label}</span>
        {step.sub ? <span className="lv-stage-sub">{step.sub}</span> : null}
      </>
    ),
    disabled: disabled || step.state === "locked" || !step.onSelect,
    ...(testId ? { testId: `${testId}-${step.n}` } : {}),
    data: { "data-state": step.state },
  }));
  return (
    <SegmentedControl
      className="lv-stage-steps"
      label={label}
      value={current === undefined ? undefined : String(current)}
      options={options}
      onChange={(value) => {
        const chosen = steps.find((step) => String(step.n) === value);
        chosen?.onSelect?.();
      }}
    />
  );
}
