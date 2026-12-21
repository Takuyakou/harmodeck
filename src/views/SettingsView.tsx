import { appDataDir } from "@tauri-apps/api/path";
import { open as openFileDialog, save as saveFileDialog } from "@tauri-apps/plugin-dialog";
import { invoke } from "@tauri-apps/api/core";
import { prefersReducedMotion } from "../components/motion/Presence";
import { useEffect, useRef, useState } from "react";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { LiveMidiSettingsSection } from "../components/LiveMidiSettingsSection";
import { SettingsRow } from "../components/SettingsRow";
import { BassPracticeRecordingSettingsSection } from "../features/bass-practice/recording/ui/BassPracticeRecordingSettingsSection";
import { deleteOpenAiApiKey, getOpenAiApiKeyStatus, isLlmDesktopAvailable } from "../llm/bridge";
import { loadUseStandardTitleBar, saveUseStandardTitleBar } from "../components/shell/shellPreferences";
import { Button, Select, StatusMessage, Switch } from "../components/ui";
import { AppSkinField } from "../components/ui/AppSkinField";
import { useMidiConnection } from "../liveMidi/useMidiConnection";
import { JAZZ_VAULT_DATA_PATH } from "../storage/jazzVaultStorage";
import type { SongIdea } from "../domain/types";
import type { AppCopy } from "../i18n";
import { defaultVaultStore } from "../store/defaultVaultStore";
import { VAULT_AUTOSAVE_FAILURE_MESSAGE } from "../store/vaultStore";
import { Copy, Download, FolderOpen, RotateCcw, Trash2, Upload } from "lucide-react";
import type { StoreApi } from "zustand/vanilla";
import type { LiveMidiStoreState } from "../liveMidi/liveMidiStore";
import { loopVaultBuildInfo } from "../buildInfo";
import { TruncText } from "./../components/ui/TruncText";
/**
 * Scrolls only the app's content area (#main-content) to a section. `scrollIntoView` would also
 * scroll the fixed app frame, which clips the title bar and header.
 */
function scrollToSection(id: string, animate = true) {
  const section = document.getElementById(id);
  const main = document.getElementById("main-content");
  if (!section || !main) return;
  // V410-01: glide to the section (the reduced-motion setting keeps the jump).
  const stickyInset = Number.parseFloat(getComputedStyle(main).scrollPaddingTop) || 0;
  const sectionGap = stickyInset > 0 ? 12 : 24;
  const top = main.scrollTop + section.getBoundingClientRect().top - main.getBoundingClientRect().top - stickyInset - sectionGap;
  main.scrollTo({ top, behavior: !animate || prefersReducedMotion() ? "auto" : "smooth" });
}

/** Left list of the settings screen: [section id, label]. V410-01: four groups (「開発者向け」 is gone). */
const settingsSections = [
  ["settings-general", "表示"],
  ["settings-audio-midi", "MIDI 入力"],
  ["settings-data", "データ"],
  ["settings-about", "このアプリについて"],
] as const;

function SettingsHeading({ id, label, chapter }: { id: string; label: string; chapter: string }) {
  return (
    <div className="lv-settings-card-head">
      <h2 id={id} className="lv-settings-card-title" tabIndex={id === "settings-data-title" ? -1 : undefined}>{label}</h2>
      <span className="lv-settings-kicker" aria-hidden="true">{chapter}</span>
    </div>
  );
}

/** P23-26 S6: `data-20261111-0930.json` → 「11月11日 9:30」 in this PC's own clock. */
const BACKUP_NAME_PATTERN = /^data-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})\.json$/;

export function readableBackupDate(name: string): string | undefined {
  const match = BACKUP_NAME_PATTERN.exec(name);
  if (!match) return undefined;
  const [, year, month, day, hour, minute] = match as unknown as [string, string, string, string, string, string];
  const at = new Date(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute));
  if (Number.isNaN(at.getTime())) return undefined;
  // A name that only looks like a date (month 13, hour 25) is not one: leave it as the file name.
  if (at.getFullYear() !== Number(year) || at.getMonth() !== Number(month) - 1 || at.getDate() !== Number(day)
    || at.getHours() !== Number(hour) || at.getMinutes() !== Number(minute)) return undefined;
  return `${at.getMonth() + 1}月${at.getDate()}日 ${at.getHours()}:${String(at.getMinutes()).padStart(2, "0")}`;
}

