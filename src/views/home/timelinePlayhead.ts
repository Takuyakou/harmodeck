import { useEffect, useMemo, useState } from "react";
import type { PlayingSource } from "../../audio/playbackController";
import { useAudibleElapsed } from "../../audio/useAudibleElapsed";
import { usePlaybackStartInfo } from "../../audio/usePlaybackStartInfo";
import type { ChordTimelineItem } from "../../domain/types";
import { useSourceStartedAt } from "../../hooks/usePlaybackSource";

/**
 * Index of the chord sounding `elapsedMs` after a timeline preview started.
 * Mirrors the preview's own timing (first event at 0, 60/bpm per beat); read-only, no scheduling.
 */
export function timelineIndexAt(
  elapsedMs: number,
  timeline: readonly ChordTimelineItem[],
  bpm = 96,
  beatsPerBar = 4,
): number {
  if (!timeline.length || elapsedMs < 0) return -1;
  const beatOf = (item: ChordTimelineItem) => (item.bar - 1) * beatsPerBar + (item.beat - 1);
  const ordered = timeline.map((item, index) => ({ index, beat: beatOf(item), end: beatOf(item) + item.durationBeats }))
    .sort((left, right) => left.beat - right.beat);
  const beat = ordered[0].beat + elapsedMs / (60_000 / bpm);
  if (beat >= Math.max(...ordered.map((item) => item.end))) return -1;
  let current = -1;
  for (const item of ordered) if (item.beat <= beat) current = item.index;
  return current;
}

/**
 * Which chord of `timeline` is sounding while `source` plays; -1 otherwise.
 *
 * V431s D: `fromChord` is the chord a restarted playback began at (the common BPM changed while playing). The
 * sound then starts at that chord's head, so the elapsed time is counted from there and the returned index is
 * still an index in `timeline`.
 */
export function useTimelinePlayhead(
  source: PlayingSource,
  timeline: readonly ChordTimelineItem[],
  bpm: number | undefined,
  beatsPerBar: number,
  fromChord = 0,
  readElapsedMs?: () => number,
): number {
  // P26 C4 R15: a primitive start time, so a row re-renders only when its own source starts or stops.
  const startedAt = useSourceStartedAt(source);
  // V431h / V431o: the lit chord follows the sound, from this playback's own booking time.
  const startInfo = usePlaybackStartInfo(source);
  const elapsed = useAudibleElapsed(startedAt, startInfo === null ? Number.POSITIVE_INFINITY : startInfo?.audioStartTime);
  const [index, setIndex] = useState(-1);
  const played = useMemo(
    () => (fromChord > 0 ? timeline.slice(fromChord) : timeline),
    [fromChord, timeline],
  );

  useEffect(() => {
    if (startedAt === undefined) {
      setIndex(-1);
      return undefined;
    }
    const tick = () => {
      const within = timelineIndexAt(readElapsedMs?.() ?? elapsed().ms, played, bpm, beatsPerBar);
      setIndex(within < 0 || fromChord === 0 ? within : within + fromChord);
    };
    tick();
    // V431z7 1: the lit card follows the sound, so the read has to be finer than the 100 ms it was (a card could
    // light up to 100 ms after its chord). Every chord change still re-renders once: `setIndex` with the same
    // number bails out.
    const timer = setInterval(tick, 16);
    return () => clearInterval(timer);
  }, [beatsPerBar, bpm, elapsed, fromChord, played, readElapsedMs, startedAt]);

  return index;
}
