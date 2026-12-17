import { historyToSavedProgressionBlock, liveHistoryKey } from "../domain/liveMidi/historyImport";
import type { LiveChordHistoryEntry } from "../domain/liveMidi";
import type { SongIdeaDraft } from "../store/vaultStore";

export interface LiveMidiImportRequest {
  startIndex: number;
  endIndex: number;
  ideaId?: string;
  newIdeaTitle?: string;
}

export interface LiveMidiImportAttempt {
  readonly ideaId: string;
  readonly blockId: string;
  readonly capturedAt: string;
  readonly eventIds: readonly string[];
}

export function createLiveMidiImportAttempt(historyLength: number): LiveMidiImportAttempt {
  return {
    ideaId: crypto.randomUUID(),
    blockId: crypto.randomUUID(),
    capturedAt: new Date().toISOString(),
    eventIds: Array.from({ length: historyLength }, () => crypto.randomUUID()),
  };
}

/** Build the same Live MIDI block and new idea metadata as the legacy create+append, without publishing either. */
export function prepareLiveMidiImportDraft(history: readonly LiveChordHistoryEntry[], request: LiveMidiImportRequest, attempt: LiveMidiImportAttempt): SongIdeaDraft | undefined {
  const { startIndex, endIndex } = request;
  const title = request.newIdeaTitle?.trim();
  // The shipping dialog creates a new idea. Existing-idea append has no acknowledged writer.
  if (request.ideaId !== undefined || !title || !Number.isSafeInteger(startIndex) || !Number.isSafeInteger(endIndex)
    || startIndex < 0 || endIndex <= startIndex || endIndex > history.length || attempt.eventIds.length !== history.length) return undefined;
  const block = historyToSavedProgressionBlock(history, startIndex, endIndex, { id: attempt.blockId, capturedAt: attempt.capturedAt });
  if (!block) return undefined;
  const key = liveHistoryKey(history, startIndex, endIndex);
  return {
    title,
    status: "idea",
    ...(key === undefined ? {} : { key }),
    chordMemo: block.summaryText,
    // Live MIDI's recognized events have fixed four-beat timing. Global BPM is audition-only, as before.
    progressionBlock: {
      ...block,
      ...(key === undefined ? {} : { detectedKey: key }),
      chords: block.chords.map((event, index) => ({ ...event, eventId: attempt.eventIds[startIndex + index]! })),
    },
  };
}