async function writeClipboardText(text: string): Promise<void> {
  if (!navigator.clipboard?.writeText) throw new Error("Clipboard is not available.");
  await navigator.clipboard.writeText(text);
}

function timestampForFile(date: Date): string {
  const year = date.getFullYear();
  const month = (date.getMonth() + 1).toString().padStart(2, "0");
  const day = date.getDate().toString().padStart(2, "0");
  const hour = date.getHours().toString().padStart(2, "0");
  const minute = date.getMinutes().toString().padStart(2, "0");
  return `${year}${month}${day}-${hour}${minute}`;
}

type PendingConfirmation = {
  title: string;
  description: string;
  confirmLabel: string;
} & (
  | { kind: "replace"; action: () => Promise<void> }
  | { kind: "restore"; backupName: string; failed?: boolean }
);

interface SettingsViewProps {
  showRomanNumerals: boolean;
  ideas: SongIdea[];
  backups: ReturnType<typeof defaultVaultStore.getState>["backups"];
  error?: string;
  setShowRomanNumerals: (show: boolean) => void;
  refreshBackups: () => Promise<void>;
  restoreBackup: (backupName: string) => Promise<boolean>;
  exportVault: (path: string) => Promise<boolean>;
  importVault: (path: string, mode: "replace" | "merge") => Promise<boolean>;
  setToast: (toast: string) => void;
  copy: AppCopy;
  liveMidiStore?: StoreApi<LiveMidiStoreState>;
  openAtData?: boolean;
  onDataSectionOpened?: () => void;
}

