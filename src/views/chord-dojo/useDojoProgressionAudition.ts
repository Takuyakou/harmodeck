import * as Tone from "tone";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { playbackController, type PlayingSource } from "../../audio/playbackController";
import type { MidiPreviewSound } from "../../audio/chordPreview";
import { useGlobalBpm } from "../../components/GlobalBpmProvider";
import { usePlaybackState } from "../../hooks/usePlaybackState";
import { heardContextTime, listenCardIndex } from "../../domain/chordDojo/listenPosition";
import type { DojoAuditionPlan } from "./dojoAuditionNotes";

/** Optional reference playback only. The judge and the current practice card never read this cursor. */
export function useDojoProgressionAudition(id: string, plan: DojoAuditionPlan, sound: MidiPreviewSound, prepareAudio: () => void) {
  const { bpm, setBpm } = useGlobalBpm();
  const bpmRef = useRef(bpm);
  bpmRef.current = bpm;
  const source = useMemo<PlayingSource>(() => ({ kind: "practice", id }), [id]);
  const playback = usePlaybackState();
  const ownStatus = playback.source?.kind === source.kind && playback.source.id === source.id ? playback.status : "idle";
  const [cursor, setCursor] = useState<{ id: string; card: number }>();
  const [errorId, setErrorId] = useState<string>();
  const lastAttempt = useRef(0);

  const stop = useCallback(() => {
    lastAttempt.current++;
    if (playbackController.isPlaying(source)) playbackController.stop();
  }, [source]);
  useEffect(() => stop, [stop]);

  useEffect(() => {
    if (ownStatus === "playing" && playback.request?.type === "notes" && playback.request.bpm !== bpm) {
      playbackController.updateNotesBpm?.(source, bpm);
    }
  }, [bpm, ownStatus, playback.request, source]);

  useEffect(() => {
    if (ownStatus !== "playing") return;
    const context = Tone.getContext().rawContext as unknown as Parameters<typeof heardContextTime>[0];
    let frame = 0;
    let last: number | undefined;
    const tick = () => {
      const beat = playbackController.getNotesBeatAt?.(source, heardContextTime(context));
      const card = beat === undefined ? undefined : listenCardIndex(beat, plan.cards);
      if (last !== card) {
        last = card;
        setCursor(card === undefined ? undefined : { id, card });
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(frame); };
  }, [id, ownStatus, plan.cards, source]);

  const start = useCallback((onStarted?: () => void) => {
    if (playbackController.isPlaying(source)) { stop(); return; }
    if (plan.notes.length === 0) return;
    setCursor(undefined);
    setErrorId(undefined);
    prepareAudio();
    const attempt = ++lastAttempt.current;
    const initialBpm = bpmRef.current;
    void playbackController.play(source, { type: "notes", notes: plan.notes, bpm: initialBpm, sound, dynamicTempo: true }, {
      onStarted() {
        if (initialBpm !== bpmRef.current) playbackController.updateNotesBpm?.(source, bpmRef.current);
        if (lastAttempt.current === attempt) onStarted?.();
      },
    }).catch(() => {
      if (lastAttempt.current === attempt) setErrorId(id);
    });
  }, [id, plan.notes, prepareAudio, sound, source, stop]);

  return {
    start, stop, bpm, setBpm,
    listening: ownStatus !== "idle",
    index: ownStatus === "playing" && cursor?.id === id ? cursor.card : undefined,
    error: errorId === id,
  };
}
