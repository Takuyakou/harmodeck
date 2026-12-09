import { useEffect, useMemo, useRef } from "react";
import { samePlaybackSource, type PlayingSource } from "../../audio/playbackController";
import { useAudibleElapsed } from "../../audio/useAudibleElapsed";
import { usePlaybackStartInfo } from "../../audio/usePlaybackStartInfo";
import type { ChordTimelineItem, SavedProgressionBlock } from "../../domain/types";
import { previewNotesOfTimelineItem, resolveTimelineVoicings } from "../../domain/voicing";
import { usePlaybackState } from "../../hooks/usePlaybackState";

/** One drawn note: which chord (cell) it belongs to and how far down the band it sits (0 = top, 1 = bottom). */
export interface LoopRollNote {
  readonly chord: number;
  readonly pitch: number;
  readonly y: number;
  /** V420-UI-3: the same pitch sounds in the next cell too, so this note runs across the gap. */
  readonly tieRight: boolean;
  /** V420-UI-3: the same pitch sounded in the previous cell too (this note starts at the cell's left edge). */
  readonly tieLeft: boolean;
}

/**
 * P23-09b: the notes of the chords shown as boxes (the first `limit`), the same notes ▶ plays
 * (`previewNotesOfTimelineItem`, P26 C12d: the resolved voicing, else the chord symbol's own notes).
 * Highest note at the top, lowest at the bottom; one height only → the middle.
 * V420-UI-3: a pitch held into the next chord joins the two cells (tieRight / tieLeft).
 */
export function loopRollNotes(block: SavedProgressionBlock, limit: number, beatsPerBar = 4): LoopRollNote[] {
  const shown = block.chords.slice(0, limit);
  const voicings = resolveTimelineVoicings(block.chords, Boolean(block.textSource));
  const perChord = shown.map((item) => [...previewNotesOfTimelineItem(item, voicings)]);
  const pitches = perChord.flat();
  if (!pitches.length) return [];
  const low = Math.min(...pitches);
  const high = Math.max(...pitches);
  const endOf = (item: ChordTimelineItem) => (item.bar - 1) * beatsPerBar + (item.beat - 1) + item.durationBeats;
  const ties = perChord.map((notes, chord) => {
    const next = perChord[chord + 1];
    if (!next) return { right: new Set<number>(), left: new Set<number>() };
    const right = new Set(notes.filter((pitch) => next.includes(pitch)).map((pitch) => pitch));
    // Only when the two chords actually meet (a gap means nothing is held across it).
    const meets = Math.abs(endOf(shown[chord]!) - ((shown[chord + 1]!.bar - 1) * beatsPerBar + (shown[chord + 1]!.beat - 1))) < 1e-6;
    return { right: meets ? right : new Set<number>(), left: meets ? right : new Set<number>() };
  });
  return perChord.flatMap((notes, chord) =>
    [...new Set(notes)].map((pitch) => ({
      chord,
      pitch,
      y: high === low ? 0.5 : (high - pitch) / (high - low),
      tieRight: ties[chord]!.right.has(pitch),
      tieLeft: chord > 0 && ties[chord - 1]!.left.has(pitch),
    })));
}

const beatOf = (item: ChordTimelineItem, beatsPerBar: number) => (item.bar - 1) * beatsPerBar + (item.beat - 1);

/**
 * Where the playhead is after `elapsedMs`: the cell (chord index among the first `limit`) and how far through it (0…1); undefined when outside them.
 *
 * V431l: a MIDI-imported chord often ends before the next one starts. The cell's stretch is its head to the
 * next cell's head, not its own `durationBeats`, so the line runs through the gap and reaches the next cell's
 * left edge exactly when that chord starts (the lit card already stays on the previous chord through the gap).
 */
