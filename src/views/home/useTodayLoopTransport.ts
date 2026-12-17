import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { audibleAudioTime } from "../../audio/audibleClock";
import type { PreviewSound } from "../../audio/chordPreview";
import { playbackController, samePlaybackSource, type PlayingSource } from "../../audio/playbackController";
import type { SavedProgressionBlock } from "../../domain/types";
import { usePlaybackState } from "../../hooks/usePlaybackState";
import { useMetronome } from "../../components/MetronomeProvider";
import { todayLoopRequest } from "./todayLoopAudio";

export function useTodayLoopTransport(id: string, block: SavedProgressionBlock, bpm: number, sound: PreviewSound,
  onError: (error: unknown) => void) {
  const playback = usePlaybackState();
  const { enabled } = useMetronome();
  const clickEnabled = useRef(enabled);
  clickEnabled.current = enabled;
  const clicks = useCallback(() => clickEnabled.current, []);
  const transportKey = `today-loop:${id}`;
  const source: PlayingSource = { kind: "home", id: transportKey };
  const playing = playback.status !== "idle" && samePlaybackSource(playback.source, source);
  const [parked, setParked] = useState<{ id: string; beat: number }>();
  const parkedBeat = parked?.id === id ? parked.beat : undefined;
  const origin = useRef<{ id: string; beat: number }>({ id, beat: 0 });
  const generation = useRef(0);

  // Only update a source that is ours; Deck and practice have independent clocks.
  useLayoutEffect(() => {
    if (playback.status === "playing") playbackController.updateNotesBpm?.({ kind: "home", id: transportKey }, bpm);
  }, [bpm, playback.status, transportKey]);

  const readBeatMs = useCallback(() => {
    const beat = playbackController.getNotesBeatAt?.({ kind: "home", id: transportKey }, audibleAudioTime());
    const from = origin.current.id === id ? origin.current.beat : 0;
    if (beat !== undefined && beat >= 0) return (beat + from) * 1000;
    // The clock is unavailable between play() and the first audible frame.
    // Rewinding to -1 here unmounted the white trace at every resume.
    if (samePlaybackSource(playbackController.getState().source, { kind: "home", id: transportKey })) return from * 1000;
    return parkedBeat === undefined ? -1 : parkedBeat * 1000;
  }, [id, parkedBeat, transportKey]);

  const start = useCallback((beat = 0, renderedBlock = block, targetId = id) => {
    const run = ++generation.current;
    const from = Number.isFinite(beat) ? Math.max(0, beat) : 0;
    origin.current = { id: targetId, beat: from };
    setParked(undefined);
    void playbackController.play({ kind: "home", id: `today-loop:${targetId}` }, todayLoopRequest(renderedBlock, bpm, sound, from, clicks), {
      onEnded(reason) {
        if (run !== generation.current || reason === "stopped") return;
        setParked(undefined);
      },
    }).catch(onError);
  }, [block, bpm, clicks, id, onError, sound]);

  const previousSound = useRef(sound);
  useLayoutEffect(() => {
    const before = previousSound.current;
    previousSound.current = sound;
    if (before !== sound && playing) {
      const fraction = readBeatMs();
      start(fraction >= 0 ? fraction / 1000 : origin.current.beat);
    }
  }, [playing, readBeatMs, sound, start]);

  const setCue = useCallback((beat: number, targetId = id) => {
    setParked({ id: targetId, beat: Number.isFinite(beat) ? Math.max(0, beat) : 0 });
  }, [id]);

  const pauseOrPlay = () => {
    if (!playing) {
      start(parkedBeat ?? 0);
      return;
    }
    const elapsed = readBeatMs();
    setCue(elapsed >= 0 ? elapsed / 1000 : origin.current.beat);
    playbackController.stop();
  };

  const stop = () => {
    generation.current += 1;
    if (playing) playbackController.stop();
    setParked(undefined);
  };

  return { source, playing, parkedBeat, readBeatMs, pauseOrPlay, start, setCue, stop };
}
