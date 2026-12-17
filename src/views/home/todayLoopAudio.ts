import type { MidiPreviewNote, PreviewSound } from "../../audio/chordPreview";
import type { PlaybackRequest } from "../../audio/playbackController";
import { beatsPerBar } from "../../domain/midi";
import type { SavedProgressionBlock } from "../../domain/types";
import { previewNotesOfTimelineItem, resolveTimelineVoicings } from "../../domain/voicing";

/** Use saved voicings and the same beat origin as Home's roll, without restarting on a BPM change. */
export function todayLoopRequest(block: SavedProgressionBlock, bpm: number, sound: PreviewSound, fromBeat = 0, clicks?: () => boolean): PlaybackRequest {
  const meter = beatsPerBar(block.timeSignature);
  const beatOf = (item: SavedProgressionBlock["chords"][number]) => (item.bar - 1) * meter + item.beat - 1;
  const chords = [...block.chords].filter((item) =>
    Number.isFinite(beatOf(item)) && Number.isFinite(item.durationBeats) && item.durationBeats > 0
  ).sort((a, b) => beatOf(a) - beatOf(b));
  const firstBeat = chords.length ? beatOf(chords[0]!) : 0;
  const voicings = resolveTimelineVoicings(block.chords, Boolean(block.textSource));
  const notes: MidiPreviewNote[] = [];
  const lastByPitch = new Map<number, MidiPreviewNote>();
  for (const item of chords) {
    const startBeat = beatOf(item) - firstBeat;
    for (const pitch of new Set(previewNotesOfTimelineItem(item, voicings))) {
      const previous = lastByPitch.get(pitch);
      // A stale overlapping release must never cut a still-held pitch. Adjacent attacks still re-articulate.
      const end = startBeat + item.durationBeats;
      if (previous && previous.startBeat + previous.durationBeats > startBeat + 1e-7) {
        previous.durationBeats = Math.max(previous.durationBeats, end - previous.startBeat);
      } else {
        const note = { pitch, startBeat, durationBeats: item.durationBeats, velocity: 89 };
        notes.push(note);
        lastByPitch.set(pitch, note);
      }
    }
  }
  const offset = Number.isFinite(fromBeat) ? Math.max(0, fromBeat) : 0;
  return { type: "notes", dynamicTempo: true, bpm, sound,
    ...(clicks ? { click: { enabled: clicks, beatsPerBar: meter, originBeat: firstBeat + offset } } : {}),
    notes: offset === 0 ? notes : notes.flatMap(note => {
    const endBeat = note.startBeat + note.durationBeats;
    if (endBeat <= offset) return [];
    const startBeat = Math.max(0, note.startBeat - offset);
    return [{ ...note, startBeat, durationBeats: endBeat - offset - startBeat }];
  }) };
}