export function loopRollPosition(
  elapsedMs: number,
  timeline: readonly ChordTimelineItem[],
  limit: number,
  bpm = 96,
  beatsPerBar = 4,
  /** V431s D: the chord a restarted playback began at; the line counts from that cell's head. */
  fromChord = 0,
): { readonly chord: number; readonly fraction: number } | undefined {
  if (!timeline.length || elapsedMs < 0) return undefined;
  const first = fromChord > 0
    ? beatOf(timeline[Math.min(fromChord, timeline.length - 1)]!, beatsPerBar)
    : Math.min(...timeline.map((item) => beatOf(item, beatsPerBar)));
  const beat = first + elapsedMs / (60_000 / bpm);
  const shown = timeline.slice(0, limit);
  for (let chord = 0; chord < shown.length; chord += 1) {
    const start = beatOf(shown[chord], beatsPerBar);
    const next = shown[chord + 1];
    const end = next ? beatOf(next, beatsPerBar) : start + Math.max(shown[chord].durationBeats, 0.0001);
    if (beat >= start && beat < end) return { chord, fraction: (beat - start) / Math.max(end - start, 0.0001) };
  }
  return undefined;
}

const NOTE_HEIGHT = 4;

/** P23-09b: the small piano roll under the 最近のループ chord boxes. Decorative only. */
export function LoopRoll({ block, limit, source, current, bpm, beatsPerBar, fromChord = 0 }: {
  block: SavedProgressionBlock;
  limit: number;
  source: PlayingSource;
  /** The chord sounding now (from the chord boxes' playhead), -1 when none. */
  current: number;
  bpm: number | undefined;
  beatsPerBar: number;
  /** V431s D: the chord a restarted playback began at; the line starts at that cell's head. */
  fromChord?: number;
}) {
  const notes = useMemo(() => loopRollNotes(block, limit, beatsPerBar), [beatsPerBar, block, limit]);
  const shown = block.chords.slice(0, limit);
  const rollRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLSpanElement>(null);
  const playback = usePlaybackState();
  const active = playback.status === "playing" && samePlaybackSource(playback.source, source);
  const startedAt = active ? playback.startedAt : undefined;
  // V431h / V431o: the line follows the sound the ear hears, from this playback's own booking time.
  const startInfo = usePlaybackStartInfo(source);
  const elapsed = useAudibleElapsed(startedAt, startInfo === null ? Number.POSITIVE_INFINITY : startInfo?.audioStartTime);
  const reducedMotion = typeof window !== "undefined" && typeof window.matchMedia === "function"
    && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  useEffect(() => {
    const head = headRef.current;
    const roll = rollRef.current;
    if (!head || !roll || startedAt === undefined || reducedMotion) return undefined;
    let frame = 0;
    const tick = () => {
      const at = loopRollPosition(elapsed().ms, block.chords, limit, bpm, beatsPerBar, fromChord);
      const cell = at ? roll.querySelector<HTMLElement>(`[data-roll-chord="${at.chord}"]`) : null;
      if (at && cell && cell.offsetWidth > 0) {
        head.hidden = false;
        head.style.transform = `translateX(${cell.offsetLeft + at.fraction * cell.offsetWidth}px)`;
      } else {
        head.hidden = true;
      }
      frame = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, [beatsPerBar, block.chords, bpm, elapsed, fromChord, limit, reducedMotion, startedAt]);

  if (!notes.length) return null;
  return (
    <div ref={rollRef} className="lv-home-roll" aria-hidden="true" data-testid="home-loop-roll">
      {shown.map((item, chord) => (
        <span
          key={item.eventId ?? `${item.bar}:${item.beat}:${chord}`}
          className="lv-home-roll-cell"
          style={{ flexGrow: Math.max(1, item.durationBeats) }}
          data-roll-chord={chord}
          data-current={reducedMotion && current === chord ? "true" : undefined}
        >
          {notes.filter((note) => note.chord === chord).map((note) => (
            <i
              key={note.pitch}
              className="lv-home-roll-note"
              data-pitch={note.pitch}
              data-tie-left={note.tieLeft || undefined}
              data-tie-right={note.tieRight || undefined}
              style={{ top: `calc(${note.y} * (100% - ${NOTE_HEIGHT}px))` }}
            />
          ))}
        </span>
      ))}
      {active && !reducedMotion ? <span ref={headRef} className="lv-home-roll-head" data-testid="home-loop-roll-head" hidden /> : null}
    </div>
  );
}
