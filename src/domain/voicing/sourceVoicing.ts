import type { ChordTimelineItem, MidiProgressionAnalysis, VoicingSnapshot } from "../types";
import type { MidiSongData, Voice } from "../midi/types";
import { beatsPerBar } from "../midi/timing";
import { extractVoicing } from "./extractVoicing";
import { voicingCompatibility } from "./compatibility";
import { filterRelativeSupportMelodyContamination } from "./relativeSupportMelodyFilter";

export const phase5MelodyFilterOptions = {
  minimumRoleConfidence: 0.65,
  minimumSupportPitchCount: 1,
  minimumCoverageRatio: 0.25,
  minimumSupportBeats: 0.2,
} as const;

/**
 * Source voicing shared by the capture preview and the save path.
 *
 * Before this existed, a candidate was auditioned with a generated voicing and
 * only picked up the original MIDI voicing once it was saved, so the chord the
 * user chose was not the chord they had heard. Both paths now call the same
 * function, which is what keeps the two identical.
 */
export const sourceVoicingExtractorVersion = "phase4-source-voicing-v1";

export interface SourceVoicingContext {
  analysis: MidiProgressionAnalysis | undefined;
  sourceData: MidiSongData | undefined;
  sourceVoices: Voice[] | undefined;
  accuracyFirst?: {
    melodyContaminationFilter?: boolean;
  };
  /** P17-02: the original-MIDI span to read instead of the item's own (screen) bars. */
  position?: { startBeat: number; endBeat: number };
}

/**
 * Cache key per event.
 *
 * Includes the analysed file, the exact sounding range (the original-MIDI span when one is given), the whole
 * chord being voiced (tensions, omissions and the altered mark too), the melody filter and the extractor
 * version, so editing a chord invalidates its entry instead of replaying the voicing of the chord it replaced.
 * V433 review #24: the key lacked the tensions, the span and the filter.
 */
export function sourceVoicingCacheKey(
  item: Pick<ChordTimelineItem, "bar" | "beat" | "durationBeats" | "chord">,
  fingerprint: string | undefined,
  context?: Pick<SourceVoicingContext, "accuracyFirst" | "position">,
): string {
  return [
    fingerprint ?? "no-fingerprint",
    item.bar,
    item.beat,
    item.durationBeats,
    context?.position ? `${context.position.startBeat}-${context.position.endBeat}` : "-",
    item.chord.root,
    item.chord.quality,
    item.chord.bass ?? "-",
    [...item.chord.tensions].sort().join(",") || "-",
    [...(item.chord.omissions ?? [])].sort().join(",") || "-",
    item.chord.altered ? "alt" : "-",
    context?.accuracyFirst?.melodyContaminationFilter ? "melody-filter" : "-",
    sourceVoicingExtractorVersion,
  ].join("|");
}

/** V433 review #24: only the extracted voicing is cached; each item keeps its own playback choice. */
export type SourceVoicingCache = Map<string, VoicingSnapshot | undefined>;

export function attachSourceVoicing<T extends ChordTimelineItem>(
  item: T,
  context: SourceVoicingContext,
  cache?: SourceVoicingCache,
): T {
  const { analysis, sourceData, sourceVoices } = context;
  if (!analysis || !sourceData) return item;

  const key = cache ? sourceVoicingCacheKey(item, analysis.sourceFingerprint, context) : undefined;
  const snapshot = key && cache?.has(key) ? cache.get(key) : extractSourceSnapshot(item, context, analysis, sourceData, sourceVoices);
  if (key && !cache?.has(key)) cache?.set(key, snapshot);
  if (!snapshot) return item;

  const voicingMemory = {
    ...item.voicingMemory,
    sourceVoicing: snapshot,
    ...(item.voicingMemory?.playbackChoice === undefined
      && voicingCompatibility(snapshot, item.chord) === "compatible"
      ? { playbackChoice: "SOURCE" as const }
      : {}),
  };
  return { ...item, voicingMemory };
}

function extractSourceSnapshot(
  item: ChordTimelineItem,
  context: SourceVoicingContext,
  analysis: MidiProgressionAnalysis,
  sourceData: MidiSongData,
  sourceVoices: Voice[] | undefined,
): VoicingSnapshot | undefined {
  const meter = beatsPerBar(analysis.timeSignature);
  const startBeat = context.position?.startBeat ?? (item.bar - 1) * meter + item.beat - 1;
  const endBeat = context.position?.endBeat ?? startBeat + item.durationBeats;
  const extractionInput = {
    chord: item.chord,
    segment: { startBeat, endBeat },
    notes: sourceData.notes,
    ticksPerBeat: sourceData.ticksPerBeat,
    voices: sourceVoices,
  };
  const filteredNotes = context.accuracyFirst?.melodyContaminationFilter
    ? filterRelativeSupportMelodyContamination(
        extractionInput,
        phase5MelodyFilterOptions,
      ).notes
    : extractionInput.notes;
  return extractVoicing({ ...extractionInput, notes: filteredNotes }).snapshot;
}

export function attachSourceVoicings<T extends ChordTimelineItem>(
  items: readonly T[],
  context: SourceVoicingContext,
  cache?: SourceVoicingCache,
): T[] {
  return items.map((item) => attachSourceVoicing(item, context, cache));
}

/** Whether an event will actually play from the original MIDI. */
export function hasSourceVoicing(item: ChordTimelineItem): boolean {
  return item.voicingMemory?.sourceVoicing !== undefined;
}
