import type { PreviewSound } from "../../audio/chordPreview";
import { getLastPreviewStartInfo } from "../../audio/chordPreview";
import { playbackController, type PlayingSource } from "../../audio/playbackController";
import { audibleElapsedAt } from "../../audio/useAudibleElapsed";
import type { ChordTimelineItem, SavedProgressionBlock } from "../../domain/types";
import { timelineIndexAt } from "../home/timelinePlayhead";
import { previewRequestOf } from "./progressionPreviewRequest";

/**
 * V431s D: the Vault list and the Voicing Loop picker play their ▶ at the header's common BPM, and their line,
 * light and roll count at that same value. This file holds the one piece both screens share: what to do when
 * the common BPM changes while a progression is playing.
 *
 * The sound is restarted from the head of the chord it is sounding, at the new BPM, on the same source (the
 * editor does the same). The line must not keep counting the old playback at the new speed: it reads the new
 * playback's own booking time (`usePlaybackStartInfo`) and starts from the chord the restart began at.
 */
export interface CommonBpmRestart {
  /** `kind:id` of the restarted source. */
  readonly key: string;
  /** The controller's `startedAt` of the restarted playback; a later play of the same source does not match. */
  readonly startedAt: number;
  /** The chord (index in the block) the restart began at. */
  readonly fromChord: number;
}

export function playbackKey(source: PlayingSource): string {
  return `${source.kind}:${source.id}`;
}

const beatOf = (item: ChordTimelineItem, beatsPerBar: number) => (item.bar - 1) * beatsPerBar + (item.beat - 1);

/**
 * The chord of `timeline` sounding `elapsedMs` after its first chord's head; `fromChord` is the chord a previous
 * restart began at (the request timeline is the block's tail from there).
 */
export function soundingChordAt(
  elapsedMs: number,
  timeline: readonly ChordTimelineItem[],
  bpm: number,
  beatsPerBar: number,
  fromChord = 0,
): number | undefined {
  const index = timelineIndexAt(elapsedMs, timeline, bpm, beatsPerBar);
  return index < 0 ? undefined : fromChord + index;
}

/**
 * The chord of the playing timeline that sounds now, counted from the block's first chord.
 *
 * The request timeline is the block's chords, or the tail a previous restart left; `fromChord` is that tail's
 * first chord. `undefined` when no timeline is playing or the last chord has already been passed.
 */
export function soundingChordIndex(fromChord: number): number | undefined {
  const state = playbackController.getState();
  const request = state.request;
  if (state.status !== "playing" || state.startedAt === undefined || request?.type !== "timeline") return undefined;
  const timeline = request.timeline;
  if (!timeline.length) return undefined;
  const bpm = request.bpm ?? 96;
  const beatsPerBar = request.beatsPerBar ?? 4;
  const firstBeat = Math.min(...timeline.map((item) => beatOf(item, beatsPerBar)));
  const lastBeat = Math.max(...timeline.map((item) => beatOf(item, beatsPerBar) + item.durationBeats));
  const spanMs = Math.max(0, (lastBeat - firstBeat) * 60_000 / Math.max(1, bpm));
  // The booking time the screen follows; the global belongs to the playback that is playing, since a newer
  // start would have replaced it. A value from another playback lands outside the span and falls back.
  const start = getLastPreviewStartInfo();
  const at = audibleElapsedAt(state.startedAt, start?.audioStartTime);
  const elapsedMs = at.ms >= 0 && at.ms <= spanMs + 1_000
    ? at.ms
    : Math.max(0, performance.now() - state.startedAt);
  return soundingChordAt(elapsedMs, timeline, bpm, beatsPerBar, fromChord);
}

/** The chord a restart began at, while that restarted playback is still the one playing; 0 otherwise. */
export function restartedFromChord(
  restart: CommonBpmRestart | undefined,
  source: PlayingSource,
  startedAt: number | undefined,
): number {
  return restart !== undefined && restart.key === playbackKey(source) && restart.startedAt === startedAt
    ? restart.fromChord
    : 0;
}

/**
 * Restarts the playing timeline from the chord it is sounding, at `bpm`, on the same source. Returns false when
 * no timeline of this screen is playing. `onStarted` receives the restart once the new playback announced its
 * own booking time; the line and the roll then count from `fromChord`.
 *
 * V431z2 §2-1: only a playback that is already sounding is restarted (the author changes the common BPM while it
 * plays). A playback still `starting` has not sounded yet: restarting it would play it twice and put the sound
 * after the booking it announced.
 */
export function restartPlayingTimeline(
  block: SavedProgressionBlock,
  bpm: number,
  sound: PreviewSound,
  fromChord: number,
  onStarted: (restart: CommonBpmRestart) => void,
  onError: (error: unknown) => void,
): boolean {
  const state = playbackController.getState();
  const source = state.source;
  if (source === undefined || state.request?.type !== "timeline") return false;
  const chord = state.status === "playing" && state.startedAt !== undefined
    ? soundingChordIndex(fromChord)
    : undefined;
  if (chord === undefined || chord >= block.chords.length) return false;
  const key = playbackKey(source);
  const request = previewRequestOf({ ...block, chords: block.chords.slice(chord) }, bpm, sound);
  void playbackController.play(source, request, {
    onStarted: () => {
      const startedAt = playbackController.getState().startedAt;
      if (startedAt !== undefined) onStarted({ key, startedAt, fromChord: chord });
    },
  }).catch(onError);
  return true;
}
