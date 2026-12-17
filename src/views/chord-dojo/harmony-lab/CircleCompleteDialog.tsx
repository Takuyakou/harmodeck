import { WarmupChecklistDialog, type WarmupCompletionActions } from "./WarmupChecklistDialog";

interface CircleCompleteDialogProps extends WarmupCompletionActions {
  readonly keys: readonly string[];
  readonly stepInputCounts: readonly [number, number, number];
}

/** Only CircleOfFifthsView's existing full-round gate mounts this result. */
export function CircleCompleteDialog({ keys, stepInputCounts, ...actions }: CircleCompleteDialogProps) {
  return <WarmupChecklistDialog {...actions} kind="circle-of-fifths" title="全キー完走"
    countLabel={`${keys.length} キー`} summary={`${stepInputCounts.length} ステップ × ${keys.length} キー`}
    detail="音階・7和音・基本進行" total={keys.length * stepInputCounts.reduce((sum, count) => sum + count, 0)} unit="入力"
    items={keys.map(label => ({ label }))} listId="cof-completed-keys" listLabel="完走したキー" />;
}
