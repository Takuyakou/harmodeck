import { useState } from "react";
import { readableBackupDate } from "../../../views/SettingsView";
import { Button } from "../../../components/ui";
import { ProblemBackupRow, ProblemPanel } from "../../../components/ProblemPanel";
import type { PracticeBackupMetadata } from "../infra/repository";
import "./bassPractice.css";

/** P23-30 P7: the practice record's own recovery screen, on the shared `ProblemPanel`. */
export function PracticeRecoveryPanel({ backups, error, onRestore, onRetry, onStartFresh, readOnly = false, reloading = false }: {
  backups: readonly PracticeBackupMetadata[];
  error: string;
  onRestore?: (name: string) => Promise<void>;
  onRetry: () => Promise<void>;
  onStartFresh?: () => Promise<void>;
  readOnly?: boolean;
  reloading?: boolean;
}) {
  const [pending, setPending] = useState<string>();
  const [actionError, setActionError] = useState<{ message: string; restoreFailed: boolean }>();
  const waitingForRetry = reloading || pending === "retry";
  const restoreFailed = !readOnly && !waitingForRetry && Boolean(actionError?.restoreFailed);
  const run = async (key: string, action: () => Promise<void>, restore = false) => {
    if (pending || reloading) return;
    setPending(key); setActionError(undefined);
    try { await action(); }
    catch (caught) {
      setActionError({
        message: caught instanceof Error ? caught.message : "練習データを復旧できませんでした。",
        restoreFailed: restore,
      });
    }
    finally { setPending(undefined); }
  };
  return (
    <div className="bass-recovery-page" data-readonly={readOnly || undefined} data-reloading={waitingForRetry || undefined} data-restore-failed={restoreFailed || undefined}>
    <ProblemPanel
      tone={readOnly || waitingForRetry ? "accent" : "warning"}
      title="練習の記録を読み込めませんでした"
      description="Bass Practice の記録のファイルです。Deck の進行は無事です。"
      what={waitingForRetry ? "練習の記録を再確認しています。" : "練習の記録のファイルを読めませんでした。"}
      data={waitingForRetry ? "元の記録は保持しています。" : readOnly
        ? "消えていません。元のファイルは置き換えも非表示もしません。"
        : "消えていません。元のファイルは残してあります。バックアップは置き換える前にすべて検証します。"}
      next={waitingForRetry ? "読み込みが終わると結果が表示されます。" : readOnly ? "HarmoDeck を新しくしてください。" : "まずは読み込み直せます。必要なら、検証済みのバックアップや新規開始を選べます。"}
      details={waitingForRetry ? undefined : actionError?.message ?? error}
      labelledBy="practice-recovery-title"
    >
      {waitingForRetry ? <p id="practice-recovery-title" role="status" className="bass-recovery-options">再読み込み中…</p> : <>
      <h3 id="practice-recovery-title" className={readOnly ? "sr-only" : "text-sm font-semibold"}>復旧の方法</h3>
      {!readOnly && onRestore && backups.length > 0 ? (
        <section className="bass-recovery-verified" aria-label="検証済みのバックアップ">
        <h4>検証済みのバックアップ</h4>
        {restoreFailed ? (
          <p className="bass-recovery-restore-alert" role="alert" data-testid="bass-recovery-restore-alert">
            練習データを復旧できませんでした。
          </p>
        ) : null}
        <ul className="problem-backup-list" tabIndex={restoreFailed && backups.length > 1 ? 0 : undefined}>
          {backups.map((backup, index) => {
            const readable = readableBackupDate(backup.name);
            const date = readable ?? `バックアップ r${backup.revision}`;
            return (
              <ProblemBackupRow
                key={backup.name}
                date={date}
                sub={backup.name}
                newest={index === 0}
                actionLabel={readable ? `${date} のバックアップに戻す` : `${date} に戻す`}
                disabled={Boolean(pending)}
                onRestore={() => void run(backup.name, () => onRestore(backup.name), true)}
              />
            );
          })}
        </ul>
        </section>
      ) : null}
      <div className="bass-recovery-options">
        {!readOnly && backups.length > 0 ? <h4>ほかの方法</h4> : null}
        <div>
          <Button variant="ghost" disabled={Boolean(pending)} onClick={() => void run("retry", onRetry)}>
            もう一度読み込む
          </Button>
          {!readOnly && onStartFresh ? (
            <Button variant="danger" disabled={Boolean(pending)} aria-describedby="bass-recovery-fresh-warning"
              onClick={() => void run("start-fresh", onStartFresh)}>
              {pending === "start-fresh" ? "開始中…" : "記録を空にして新しく始める"}
            </Button>
          ) : null}
        </div>
        {!readOnly && onStartFresh ? <p id="bass-recovery-fresh-warning">新しく始めると、今までの Bass Practice の記録は引き継ぎません。</p> : null}
      </div>
      {pending && pending !== "retry" && pending !== "start-fresh" ? <p role="status" className="mt-2 text-xs text-[var(--lv-text-muted)]">復元中…</p> : null}
      {!readOnly && onRestore && backups.length === 0 ? <p className="mt-2 text-xs text-[var(--lv-text-muted)]">検証済みのバックアップがありません。壊れた元のファイルは安全に残してあるので、「記録を空にして新しく始める」は使えます。</p> : null}
      {readOnly ? <p className="mt-2 text-xs text-[var(--lv-text-muted)]">読み取り専用です。記録を書き換える前に HarmoDeck を更新してください。</p> : null}
      </>}
    </ProblemPanel>
    </div>
  );
}
