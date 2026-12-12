import { appDataDir, join } from "@tauri-apps/api/path";
import { BaseDirectory, exists, mkdir, readFile, remove, stat, writeTextFile } from "@tauri-apps/plugin-fs";
import { openPath } from "@tauri-apps/plugin-opener";
import type { SongIdea } from "../domain/types";
import { canOpenAssetPath } from "../domain/assetSecurity";
import { fingerprintMidiBytes, legacyFingerprintMidiBytes } from "../domain/midi/fingerprint";
import type { LocalMidiSourceIndexEntry } from "../domain/midi/realEvaluation/types";
import { assertMidiByteLength } from "../security/intakeBudgets";

export const evaluationDirectoryRelativePath = "loopvault/evaluation";
/** V434-R1 M-12: the walk stops here; it is a local index, not a corpus reader. */
export const MAX_LOCAL_MIDI_SOURCE_ASSETS = 2000;
const sourceIndexPath = `${evaluationDirectoryRelativePath}/source-index.json`;
const differenceReviewsPath = `${evaluationDirectoryRelativePath}/difference-reviews.jsonl`;
const promotedCorrectionsPath = `${evaluationDirectoryRelativePath}/promoted-corrections.jsonl`;
const realCasesPath = `${evaluationDirectoryRelativePath}/real-midi-cases.jsonl`;
const appData = { baseDir: BaseDirectory.AppData };

export async function openRealEvaluationFolder(): Promise<void> {
  if (!("__TAURI_INTERNALS__" in window)) return;
  await mkdir(evaluationDirectoryRelativePath, { ...appData, recursive: true });
  await openPath(await join(await appDataDir(), evaluationDirectoryRelativePath));
}

export async function deleteDifferenceReviews(): Promise<void> {
  await removeIfExists(differenceReviewsPath);
}

export async function deletePromotedCorrections(): Promise<void> {
  await removeIfExists(promotedCorrectionsPath);
}

export async function deleteRealEvaluationData(): Promise<void> {
  await Promise.all([
    removeIfExists(differenceReviewsPath),
    removeIfExists(promotedCorrectionsPath),
    removeIfExists(realCasesPath),
  ]);
}

export async function rebuildLocalMidiSourceIndex(ideas: readonly SongIdea[]): Promise<number> {
  if (!("__TAURI_INTERNALS__" in window)) return 0;
  const entries: LocalMidiSourceIndexEntry[] = [];
  let visited = 0;
  for (const idea of ideas) {
    for (const asset of idea.assets.filter((item) => item.type === "midi" && item.path)) {
      if (visited >= MAX_LOCAL_MIDI_SOURCE_ASSETS) break;
      // V434-R1 M-12: the path came from an import; only a plain local .mid/.midi is read.
      if (!isSafeLocalMidiPath(asset.path)) continue;
      visited += 1;
      try {
        const details = await stat(asset.path!);
        if (!details.isFile) continue;
        assertMidiByteLength(details.size);
        const bytes = await readFile(asset.path!);
        const shared = {
          assetId: asset.id,
          lastKnownPath: asset.path,
          fileName: fileNameFromPath(asset.path!),
          size: details.size,
          modifiedAt: details.mtime?.toISOString(),
        };
        entries.push(
          { fingerprint: fingerprintMidiBytes(bytes), ...shared },
          { fingerprint: legacyFingerprintMidiBytes(bytes), ...shared },
        );
      } catch {
        // Missing assets stay in the Vault but are omitted from the local index.
      }
    }
  }
  const unique = [...new Map(entries
    .sort((left, right) => left.fingerprint.localeCompare(right.fingerprint) || (left.assetId ?? "").localeCompare(right.assetId ?? ""))
    .map((entry) => [entry.fingerprint, entry])).values()];
  await mkdir(evaluationDirectoryRelativePath, { ...appData, recursive: true });
  await writeTextFile(sourceIndexPath, `${JSON.stringify(unique, null, 2)}\n`, appData);
  return unique.length;
}

/** V434-R1 M-12: a local .mid/.midi the app itself may read (no URL, UNC, traversal, stream or padding). */
export function isSafeLocalMidiPath(path: string | undefined): path is string {
  return Boolean(path && canOpenAssetPath(path) && /\.(mid|midi)$/i.test(path));
}

async function removeIfExists(path: string): Promise<void> {  if (!("__TAURI_INTERNALS__" in window)) return;
  if (await exists(path, appData)) await remove(path, appData);
}

function fileNameFromPath(path: string): string {
  return path.replace(/\\/g, "/").split("/").pop() || "source.mid";
}
