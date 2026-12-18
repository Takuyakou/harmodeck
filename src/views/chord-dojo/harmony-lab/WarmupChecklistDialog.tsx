import { Check, X } from "lucide-react";
import { useId, useRef } from "react";
import { Modal } from "../../../components/Modal";
import "./circleCompleteDialog.css";

export interface WarmupCompletionActions {
  readonly onAgain: () => void;
  readonly onNext: () => void;
  readonly onClose: () => void;
}

interface WarmupChecklistDialogProps extends WarmupCompletionActions {
  readonly kind: "circle-of-fifths" | "ten-triads" | "loop24";
  readonly title: string;
  readonly countLabel: string;
  readonly summary: string;
  readonly detail?: string;
  readonly total: number;
  readonly unit: string;
  readonly items: readonly { readonly label: string; readonly minor?: boolean }[];
  readonly listId: string;
  readonly listLabel: string;
}

/** A completion readout; each warmup owns its own qualifying events and its own ordered data. */
export function WarmupChecklistDialog({ kind, title, countLabel, summary, detail, total, unit, items, listId, listLabel, onAgain, onNext, onClose }: WarmupChecklistDialogProps) {
  const id = useId();
  const primary = useRef<HTMLButtonElement>(null);

  return (
    <Modal unstyled
      ariaLabel={`${countLabel} コンプリート`}
      ariaDescribedBy={`${id}-steps ${id}-inputs`}
      initialFocusRef={primary}
      onClose={onClose}
      layerClassName="cof-complete-backdrop"
      panelClassName="cof-complete-dialog"
    >
      <header className="cof-complete-heading" data-warmup-completed={kind}>
        <h2>{title}</h2>
        <button type="button" className="cof-complete-close" aria-label="閉じる" onClick={onClose}>
          <X size={16} aria-hidden="true" />
        </button>
      </header>
      <div className="cof-complete-summary">
        <span className="cof-complete-stamp" aria-hidden="true">
          <svg viewBox="0 0 76 76" fill="none" className="cof-complete-grooves" aria-hidden="true">
            {[24, 27, 32, 35].map(radius => <circle key={radius} cx="38" cy="38" r={radius} />)}
          </svg>
          <i><Check size={20} /></i>
        </span>
        <div className="cof-complete-stats">
          <span>完走</span>
          <strong>{countLabel}</strong>
          <p id={`${id}-steps`}>{summary}</p>
          <p id={`${id}-inputs`}>{detail ? `${detail} · ` : ""}合計 <b data-testid="warmup-complete-count">{total}</b> {unit}</p>
        </div>
      </div>
      <ul className="cof-complete-keys" data-testid={listId} aria-label={listLabel}>
        {items.map(item => <li key={item.label} data-minor={item.minor || undefined}><Check size={16} aria-hidden="true" /><b>{item.label}</b></li>)}
      </ul>
      <div className="cof-complete-actions">
        <button type="button" data-testid="warmup-again" onClick={onAgain}>もう 1 周</button>
        <button type="button" className="cof-complete-back" ref={primary} data-testid="warmup-back" onClick={onNext}>Chord Dojo へ戻る</button>
      </div>
    </Modal>
  );
}
