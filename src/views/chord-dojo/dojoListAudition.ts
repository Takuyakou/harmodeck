import { useCallback, useEffect, useId, useRef, useState } from "react";
import { playbackController } from "../../audio/playbackController";
import type { MidiPreviewNote } from "../../audio/chordPreview";
import { useGlobalBpm } from "../../components/GlobalBpmProvider";
import { usePreviewSound } from "../../components/PreviewSoundProvider";
import { usePlaybackState } from "../../hooks/usePlaybackState";
import type { VaultProgression } from "../../domain/chordDojo/collect";

/** The saved Dojo target notes and timeline, including held gaps and non-4/4 meter. */
export function savedDojoPreview(progression: VaultProgression): MidiPreviewNote[] {
  let fallbackStart = 0;
  return progression.chords.flatMap((chord, index) => {
    const span = progression.chordBeatRanges?.[index];
    const start = span?.start ?? fallbackStart;
    const end = span?.end ?? start + chord.beats;
    fallbackStart = end;
    const startBeat = Math.max(0, start);
    if (end <= startBeat) return [];
    return chord.notes.map((pitch) => ({ pitch, startBeat, durationBeats: end - startBeat, velocity: 90 }));
  });
}

/** Never retarget a registered voicing to another sound or to a chord outside today's 8-bar source. */
export function registeredThemeSources(progressions: readonly VaultProgression[]): ReadonlyMap<string, readonly VaultProgression[]> {
  const result = new Map<string, VaultProgression[]>();
  for (const progression of progressions) {
    const startBar = progression.range?.startBar ?? 1;
    const endBar = Math.min(startBar + 7, progression.range?.endBar ?? Infinity);
    const keys = new Set(progression.chords.flatMap(({ source }, index) => {
      const bar = progression.chordBars[index];
      return source?.voicingKey && bar !== undefined && bar >= startBar && bar <= endBar ? [source.voicingKey] : [];
    }));
    for (const key of keys) {
      const sources = result.get(key);
      if (sources) sources.push(progression);
      else result.set(key, [progression]);
    }
  }
  return result;
}

/** One source owner for a list. Leaving the list never stops another feature's audio. */
export function useDojoListAudition() {
  const { bpm } = useGlobalBpm();
  const { sound } = usePreviewSound();
  const stage = usePlaybackState();
  const prefix = `dojo:list-audition:${useId()}:`;
  const [failed, setFailed] = useState(false);
  const generation = useRef(0);
  const stop = useCallback(() => {
    generation.current++;
    const source = playbackController.getState().source;
    if (source?.kind === "practice" && source.id.startsWith(prefix)) playbackController.stop();
  }, [prefix]);
  useEffect(() => stop, [stop]);
  const play = (id: string, notes: readonly MidiPreviewNote[]) => {
    const source = { kind: "practice" as const, id: prefix + id };
    const current = playbackController.getState().source;
    setFailed(false);
    if (current?.id === source.id && current.kind === source.kind) { stop(); return; }
    if (notes.length === 0) return;
    const branch = ++generation.current;
    void playbackController.play(source, { type: "notes", notes, bpm, sound }).catch(() => {
      if (branch === generation.current) setFailed(true);
    });
  };
  return {
    play,
    failed,
    stop,
    isActive: (id: string) => stage.source?.kind === "practice" && stage.source.id === prefix + id,
  };
}
