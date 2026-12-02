import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import {
  samePlaybackSource, type PlaybackController, type PlaybackRequest, type PlayingSource,
} from "../../audio/playbackController";
import type { PreviewSound } from "../../audio/chordPreview";
import { usePlaybackState } from "../../hooks/usePlaybackState";
import { useMetronome } from "../MetronomeProvider";
import { useGlobalBpm } from "../GlobalBpmProvider";
import { effectiveTempo } from "../../domain/correction/edits";
import type { CorrectionCard, CorrectionModel, CorrectionNote } from "../../domain/correction/correctionModel";
import type { ChordSymbol, ChordTimelineItem } from "../../domain/types";
import { chordsEqual } from "../../domain/progressionEditing";
import { textPreviewNotes } from "../../domain/textVoicingAvailability";
import type { SaveRange } from "../../domain/correction/saveCandidate";
import { cardAuditionNotes } from "../../domain/correction/saveCandidate";
import { usedNotes } from "../../domain/progressionWorkspace/progressionWorkspace";
import { leftCardInView } from "./workspaceGeometry";
import { progressionSongNotes, captureSongNotes } from "./correctionWorkspaceHelpers";

export interface CorrectionPlaybackOptions {
  readonly present: CorrectionModel;
  readonly sourceModel: CorrectionModel;
  readonly progression: { readonly selectedCardId?: string } | undefined;
  readonly timeline: readonly ChordTimelineItem[];
  readonly controller: PlaybackController;
  readonly fullSource: PlayingSource;
  readonly previewSound: PreviewSound;
  readonly onPlaybackError: (error: unknown) => void;
  readonly selected: CorrectionCard | undefined;
  readonly saveRange: SaveRange | undefined;
  readonly meter: number;
  readonly scrollLeft: number;
  readonly viewportWidth: number;
  readonly tempoMissing: boolean | undefined;
  readonly firstBeat: number;
  readonly pxPerBeat: number;
  readonly scrollRef: { readonly current: HTMLDivElement | null };
  readonly setSelectedId: Dispatch<SetStateAction<string | undefined>>;
  readonly setScrollLeft: Dispatch<SetStateAction<number>>;
  readonly setFollow: Dispatch<SetStateAction<boolean>>;
  readonly byCard: ReadonlyMap<string, readonly CorrectionNote[]>;
}

