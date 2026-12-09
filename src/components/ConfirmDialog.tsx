import { useEffect, useId, useRef } from "react";
import { Modal } from "./Modal";
import { Presence } from "./motion/Presence";
import { TriangleAlert } from "lucide-react";
import { Button } from "./ui";
import "./confirmDialog.css";

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  secondaryLabel?: string;
  onSecondary?: () => void;
  /** V431b §1: a small line under the actions, for what the second choice costs. */
  secondaryHint?: string;
  /** Colour of the second choice. "danger" for "leave / close without saving". */
  secondaryTone?: "default" | "danger";
  onClose?: () => void;
  tone?: "default" | "danger";
  busy?: boolean;
  /** P23-30 D5: 「変更 n」 beside the title when the window knows how many changes would be lost. */
  changeCount?: number;
  /** P23-30 D3: show the Enter badge on the primary (Enter is handled by the caller's own key handling). */
  confirmKey?: "enter";
}

/**
 * P23-30 D1-D5: one window shape — the title, the sentence, then 取り消す方 (left), the space, the
 * 消える方 and the 主の方 (right). Esc sits in the cancel button; Enter in the primary when it works.
 */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
  secondaryLabel,
  onSecondary,
  secondaryHint,
  secondaryTone = "default",
  onClose = onCancel,
  tone = "default",
  busy = false,
  changeCount,
  confirmKey,
}: ConfirmDialogProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const id = useId();

  // V411-02 §1-4: the callers clear their own state (the name of what goes, for one) as they set `open` false, so
  // the 120ms leaving window used to draw the emptied words. Keep the last open face and draw that while leaving.
  const openFace = useRef({ title, description, confirmLabel, cancelLabel, secondaryLabel, secondaryHint, secondaryTone, tone, changeCount, confirmKey });
  if (open) {
    openFace.current = { title, description, confirmLabel, cancelLabel, secondaryLabel, secondaryHint, secondaryTone, tone, changeCount, confirmKey };
  }
  const face = openFace.current;
  const leaving = !open;

  // V431b §1: Esc must work even when the focus is not inside the panel yet (a drop opens the window from the
  // drop zone); Modal's own Esc handler only sees keys that bubble through the panel.
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || busy) return;
      event.preventDefault();
      onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onCancel, open]);

  const titleId = `${id}-title`;
  const descriptionId = `${id}-description`;
  // D4: with only 「取り消す」 and 「消える方」, the destructive one is the filled red button.
  const dangerIsPrimary = face.tone === "danger" && !face.secondaryLabel;

  // P26 C12n: the window stays drawn for the 120ms leaving motion after `open` turns false.
  return (
    <Presence show={open} exitMs={120}>{(presence) => (
    <Modal
      ariaLabelledBy={titleId}
      ariaDescribedBy={descriptionId}
      initialFocusRef={cancelRef}
      onClose={busy || leaving ? () => undefined : onClose}
      closeOnBackdrop={!busy && !leaving}
      panelClassName="lv-confirm p-5"
      layerClassName="z-[70]"
      presence={presence.state}
      onPresenceTransitionEnd={presence.onTransitionEnd}
    >
      <div className="lv-confirm-head">
        <h2 id={titleId} className="lv-confirm-title">
          {face.tone === "danger" ? <TriangleAlert aria-hidden="true" size={16} className="lv-confirm-warn" /> : null}
          {face.title}
        </h2>
        {face.changeCount !== undefined && face.changeCount > 0 ? (
          <span className="lv-confirm-count" data-testid="confirm-change-count">変更 {face.changeCount}</span>
        ) : null}
      </div>
      <p id={descriptionId} className="lv-confirm-desc">
        {face.description}
      </p>
      <div className="lv-confirm-actions">
        <Button ref={cancelRef} variant="ghost" className="lv-dlg-btn lv-dlg-back" disabled={busy || leaving} onClick={onCancel}>
          {face.cancelLabel}
          <kbd>Esc</kbd>
        </Button>
        {face.secondaryLabel && onSecondary ? (
          <Button
            variant={face.secondaryTone === "danger" ? "danger" : "neutral"}
            className={face.secondaryTone === "danger" ? "lv-dlg-btn lv-dlg-danger" : "lv-dlg-btn"}
            disabled={busy || leaving}
            onClick={onSecondary}
          >
            {face.secondaryLabel}
          </Button>
        ) : null}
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
      {face.secondaryHint ? <p className="lv-confirm-hint">{face.secondaryHint}</p> : null}
    </Modal>
    )}</Presence>
  );
}
