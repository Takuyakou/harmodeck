/** V420-CD: Custom Drill's entrance — list, create, calibration and the stage. */
import { useCallback, useEffect, useRef, useState } from "react";
import { usePreviewSound } from "../../components/PreviewSoundProvider";
import type { NotificationTone } from "../../components/notifications";
import { runtimeCustomDrillRepository, type CustomDrillFile, type CustomDrillRepository } from "../../domain/customDrill/records";
import type { DrillListFilter } from "../../domain/customDrill/progress";
import { useDojoMidi } from "../chord-dojo/useDojoMidi";
import "../chord-dojo/chord-dojo.css";
import "../chord-dojo/harmony-lab/harmonyLab.css";
import "./customDrill.css";
import { DrillCalibrateScreen } from "./DrillCalibrateScreen";
import { DrillCreateScreen } from "./DrillCreateScreen";
import { DrillListScreen } from "./DrillListScreen";
import { DrillStageScreen } from "./DrillStageScreen";
import type { DrillVaultProgression } from "../../domain/customDrill/vaultChart";
import type { TextIntakeSeed } from "../../domain/customDrill/intake";
import { useScreenMenu } from "../../components/AppShell";
const EMPTY_VAULT_PROGRESSIONS: readonly DrillVaultProgression[] = [];

type Screen =
  | { readonly kind: "list" }
  | { readonly kind: "create" }
  | { readonly kind: "calibrate"; readonly returnTo: Screen }
  | { readonly kind: "stage"; readonly id: string };

export function CustomDrillView({ homeRequest, setToast, vaultProgressions = EMPTY_VAULT_PROGRESSIONS, onOpenTextIntake }: { homeRequest: number; setToast: (message?: string, tone?: NotificationTone) => void; vaultProgressions?: readonly DrillVaultProgression[]; onOpenTextIntake?: (seed: TextIntakeSeed) => void }) {
  const [screen, setScreen] = useState<Screen>({ kind: "list" });
  // V433 U23: the header's name goes back here only from an inner screen.
  useScreenMenu(screen.kind === "list");
  const [file, setFile] = useState<CustomDrillFile>();
  const [error, setError] = useState<string>();
  const [filter, setFilter] = useState<DrillListFilter>("all");
  const repositoryRef = useRef<CustomDrillRepository>();
  const repository = repositoryRef.current ?? (repositoryRef.current = runtimeCustomDrillRepository());
  const firstRequest = useRef(homeRequest);
  const midi = useDojoMidi(screen.kind === "stage" || screen.kind === "calibrate");
  const { sound } = usePreviewSound();

  useEffect(() => {
    let live = true;
    void repository.load().then((loaded) => {
      if (!live) return;
      setFile(loaded);
      if (Object.keys(loaded.entries).length === 0) setScreen({ kind: "create" });
    }).catch((reason: unknown) => {
      if (live) setError(reason instanceof Error ? reason.message : "Custom Drill の記録を読めませんでした。");
    });
    return () => { live = false; };
  }, [repository]);

  useEffect(() => {
    if (homeRequest !== firstRequest.current) setScreen({ kind: "list" });
  }, [homeRequest]);

  const update = useCallback((next: CustomDrillFile) => setFile(next), []);
  const fail = useCallback((reason: unknown) => setToast(reason instanceof Error ? reason.message : "できませんでした", "error"), [setToast]);

  const openStage = useCallback((id: string) => setScreen({ kind: "stage", id }), []);

  const content = (() => {
    if (error) return <section className="dojo hl cd"><p role="alert" className="hl-muted" data-testid="cd-load-error">{error}</p></section>;
    if (!file) return <section className="dojo hl cd"><p className="hl-muted">読み込んでいます…</p></section>;
    if (screen.kind === "create") {
      return <DrillCreateScreen
        repository={repository}
        sound={sound}
        setToast={setToast}
        vaultProgressions={vaultProgressions}
        {...(onOpenTextIntake ? { onOpenTextIntake } : {})}
        onBack={() => setScreen({ kind: "list" })}
        onSaved={(id) => { void repository.load().then((next) => { setFile(next); openStage(id); }).catch(fail); }}
      />;
    }
    if (screen.kind === "calibrate") {
      return <DrillCalibrateScreen
        connected={midi.connected}
        sound={sound}
        returnLabel={screen.returnTo.kind === "stage" ? "練習へ戻る" : "一覧へ戻る"}
        onBack={() => setScreen(screen.returnTo)}
        onSave={(result) => {
          void repository.saveCalibration(result).then((next) => { setFile(next); setToast("タイミング合わせを保存しました", "success"); }).catch(fail);
        }}
      />;
    }
    if (screen.kind === "stage") {
      const entry = file.entries[screen.id];
      if (!entry) { setScreen({ kind: "list" }); return null; }
      return <DrillStageScreen
        entry={entry}
        file={file}
        repository={repository}
        sound={sound}
        connected={midi.connected}
        setToast={setToast}
        onBack={() => setScreen({ kind: "list" })}
        onFile={update}
        vaultProgressions={vaultProgressions}
      />;
    }
    return <DrillListScreen
      file={file}
      now={new Date()}
      filter={filter}
      onFilter={setFilter}
      onNew={() => setScreen({ kind: "create" })}
      onOpen={openStage}
      onCalibrate={() => setScreen({ kind: "calibrate", returnTo: { kind: "list" } })}
      onDelete={(id) => { void repository.deletePack(id).then(update).catch(fail); }}
      onRestore={() => { void repository.restoreSamples().then(update).catch(fail); }}
      setToast={setToast}
    />;
  })();

  return <div data-testid="custom-drill">{content}</div>;
}