export function useCorrectionPlayback(options: CorrectionPlaybackOptions) {
  const {
    present, sourceModel, progression, timeline, controller, fullSource, previewSound, onPlaybackError,
    selected, saveRange, meter, scrollLeft, viewportWidth, tempoMissing, firstBeat, pxPerBeat, scrollRef,
    setSelectedId, setScrollLeft, setFollow, byCard,
  } = options;
  const loopTimer = useRef<ReturnType<typeof setTimeout>>();
  const [loopWaiting, setLoopWaiting] = useState(false);
  const playback = usePlaybackState(controller);
  const { bpm: globalBpm } = useGlobalBpm();
  const { enabled: metronome } = useMetronome();
  const songPlaying = loopWaiting || (playback.status !== "idle" && samePlaybackSource(playback.source, fullSource));
  const playingRef = useRef(songPlaying);
  playingRef.current = songPlaying;
  const stopFollow = useCallback(() => { if (playingRef.current) setFollow(false); }, [setFollow]);
  const songStartBeat = present.cards[0]?.start ?? 0;
  const cueCard = selected ? undefined : leftCardInView(present.cards, scrollLeft / pxPerBeat, (scrollLeft + viewportWidth) / pxPerBeat);
  const [playStartBeat, setPlayStartBeat] = useState(songStartBeat);
  const songBpm = effectiveTempo(present);
  const [matchGlobalBpm, setMatchGlobalBpm] = useState(false);
  const hasSongBpm = present.tempo !== undefined || (Boolean(present.bpm) && !tempoMissing);
  const playBpm = hasSongBpm && !matchGlobalBpm ? songBpm : globalBpm;
  const [loop, setLoop] = useState(Boolean(progression));
  const loopRef = useRef(loop);
  loopRef.current = loop;
  const playFrom = (progression || loop) && saveRange ? Math.max(songStartBeat, (saveRange.startBar - 1) * meter) : selected?.start ?? (progression ? songStartBeat : cueCard?.start) ?? songStartBeat;
  const playBeatRef = useRef(songStartBeat);

  const stopPlayback = useCallback(() => {
    clearTimeout(loopTimer.current); loopTimer.current = undefined; setLoopWaiting(false); controller.stop();
  }, [controller]);
  useEffect(() => () => { clearTimeout(loopTimer.current); }, []);

  const playSongRef = useRef<(beat: number, bpm?: number, clicks?: boolean) => void>();
  const loopRangeRef = useRef(saveRange); loopRangeRef.current = saveRange;
  const playSong = useCallback((fromBeat: number, bpm = playBpm, clicks = metronome) => {
    clearTimeout(loopTimer.current); loopTimer.current = undefined; setLoopWaiting(false);
    let loopStarted = performance.now();
    const looping = loop && saveRange ? saveRange : undefined;
    const loopDuration = looping ? (Math.min(looping.endBar * meter, present.totalBeats) - fromBeat) * 60000 / bpm : 0;
    const request: PlaybackRequest = { type: "notes", notes: progression ? progressionSongNotes(present, fromBeat, bpm, clicks, saveRange) : captureSongNotes(present, timeline, fromBeat, bpm, clicks, looping), bpm, sound: previewSound };
    if (import.meta.env.VITE_P527_E2E_FIXTURE === "1") (window as { __lvWorkspaceSong?: unknown }).__lvWorkspaceSong = { fromBeat, ...request };
    playBeatRef.current = fromBeat;
    if (progression && import.meta.env.VITE_P527_E2E_FIXTURE === "1") {
      const target = window as typeof window & { __lvProgressionPlayback?: { count: number; request: PlaybackRequest } };
      target.__lvProgressionPlayback = { count: (target.__lvProgressionPlayback?.count ?? 0) + 1, request };
    }
    setPlayStartBeat(fromBeat);
    setFollow(true);
    void controller.play(fullSource, request, looping ? { onStarted: () => { loopStarted = performance.now(); }, onEnded: (reason) => {
      if (reason === "completed" && loopRangeRef.current && loopRef.current) {
        setLoopWaiting(true);
        loopTimer.current = setTimeout(() => {
          setLoopWaiting(false);
          if (loopRangeRef.current) playSongRef.current?.(Math.max(songStartBeat, (loopRangeRef.current.startBar - 1) * meter));
        }, Math.max(0, loopDuration - (performance.now() - loopStarted)));
      }
    } } : undefined).catch(onPlaybackError);
  }, [controller, fullSource, metronome, onPlaybackError, present, previewSound, playBpm, timeline, progression, saveRange, loop, meter, songStartBeat, setFollow]);
  playSongRef.current = playSong;
  const toggleSong = useCallback(() => {
    if (playingRef.current) stopPlayback();
    else playSong(playFrom);
  }, [stopPlayback, playFrom, playSong]);
  const soundingCardStart = () => playingRef.current ? (present.cards.find((card) => playBeatRef.current >= card.start && playBeatRef.current < card.start + card.duration)?.start ?? playBeatRef.current) : undefined;
  const metronomeRef = useRef(metronome);
  const resumeRef = useRef<(clicks: boolean) => void>(() => undefined);
  resumeRef.current = (clicks) => { const at = soundingCardStart(); if (at !== undefined) playSong(at, playBpm, clicks); };
  const playBpmRef = useRef(playBpm);
  const resumeAtBpmRef = useRef<(bpm: number) => void>(() => undefined);
  resumeAtBpmRef.current = (bpm) => { const at = soundingCardStart(); if (at !== undefined) playSong(at, bpm); };
  useEffect(() => {
    if (playBpmRef.current === playBpm) return;
    playBpmRef.current = playBpm;
    resumeAtBpmRef.current(playBpm);
  }, [playBpm]);
  useEffect(() => {
    if (metronomeRef.current === metronome) return;
    metronomeRef.current = metronome;
    resumeRef.current(metronome);
  }, [metronome]);
  const goToStart = useCallback(() => {
    setSelectedId(undefined);
    const element = scrollRef.current;
    if (element) element.scrollLeft = firstBeat * pxPerBeat;
    setScrollLeft(firstBeat * pxPerBeat);
    if (playingRef.current) playSong(songStartBeat);
  }, [playSong, songStartBeat, firstBeat, pxPerBeat, scrollRef, setSelectedId, setScrollLeft]);

  const auditionNotes = (model: CorrectionModel, card: CorrectionCard) => progression ? (card.name.label === "N.C." ? [] : usedNotes(model, card.id)) : cardAuditionNotes(model, card, timeline);
  const sourceId = (kind: string, card: CorrectionCard): PlayingSource => ({ kind: "capture", id: `${fullSource.id}:workspace-${kind}:${card.id}` });
  const playNotes = useCallback((kind: string, card: CorrectionCard, notes: readonly number[]) => {
    void controller.toggle(sourceId(kind, card), { type: "chord", chord: card.name, sound: previewSound, explicitMidiNotes: [...notes] })
      .catch(onPlaybackError);
  }, [controller, fullSource.id, onPlaybackError, previewSound]);
  // P26 C9g: the quick editor's 試聴 passes the edited name; the card's own name plays the card's notes,
  // another name plays the notes the text capture preview builds for it.
  const auditionCard = (card: CorrectionCard, chord: ChordSymbol = card.name) => {
    const same = chordsEqual(chord, card.name);
    const notes = same ? auditionNotes(present, card) : [...textPreviewNotes(chord)];
    if (!same && notes.length === 0) return; // as the text capture: no notes, no preview
    void controller.play(sourceId("card", card), { type: "chord", chord, sound: previewSound, explicitMidiNotes: notes })
      .catch(onPlaybackError);
  };
  const cardNotesOf = (card: CorrectionCard) => byCard.get(card.id) ?? [];
  const playCard = useCallback((kind: "source" | "card") => {
    if (!selected) return;
    const mine = present.notes.filter((note) => note.cardId === selected.id);
    const savedCard = progression ? sourceModel.cards.find(c => c.id === selected.id) : undefined;
    const notes = kind === "source" && progression
      ? savedCard ? usedNotes(sourceModel, savedCard.id) : []
      : kind === "source"
      ? [...new Set(mine.filter((note) => note.provenance === "SOURCE").map((note) => note.originalPitch ?? note.pitch))].sort((a, b) => a - b)
      : progression ? usedNotes(present, selected.id) : cardAuditionNotes(present, selected, timeline);
    playNotes(kind, selected, notes);
  }, [playNotes, present, selected, timeline, progression, sourceModel]);
  const cardPlaying: "source" | "card" | null = selected && playback.status !== "idle"
    ? samePlaybackSource(playback.source, sourceId("source", selected)) ? "source"
      : samePlaybackSource(playback.source, sourceId("card", selected)) ? "card" : null
    : null;

  return {
    playback, songPlaying, songBpm, hasSongBpm, playBpm, playStartBeat, matchGlobalBpm, setMatchGlobalBpm,
    loop, setLoop, playFrom, stopPlayback, stopFollow, playSong, toggleSong, goToStart, playNotes, playCard,
    auditionCard, cardNotesOf, cardPlaying, metronome, globalBpm, playingRef, playBeatRef, cueCard,
  };
}
