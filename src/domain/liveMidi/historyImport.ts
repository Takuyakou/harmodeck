import { resolveImportKey } from "../importKeyResolution";
import type { SavedProgressionBlock } from "../types";
import type { LiveChordHistoryEntry } from "./types";

export interface LiveHistoryImportContext {
  id: string;
  capturedAt: string;
}

export function historyToSavedProgressionBlock(
  history: readonly LiveChordHistoryEntry[],
  startIndex: number,
  endIndex: number,
  context: LiveHistoryImportContext,
): SavedProgressionBlock | undefined {
  const start = Math.max(0, Math.trunc(startIndex));
  const end = Math.min(history.length, Math.trunc(endIndex));
  const selected = history.slice(start, end);
  if (selected.length === 0) return undefined;

  return {
    id: context.id,
    origin: "live-midi",
    startBar: 1,
    endBar: selected.length,
    lengthBars: selected.length,
    summaryText: selected.map((entry) => entry.label).join(" - "),
    chords: selected.map((entry, index) => ({
      bar: index + 1,
      beat: 1,
      durationBeats: 4,
      chord: entry.chord,
      confidence: 0,
      alternatives: [],
      warnings: [],
    })),
    tags: [],
    capturedAt: context.capturedAt,
    analyzerVersion: "live-chord-v1",
    sourceAnalyzerVersion: "live-chord-v1",
    userEdited: false,
    userVerified: false,
  };
}

/**
 * V434-RUN E: the key the played chords settle on, from the same chords and the same 4-beat lengths the mini
 * window shows and the save uses (`resolveImportKey`'s automatic rule). Undefined while 未確定.
 */
export function liveHistoryKey(
  history: readonly LiveChordHistoryEntry[],
  startIndex: number,
  endIndex: number,
): string | undefined {
  const selected = history.slice(Math.max(0, Math.trunc(startIndex)), Math.min(history.length, Math.trunc(endIndex)));
  if (selected.length === 0) return undefined;
  return resolveImportKey({
    chords: selected.map((entry) => entry.chord),
    durations: selected.map(() => 4),
  }).key;
}