/** P8.9-08: Settings is a screen (view "settings"), no longer a dialog. Same settings, same behavior. */
export function SettingsView({
  showRomanNumerals,
  ideas,
  backups,
  error,
  setShowRomanNumerals,
  refreshBackups,
  restoreBackup,
  exportVault,
  importVault,
  setToast,
  copy,
  liveMidiStore,
  openAtData,
  onDataSectionOpened,
}: SettingsViewProps) {
  const ui = copy.settingsUi;
  const [dataPath, setDataPath] = useState<string>(ui.dataPathFallback);
  const [importMode, setImportMode] = useState<"replace" | "merge">("merge");
  const [importRequestFailed, setImportRequestFailed] = useState(false);
  // Autosave failures have a retry action in the shared notice; they are not JSON-import errors.
  const importError = importRequestFailed ? ui.importFailed : error === VAULT_AUTOSAVE_FAILURE_MESSAGE ? undefined : error;
  const [showAllBackups, setShowAllBackups] = useState(false);
  const [standardTitleBar, setStandardTitleBar] = useState(loadUseStandardTitleBar);
  const [pendingConfirmation, setPendingConfirmation] = useState<PendingConfirmation>();
  const [confirmationBusy, setConfirmationBusy] = useState(false);
  const [dataOperation, setDataOperation] = useState<"export" | "import">();
  const [currentSection, setCurrentSection] = useState<string>(settingsSections[0][0]);
  const hostRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const confirmationLockRef = useRef(false);
  const dataOperationLockRef = useRef(false);
  const importButtonRef = useRef<HTMLButtonElement>(null);
  const restoreImportFocusOnCancel = useRef(false);
  const midiView = useMidiConnection();
  // P23-26 S6: the counts the adopted design shows beside the location (both come from the loaded Vault).
  const progressionCount = ideas.reduce((total, idea) => total + (idea.progressionBlocks?.length ?? 0), 0);

  useEffect(() => {
    if (!("__TAURI_INTERNALS__" in window)) {
      setDataPath(ui.dataPathFallback);
      return;
    }
    // P23-26 S8: the Vault really lives one level down (the txt-jazz-v3 folder), not at loopvault/data.json.
    void appDataDir().then((path) => setDataPath(`${path}${JAZZ_VAULT_DATA_PATH}`));
  }, [ui.dataPathFallback]);

  // The compact index stays in the same scroll container. Its measured height is both the section
  // jump offset and the browser scroll-padding used when Tab moves to a control in the section.
  useEffect(() => {
    const main = document.getElementById("main-content");
    const host = hostRef.current;
    const nav = navRef.current;
    if (!main || !host || !nav) return;
    let inset = 0;
    const updateCurrentSection = () => {
      const top = main.getBoundingClientRect().top + inset + 40;
      let current = settingsSections[0][0] as string;
      for (const [id] of settingsSections) {
        const section = document.getElementById(id);
        if (section && section.getBoundingClientRect().top <= top) current = id;
      }
      setCurrentSection(current);
    };
    const layout = () => {
      const compact = getComputedStyle(nav).getPropertyValue("--lv-settings-nav-top").trim() === "1";
      const mainPadding = Number.parseFloat(getComputedStyle(main).paddingTop) || 0;
      inset = compact ? Math.ceil(nav.getBoundingClientRect().height + mainPadding) : 0;
      main.style.setProperty("--lv-settings-sticky-inset", `${inset}px`);
      host.style.setProperty("--lv-settings-final-section-min", `${Math.max(0, main.clientHeight - inset - 12)}px`);
      updateCurrentSection();
    };
    layout();
    const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(layout);
    observer?.observe(main);
    observer?.observe(nav);
    main.addEventListener("scroll", updateCurrentSection, { passive: true });
    return () => {
      observer?.disconnect();
      main.style.removeProperty("--lv-settings-sticky-inset");
      main.removeEventListener("scroll", updateCurrentSection);
    };
  }, []);

  useEffect(() => {
    if (!openAtData) return;
    const frame = window.requestAnimationFrame(() => {
      scrollToSection("settings-data", false);
      document.getElementById("settings-data-title")?.focus({ preventScroll: true });
      onDataSectionOpened?.();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [openAtData, onDataSectionOpened]);

  async function runDataOperation<T>(
    operation: "export" | "import",
    action: () => Promise<T>,
  ): Promise<T | undefined> {
    if (dataOperationLockRef.current) return undefined;
    dataOperationLockRef.current = true;
    setDataOperation(operation);
    try {
      return await action();
    } catch (operationError) {
      if (operation === "import") setImportRequestFailed(true);
      else setToast(operationError instanceof Error ? operationError.message : ui.operationFailed);
      return undefined;
    } finally {
      dataOperationLockRef.current = false;
      setDataOperation(undefined);
    }
  }

  async function exportData() {
    if (!("__TAURI_INTERNALS__" in window)) {
      setToast(ui.exportDesktopOnly);
      return;
    }
    const ok = await runDataOperation("export", async () => {
      const target = await saveFileDialog({
        defaultPath: `loopvault-export-${timestampForFile(new Date())}.json`,
        filters: [{ name: "JSON", extensions: ["json"] }],
      });
      if (!target) return undefined;
      return exportVault(target);
    });
    if (ok === undefined) return;
    setToast(ok ? ui.exported : ui.exportFailed);
  }

  async function importData() {
    if (!("__TAURI_INTERNALS__" in window)) {
      setToast(ui.importDesktopOnly);
      return;
    }
    setImportRequestFailed(false);
    const target = await runDataOperation("import", () => openFileDialog({
        multiple: false,
        filters: [{ name: "JSON", extensions: ["json"] }],
      }),
    );
    if (typeof target !== "string") return;
    const runImport = async () => {
      const ok = await runDataOperation(
        "import",
        () => importVault(target, importMode),
      );
      // Failures belong to the import card; a successful import still gets one notice.
      if (ok) setToast(ui.imported);
    };
    if (importMode === "replace") {
      setPendingConfirmation({
        kind: "replace",
        title: ui.replaceTitle,
        description: ui.replaceDescription,
        confirmLabel: ui.replaceConfirm,
        action: runImport,
      });
      return;
    }
    await runImport();
  }

  async function openDataFolder() {
    if (!("__TAURI_INTERNALS__" in window)) {
      setToast(ui.folderDesktopOnly);
      return;
    }
    await invoke("reveal_app_data").catch(() => setToast(ui.folderDesktopOnly));
  }

  async function copyDataPath() {
    try {
      await writeClipboardText(dataPath);
      setToast(ui.copiedPath);
    } catch {
      setToast(ui.copyPathFailed);
    }
  }

  function restore(name: string) {
    setPendingConfirmation({
      kind: "restore",
      backupName: name,
      title: ui.restoreTitle,
      description: ui.restoreConfirm(name),
      confirmLabel: ui.restore,
    });
  }


  async function confirmPendingAction() {
    const confirmation = pendingConfirmation;
    if (!confirmation || confirmationLockRef.current) return;
    confirmationLockRef.current = true;
    setConfirmationBusy(true);
    try {
      if (confirmation.kind === "restore") {
        setPendingConfirmation({ ...confirmation, failed: false });
        if (await restoreBackup(confirmation.backupName) !== true) {
          setPendingConfirmation({ ...confirmation, failed: true });
          return;
        }
        setPendingConfirmation(undefined);
        setToast(ui.restoreDone);
        // A refresh is ancillary: once restore is acknowledged, never present it as failed.
        void refreshBackups().catch(() => undefined);
      } else {
        await confirmation.action();
        setPendingConfirmation(undefined);
      }
    } catch (actionError) {
      if (confirmation.kind === "restore") {
        setPendingConfirmation({ ...confirmation, failed: true });
      } else {
        setToast(actionError instanceof Error ? actionError.message : ui.operationFailed);
      }
    } finally {
      confirmationLockRef.current = false;
      setConfirmationBusy(false);
    }
  }


  return (
    <div ref={hostRef} className="lv-settings-host" data-testid="settings-view">
    <div className="lv-settings">
      <nav ref={navRef} className="lv-settings-nav" aria-label="設定の欄">
        <div className="lv-settings-nav-head">
          <span className="lv-settings-kicker" aria-hidden="true">HD / Settings</span>
          <h1>設定</h1>
        </div>
        {settingsSections.map(([target, label], index) => (
          <button
            key={target}
            type="button"
            className="lv-settings-nav-item"
            data-current={currentSection === target || undefined}
            aria-current={currentSection === target ? "true" : undefined}
            aria-controls={target}
            onClick={() => scrollToSection(target)}
          >
            <span className="lv-settings-nav-index" aria-hidden="true" data-number={`0${index + 1}`} />
            <span className="lv-settings-nav-label">{label}</span>
            {target === "settings-audio-midi" ? (
              <span className="lv-midi-dot" data-midi-kind={midiView.kind} aria-hidden="true" />
            ) : null}
          </button>
        ))}
      </nav>

      <div className="lv-settings-content">
        <section id="settings-general" aria-labelledby="settings-general-title" className="lv-settings-card">
          <SettingsHeading id="settings-general-title" label="表示" chapter="01 / Display" />
          <p className="lv-settings-lead">カードとウィンドウの見え方を設定します。</p>
          <div className="lv-settings-rows">
            <SettingsRow
              title={ui.showDegrees}
              description={ui.showDegreesHelp}
              badge="即時"
              control={(
                <Switch
                  label={ui.showDegrees}
                  data-testid="settings-show-degrees"
                  checked={showRomanNumerals}
                  onChange={setShowRomanNumerals}
                />
              )}
            />
            <SettingsRow
              title="標準のタイトルバーを使う"
              description="Windows の標準のバーに切り替えます。この端末だけに保存します。"
              badge="次回起動"
              control={(
                <Switch
                  label="標準のタイトルバーを使う"
                  data-testid="settings-standard-title-bar"
                  checked={standardTitleBar}
                  onChange={(next) => {
                    setStandardTitleBar(next);
                    saveUseStandardTitleBar(next);
                  }}
                />
              )}
            />
            <SettingsRow title="配色" description="アプリ全体の配色を変更します。" badge="即時" control={<AppSkinField />} />
          </div>
        </section>

        {/* P23-26 S1: 「音と MIDI」 and 「Live MIDI」 are one section. `settings-live-midi` stays inside it. */}
        <section id="settings-audio-midi" aria-labelledby="settings-audio-midi-title" className="lv-settings-card">
          <SettingsHeading id="settings-audio-midi-title" label="MIDI 入力" chapter="02 / MIDI input" />
          <p className="lv-settings-lead">練習と Live MIDI で使う鍵盤です。アプリ全体で 1 つの接続を使います。</p>
          <LiveMidiSettingsSection copy={ui} store={liveMidiStore}>
            <BassPracticeRecordingSettingsSection />
          </LiveMidiSettingsSection>
          <p className="lv-settings-foot">試聴の音色・メトロノーム・音量は、画面の上の帯でいつでも変えられます。</p>
        </section>

        <section id="settings-data" aria-labelledby="settings-data-title" className="lv-settings-card">
          <SettingsHeading id="settings-data-title" label={ui.data} chapter="03 / Deck data" />
          <p className="lv-settings-lead">Deck は、この PC の中の 1 つのファイルに保存しています。</p>
          <div className="lv-settings-path">
            <div className="lv-settings-path-text">
              <b>
                {ui.dataLocation}
                <span className="lv-settings-counts">
                  <span>進行 <b>{progressionCount}</b></span>
                  <span>曲 <b>{ideas.length}</b></span>
                </span>
              </b>
              <TruncText as="code" text={dataPath} />
            </div>
            <Button variant="neutral" size="sm" onClick={() => void openDataFolder()}><FolderOpen aria-hidden="true" size={16} />{ui.openFolder}</Button>
            <Button variant="neutral" size="sm" onClick={() => void copyDataPath()}><Copy aria-hidden="true" size={16} />{ui.copyPath}</Button>
          </div>
          <div className="lv-settings-io">
            <div className="lv-settings-io-card">
              <h3 className="lv-settings-subtitle"><Download aria-hidden="true" size={16} />{ui.exportTitle}</h3>
              <p>{ui.exportDescription}</p>
              <Button
                variant="primary"
                disabled={Boolean(dataOperation)}
                aria-busy={dataOperation === "export"}
                onClick={() => void exportData()}
              >
                <Download aria-hidden="true" size={16} />
                {dataOperation === "export" ? ui.processing : ui.exportButton}
              </Button>
            </div>
            <div className="lv-settings-io-card" data-import-mode={importMode}>
              <h3 className="lv-settings-subtitle"><Upload aria-hidden="true" size={16} />{ui.importTitle}</h3>
              <p>{importMode === "replace" ? "現在の Deck 全体を入れ替えます。読み込み前に確認します。" : "同じデータは新しい更新を優先してまとめます。"}</p>
              <label className="sr-only" htmlFor="settings-import-mode">{ui.importTitle}</label>
              <Select id="settings-import-mode" name="settings-import-mode" wrapperClassName="w-full" className="w-full" disabled={Boolean(dataOperation)} value={importMode} onChange={(event) => setImportMode(event.target.value as "replace" | "merge")}>
                <option value="merge">{ui.importMerge}</option>
                <option value="replace">{ui.importReplace}</option>
              </Select>
              <Button
                ref={importButtonRef}
                variant="primary"
                disabled={Boolean(dataOperation)}
                aria-busy={dataOperation === "import"}
                onClick={() => void importData()}
              >
                <Upload aria-hidden="true" size={16} />
                {dataOperation === "import" ? ui.processing : ui.importButton}
              </Button>
              <p className="sr-only" role="status" aria-live="polite">
                {dataOperation ? ui.processing : ""}
              </p>
              {importError ? <StatusMessage className="mt-3" tone="error" title={importError} /> : null}
            </div>
          </div>
          <div className="lv-settings-backups">
            <div className="lv-settings-backup-head">
              <b>{ui.backups}</b>
              <span>アプリが自動で残した控えです。戻すと、今の Deck と入れ替わります。</span>
              <Button variant="neutral" size="sm" onClick={() => void refreshBackups()}>{ui.refresh}</Button>
            </div>
            <div>
              {backups.length === 0 ? <p className="lv-settings-backup-empty">{ui.noBackups}</p> : null}
              {(showAllBackups ? backups : backups.slice(0, 5)).map((backup, index) => (
                <div key={backup.name} className="lv-settings-backup">
                  <span className="lv-settings-backup-date">
                    {readableBackupDate(backup.name) ?? backup.name}
                    {index === 0 ? <small>いちばん新しい</small> : null}
                  </span>
                  <TruncText as="code" text={backup.name} />
                  <Button variant="neutral" size="sm" onClick={() => restore(backup.name)}><RotateCcw aria-hidden="true" size={16} />{ui.restore}</Button>
                </div>
              ))}
            </div>
            {backups.length > 5 ? (
              <Button variant="ghost" size="sm" className="lv-settings-more" onClick={() => setShowAllBackups((value) => !value)}>
                {showAllBackups ? ui.showLatestFive : ui.showAll}
              </Button>
            ) : null}
            {/* V410-01: only an environment that still has an old key shows this (nothing is drawn otherwise). */}
            <StoredApiKeyRemoval setToast={setToast} />
          </div>
        </section>

        <section id="settings-about" aria-labelledby="settings-about-title" className="lv-settings-card">
          <SettingsHeading id="settings-about-title" label="このアプリについて" chapter="04 / About" />
          <div className="lv-settings-about">
            <svg className="lv-settings-about-logo" viewBox="0 0 120 120" fill="none" aria-hidden="true">
              <circle cx="60" cy="60" r="55" className="lv-settings-record-disc" />
              {[22, 27, 32, 37, 42, 47, 52].map((radius, index) => (
                <circle key={radius} cx="60" cy="60" r={radius} stroke="currentColor" strokeOpacity={index % 2 ? 0.26 : 0.58}
                  strokeDasharray="43 9 88 23" transform={`rotate(${index * 19} 60 60)`} />
              ))}
              <circle cx="60" cy="60" r="17" fill="currentColor" />
              <circle cx="60" cy="60" r="2.6" className="lv-settings-record-disc" />
            </svg>
            <div className="lv-settings-about-text">
              <span className="lv-settings-kicker">HD / {loopVaultBuildInfo.version}</span>
              <b>HarmoDeck</b>
              <span>作曲の引き出しを、自分の耳で集める。</span>
            </div>
          </div>
          <div className="lv-settings-about-facts" data-testid="loop-vault-format-info">
            <div className="lv-settings-about-fact">
              <h3 className="lv-settings-subtitle">アプリ版</h3>
              <span>{loopVaultBuildInfo.version}</span>
            </div>
            <div className="lv-settings-about-fact">
              <h3 className="lv-settings-subtitle">{ui.formatInfo}</h3>
              <span>{ui.appFormat}{"\u3000/\u3000"}{ui.dataFormat}</span>
            </div>
          </div>
          <div className="lv-settings-divider">
            <h3 className="lv-settings-subtitle">音源</h3>
            <p className="lv-settings-about-attribution" data-testid="piano-sample-attribution">
              Salamander Grand Piano V3 by Alexander Holm · CC BY 3.0 · https://creativecommons.org/licenses/by/3.0/
            </p>
          </div>
          {/* V410-01: the build information lives here now (the 「開発者向け」 tab is gone). */}
          <div className="lv-settings-about-build" aria-labelledby="settings-build-title" data-testid="loop-vault-build-info">
            <h3 id="settings-build-title" className="lv-settings-subtitle">ビルドの情報</h3>
            <div className="lv-settings-about-facts">
              <div className="lv-settings-about-fact"><span>{ui.buildCommit(loopVaultBuildInfo.commit)}</span></div>
              <div className="lv-settings-about-fact"><span>{ui.buildDate(loopVaultBuildInfo.builtAt)}</span></div>
            </div>
          </div>
        </section>

      </div>
      <ConfirmDialog
        open={Boolean(pendingConfirmation)}
        title={pendingConfirmation?.title ?? ""}
        description={pendingConfirmation?.description ?? ""}
        errorMessage={pendingConfirmation?.kind === "restore" && pendingConfirmation.failed ? ui.restoreFailed : undefined}
        confirmLabel={pendingConfirmation?.confirmLabel ?? ui.refresh}
        cancelLabel="戻る"
        onCancel={() => {
          restoreImportFocusOnCancel.current = pendingConfirmation?.kind === "replace";
          setPendingConfirmation(undefined);
        }}
        restoreFocusTarget={() => {
          // The async picker can blur the disabled trigger before Modal saves its active element.
          if (!restoreImportFocusOnCancel.current) return undefined;
          restoreImportFocusOnCancel.current = false;
          const button = importButtonRef.current;
          return button?.isConnected && !button.disabled ? button : undefined;
        }}
        onConfirm={() => void confirmPendingAction()}
        tone="danger"
        busy={confirmationBusy}
        busyConfirmLabel={pendingConfirmation?.kind === "replace" ? ui.replaceBusy : undefined}
      />
    </div>
    </div>
  );
}

/** P8.9-03: the AI settings are gone; removing an API key saved for them stays reachable here. */
function StoredApiKeyRemoval({ setToast }: { setToast: (message: string) => void }) {
  const [registered, setRegistered] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isLlmDesktopAvailable()) return;
    void getOpenAiApiKeyStatus().then((status) => setRegistered(status.registered)).catch(() => undefined);
  }, []);

  async function remove() {
    setBusy(true);
    try {
      const status = await deleteOpenAiApiKey();
      setRegistered(status.registered);
      setToast(status.registered ? "API キーを削除できませんでした。" : "保存した API キーを削除しました。");
    } catch {
      setToast("API キーを削除できませんでした。");
    } finally {
      setBusy(false);
    }
  }

  return (
    registered ? <div className="lv-settings-divider" data-testid="stored-api-key-removal">
      <h3 className="lv-settings-subtitle">保存した API キー</h3>
      <p className="mt-1 text-[var(--lv-text-muted)]">
        以前の AI 展開案のために保存した OpenAI の API キーがあります。
      </p>
      <Button
        variant="neutral"
        disabled={busy}
        className="lv-settings-destructive mt-3"
        onClick={() => void remove()}
      >
        <Trash2 aria-hidden="true" size={16} />
        保存した API キーを削除
      </Button>
    </div> : null
  );
}
