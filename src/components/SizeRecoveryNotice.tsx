
export function SizeRecoveryNotice({
  saving,
  error,
  onOpenVault,
}: {
  saving: boolean;
  error?: string;
  onOpenVault: () => void;
}) {
  const descriptionId = "vault-size-recovery-description";
  const statusId = "vault-size-recovery-status";
  const errorId = "vault-size-recovery-error";
  const describedBy = [descriptionId, statusId, ...(error && !saving ? [errorId] : [])].join(" ");
  return (
    <section
      className="problem-panel lv-size-recovery mb-4 min-w-0 border p-4 text-sm"
      data-tone="warning"
      aria-labelledby="vault-size-recovery-title"
      aria-describedby={describedBy}
      data-testid="vault-size-recovery-notice"
    >
      <h2 id="vault-size-recovery-title" className="lv-size-recovery-title">
        Deckを縮小してください
      </h2>
      <dl className="problem-panel-rows">
        <div>
          <dt>何が起きたか</dt>
          <dd>旧形式から復元したDeckが16 MiB上限を超えています。</dd>
        </div>
        <div>
          <dt>データは</dt>
          <dd>
            <span id={statusId} role="status" aria-live="polite">
              {saving ? "縮小したDeckを保存しています…" : "現在は読み取り専用です。"}
            </span>
            {" 新規追加・書き出し・読み込みは停止中です。"}
          </dd>
        </div>
        <div>
          <dt>次にすること</dt>
          <dd id={descriptionId}>
            既存内容を短くするか、曲／進行を削除してください。上限内の変更は保存が成功した後に反映されます。
          </dd>
        </div>
      </dl>
      {error && !saving ? (
        <p id={errorId} className="mt-2 break-words text-xs font-semibold text-[var(--lv-danger)]" role="alert">
          {error}
        </p>
      ) : null}
      <button
        type="button"
        className="lv-button-neutral mt-3 inline-flex min-h-10 max-w-full items-center px-4 font-medium"
        disabled={saving}
        aria-describedby={describedBy}
        onClick={onOpenVault}
      >
        {"Deckを開いて縮小"}
      </button>
    </section>
  );
}