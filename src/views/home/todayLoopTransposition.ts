import { getCanonicalKey } from "../../domain/practiceTransposition/keyCatalog";
import { transposeChordSymbol } from "../../domain/practiceTransposition/transposeChordSymbol";
import type { SavedProgressionBlock } from "../../domain/types";
import { normalizedChordKey, previewNotesOfTimelineItem, resolveTimelineVoicings } from "../../domain/voicing";
import type { KeyMode } from "./homeKeys";

/** A disposable listening/export view. The saved progression and all its MIDI never change. */
export function transposeTodayLoop(block: SavedProgressionBlock, sourcePc: number, targetPc: number, mode: KeyMode): SavedProgressionBlock | undefined {
  if (sourcePc === targetPc) return block;
  const sourceKey = getCanonicalKey(sourcePc, mode);
  const targetKey = getCanonicalKey(targetPc, mode);
  const notesById = resolveTimelineVoicings(block.chords, Boolean(block.textSource));
  const notes = block.chords.map(item => previewNotesOfTimelineItem(item, notesById));
  const all = notes.flat();
  const delta = ((targetPc - sourcePc + 18) % 12) - 6;
  const shift = [delta, delta + 12, delta - 12].find(candidate =>
    all.every(pitch => pitch + candidate >= 0 && pitch + candidate <= 127));
  if (shift === undefined) return undefined;
  return {
    ...block,
    detectedKey: targetKey.labels.en,
    chords: block.chords.map((item, index) => {
      if (item.chord.label === "N.C.") return item;
      const chord = transposeChordSymbol(item.chord, sourceKey, targetKey);
      const moved = notes[index]!.map(pitch => pitch + shift);
      return {
        ...item,
        eventId: item.eventId ?? `today-loop-transposed-${index}`,
        chord,
        voicingMemory: {
          playbackChoice: "CUSTOM",
          practiceVoicingOverride: {
            schemaVersion: 1,
            source: "manual",
            representation: "simultaneous-voicing",
            capturedForChordKey: normalizedChordKey(chord),
            capturedForChordLabel: chord.label,
            midiNotes: moved,
          },
        },
      };
    }),
  };
}
