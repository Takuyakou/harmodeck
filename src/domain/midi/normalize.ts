import type {
  MidiSongData, NormalizedTimedNote, NoteSegmentOverlap, SegmentRange, TimedNote,
} from "./types";
import { beatsPerBar } from "./timing";

export function normalizeNotes(data: MidiSongData): NormalizedTimedNote[] {
  // V433 F: the same result as before, without the per-note scans (a 250,000-note file with the
  // sustain pedal took about a minute): each pitch's onsets and each track/channel's pedal events
  // are sorted once and searched by halves.
  const byTrackPitch = new Map<string, TimedNote[]>();
  for (const note of data.notes) {
    const key = noteIdentity(note);
    const list = byTrackPitch.get(key);
    if (list) list.push(note);
    else byTrackPitch.set(key, [note]);
  }
  const onsetsByIdentity = new Map<string, number[]>();
  for (const [key, notes] of byTrackPitch) {
    onsetsByIdentity.set(key, notes.map((note) => note.startTick).sort((a, b) => a - b));
  }
  const pedals = pedalIndex(data);
  const tracks = new Map<number, MidiSongData["tracks"][number]>();
  for (const track of data.tracks) if (!tracks.has(track.index)) tracks.set(track.index, track);
  const deduplicated = [...byTrackPitch.values()].flatMap((notes) => deduplicate(notes));
  const lastBeat = data.totalBars * beatsPerBar(data.timeSignature);
  return deduplicated.map((note) => {
    const track = tracks.get(note.trackIndex);
    const startBeat = note.startTick / data.ticksPerBeat;
    const endBeat = (note.startTick + note.durationTick) / data.ticksPerBeat;
    const onsets = onsetsByIdentity.get(noteIdentity(note)) ?? [];
    const after = firstIndexAfter(onsets, (tick) => tick, note.startTick);
    const nextOnset = after < onsets.length ? onsets[after] : undefined;
    const releaseTick = sustainReleaseTick(
      pedals,
      note.trackIndex,
      note.channel,
      note.startTick + note.durationTick,
    );
    const sustainedTick = Math.min(
      releaseTick ?? note.startTick + note.durationTick,
      nextOnset ?? Number.POSITIVE_INFINITY,
      lastBeat * data.ticksPerBeat,
    );
    return {
      ...note,
      sourceTrackIndex: note.trackIndex,
      ...(track?.program !== undefined ? { program: track.program } : {}),
      ...(track?.name ? { trackName: track.name } : {}),
      isDrum: note.channel === 9 || track?.roleHint === "percussion",
      startBeat,
      endBeat,
      sustainedEndBeat: Math.max(endBeat, sustainedTick / data.ticksPerBeat),
    };
  }).sort((a, b) => a.startBeat - b.startBeat
    || a.pitch - b.pitch
    || a.trackIndex - b.trackIndex
    || (a.channel ?? -1) - (b.channel ?? -1));
}

export function overlapWithSegment(note: NormalizedTimedNote, segment: SegmentRange): NoteSegmentOverlap {
  const overlapBeats = Math.max(
    0,
    Math.min(note.sustainedEndBeat, segment.endBeat) - Math.max(note.startBeat, segment.startBeat),
  );
  return {
    note,
    overlapBeats,
    overlapRatio: segment.endBeat <= segment.startBeat ? 0 : overlapBeats / (segment.endBeat - segment.startBeat),
  };
}

interface PedalTimeline {
  readonly ticks: number[];
  readonly values: number[];
  /** For each index, the first index at or after it whose value is below half (pedal up), else the length. */
  readonly nextUp: number[];
}

function pedalIndex(data: MidiSongData): Map<string, PedalTimeline> {
  const grouped = new Map<string, MidiSongData["controlChanges"][number][]>();
  for (const event of data.controlChanges) {
    if (event.number !== 64) continue;
    const key = pedalKey(event.trackIndex, event.channel);
    const list = grouped.get(key);
    if (list) list.push(event);
    else grouped.set(key, [event]);
  }
  const index = new Map<string, PedalTimeline>();
  for (const [key, events] of grouped) {
    // Stable, as before: equal ticks keep the file's order.
    const sorted = [...events].sort((a, b) => a.tick - b.tick);
    const ticks = sorted.map((event) => event.tick);
    const values = sorted.map((event) => event.value);
    const nextUp = new Array<number>(sorted.length);
    let next = sorted.length;
    for (let position = sorted.length - 1; position >= 0; position -= 1) {
      if (values[position] < 0.5) next = position;
      nextUp[position] = next;
    }
    index.set(key, { ticks, values, nextUp });
  }
  return index;
}

function sustainReleaseTick(
  pedals: Map<string, PedalTimeline>,
  trackIndex: number,
  channel: number | undefined,
  noteEndTick: number,
): number | undefined {
  const timeline = pedals.get(pedalKey(trackIndex, channel));
  if (!timeline) return undefined;
  const after = firstIndexAfter(timeline.ticks, (tick) => tick, noteEndTick);
  if (after === 0) return undefined;
  if (timeline.values[after - 1] < 0.5) return undefined;
  const up = after < timeline.ticks.length ? timeline.nextUp[after] : timeline.ticks.length;
  return up < timeline.ticks.length ? timeline.ticks[up] : undefined;
}

/** The first position whose value is greater than `limit` in an ascending list (the length when none is). */
function firstIndexAfter<T>(list: readonly T[], valueOf: (entry: T) => number, limit: number): number {
  let low = 0;
  let high = list.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (valueOf(list[middle]) > limit) high = middle;
    else low = middle + 1;
  }
  return low;
}

function pedalKey(trackIndex: number, channel: number | undefined): string {
  return `${trackIndex}:${channel ?? "unknown"}`;
}

function deduplicate(notes: TimedNote[]): TimedNote[] {
  return [...notes].sort((a, b) => a.startTick - b.startTick || b.durationTick - a.durationTick)
    .filter((note, index, sorted) => index === 0 || Math.abs(note.startTick - sorted[index - 1].startTick) > 1);
}

function noteIdentity(note: TimedNote): string {
  return `${note.trackIndex}:${note.channel ?? "unknown"}:${note.pitch}`;
}
