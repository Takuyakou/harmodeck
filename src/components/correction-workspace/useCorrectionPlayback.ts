import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import {
  samePlaybackSource, type PlaybackController, type PlaybackRequest, type PlayingSource,
} from "../../audio/playbackController";
import { getLastPreviewStartInfo, type PreviewSound } from "../../audio/chordPreview";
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
  readonly follow: boolean;
  /** V411-01 §3-4: the workspace's 250ms page turn (instant under `prefers-reduced-motion: reduce`). */
  readonly smoothScrollToBeat: (beat: number) => void;
  /** Cancels a running page turn, so manual input takes the pane back at once. */
  readonly cancelFollowScroll?: () => void;
  readonly setSelectedId: Dispatch<SetStateAction<string | undefined>>;
  readonly setScrollLeft: Dispatch<SetStateAction<number>>;
  readonly setFollow: Dispatch<SetStateAction<boolean>>;
  readonly byCard: ReadonlyMap<string, readonly CorrectionNote[]>;
}

export function useCorrectionPlayback(options: CorrectionPlaybackOptions) {
  const {
    present, sourceModel, progression, timeline, controller, fullSource, previewSound, onPlaybackError,
    selected, saveRange, meter, scrollLeft, viewportWidth, tempoMissing, firstBeat, pxPerBeat, scrollRef,
    follow, smoothScrollToBeat, cancelFollowScroll,
    setSelectedId, setScrollLeft, setFollow, byCard,
  } = options;
  // V411-01 §3-3: one monotonically growing token and one end timer per play request. A manual stop, another sound
  // source (a card or note audition, a new request) or the unmount invalidates the token, so an old timer can never
  // stop — or bring back — a source that is no longer ours.
  const endTimer = useRef<ReturnType<typeof setTimeout>>();
  const playbackTokenRef = useRef(0);
  const completedTokenRef = useRef<number>();
  const spanEndBeatRef = useRef(0);
  const spanStartBeatRef = useRef(0);
  const rewindToStartRef = useRef(false);
  /** True from a play request until its span's end (or a stop): the button, the playhead and 追従 read this. */
  const [spanActive, setSpanActive] = useState(false);
  /** The audio clock's start of the span; kept through a completed tail so the playhead still reaches `endBeat`. */
  const [spanStartedAt, setSpanStartedAt] = useState<number>();
  const [completedBeat, setCompletedBeat] = useState<number>();
  // V431f A-3: the AudioContext time of the first note, for the playhead and the cards.
  const [spanAudioStartTime, setSpanAudioStartTime] = useState<number>();
  const playback = usePlaybackState(controller);
  const { bpm: globalBpm } = useGlobalBpm();
  const { enabled: metronome } = useMetronome();
  const songPlaying = spanActive;
  const startedAt = spanActive ? spanStartedAt : undefined;
  const playingRef = useRef(songPlaying);
  playingRef.current = songPlaying;
  const followRef = useRef(follow);
  followRef.current = follow;
  const stopFollow = useCallback(() => {
    cancelFollowScroll?.();
    if (playingRef.current) setFollow(false);
  }, [cancelFollowScroll, setFollow]);
  const songStartBeat = present.cards[0]?.start ?? 0;
  const cueCard = selected ? undefined : leftCardInView(present.cards, scrollLeft / pxPerBeat, (scrollLeft + viewportWidth) / pxPerBeat);
  const [playStartBeat, setPlayStartBeat] = useState(songStartBeat);
  const songBpm = effectiveTempo(present);
  const hasSongBpm = present.tempo !== undefined || (Boolean(present.bpm) && !tempoMissing);
  // V434-RUN C: one speed — the song's own BPM; a progression without one follows the header's common BPM
  // until the field is edited (then the edit makes it the song's own BPM).
  const playBpm = hasSongBpm ? songBpm : globalBpm;
  // V411-01 §3-3: the workspace opens with ↻ ループ off, as the text capture does.
  const [loop, setLoop] = useState(false);
  const loopRef = useRef(loop);
  loopRef.current = loop;
  // V430-FIX1 §2: deciding a range turns ↻ ループ on (the range's words say 「ループもこの範囲」); dropping the
  // range leaves the switch as it is. This covers every way the range is decided, drags included.
  useEffect(() => { if (saveRange) setLoop(true); }, [saveRange]);
  // V430-FIX1 §2: a range always starts the song at its first bar — in the capture and in the Vault screen.
  const rangeStartBeat = saveRange ? Math.max(songStartBeat, (saveRange.startBar - 1) * meter) : undefined;
  const playFrom = rangeStartBeat ?? selected?.start ?? (progression ? songStartBeat : cueCard?.start) ?? songStartBeat;
  const playBeatRef = useRef(songStartBeat);

  const clearEndTimer = useCallback(() => {
    if (endTimer.current !== undefined) clearTimeout(endTimer.current);
    endTimer.current = undefined;
  }, []);
  const invalidateSong = useCallback(() => {
    playbackTokenRef.current += 1;
    completedTokenRef.current = undefined;
    clearEndTimer();
  }, [clearEndTimer]);
  const stopPlayback = useCallback(() => {
    invalidateSong();
    setSpanActive(false);
    setSpanStartedAt(undefined);
    controller.stop();
  }, [controller, invalidateSong]);
  useEffect(() => () => { invalidateSong(); }, [invalidateSong]);

  const playSongRef = useRef<(beat: number, bpm?: number, clicks?: boolean, options?: { preserveFollow?: boolean; range?: SaveRange }) => void>();
  const playSong = useCallback((fromBeat: number, bpm = playBpm, clicks = metronome, requestOptions: { preserveFollow?: boolean; range?: SaveRange } = {}) => {
    invalidateSong();
    const token = playbackTokenRef.current;
    // V411-01 §3-3: the span ends at the save range's end where a range exists, and at the song's end otherwise.
    // The timer — not the preview's 1.1s release tail — decides that moment.
    // V430-FIX1 §2: a decided range is always the span (loop is switched on with it); `range` lets a decision
    // made in this same event restart the song on the new range before React has rendered it.
    const range = requestOptions.range ?? saveRange;
    const endBeat = range ? Math.min(range.endBar * meter, present.totalBeats) : present.totalBeats;
    const spanMs = Math.max(0, (endBeat - fromBeat) * 60000 / bpm);
    const rangeStart = Math.max(songStartBeat, range ? (range.startBar - 1) * meter : songStartBeat);
    spanEndBeatRef.current = endBeat;
    spanStartBeatRef.current = rangeStart;
    const request: PlaybackRequest = {
      type: "notes",
      notes: progression
        ? progressionSongNotes(present, fromBeat, bpm, clicks, range)
        : captureSongNotes(present, timeline, fromBeat, bpm, clicks, range),
      bpm,
      sound: previewSound,
    };
    if (import.meta.env.VITE_P527_E2E_FIXTURE === "1") (window as { __lvWorkspaceSong?: unknown }).__lvWorkspaceSong = { fromBeat, ...request };
    playBeatRef.current = fromBeat;
    if (progression && import.meta.env.VITE_P527_E2E_FIXTURE === "1") {
      const target = window as typeof window & { __lvProgressionPlayback?: { count: number; request: PlaybackRequest } };
      target.__lvProgressionPlayback = { count: (target.__lvProgressionPlayback?.count ?? 0) + 1, request };
    }
    setCompletedBeat(undefined);
    setPlayStartBeat(fromBeat);
    setSpanStartedAt(undefined);
    setSpanActive(true);
    // The loop's wrap keeps the 追従 state the user chose; a fresh play turns following back on.
    if (!requestOptions.preserveFollow) setFollow(true);
    /** Exactly one stop or wrap per span: only the request that still owns the source may act. */
    const finishSpan = () => {
      if (token !== playbackTokenRef.current) return;
      const state = controller.getState();
      const ours = samePlaybackSource(state.source, fullSource);
      // `completedTokenRef` covers the silent spans (every card a rest): there onStarted never runs and the preview
      // reports "completed" at once, yet the span still has to end once here.
      if (!ours && completedTokenRef.current !== token) return;
      clearEndTimer();
      if (loopRef.current) {
        playSongRef.current?.(spanStartBeatRef.current, undefined, undefined, { preserveFollow: true });
        return;
      }
      setSpanActive(false);
      setSpanStartedAt(undefined);
      // The card stays selected; the next ▶ 再生 starts again from the range's head (or the song's).
      rewindToStartRef.current = true;
      controller.stop(0.08);
      // Keep a saved progression's completed cursor where it stopped. Capture retains its existing rewind.
      if (progression) {
        setCompletedBeat(endBeat);
      } else if (followRef.current) {
        smoothScrollToBeat(firstBeat);
      }
    };
    endTimer.current = setTimeout(finishSpan, spanMs);
    const scheduleFromStart = (info?: { readonly audibleDelaySeconds?: number }) => {
      if (token !== playbackTokenRef.current) return;
      clearEndTimer();
      // V431f A-4: the span ends one full span after the sound starts, not one span after the press.
      const audibleDelayMs = Math.max(0, (info?.audibleDelaySeconds ?? 0) * 1000);
      endTimer.current = setTimeout(finishSpan, audibleDelayMs + spanMs);
    };
    void controller.play(fullSource, request, {
      onStarted: () => {
        if (token !== playbackTokenRef.current) return;
        setSpanStartedAt(controller.getState().startedAt ?? performance.now());
        const info = getLastPreviewStartInfo();
        setSpanAudioStartTime(info?.audioStartTime);
        scheduleFromStart(info);
      },
      onEnded: (reason) => {
        if (token !== playbackTokenRef.current) return;
        // A completed span may arrive before `endBeat` (a long N.C. or rest at the end): keep the head moving and
        // end the span once, at `endBeat`, in finishSpan.
        if (reason === "completed") { completedTokenRef.current = token; return; }
        invalidateSong();
        setSpanActive(false);
        setSpanStartedAt(undefined);
      },
    }).catch((error) => {
      if (token === playbackTokenRef.current) {
        invalidateSong();
        setSpanActive(false);
        setSpanStartedAt(undefined);
      }
      onPlaybackError(error);
    });
  }, [clearEndTimer, controller, firstBeat, fullSource, invalidateSong, metronome, onPlaybackError, present, previewSound, playBpm, timeline, progression, saveRange, meter, songStartBeat, setFollow, smoothScrollToBeat]);
  playSongRef.current = playSong;
  // V430-FIX1 §2: a range decided while the song plays starts over at the range's first bar, towards its end.
  const playRangeStart = useCallback((range: SaveRange) => {
    playSong(Math.max(songStartBeat, (range.startBar - 1) * meter), undefined, undefined, { preserveFollow: true, range });
  }, [meter, playSong, songStartBeat]);
  const toggleSong = useCallback(() => {
    if (playingRef.current) { stopPlayback(); return; }
    const rewind = rewindToStartRef.current;
    rewindToStartRef.current = false;
    // V431-A §2: a range's head, then the chosen card, then the rewind after a finished span, then the default.
    playSong(rewind && rangeStartBeat === undefined && (progression || !selected) ? spanStartBeatRef.current : playFrom);
  }, [playFrom, playSong, progression, rangeStartBeat, selected, stopPlayback]);
  const clearRewindToStart = useCallback(() => {
    rewindToStartRef.current = false;
    setCompletedBeat(undefined);
  }, []);
  // V431-A §2: choosing another card drops the rewind mark.
  useEffect(clearRewindToStart, [clearRewindToStart, selected?.id]);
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
    clearRewindToStart();
    setSelectedId(undefined);
    if (followRef.current) smoothScrollToBeat(firstBeat);
    else {
      const element = scrollRef.current;
      if (element) element.scrollLeft = firstBeat * pxPerBeat;
      setScrollLeft(firstBeat * pxPerBeat);
    }
    if (playingRef.current) playSong(songStartBeat);
  }, [clearRewindToStart, playSong, songStartBeat, firstBeat, pxPerBeat, scrollRef, setSelectedId, setScrollLeft, smoothScrollToBeat]);

  const auditionNotes = (model: CorrectionModel, card: CorrectionCard) => progression ? (card.name.label === "N.C." ? [] : usedNotes(model, card.id)) : cardAuditionNotes(model, card, timeline);
  const sourceId = (kind: string, card: CorrectionCard): PlayingSource => ({ kind: "capture", id: `${fullSource.id}:workspace-${kind}:${card.id}` });
  /** Another sound source takes the pane: the song's span (and its timer) is over. */
  const leaveSongSpan = useCallback(() => {
    invalidateSong();
    setSpanActive(false);
    setSpanStartedAt(undefined);
  }, [invalidateSong]);
  const playNotes = useCallback((kind: string, card: CorrectionCard, notes: readonly number[]) => {
    leaveSongSpan();
    void controller.toggle(sourceId(kind, card), { type: "chord", chord: card.name, sound: previewSound, explicitMidiNotes: [...notes] })
      .catch(onPlaybackError);
  }, [controller, fullSource.id, leaveSongSpan, onPlaybackError, previewSound]);
  // P26 C9g: the quick editor's 試聴 passes the edited name; the card's own name plays the card's notes,
  // another name plays the notes the text capture preview builds for it.
  const candidateNotes = (card: CorrectionCard, chord: ChordSymbol) =>
    chordsEqual(chord, card.name) ? auditionNotes(present, card) : [...textPreviewNotes(chord)];
  const auditionCard = (card: CorrectionCard, chord: ChordSymbol = card.name) => {
    const notes = candidateNotes(card, chord);
    if (!chordsEqual(chord, card.name) && notes.length === 0) return; // as the text capture: no notes, no preview
    leaveSongSpan();
    void controller.play(sourceId("card", card), { type: "chord", chord, sound: previewSound, explicitMidiNotes: notes })
      .catch(onPlaybackError);
  };
  const candidateSource = (card: CorrectionCard, chord: ChordSymbol) => sourceId(`candidate-${chord.label}`, card);
  const latestCandidateSource = useRef<PlayingSource>();
  const stopCandidateAudition = useCallback(() => {
    const owned = latestCandidateSource.current;
    latestCandidateSource.current = undefined;
    if (owned && samePlaybackSource(controller.getState().source, owned)) controller.stop();
  }, [controller]);
  useEffect(() => stopCandidateAudition, [stopCandidateAudition]);
  function auditionCandidate(card: CorrectionCard, chord: ChordSymbol, notes: readonly number[]) {
    if (!notes.length) return;
    const source = candidateSource(card, chord);
    latestCandidateSource.current = source;
    leaveSongSpan();
    void controller.toggle(source, { type: "chord", chord, sound: previewSound, explicitMidiNotes: [...notes] }).catch(onPlaybackError);
  }
  const isCandidatePlaying = (card: CorrectionCard, chord: ChordSymbol) =>
    playback.status !== "idle" && samePlaybackSource(playback.source, candidateSource(card, chord));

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
    playback, songPlaying, startedAt, spanAudioStartTime, songBpm, hasSongBpm, playBpm, playStartBeat,
    loop, setLoop, playFrom, stopPlayback, stopFollow, playSong, playRangeStart, toggleSong, goToStart, playNotes, playCard,
    auditionCard, candidateNotes, auditionCandidate, isCandidatePlaying, stopCandidateAudition,
    cardNotesOf, cardPlaying, metronome, globalBpm, playingRef, playBeatRef, cueCard,
    spanEndBeatRef, clearRewindToStart, completedBeat,
    nextPlayFrom: completedBeat !== undefined && rangeStartBeat === undefined ? songStartBeat : playFrom,
  };
}
