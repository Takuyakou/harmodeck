import { useEffect, useSyncExternalStore } from "react";
import { runtimeHarmonyLabRepository } from "../../../domain/harmonyLab/records";
import type { HarmonyLabFile } from "../../../domain/harmonyLab/types";

type Snapshot = { file: HarmonyLabFile | undefined; error: string | undefined };
let snapshot: Snapshot = { file: undefined, error: undefined };
let pending: Promise<void> | undefined;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
export const harmonyLabSnapshot = () => snapshot;

function publish(next: Snapshot) {
  snapshot = next;
  listeners.forEach((listener) => listener());
}

export function setHarmonyLabFile(file: HarmonyLabFile) {
  // A read started before a successful save must never replace that save.
  pending = undefined;
  if (!snapshot.error && JSON.stringify(file) === JSON.stringify(snapshot.file)) return;
  publish({ file, error: undefined });
}

export function refreshHarmonyLabFile() {
  if (pending) return pending;
  // load also returns the recovered document when the repository restores a backup.
  const request = runtimeHarmonyLabRepository().load().then(async (file) => {
    if (import.meta.env.VITE_P527_E2E_FIXTURE === "1" && new URLSearchParams(location.search).has("slowHarmonyLab")) {
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
    if (pending === request) setHarmonyLabFile(file);
  }, () => {
    if (pending !== request) return;
    pending = undefined;
    if (!snapshot.error) publish({ file: snapshot.file, error: "和声ラボの記録を読めませんでした。この記録はそのまま残しています。" });
  });
  pending = request;
  return request;
}

export function preloadHarmonyLabFile() {
  if (!snapshot.file) return refreshHarmonyLabFile();
}

export function useHarmonyLabFile() {
  const current = useSyncExternalStore(subscribe, harmonyLabSnapshot);
  useEffect(() => { void refreshHarmonyLabFile(); }, []);
  return current;
}

export function resetHarmonyLabFileForTests() {
  pending = undefined;
  publish({ file: undefined, error: undefined });
}
