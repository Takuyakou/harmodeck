import { useRef } from "react";
import { Modal } from "../../components/Modal";
import "./guidedCourse.css";

/**
 * P23-47-fix-1: confirmation for "restart this level from the beginning". The dialog is portaled to
 * document.body, outside `.dojo`, so it carries its own opaque palette and button styles (see
 * guidedCourse.css). The first click changes nothing; the safe "continue" action is focused first,
 * and only an explicit click or Enter on the filled restart button confirms.
 */
export interface LevelRestartDialogProps {
  readonly levelLabel: string;
  readonly sentence: string;
  readonly practice: boolean;
  /** "5問目から続ける" while the question position is known, otherwise "キャンセル". */
  readonly continueLabel: string;
  /** "Lv1を最初から" or the practice-scoped wording. */
  readonly confirmLabel: string;
  readonly busy: boolean;
  readonly error?: string | undefined;
  readonly onCancel: () => void;
  readonly onConfirm: () => void;
}

export function LevelRestartDialog(props: LevelRestartDialogProps) {
  const continueRef = useRef<HTMLButtonElement>(null);
  const title = props.practice
    ? `${props.levelLabel}の自由練習を最初からやり直しますか？`
    : `${props.levelLabel}を最初からやり直しますか？`;

  // review #39: on the shared Modal (focus, Tab, Esc, scroll lock, the window stack), drawn with its own look.
  return <Modal
    unstyled
    ariaLabelledBy="level-restart-title"
    ariaDescribedBy="level-restart-body"
    initialFocusRef={continueRef}
    onClose={props.busy ? () => undefined : props.onCancel}
    closeOnBackdrop={false}
    layerClassName="gc-dialog-backdrop"
    panelClassName="gc-dialog"
  >
    <h2 id="level-restart-title" data-testid="level-restart-title">{title}</h2>
    <p id="level-restart-body" data-testid="level-restart-body">{props.sentence}</p>
    {props.error === undefined ? null : <p className="gc-dialog-error" role="alert" data-testid="level-restart-error">{props.error}</p>}
    <div className="gc-dialog-actions">
      <button type="button" ref={continueRef} data-variant="continue" data-testid="level-restart-cancel" disabled={props.busy} onClick={props.onCancel}>{props.continueLabel}</button>
      <button type="button" data-variant="restart" data-testid="level-restart-confirm" disabled={props.busy} onClick={props.onConfirm}>
        {props.busy ? "保存しています" : props.confirmLabel}
      </button>
    </div>
  </Modal>;
}
