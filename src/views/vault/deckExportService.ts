/**
 * V433 U18: the Tauri side of the Deck's 「書き出す」. The destination folder is chosen with the system dialog;
 * the new `HarmoDeck 書き出し …` folder, its ` (2)` name and the files themselves are made by the Rust command
 * `export_progression_bundle` (the `fs` scope only covers AppData, so the check-and-create must happen in Rust).
 */
import { open as showOpenDialog } from "@tauri-apps/plugin-dialog";
import { invoke } from "@tauri-apps/api/core";
import type { DeckExportFile, DeckExportPlan } from "./deckExport";

export interface DeckExportBundleResult {
  folderPath: string;
  fileCount: number;
  totalBytes: number;
}

export interface DeckExportDependencies {
  /** The directory picker (`directory: true`); `null` when the person cancels. */
  chooseDirectory(): Promise<string | null>;
  write(parentDir: string, files: readonly DeckExportFile[]): Promise<DeckExportBundleResult>;
  /** V433 FIX1: open the folder the export made — Rust remembered it, no path crosses from the webview. */
  openLastFolder(): Promise<void>;
}

export type DeckExportWriteOutcome =
  | { status: "cancelled" }
  | { status: "written"; result: DeckExportBundleResult };

const defaultDependencies: DeckExportDependencies = {
  async chooseDirectory() {
    const selected = await showOpenDialog({
      directory: true,
      multiple: false,
      title: "書き出し先のフォルダを選ぶ",
    });
    return typeof selected === "string" ? selected : null;
  },
  write(parentDir, files) {
    // V433 U18 §4: JSON travels as text, MIDI as Base64; the Rust side decides the new folder's name.
    return invoke<DeckExportBundleResult>("export_progression_bundle", { parentDir, files });
  },
  async openLastFolder() {
    // V433 FIX1: the opener plugin's JS scope does not include the chosen folder, so opening it is Rust's job.
    await invoke("open_last_export_folder");
  },
};

/** V433 U18 §2-2/§2-3: choose the destination and write the bundle into a new folder there. */
export async function writeDeckExport(
  plan: DeckExportPlan,
  dependencies: DeckExportDependencies = defaultDependencies,
): Promise<DeckExportWriteOutcome> {
  const parentDir = await dependencies.chooseDirectory();
  if (!parentDir) return { status: "cancelled" };
  const result = await dependencies.write(parentDir, plan.files);
  return { status: "written", result };
}

/** V433 U18 §2-4 / V433 FIX1: the toast's 「開く」. */
export async function openLastDeckExportFolder(
  dependencies: Pick<DeckExportDependencies, "openLastFolder"> = defaultDependencies,
): Promise<void> {
  await dependencies.openLastFolder();
}
