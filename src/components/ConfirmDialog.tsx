import { useEffect, useId, useRef, type ReactNode } from "react";
import { Modal } from "./Modal";
import { Presence } from "./motion/Presence";
import { FileCheck2, TriangleAlert } from "lucide-react";
import { Button } from "./ui";
import "./confirmDialog.css";

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  /** What the action is about (a song's jacket and name), drawn above the description. */
  detail?: ReactNode;
  /** An action failed without closing the dialog. Omit it for ordinary confirmation. */
  errorMessage?: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  restoreFocusTarget?: () => HTMLElement | null | undefined;
  secondaryLabel?: string;
  onSecondary?: () => void;
  /** V431b §1: a small line under the actions, for what the second choice costs. */
  secondaryHint?: string;
  /** Colour of the second choice. "danger" for "leave / close without saving". */
  secondaryTone?: "default" | "danger";
  onClose?: () => void;
  tone?: "default" | "danger";
  busy?: boolean;
  /** An opt-in progress label for the foreground primary action. */
  busyConfirmLabel?: string;
  /** P23-30 D5: 「変更 n」 beside the title when the window knows how many changes would be lost. */
  changeCount?: number;
  /** P23-30 D3: show the Enter badge on the primary (Enter is handled by the caller's own key handling). */
  confirmKey?: "enter";
}

/**
 * Keep the safe back/primary pair together. The optional alternative stands apart; focus remains on back.
 * Esc sits in the cancel button; Enter in the primary when the caller supports it.
 */
export function ConfirmDialog({
  open,
  title,
  description,
  detail,
  errorMessage,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
  restoreFocusTarget,
  secondaryLabel,
  onSecondary,
  secondaryHint,
  secondaryTone = "default",
  onClose = onCancel,
  tone = "default",
  busy = false,
  busyConfirmLabel,
  changeCount,
  confirmKey,
}: ConfirmDialogProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(() => {
    if (open && errorMessage && !busy) cancelRef.current?.focus();
  }, [open, errorMessage, busy]);

  // V411-02 §1-4: the callers clear their own state (the name of what goes, for one) as they set `open` false, so
  // the 120ms leaving window used to draw the emptied words. Keep the last open face and draw that while leaving.
  const activeBusyLabel = open && busy ? busyConfirmLabel : undefined;
  const openFace = useRef({ title, description, detail, errorMessage, confirmLabel, cancelLabel, secondaryLabel, secondaryHint, secondaryTone, tone, changeCount, confirmKey });
  if (open) {
    openFace.current = { title, description, detail, errorMessage, confirmLabel: activeBusyLabel ?? confirmLabel, cancelLabel, secondaryLabel, secondaryHint, secondaryTone, tone, changeCount, confirmKey };
  }
  const face = openFace.current;
  const leaving = !open;

  // V431b §1 / review #39: Esc with the focus outside the panel (a drop opens the window from the drop zone) is
  // Modal's too now, so one Esc runs once.
  const titleId = `${id}-title`;
  const descriptionId = `${id}-description`;
  const errorId = `${id}-error`;
  // D4: with only 「取り消す」 and 「消える方」, the destructive one is the filled red button.
  const dangerIsPrimary = face.tone === "danger" && !face.secondaryLabel;

  // P26 C12n: the window stays drawn for the 120ms leaving motion after `open` turns false.
  return (
    <Presence show={open} exitMs={120}>{(presence) => (
    <Modal
      ariaLabelledBy={titleId}
      ariaDescribedBy={face.errorMessage ? `${descriptionId} ${errorId}` : descriptionId}
      ariaBusy={Boolean(activeBusyLabel)}
      initialFocusRef={cancelRef}
      restoreFocusTarget={restoreFocusTarget}
      onClose={busy || leaving ? () => undefined : onClose}
      closeOnBackdrop={!busy && !leaving}
      panelClassName="lv-confirm p-5"
      layerClassName="z-[70]"
      presence={presence.state}
      onPresenceTransitionEnd={presence.onTransitionEnd}
    >
      <div className="lv-confirm-head" data-tone={face.tone}>
        <div className="lv-confirm-icon" aria-hidden="true">
          {face.tone === "danger" ? <TriangleAlert size={20} /> : <FileCheck2 size={20} />}
        </div>
        <div className="lv-confirm-face">
          <h2 id={titleId} className="lv-confirm-title">{face.title}</h2>
          {face.detail}
          <p id={descriptionId} className="lv-confirm-desc">{face.description}</p>
          {face.errorMessage ? <p id={errorId} className="lv-confirm-error" role="alert">{face.errorMessage}</p> : null}
          {face.changeCount !== undefined && face.changeCount > 0 ? (
            <span className="lv-confirm-count" data-testid="confirm-change-count">変更 {face.changeCount}</span>
          ) : null}
        </div>
      </div>
      <div className="lv-confirm-actions">
        {face.secondaryLabel && onSecondary ? (
          <Button
            variant={face.secondaryTone === "danger" ? "danger" : "neutral"}
            className={face.secondaryTone === "danger" ? "lv-confirm-alternative lv-dlg-btn lv-dlg-danger" : "lv-confirm-alternative lv-dlg-btn"}
            disabled={busy || leaving}
            onClick={onSecondary}
          >
            {face.secondaryLabel}
          </Button>
        ) : null}
        <div className="lv-confirm-decision-pair">
          <Button ref={cancelRef} variant="ghost" className="lv-dlg-btn lv-dlg-back" disabled={busy || leaving} onClick={onCancel}>
            {face.cancelLabel}
            <kbd>Esc</kbd>
          </Button>
          <Button
            variant={dangerIsPrimary ? "danger-solid" : "primary"}
            className={`lv-dlg-btn ${dangerIsPrimary ? "lv-dlg-danger-solid" : "lv-dlg-primary"}`}
            disabled={busy || leaving}
            onClick={onConfirm}
          >
            {face.confirmLabel}
            {face.confirmKey === "enter" ? <kbd>Enter</kbd> : null}
          </Button>
        </div>
      </div>
      {face.secondaryHint ? <p className="lv-confirm-hint">{face.secondaryHint}</p> : null}
    </Modal>
    )}</Presence>
  );
}
