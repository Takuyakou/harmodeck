// P8.9-02: the app's screen routing, split out of App.tsx (audit §1).
// Owns which screen is shown, the selected Idea / progression, and the
// "leave with unsaved progression edits?" guard.
import { useCallback, useEffect, useRef, useState } from "react";
import type { AppView } from "../components/AppShell";

export interface ProgressionSelection {
  ideaId: string;
  blockId: string;
}

export interface UseAppNavigationOptions {
  /** Runs inside the leave guard just before the view changes (e.g. clear transient practice state). */
  onNavigate?: (nextView: AppView, previousView: AppView) => void;
  /** While Capture is committing, do not replace the already confirmed route. */
  beforeCaptureNavigation?: () => boolean;
}

export function useAppNavigation(options: UseAppNavigationOptions = {}) {
  const [view, setView] = useState<AppView>("home");
  const [selectedId, setSelectedId] = useState<string>();
  const [selectedProgression, setSelectedProgression] = useState<ProgressionSelection>();
  const [progressionDetailDirty, setProgressionDetailDirty] = useState(false);
  // P10.0-06: the correction workspace keeps its edits only while it is shown (count of unsaved operations).
  const [captureWorkspaceDirty, setCaptureWorkspaceDirty] = useState(0);
  const [pendingProgressionLeave, setPendingProgressionLeave] = useState<(() => void)>();
  const progressionLeaveInvoker = useRef<HTMLElement | null>(null);
  const progressionSaveRef = useRef<(() => Promise<boolean>) | undefined>();
  const setProgressionSave = useCallback((save: (() => Promise<boolean>) | undefined) => { progressionSaveRef.current=save; },[]);
  const saveProgression = () => progressionSaveRef.current?.() ?? false;
  const onNavigateRef = useRef(options.onNavigate);
  onNavigateRef.current = options.onNavigate;
  // P26 C9e: the Vault's chosen row, and whether the progression page was showing when the Vault was left.
  const vaultRowRef = useRef<string>();
  const leftVaultOnProgression = useRef(false);
  useEffect(() => {
    if (view === "progression-detail") leftVaultOnProgression.current = true;
    else if (view === "library" || view === "detail") leftVaultOnProgression.current = false;
  }, [view]);

  function requestProgressionLeave(action: () => void) {
    if (view === "capture" && options.beforeCaptureNavigation?.() === false) return;
    if ((view === "progression-detail" && progressionDetailDirty) || (view === "capture" && captureWorkspaceDirty > 0)) {
      progressionLeaveInvoker.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setPendingProgressionLeave(() => action);
      return;
    }
    action();
  }

  function navigateTo(nextView: AppView, beforeNavigate?: () => void) {
    requestProgressionLeave(() => {
      beforeNavigate?.();
      onNavigateRef.current?.(nextView, view);
      setView(nextView);
    });
  }

  /** P26 C9e: the left nav's Vault. From outside the Vault it reopens the progression page that was left; inside, the list. */
  function openVaultFromNav() {
    const inVault = view === "library" || view === "detail" || view === "progression-detail";
    navigateTo(!inVault && leftVaultOnProgression.current && selectedProgression ? "progression-detail" : "library");
  }

  function openProgression(ideaId: string, blockId: string) {
    setSelectedId(ideaId);
    setSelectedProgression({ ideaId, blockId });
    setView("progression-detail");
  }

  return {
    saveProgression,
    setProgressionSave,
    view,
    setView,
    selectedId,
    setSelectedId,
    selectedProgression,
    setSelectedProgression,
    progressionDetailDirty,
    setProgressionDetailDirty,
    captureWorkspaceDirty,
    setCaptureWorkspaceDirty,
    pendingProgressionLeave,
    setPendingProgressionLeave,
    progressionLeaveInvoker,
    requestProgressionLeave,
    navigateTo,
    openVaultFromNav,
    vaultRowRef,
    openProgression,
  };
}
