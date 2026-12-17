import { Check } from "lucide-react";
import { WarmupChecklistDialog, type WarmupCompletionActions } from "./WarmupChecklistDialog";
import "./harmonyLab.css";

interface WarmupCompleteDialogProps extends WarmupCompletionActions {
  readonly kind: "ten-triads" | "loop24";
  readonly count: number;
  readonly unit: string;
  readonly summary: string;
  readonly entries: readonly { readonly label: string; readonly minor?: boolean }[];
}

/** One finished key: a small mark, not the full-run celebration. */
export function WarmupKeyStamp() {
  return <span className="wu-key-stamp" aria-hidden="true"><Check size={16} /></span>;
}

export function WarmupCompleteDialog({ kind, count, unit, summary, entries, ...actions }: WarmupCompleteDialogProps) {
  const loop = kind === "loop24";
  return <WarmupChecklistDialog {...actions} kind={kind} title={loop ? "全調完走" : "全キー完走"}
    countLabel={`${entries.length} ${loop ? "調" : "キー"}`} summary={summary} total={count} unit={unit} items={entries}
    listId={loop ? "loop24-completed-keys" : "ten-triads-completed-keys"} listLabel={loop ? "完走した調" : "完走したキー"} />;
}
