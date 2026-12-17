// P8.9-08: startup, recovery and quarantine states on the shared parts (LoadingState, StatusMessage).
// Moved out of App.tsx so the dev-only component gallery can show them; behavior is unchanged.
// P23-30 P2-P8: the four startup screens and the quarantine notice now share `ProblemPanel`.
import type { AppCopy } from "../i18n";
import type { defaultVaultStore } from "../store/defaultVaultStore";
import { readableBackupDate } from "../views/SettingsView";
import { ProblemBackupRow, ProblemPanel } from "./ProblemPanel";
import { Button } from "./ui";

/** P23-30 P4: the rotating automatic backup (`data-20261111-0930.json`) or a name somebody chose. */
const AUTOMATIC_BACKUP_NAME = /^data-\d{8}-\d{4}\.json$/;

/** Newest first; a name we cannot read the date from keeps the order the store gave. */
function newestFirst<T extends { readonly name: string; readonly createdAt?: string; readonly revision?: number }>(backups: readonly T[]): T[] {
  return [...backups].sort((left, right) => {
    const leftAt = left.createdAt ? Date.parse(left.createdAt) : Number.NaN;
    const rightAt = right.createdAt ? Date.parse(right.createdAt) : Number.NaN;
    if (!Number.isNaN(leftAt) && !Number.isNaN(rightAt) && leftAt !== rightAt) return rightAt - leftAt;
    if (!Number.isNaN(leftAt) && Number.isNaN(rightAt)) return -1;
    if (Number.isNaN(leftAt) && !Number.isNaN(rightAt)) return 1;
    if (left.revision !== undefined && right.revision !== undefined && left.revision !== right.revision) return right.revision - left.revision;
    return right.name.localeCompare(left.name);
  });
}

export function StartupState({
  loadStatus,
  recovery,
  readonly,
  error,
  requestRestoreBackup,
  openDataSettings,
  retryLoad,
  copy,
}: {
  loadStatus: string;
  recovery: ReturnType<typeof defaultVaultStore.getState>["recovery"];
  readonly: ReturnType<typeof defaultVaultStore.getState>["readonly"];
  error?: string;
  requestRestoreBackup: (backupName: string) => void;
  openDataSettings?: () => void;
  retryLoad?: () => void;
  copy: AppCopy;
}) {
  if (loadStatus === "loading" || loadStatus === "idle") {
    return (
      <div className="lv-startup lv-startup-loading" data-testid="startup-loading">
        <svg viewBox="0 0 160 160" className="lv-startup-record" aria-hidden="true" focusable="false">
          <rect width="160" height="160" fill="var(--lv-surface-raised)" />
          <circle cx="80" cy="80" r="73" fill="#121614" />
          {Array.from({ length: 15 }, (_, i) => (
            <circle cx="80" cy="80" r={27 + i * 3} key={i} stroke={i % 4 === 0 ? "currentColor" : "#586b60"}
              strokeWidth="1" fill="none" opacity={i % 4 === 0 ? 1 : .5} strokeDasharray="124 72" transform={`rotate(${i * 4} 80 80)`} />
          ))}
          <circle cx="80" cy="80" r="24" fill="currentColor" />
          <circle cx="80" cy="80" r="4" fill="var(--lv-bg)" />
        </svg>
        <div className="lv-startup-loading-copy" role="status" aria-live="polite" aria-atomic="true">
          <h2>{copy.startup.loadingTitle}</h2>
          <p>{copy.startup.loadingBody}</p>
          <span className="lv-startup-loading-bar" aria-hidden="true"><i /></span>
        </div>
      </div>
    );
  }
  return (
    <div className="lv-startup" data-testid="startup-state">
      <div className="w-full max-w-2xl">
        {loadStatus === "recovery" && recovery ? (
          <RecoveryPanel recovery={recovery} copy={copy} requestRestoreBackup={requestRestoreBackup} openDataSettings={openDataSettings} />
        ) : null}
        {loadStatus === "readonly" && readonly ? (
          <ProblemPanel
            tone="accent"
            title={copy.startup.readonlyTitle}
            description={copy.startup.readonlyDesc}
            what={readonly.fileVersion ? copy.startup.readonlyWhat(readonly.fileVersion) : readonly.message}
            data={copy.startup.readonlyData}
            next={copy.startup.readonlyNext}
          />
        ) : null}
        {loadStatus === "error" ? (
          <ProblemPanel
            tone="error"
            title={copy.startup.errorTitle}
            description={copy.startup.errorDesc}
            what={copy.startup.errorWhat}
            data={copy.startup.errorData}
            next={copy.startup.errorNext}
            details={error ?? copy.startup.unknownError}
          >
            {retryLoad ? <Button variant="primary" data-testid="startup-retry-load" onClick={retryLoad}>{copy.startup.retryLoad}</Button> : null}
          </ProblemPanel>
        ) : null}
      </div>
    </div>
  );
}

function RecoveryPanel({
  recovery,
  copy,
  requestRestoreBackup,
  openDataSettings,
}: {
  recovery: NonNullable<ReturnType<typeof defaultVaultStore.getState>["recovery"]>;
  copy: AppCopy;
  requestRestoreBackup: (backupName: string) => void;
  openDataSettings?: () => void;
}) {
  const backups = newestFirst(recovery.backups);
  const migrationRecovery = recovery.kind === "migration-recovery";
  return (
    <ProblemPanel
      tone="warning"
      title={copy.startup.recoveryTitle}
      description={backups.length > 0 ? copy.startup.recoveryDesc : ""}
      what={migrationRecovery ? recovery.message : copy.startup.recoveryWhat}
      data={migrationRecovery ? copy.startup.recoveryMigrationData : copy.startup.recoveryData}
      next={backups.length > 0
        ? copy.startup.recoveryNextWithBackups
        : `${copy.startup.recoveryNextNoBackups}${copy.startup.recoveryNextFallback}`}
      {...(recovery.corruptPath ? { details: recovery.corruptPath } : {})}
    >
      {backups.length > 0 ? (
        <ul className="problem-backup-list">
          {backups.map((backup, index) => {
            const date = readableBackupDate(backup.name) ?? backup.name;
            return (
              <ProblemBackupRow
                key={backup.name}
                date={date}
                sub={AUTOMATIC_BACKUP_NAME.test(backup.name) ? copy.startup.backupAuto : backup.name}
                newest={index === 0}
                actionLabel={copy.startup.restoreBackupLabel(date)}
                onRestore={() => requestRestoreBackup(backup.name)}
              />
            );
          })}
        </ul>
      ) : (
        openDataSettings ? <div className="grid justify-items-start"><OpenDataSettings onOpen={openDataSettings} /></div> : null
      )}
    </ProblemPanel>
  );
}

function OpenDataSettings({ onOpen }: { onOpen: () => void }) {
  return <Button type="button" variant="primary" size="sm" onClick={onOpen}>設定のデータを開く</Button>;
}

/** What happened, that nothing was deleted, and what to do next. The recovery itself is unchanged. */
export function QuarantineNotice({ count, copy, openDataSettings }: { count: number; copy: AppCopy; openDataSettings?: () => void }) {
  if (count === 0) return null;
  return (
    <div className="lv-quarantine-notice mb-4">
      <ProblemPanel
        tone="warning"
        title="読み込めない記録を隔離しました"
        description={copy.startup.quarantine(count)}
        what={copy.startup.quarantine(count)}
        data={copy.startup.quarantineData}
        next={copy.startup.quarantineNext}
        compact
      >
        {openDataSettings ? <OpenDataSettings onOpen={openDataSettings} /> : null}
      </ProblemPanel>
    </div>
  );
}
