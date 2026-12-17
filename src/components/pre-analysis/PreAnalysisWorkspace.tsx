import { isBackgroundKeyBlocked } from "../ui/backgroundKeys";
import {
  ChevronDown,
  ChevronUp,
  CircleHelp,
  Eye,
  EyeOff,
  Minus,
  Plus,
  RotateCcw,
  Trash2,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MutableRefObject } from "react";
import {
  previewMidiNotes,
  stopPreview,
} from "../../audio/chordPreview";
import { audibleElapsedAt } from "../../audio/useAudibleElapsed";
import { usePreviewSound } from "../PreviewSoundProvider";
import { hasRobustTempoVariation } from "../../domain/midi/tempoAnalysis";
import {
  applyAnalysisSessionPreset,
  analysisSessionVoiceContributionPreset,
  resetAnalysisSessionAuto,
  setAnalysisSessionVoiceContributionPreset,
  sessionPreviewNotes,
  updateAnalysisSessionSource,
  updateAnalysisSessionVoice,
  type AnalysisSession,
  type PreAnalysisNote,
  type PreAnalysisSelectionPreset,
} from "../../domain/midi/preAnalysis";
import type { VoiceContributionPreset } from "../../domain/midi/types";
import {
  canSplitPart,
  deriveSplitSession,
  type PartSplits,
} from "../../domain/preAnalysisParts/splitSession";
import {
  chordsAboveLine,
  suggestMelodyFrom,
} from "../../domain/preAnalysisParts/suggestLine";
import { TimelineNavigator } from "../timeline/TimelineNavigator";
import {
  PIANO_ROLL_GUTTER,
  PreAnalysisPianoRoll,
  pitchRangeNotes,
  sessionDuration,
  type PianoRollOverlayApi,
  visibleNotes,
} from "./PreAnalysisPianoRoll";
import { harmonicCoreNoteMultipliers } from "./harmonicCorePreview";
import { buildSoundingIndex, soundingAt, soundingLineIndex, soundingText } from "./playbackView";
import {
  ROLE_COLOR,
  ROLE_LABEL,
  ROLE_ORDER,
  analyzedVoiceCount,
  autoOffReason,
  autoTooltip,
  isAnalyzedVoice,
  isAutoVoice,
  partNames,
  pitchLabel,
  roleValue,
  sessionSummary,
  voiceRoleView,
  type RoleView,
} from "./sessionView";
import { findPreAnalysisMemory } from "../../storage/preAnalysisMemory";
import { needsPreAnalysisReview } from "../../storage/preAnalysisSettings";
import { applyPreAnalysisMemory } from "../../domain/preAnalysisParts/applyMemory";
import { isUnusualMeter } from "../../domain/preAnalysisParts/meterReading";
import { Button, HoverTip, IconButton, Kbd, SegmentedControl } from "../ui";
import { PlayFilledIcon, StopFilledIcon } from "../icons";
import { Presence } from "../motion/Presence";

interface PreAnalysisWorkspaceProps {
  session: AnalysisSession;
  busy?: boolean;
  requiresReanalysis?: boolean;
  /** 「線で分ける」: part id → where the melody starts. Session-only; empty = no line anywhere. */
  splits?: PartSplits;
  onSplitsChange?: (splits: PartSplits) => void;
  onSessionChange: (session: AnalysisSession) => void;
  onAddMidi: () => void;
  onRemoveSource: (sourceId: string) => void;
  onAnalyze: () => void;
  /** V433 U19: the same analysis, then the whole song is saved without opening the result screen. */
  onAnalyzeAndSave?: () => void;
  /** V420-UI-3: back to ①, dropping the added MIDI and everything the part screen built. */
  onCancel: () => void;
  onPlay?: () => void;
  onStop?: () => void;
}

const NO_SPLITS: PartSplits = {};
/** V411-02 §5-3-4: the four answers of 表示, in the order Ctrl + ホイール steps through them. */
type ZoomView = "all" | "16" | "8" | "4";
const ZOOM_VIEWS: readonly ZoomView[] = ["all", "16", "8", "4"];
/** V411-02 §5-3-4: the vertical zoom's steps (1 is the fitted height the screen opened with). */
const ROW_SCALES = [1, 1.5, 2, 3] as const;

/** P23-31 P5: keyboard focus (Tab) — a mouse press focuses too, but not with `:focus-visible`. */
function isFocusVisible(target: EventTarget | null): boolean {
  if (!(target instanceof Element) || typeof target.matches !== "function") return false;
  try {
    return target.matches(":focus-visible");
  } catch {
    return false;
  }
}

/**
 * 取り込み前の確認 (P15-01). Three things are taught to the app before it analyses:
 * is the tempo / meter right, which part is chords / bass / melody, and is this what should be analysed.
 * Words and layout changed; what is passed to the analysis did not (same session, same request).
 */
export function PreAnalysisWorkspace({
  session,
  busy = false,
  requiresReanalysis = false,
  splits = NO_SPLITS,
  onSplitsChange,
  onSessionChange,
  onAddMidi,
  onRemoveSource,
  onAnalyze,
  onAnalyzeAndSave,
  onCancel,
  onPlay,
  onStop,
}: PreAnalysisWorkspaceProps) {
  const [selectedVoiceId, setSelectedVoiceId] = useState(session.voices[0]?.id);
  // V411-02 §5-3-4: 曲が 16 小節以下なら 全体、それより長ければ 16 (the same start as the Vault's capture).
  const [zoomView, setZoomView] = useState<ZoomView>(() => (sessionDuration(session) <= 16 * sessionBeatsPerBar(session) ? "all" : "16"));
  const [rowScale, setRowScale] = useState<number>(1);
  const [viewportStartBeat, setViewportStartBeat] = useState(0);
  const [playheadBeat, setPlayheadBeat] = useState(0);
  const [follow, setFollow] = useState(true);
  const [playbackActive, setPlaybackActive] = useState(false);
  /** The frame loop is running: the names of the sounding notes take the place of the colour legend. */
  const [framesRunning, setFramesRunning] = useState(false);
  const [playbackError, setPlaybackError] = useState<string>();
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [mixNoteOpen, setMixNoteOpen] = useState(false);
  const [partsOpen, setPartsOpen] = useState(false);
  /** What the screen had before 「前回の設定を使う」, so that 「元に戻す」 can put it back. */
  const [memoryUndo, setMemoryUndo] = useState<{ session: AnalysisSession; splits: PartSplits }>();
  /** A3: the part under the pointer (or the keyboard's part) lights its notes in the roll. */
  const [hoveredVoiceId, setHoveredVoiceId] = useState<string>();
  const [highlightedSourceId, setHighlightedSourceId] = useState(session.latestSourceId);
  const [rollSize, setRollSize] = useState({ width: 760, height: 320 });
  const rollAreaRef = useRef<HTMLDivElement>(null);
  // Playing (spec v2.5 §7.3): the position lives in refs and a frame loop moves the line, the lights and the
  // overview head directly. The screen is not rendered again for a frame; the position is written to
  // `playheadBeat` once, when playback stops.
  const frameIdRef = useRef<number>();
  const playingRef = useRef(false);
  const playTokenRef = useRef(0);
  const playheadRef = useRef(0);
  const rollApiRef = useRef<PianoRollOverlayApi | null>(null);
  const overviewApiRef = useRef<OverviewApi | null>(null);
  const barRef = useRef<HTMLSpanElement>(null);
  const soundingRef = useRef<HTMLElement>(null);
  const { sound: previewSound } = usePreviewSound();

  const contribution = analysisSessionVoiceContributionPreset(session);
  const names = useMemo(() => partNames(session), [session.voices]);
  const analyzedCount = analyzedVoiceCount(session);
  const hasChordPart = session.voices.some((voice) => isAnalyzedVoice(voice) && voiceRoleView(voice) === "chord");
  // The parts whose line is really in effect (something below it, something above it).
  const activeLines = useMemo(() => {
    const lines: Record<string, number> = {};
    for (const part of deriveSplitSession(session, splits).excluded) {
      lines[part.partId] = part.melodyFrom;
    }
    return lines;
  }, [session, splits]);
  const notesByVoice = useMemo(() => {
    const map = new Map<string, PreAnalysisNote[]>();
    for (const note of session.notes) {
      const list = map.get(note.voiceId);
      if (list) list.push(note);
      else map.set(note.voiceId, [note]);
    }
    return map;
  }, [session.notes]);
  const summary = useMemo(
    () => sessionSummary(session, activeLines),
    [session.voices, activeLines],
  );
  const totalBeats = sessionDuration(session);
  const beatsPerBar = sessionBeatsPerBar(session);
  // V411-02 §5-3-4: 全体 fits the whole song; 16 / 8 / 4 fit that many bars (a shorter song looks the same).
  const zoomBars = zoomView === "all" ? undefined : Number(zoomView);
  const pixelsPerBeat = Math.max(1, rollSize.width - PIANO_ROLL_GUTTER)
    / (zoomBars === undefined ? totalBeats : Math.min(totalBeats, zoomBars * beatsPerBar));
  const visibleBeats = Math.min(
    totalBeats,
    Math.max(1, (rollSize.width - PIANO_ROLL_GUTTER) / pixelsPerBeat),
  );
  const maxStart = Math.max(0, totalBeats - visibleBeats);
  // The notes that sound when the session is played, in the order they start (for the lights).
  const soundingIndex = useMemo(() => buildSoundingIndex(session), [session]);
  // P23-31 P6: the same, for the 「鳴っている音」 line — a part hidden with the eye is not named.
  const soundingLine = useMemo(() => soundingLineIndex(session), [session]);
  const soundingLineRef = useRef(soundingLine);
  soundingLineRef.current = soundingLine;
  // The frame loop reads the latest of these (it is not recreated when they change).
  const live = useRef({ index: soundingIndex, totalBeats, beatsPerBar, visibleBeats, maxStart, follow, viewportStart: viewportStartBeat });
  live.current = { index: soundingIndex, totalBeats, beatsPerBar, visibleBeats, maxStart, follow, viewportStart: viewportStartBeat };
  useEffect(() => {
    if (!playingRef.current) playheadRef.current = playheadBeat;
  }, [playheadBeat]);

  /** P23-31 P6: the notes of 「鳴っている音」 at a place (the line keeps them while stopped). */
  const writeSoundingLine = useCallback((beat: number) => {
    if (!soundingRef.current) return;
    const text = soundingText(soundingAt(soundingLineRef.current, beat));
    soundingRef.current.textContent = text;
    soundingRef.current.title = text;
  }, []);

  // Stopped: the line names what sounds at the playhead (while playing, the frame loop writes it).
  useEffect(() => {
    if (playingRef.current) return;
    writeSoundingLine(playheadBeat);
  }, [playheadBeat, soundingLine, writeSoundingLine]);

  // Only the roles and the notes matter for Harmonic Core's weights; solo / mute / visibility do not.
  const roleSignature = session.voices
    .map((voice) => `${voice.id}:${voice.assignedRole}:${voice.included}`)
    .join("|");
  const multipliers = useMemo(
    () => (contribution === "harmonic-core"
      ? harmonicCoreNoteMultipliers(session, splits)
      : undefined),
    // roleSignature stands for the roles; solo / mute / visibility do not change the weights.
    [contribution, session.notes, session.controlChanges, session.sources, roleSignature, splits],
  );

  useEffect(() => () => {
    stopPreview();
    cancelFrame(frameIdRef.current);
  }, []);

  // The roll takes all the room the right column has; its rows are sized from the height.
  useEffect(() => {
    const element = rollAreaRef.current;
    if (!element) return undefined;
    const measure = () => setRollSize({
      width: Math.max(280, Math.floor(element.clientWidth)),
      height: Math.max(120, Math.floor(element.clientHeight)),
    });
    measure();
    if (typeof ResizeObserver === "undefined") return undefined;
    let frame = 0;
    const observer = new ResizeObserver(() => {
      globalThis.cancelAnimationFrame?.(frame);
      frame = globalThis.requestAnimationFrame
        ? globalThis.requestAnimationFrame(measure)
        : 0;
      if (!globalThis.requestAnimationFrame) measure();
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      globalThis.cancelAnimationFrame?.(frame);
    };
  }, []);

  useEffect(() => {
    const latestSourceId = session.latestSourceId;
    if (!latestSourceId) {
      setHighlightedSourceId(undefined);
      return undefined;
    }
    setHighlightedSourceId(latestSourceId);
    const newest = session.voices.find((voice) => voice.sourceId === latestSourceId);
    if (newest) setSelectedVoiceId(newest.id);
    const timer = globalThis.setTimeout(() => setHighlightedSourceId(undefined), 1800);
    return () => globalThis.clearTimeout(timer);
  }, [session.latestSourceId]);

  useEffect(() => {
    if (session.voices.some((voice) => voice.id === selectedVoiceId)) return;
    setSelectedVoiceId(session.voices[0]?.id);
  }, [selectedVoiceId, session.voices]);

  useEffect(() => {
    setViewportStartBeat((current) => Math.min(current, maxStart));
  }, [maxStart]);

  // V420-UI-1: 詳しい設定 closes on a press outside it and on Escape; the button takes the focus back.
  const advTriggerRef = useRef<HTMLButtonElement>(null);
  const advPanelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!advancedOpen) return undefined;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (advTriggerRef.current?.contains(target) || advPanelRef.current?.contains(target)) return;
      setAdvancedOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setAdvancedOpen(false);
      advTriggerRef.current?.focus();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [advancedOpen]);

  /** The frame loop ends. The place it stopped at is written to the state once; the lights go out, the line stays. */
  const endFrames = useCallback(() => {
    playTokenRef.current += 1;
    cancelFrame(frameIdRef.current);
    frameIdRef.current = undefined;
    if (!playingRef.current) return;
    playingRef.current = false;
    setFramesRunning(false);
    setPlayheadBeat(playheadRef.current);
    rollApiRef.current?.rest(playheadRef.current);
    // P23-31 P6: the line keeps the notes of the place it stopped at.
    writeSoundingLine(playheadRef.current);
  }, [writeSoundingLine]);

  /** V411-02 §5-2-2: the timer that ends the song at its musical length (the sound may end sooner). */
  const endTimerRef = useRef<ReturnType<typeof setTimeout>>();
  const clearEndTimer = useCallback(() => {
    if (endTimerRef.current !== undefined) {
      clearTimeout(endTimerRef.current);
      endTimerRef.current = undefined;
    }
  }, []);
  useEffect(() => clearEndTimer, [clearEndTimer]);

  const stopSessionPlayback = useCallback(() => {
    clearEndTimer();
    onStop?.();
    stopPreview();
    endFrames();
    setPlaybackActive(false);
  }, [clearEndTimer, endFrames, onStop]);

  /** V411-02 §5-2-2: the song reached its end — the sound stops, the head goes back to the top. */
  const finishAtEnd = useCallback(() => {
    endTimerRef.current = undefined;
    onStop?.();
    stopPreview();
    endFrames();
    setPlaybackActive(false);
    playheadRef.current = 0;
    setPlayheadBeat(0);
    rollApiRef.current?.rest(0);
    overviewApiRef.current?.moveHead(0);
    if (live.current.follow) {
      live.current.viewportStart = 0;
      setViewportStartBeat(0);
    }
  }, [endFrames, onStop]);
  // The frame loop reads the newest of this.
  const finishAtEndRef = useRef(finishAtEnd);
  finishAtEndRef.current = finishAtEnd;

  function startFrames(startBeat: number, bpm: number, audioStartTime?: number) {
    cancelFrame(frameIdRef.current);
    const startedAt = performanceNow();
    playingRef.current = true;
    setFramesRunning(true);
    playheadRef.current = startBeat;
    let lastBar = -1;
    // Not set yet: the first frame always writes the names (even when nothing sounds).
    let sounding: readonly PreAnalysisNote[] | undefined;
    const step = () => {
      const now = live.current;
      // V431i: the line counts from the first note reaching the ear (the press clock is the fallback).
      const elapsedMs = audibleElapsedAt(startedAt, audioStartTime).ms;
      const beat = Math.min(now.totalBeats, startBeat + elapsedMs / 1000 * bpm / 60);
      playheadRef.current = beat;
      const next = soundingAt(now.index, beat, sounding);
      if (next !== sounding) {
        sounding = next;
        if (soundingRef.current) {
          // The whole list is in the tooltip: on a narrow row the text is cut short.
          soundingRef.current.textContent = soundingText(next);
          soundingRef.current.title = soundingRef.current.textContent;
        }
      }
      rollApiRef.current?.frame(beat, sounding ?? []);
      overviewApiRef.current?.moveHead(beat);
      const bar = Math.floor(beat / now.beatsPerBar) + 1;
      if (bar !== lastBar) {
        lastBar = bar;
        if (barRef.current) barRef.current.textContent = String(bar);
      }
      if (now.follow) {
        const start = followStart(now.viewportStart, beat, now.visibleBeats, now.maxStart);
        if (start !== now.viewportStart) {
          now.viewportStart = start;
          setViewportStartBeat(start);
        }
      }
      frameIdRef.current = requestFrame(step);
    };
    frameIdRef.current = requestFrame(step);
  }

  async function playSession() {
    if (onPlay) {
      setPlaybackActive(true);
      onPlay();
      return;
    }
    setPlaybackError(undefined);
    const master = session.sources.find((source) =>
      source.id === session.masterSourceId) ?? session.sources[0];
    const bpm = master?.representativeBpm ?? 96;
    const startBeat = playheadBeat >= totalBeats ? 0 : playheadBeat;
    const notes = sessionPreviewNotes(session, startBeat);
    if (!notes.length) {
      setPlaybackError("再生できるパートがありません。ソロと消音を確認してください。");
      return;
    }
    setPlayheadBeat(startBeat);
    setPlaybackActive(true);
    const token = playTokenRef.current + 1;
    playTokenRef.current = token;
    // V411-02 §5-2-2: the end is the music's length, not the tail of the rendered sound (+1.1s).
    const spanMs = Math.max(0, (totalBeats - startBeat) * 60_000 / bpm);
    const requestedAt = performanceNow();
    try {
      await previewMidiNotes(notes, bpm, previewSound, {
        onStarted(info) {
          if (playTokenRef.current !== token) return; // stopped before the sound began
          setPlaybackActive(true);
          startFrames(startBeat, bpm, info?.audioStartTime);
          // The preparation already spent part of the song: only the rest is left to play.
          clearEndTimer();
          endTimerRef.current = setTimeout(() => {
            if (playTokenRef.current === token) finishAtEndRef.current();
          }, Math.max(0, spanMs - (performanceNow() - requestedAt)));
        },
        onEnded() {
          // An early ending (a last note held or a rest) does not stop the song: the timer does.
        },
      });
    } catch {
      stopSessionPlayback();
      setPlaybackError("MIDIパートを再生できませんでした。");
    }
  }
  function togglePlayback() {
    if (playbackActive) stopSessionPlayback();
    else void playSession();
  }

  function setPreset(preset: PreAnalysisSelectionPreset) {
    stopSessionPlayback();
    onSessionChange(applyAnalysisSessionPreset(session, preset));
  }

  function setContribution(preset: VoiceContributionPreset) {
    stopSessionPlayback();
    onSessionChange(setAnalysisSessionVoiceContributionPreset(session, preset));
  }

  const setRole = useCallback((voiceId: string, role: RoleView) => {
    stopSessionPlayback();
    const assignedRole = roleValue(role);
    const next = updateAnalysisSessionVoice(session, voiceId, {
      assignedRole,
      included: assignedRole !== "exclude",
    });
    onSessionChange({ ...next, preset: "custom" });
  }, [onSessionChange, session, stopSessionPlayback]);

  function updateVoice(
    voiceId: string,
    changes: Parameters<typeof updateAnalysisSessionVoice>[2],
  ) {
    if (changes.muted !== undefined || changes.solo !== undefined) stopSessionPlayback();
    onSessionChange(updateAnalysisSessionVoice(session, voiceId, changes));
  }

  function toggleSolo(voiceId: string) {
    stopSessionPlayback();
    const current = session.voices.find((voice) => voice.id === voiceId);
    onSessionChange({
      ...session,
      voices: session.voices.map((voice) => ({
        ...voice,
        solo: voice.id === voiceId ? !current?.solo : false,
      })),
    });
  }

  function setTimelinePosition(beat: number) {
    const next = clamp(beat, 0, totalBeats);
    stopSessionPlayback();
    setPlayheadBeat(next);
    setViewportStartBeat(clamp(next - visibleBeats / 2, 0, maxStart));
  }

  function setViewportPosition(beat: number) {
    stopSessionPlayback();
    setViewportStartBeat(clamp(beat, 0, maxStart));
  }

  // 「このパートを線で分ける」. The line is session-only and never touches the part itself.
  function voicePitchRange(voiceId: string): { low: number; high: number } | undefined {
    const notes = notesByVoice.get(voiceId);
    if (!notes?.length) return undefined;
    let low = 127;
    let high = 0;
    for (const note of notes) {
      low = Math.min(low, note.pitch);
      high = Math.max(high, note.pitch);
    }
    return { low, high };
  }

  function changeSplits(next: PartSplits) {
    stopSessionPlayback();
    onSplitsChange?.(next);
  }

  function startSplit(voiceId: string) {
    const range = voicePitchRange(voiceId);
    if (!range) return;
    const suggested = suggestMelodyFrom(notesByVoice.get(voiceId) ?? []);
    // Nothing found: the line sits above the highest note (nothing is cut off) and the card says so.
    changeSplits({ ...splits, [voiceId]: { melodyFrom: suggested ?? Math.min(127, range.high + 1) } });
    setSelectedVoiceId(voiceId);
  }

  function moveSplit(voiceId: string, pitch: number) {
    const range = voicePitchRange(voiceId);
    if (!range || !splits[voiceId]) return;
    // The line has to leave at least one note below it.
    const melodyFrom = clamp(Math.round(pitch), range.low + 1, Math.min(127, range.high + 1));
    if (melodyFrom === splits[voiceId]!.melodyFrom) return;
    changeSplits({ ...splits, [voiceId]: { ...splits[voiceId]!, melodyFrom } });
  }

  function removeSplit(voiceId: string) {
    const rest = { ...splits };
    delete rest[voiceId];
    changeSplits(rest);
  }

  // A line of a part that is gone, or is no longer a chord part, is dropped.
  useEffect(() => {
    const stale = Object.keys(splits).filter((id) => {
      const voice = session.voices.find((entry) => entry.id === id);
      return !voice || !canSplitPart(voice);
    });
    if (!stale.length) return;
    const rest = { ...splits };
    for (const id of stale) delete rest[id];
    onSplitsChange?.(rest);
  }, [onSplitsChange, session.voices, splits]);

  const zoomStep = useCallback((direction: 1 | -1) => {
    // V411-02 §5-3-4: Ctrl + ホイール moves one answer: 全体 → 16 → 8 → 4, and back, stopping at the ends.
    setZoomView((current) => {
      const index = ZOOM_VIEWS.indexOf(current) + direction;
      return ZOOM_VIEWS[Math.max(0, Math.min(ZOOM_VIEWS.length - 1, index))]!;
    });
  }, []);

  // Keyboard: ↑↓ part, 1 2 3 0 role, S solo, M mute, Space play, Enter analyse, Ctrl+Enter analyse and save.
  const keyHandlerRef = useRef<(event: KeyboardEvent) => void>();
  keyHandlerRef.current = (event) => {
    if (event.defaultPrevented || isBackgroundKeyBlocked(event)) return;
    // V433 U19: Ctrl+Enter is 「解析して保存」 — the same analysis, then the same whole-song save.
    if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key === "Enter") {
      if (event.repeat) return;
      if (!busy && analyzedCount > 0 && onAnalyzeAndSave) {
        event.preventDefault();
        onAnalyzeAndSave();
      }
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target;
    if (target instanceof HTMLElement) {
      if (target.closest("input, select, textarea, [contenteditable='true']")) return;
      // A focused button keeps Enter / Space for itself.
      if ((event.key === "Enter" || event.key === " ") && target.closest("button, a, [role='radio']")) return;
    }
    const index = session.voices.findIndex((voice) => voice.id === selectedVoiceId);
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    if (key === "ArrowDown" || key === "ArrowUp") {
      if (!session.voices.length) return;
      event.preventDefault();
      const next = key === "ArrowDown"
        ? Math.min(session.voices.length - 1, Math.max(0, index) + 1)
        : Math.max(0, (index < 0 ? 0 : index) - 1);
      setSelectedVoiceId(session.voices[next]!.id);
      return;
    }
    if ((key === "1" || key === "2" || key === "3" || key === "0") && selectedVoiceId) {
      const voice = session.voices.find((entry) => entry.id === selectedVoiceId);
      if (!voice || voice.isDrum) return;
      event.preventDefault();
      setRole(voice.id, { "1": "chord", "2": "bass", "3": "melody", "0": "off" }[key] as RoleView);
    } else if (key === "s" && selectedVoiceId) {
      event.preventDefault();
      toggleSolo(selectedVoiceId);
    } else if (key === "m" && selectedVoiceId) {
      const voice = session.voices.find((entry) => entry.id === selectedVoiceId);
      if (!voice) return;
      event.preventDefault();
      updateVoice(voice.id, { muted: !voice.muted });
    } else if (key === " ") {
      event.preventDefault();
      togglePlayback();
    } else if (key === "Enter") {
      if (!busy && analyzedCount > 0) {
        event.preventDefault();
        onAnalyze();
      }
    } else if (key === "Escape") {
      setAdvancedOpen(false);
    }
  };
  useEffect(() => {
    const handler = (event: KeyboardEvent) => keyHandlerRef.current?.(event);
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  const meterUnusual = session.sources.some((source) => {
    const meter = source.timeSignatures[0];
    return meter !== undefined && isUnusualMeter(meter.numerator, meter.denominator);
  });
  const tempoVaries = session.sources.some((source) => tempoVariationLabel(source) !== undefined);
  // 「前回と同じ設定」: offered only when the shape of the parts matches; applied only on a press.
  const memoryEntry = useMemo(
    () => findPreAnalysisMemory({ voices: session.voices }),
    [session.voices],
  );
  const memoryApplied = useMemo(
    () => (memoryEntry ? applyPreAnalysisMemory(session, splits, memoryEntry) : undefined),
    [session, splits, memoryEntry],
  );
  const notices = buildNotices({
    session,
    names,
  });
  const allClear = notices.length === 0 && !meterUnusual && !tempoVaries && memoryUndo === undefined;

  const multiSource = session.sources.length > 1;
  // 単純な MIDI: one part, used as chords, nothing the app wants looked at (the condition of the old
  // compact view, `needsPreAnalysisReview`). The roll stays; only the list of parts is folded.
  const onlyPart = analyzedCount === 1 ? session.voices.find(isAnalyzedVoice) : undefined;
  const collapsed = !partsOpen
    && onlyPart !== undefined
    && voiceRoleView(onlyPart) === "chord"
    && Object.keys(splits).length === 0
    && !needsPreAnalysisReview(session);
  const collapsedText = onlyPart
    ? `${names.get(onlyPart.id) ?? onlyPart.displayName} 1パートをコードとして解析します`
    : "";

  function applyMemory() {
    if (!memoryApplied?.changed) return;
    stopSessionPlayback();
    setMemoryUndo({ session, splits });
    onSessionChange(memoryApplied.session);
    onSplitsChange?.(memoryApplied.splits);
  }

  function runNoticeAction(notice: Notice, kind: NoticeActionKind) {
    if (kind === "use-memory") applyMemory();
    else if (kind === "use-both" && notice.voiceId) {
      stopSessionPlayback();
      onSessionChange({
        ...updateAnalysisSessionVoice(session, notice.voiceId, { assignedRole: "harmony", included: true }),
        preset: "custom",
      });
    }
  }

  return (
    <section
      className="lv-pa"
      data-testid="pre-analysis-workspace"
      data-pre-analysis-mode="review"
      aria-label="取り込み前の確認"
    >
      <header className="lv-pa-head">
        <h2 className="lv-r6-pre-title">取り込み前の確認</h2>
        <ol className="lv-pa-steps" aria-label="取り込みの流れ">
          <li data-state="done">
            <span className="lv-pa-step-n" aria-hidden="true">✓</span>
            MIDI をドロップ
            <span className="sr-only">（済み）</span>
          </li>
          <li data-state="current" aria-current="step">
            <span className="lv-pa-step-n" aria-hidden="true">2</span>
            パートを確かめる
          </li>
          <li data-state="todo">
            <span className="lv-pa-step-n" aria-hidden="true">3</span>
            選んで保存
          </li>
        </ol>
        <div className="lv-pa-files">
          {session.sources.map((source) => (
            <div
              key={source.id}
              className="lv-pa-file"
              data-source-id={source.id}
              data-new-source={highlightedSourceId === source.id || undefined}
            >
              <span className="lv-pa-file-name">{source.displayName}</span>
              <span className="lv-pa-file-meta">{sourceSummary(source)}</span>
            </div>
          ))}
        </div>
        {allClear ? <span className="lv-pa-ok">✓ テンポ・拍子に問題なし</span> : null}
        <span className="lv-pa-spacer" />
        {/* V411-02 §5-3-2: the ？ that explained the whole screen is gone; the shortcuts live in 「?」. */}
        <Button
          variant="secondary"
          data-testid="pre-analysis-add-midi"
          onClick={onAddMidi}
        >
          <Plus size={16} aria-hidden="true" />
          他パートのMIDIを追加
        </Button>
      </header>

      {requiresReanalysis || notices.length ? (
        <div className="lv-pa-notices" data-testid="pre-analysis-notices">
          {requiresReanalysis ? (
            <p className="lv-pa-notice" data-testid="pre-analysis-reanalysis-required" role="status">
              <span>
                ⚠ 再解析が必要です。変更した設定はまだ結果に反映されていません。「解析する」を押してください。
              </span>
            </p>
          ) : null}
          {notices.map((notice) => (
            <p
              className="lv-pa-notice"
              key={notice.id}
              data-testid={`pre-analysis-notice-${notice.id}`}
              data-tone={notice.tone}
              role="status"
            >
              <span>{notice.tone === "info" ? "" : "⚠ "}{notice.text}</span>
              {notice.actions.map((action) => (
                <button
                  type="button"
                  className="lv-pa-notice-button"
                  key={action.label}
                  data-testid={action.testId}
                  onClick={() => runNoticeAction(notice, action.kind)}
                >
                  {action.label}
                </button>
              ))}
            </p>
          ))}
        </div>
      ) : null}

      <div className="lv-pa-main">
        <aside className="lv-pa-parts" aria-label="パート" data-collapsed={collapsed || undefined}>
          {collapsed ? (
            <div className="lv-pa-collapsed" data-testid="pre-analysis-collapsed">
              <p>{collapsedText}</p>
              <button type="button" className="lv-pa-link" aria-expanded="false" onClick={() => setPartsOpen(true)}>
                パートを確認する ▾
              </button>
            </div>
          ) : null}
          <div className="lv-pa-parts-head">
            <h3>パート</h3>
            <span className="lv-pa-parts-count">{session.voices.length}つ</span>
            <span className="lv-pa-spacer" />
            <button
              type="button"
              className="lv-pa-link"
              onClick={() => {
                stopSessionPlayback();
                onSessionChange(resetAnalysisSessionAuto(session));
              }}
            >
              <RotateCcw size={16} aria-hidden="true" />
              自動の見立てに戻す
            </button>
          </div>

          {/* V411-02 §5-5: the automatic offer is gone; only the 「元に戻す」 after applying from 詳しい設定 stays. */}
          {memoryUndo ? (
            <div className="lv-pa-memory" data-testid="pre-analysis-memory-applied" role="status">
              <p className="lv-pa-memory-text">
                前回の役割を使いました。今回の曲にも合っているか、色で確かめてください
              </p>
              <button
                type="button"
                className="lv-pa-memory-button"
                data-testid="pre-analysis-memory-undo"
                onClick={() => {
                  stopSessionPlayback();
                  onSessionChange(memoryUndo.session);
                  onSplitsChange?.(memoryUndo.splits);
                  setMemoryUndo(undefined);
                }}
              >
                元に戻す
              </button>
            </div>
          ) : null}

          {/* P23-31 P3: the mock's one-line guide under 「パート n つ」. */}
          {memoryUndo ? null : (
            <p className="lv-pa-guide">色を見て、役割が合っているか確かめてください。合っていれば、そのまま「解析する」へ。</p>
          )}

          <div className="lv-pa-mix" data-testid="pre-analysis-mix">
            <h4 className="sr-only" id="pre-analysis-voice-contribution">コードとメロディが混ざっていたら（全パート共通）</h4>
            <span className="lv-pa-mix-label">混ざったパートの扱い</span>
            <button
              type="button"
              className="lv-pa-mix-q"
              aria-label="混ざったパートの扱いの説明"
              aria-describedby="pre-analysis-mix-note"
              aria-expanded={mixNoteOpen}
              onFocus={() => setMixNoteOpen(true)}
              onBlur={() => setMixNoteOpen(false)}
              onClick={() => setMixNoteOpen(true)}
            >
              <CircleHelp size={16} aria-hidden="true" />
            </button>
            <p id="pre-analysis-mix-note" className="lv-pa-mix-note" data-open={mixNoteOpen || undefined}>
              {contribution === "harmonic-core"
                ? "和音の名前の決め方を変えます。曲によっては結果が変わらないこともあります"
                : "すべてコードの音として扱います（今までの「標準」）"}
            </p>
            <span className="lv-pa-spacer" />
            {/* V411-02 §5-3-3: the same sliding pills the workspace uses; the two answers keep their words. */}
            <SegmentedControl
              className="lv-pa-seg"
              label="混ざったパートの扱い"
              value={contribution}
              onChange={(next) => setContribution(next)}
              options={[
                { value: "standard", label: "分けない", testId: "contribution-standard" },
                { value: "harmonic-core", label: "アプリに任せる", testId: "contribution-harmonic-core" },
              ]}
            />
          </div>

          <div className="lv-pa-plist" data-testid="pre-analysis-part-list">
            {session.sources.map((source) => {
              const voices = session.voices.filter((voice) => voice.sourceId === source.id);
              return (
                <section
                  key={source.id}
                  className="lv-pa-source"
                  data-new-source={highlightedSourceId === source.id || undefined}
                >
                  {multiSource ? (
                    <div className="lv-pa-source-head">
                      <span className="lv-pa-source-name">{source.displayName}</span>
                      <IconButton
                        variant="ghost"
                        size="sm"
                        label={source.visible ? "ファイルを非表示" : "ファイルを表示"}
                        aria-pressed={!source.visible}
                        onClick={() => onSessionChange(updateAnalysisSessionSource(
                          session,
                          source.id,
                          { visible: !source.visible },
                        ))}
                      >
                        {source.visible ? <Eye size={16} /> : <EyeOff size={16} />}
                      </IconButton>
                      <IconButton
                        variant="ghost"
                        size="sm"
                        label={source.muted ? "ファイルの消音を解除" : "ファイルを消音"}
                        aria-pressed={source.muted}
                        onClick={() => {
                          stopSessionPlayback();
                          onSessionChange(updateAnalysisSessionSource(
                            session,
                            source.id,
                            { muted: !source.muted },
                          ));
                        }}
                      >
                        {source.muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
                      </IconButton>
                      <IconButton
                        variant="ghost"
                        size="sm"
                        label={`MIDIを削除: ${source.displayName}`}
                        disabled={session.sources.length === 1}
                        onClick={() => {
                          stopSessionPlayback();
                          onRemoveSource(source.id);
                        }}
                      >
                        <Trash2 size={16} aria-hidden="true" />
                      </IconButton>
                    </div>
                  ) : null}
                  {voices.map((voice) => {
                    const name = names.get(voice.id) ?? voice.displayName;
                    const role = voiceRoleView(voice);
                    const auto = isAutoVoice(voice);
                    const reason = autoOffReason(voice);
                    const locked = voice.isDrum
                      || (session.preset !== "custom" && Boolean(voice.duplicateOf));
                    const selected = selectedVoiceId === voice.id;
                    return (
                      <div
                        key={voice.id}
                        className="lv-pa-part"
                        data-voice-id={voice.id}
                        data-voice-channel={voice.channel}
                        data-role={role}
                        data-selected={selected || undefined}
                        data-off={role === "off" || undefined}
                        tabIndex={0}
                        onMouseEnter={() => setHoveredVoiceId(voice.id)}
                        onMouseLeave={() => setHoveredVoiceId(undefined)}
                        onFocus={(event) => {
                          // P23-31 P5: only a keyboard focus (Tab) lights the roll; a mouse press does not.
                          if (isFocusVisible(event.target)) setHoveredVoiceId(voice.id);
                        }}
                        onBlur={() => setHoveredVoiceId(undefined)}
                        onClick={() => setSelectedVoiceId(voice.id)}
                      >
                        {/* A2: the row is a name line (dot, name, 自動/変更, S, M, the eye) and a role line. */}
                        <div className="lv-pa-prow">
                          <span
                            className="lv-pa-dot"
                            style={{ backgroundColor: ROLE_COLOR[role] }}
                            aria-hidden="true"
                          />
                          <span className="lv-pa-pname">{name}</span>
                          <span
                            className="lv-pa-badge lv-tip-host"
                            data-changed={!auto || undefined}
                          >
                            {auto ? "自動" : "変更"}
                            <HoverTip placement="bottom">{auto ? autoTooltip(voice) : "手で変えています。「自動の見立てに戻す」で戻せます"}</HoverTip>
                          </span>
                          <span className="lv-pa-pact">
                            <button
                              type="button"
                              className="lv-pa-mini lv-tip-host"
                              data-on={voice.solo || undefined}
                              aria-pressed={voice.solo}
                              aria-label={`${name}をソロ`}
                              onClick={(event) => { event.stopPropagation(); toggleSolo(voice.id); }}
                            >
                              S
                              <HoverTip placement="bottom" end>ソロ</HoverTip>
                            </button>
                            <button
                              type="button"
                              className="lv-pa-mini lv-tip-host"
                              data-on={voice.muted || undefined}
                              aria-pressed={voice.muted}
                              aria-label={voice.muted ? `${name}の消音を解除` : `${name}を消音`}
                              onClick={(event) => {
                                event.stopPropagation();
                                updateVoice(voice.id, { muted: !voice.muted });
                              }}
                            >
                              M
                              <HoverTip placement="bottom" end>消音</HoverTip>
                            </button>
                            <button
                              type="button"
                              className="lv-pa-mini lv-tip-host"
                              data-on={!voice.visible || undefined}
                              aria-pressed={!voice.visible}
                              aria-label={voice.visible ? `${name}を非表示` : `${name}を表示`}
                              onClick={(event) => {
                                event.stopPropagation();
                                updateVoice(voice.id, { visible: !voice.visible });
                              }}
                            >
                              {voice.visible ? <Eye size={16} aria-hidden="true" /> : <EyeOff size={16} aria-hidden="true" />}
                              <HoverTip placement="bottom" end>{voice.visible ? "非表示" : "表示"}</HoverTip>
                            </button>
                          </span>
                        </div>
                        <div className="lv-pa-roles" role="group" aria-label={`${name}の役割`}>
                          {ROLE_ORDER.map((candidate) => (
                            <button
                              key={candidate}
                              type="button"
                              className="lv-pa-role"
                              data-r={candidate}
                              data-on={role === candidate || undefined}
                              aria-pressed={role === candidate}
                              disabled={locked}
                              onClick={(event) => {
                                event.stopPropagation();
                                setSelectedVoiceId(voice.id);
                                setRole(voice.id, candidate);
                              }}
                            >
                              {ROLE_LABEL[candidate]}
                            </button>
                          ))}
                        </div>
                        {/* A2: only the selected part opens its details. */}
                        {selected ? (
                          <div className="lv-pa-pdetail" data-testid="pre-analysis-part-detail">
                            {multiSource ? (
                              <div className="lv-pa-pmeta lv-pa-pfile">{source.displayName}</div>
                            ) : null}
                            <div className="lv-pa-pmeta">{voiceMetadata(voice)}</div>
                            {reason ? <div className="lv-pa-pmeta lv-pa-preason">{reason}</div> : null}
                            {canSplitPart(voice) ? (
                              <SplitTool
                                name={name}
                                line={splits[voice.id]?.melodyFrom}
                                notes={notesByVoice.get(voice.id) ?? []}
                                onStart={() => startSplit(voice.id)}
                                onMove={(pitch) => moveSplit(voice.id, pitch)}
                                onRemove={() => removeSplit(voice.id)}
                              />
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </section>
              );
            })}
          </div>
        </aside>

        <section className="lv-pa-stage" aria-label="ピアノロール">
          <div className="lv-pa-transport" data-sounding={framesRunning || undefined}>
            <Button
              variant={playbackActive ? "danger" : "primary"}
              data-testid="pre-analysis-playback-toggle"
              data-active={playbackActive || undefined}
              data-role={playbackActive ? "stop" : "play"}
              aria-label={playbackActive ? "停止" : "再生"}
              aria-pressed={playbackActive}
              onClick={togglePlayback}
            >
              {playbackActive
                ? <StopFilledIcon size={16} aria-hidden="true" />
                : <PlayFilledIcon size={16} aria-hidden="true" />}
              {playbackActive ? "停止" : "再生"}
            </Button>
            <span className="lv-pa-time" data-testid="pre-analysis-bar-label" aria-live="off">
              <span ref={barRef} style={{ display: "inline-block", minWidth: `${String(Math.max(1, Math.ceil(totalBeats / beatsPerBar))).length}ch`, textAlign: "right" }}>{Math.floor(playheadBeat / beatsPerBar) + 1}</span>小節目 / {Math.max(1, Math.ceil(totalBeats / beatsPerBar))}
            </span>
            {/* V411-02 §5-3-4: the same 追従 button the Vault's editor has, and 表示 as sliding pills. */}
            <button type="button" className="lv-pa-follow" aria-pressed={follow} onClick={() => setFollow((value) => !value)}>追従</button>
            <div className="lv-pa-display">
              <span className="lv-pa-display-label">表示：</span>
              <SegmentedControl
                label="表示"
                className="lv-pa-zoom-pills"
                value={zoomView}
                onChange={(next) => setZoomView(next)}
                options={[
                  { value: "all", label: "全体", ariaLabel: "全体", testId: "pre-analysis-zoom-all" },
                  { value: "16", label: "16", ariaLabel: "16小節", testId: "pre-analysis-zoom-16" },
                  { value: "8", label: "8", ariaLabel: "8小節", testId: "pre-analysis-zoom-8" },
                  { value: "4", label: "4", ariaLabel: "4小節", testId: "pre-analysis-zoom-4" },
                ]}
              />
              <span className="lv-pa-display-unit">小節</span>
            </div>
            {/* A5: the colour legend and the count per role are one row of chips on the right. */}
            <div className="lv-pa-sum" data-testid="pre-analysis-summary" aria-live="polite">
              {summary.map((group) => (
                <span
                  className="lv-pa-chip lv-tip-host"
                  key={group.role}
                  data-role={group.role}
                >
                  <i style={{ background: ROLE_COLOR[group.role] }} />
                  {ROLE_LABEL[group.role]} {group.names.length}
                  {/* V411-02 §5-3-1: the names behind the count, in the shared chip. */}
                  <HoverTip placement="bottom" end>{`${ROLE_LABEL[group.role]}: ${group.names.length > 0 ? group.names.join("、") : "なし"}`}</HoverTip>
                </span>
              ))}
            </div>
          </div>
          {/* P23-31 P6: the notes sounding at the playhead, just under the play row (the mock's line). */}
          <p className="lv-pa-soundline" data-testid="pre-analysis-sounding">
            <span>鳴っている音</span>{" "}
            <b ref={soundingRef} className="lv-pa-soundline-notes" />
          </p>
          {playbackError ? <p className="lv-pa-error" role="alert">{playbackError}</p> : null}
          {/* A4: 「曲全体」 sits above the roll, with the same beat grid as the roll's plot. */}
          <div className="lv-pa-overview-head">
            <h3>曲全体</h3>
            {/* V420-UI-3: the vertical zoom sits right of 「曲全体」, side by side (− then ＋). */}
            <div className="lv-pa-vzoom">
              <button type="button" className="lv-pa-vzoom-btn" data-testid="pre-analysis-vzoom-out"
                aria-label="縦に縮める" disabled={rowScale <= ROW_SCALES[0]!}
                onClick={() => setRowScale(nextRowScale(rowScale, -1))}>
                <Minus size={16} aria-hidden="true" />
              </button>
              <button type="button" className="lv-pa-vzoom-btn" data-testid="pre-analysis-vzoom-in"
                aria-label="縦に広げる" disabled={rowScale >= ROW_SCALES[ROW_SCALES.length - 1]!}
                onClick={() => setRowScale(nextRowScale(rowScale, 1))}>
                <Plus size={16} aria-hidden="true" />
              </button>
            </div>
          </div>
          <OverviewBand
            session={session}
            totalBeats={totalBeats}
            visibleBeats={visibleBeats}
            viewportStartBeat={viewportStartBeat}
            playheadBeat={playheadBeat}
            apiRef={overviewApiRef}
            onSeek={setTimelinePosition}
            onMoveWindow={setViewportPosition}
          />
          <div className="lv-pa-roll-area" ref={rollAreaRef}>
            <PreAnalysisPianoRoll
              session={session}
              selectedVoiceId={selectedVoiceId}
              {...(hoveredVoiceId ? { highlightVoiceId: hoveredVoiceId } : {})}
              width={rollSize.width}
              height={rollSize.height}
              rowScale={rowScale}
              pixelsPerBeat={pixelsPerBeat}
              viewportStartBeat={viewportStartBeat}
              playheadBeat={playheadBeat}
              overlayApiRef={rollApiRef}
              multipliers={multipliers}
              splits={splits}
              onSplitChange={moveSplit}
              onSelectVoice={setSelectedVoiceId}
              onViewportStartChange={setViewportPosition}
              onPlayheadBeatChange={(beat) => {
                stopSessionPlayback();
                setPlayheadBeat(beat);
              }}
              onZoomStep={zoomStep}
            />
          </div>
        </section>
      </div>

      <footer className="lv-pa-bottom">
        {/* A6: the bottom band is 「詳しい設定」, the warnings and 「解析する」 — nothing else. */}
        <div className="lv-pa-bottom-warn">
          {analyzedCount === 0 ? (
            <p id="pre-analysis-disabled-reason" className="lv-pa-warn">
              解析するパートを1つ以上選んでください。
            </p>
          ) : hasChordPart ? null : (
            <p className="lv-pa-warn" data-testid="pre-analysis-no-chord">
              コードのパートがありません。パートを1つ「コード」にしてください。
            </p>
          )}
        </div>
        <div className="lv-pa-adv-wrap">
          <Button
            variant="secondary"
            className="lv-pa-adv-trigger"
            ref={advTriggerRef}
            data-open={advancedOpen || undefined}
            aria-expanded={advancedOpen}
            aria-controls="pre-analysis-advanced"
            onClick={() => setAdvancedOpen((open) => !open)}
          >
            詳しい設定
            {advancedOpen ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
          </Button>
          <Presence show={advancedOpen} exitMs={180}>{(presence) => (
            <div id="pre-analysis-advanced" className="lv-pa-popover lv-pa-adv lv-pa-adv-fold"
                data-testid="pre-analysis-advanced" ref={advPanelRef} data-presence={presence.state}
                aria-hidden={!advancedOpen || undefined} {...(!advancedOpen ? { inert: "" } : {})}
                onTransitionEnd={(event) => {
                  if (event.propertyName === "grid-template-rows") presence.onTransitionEnd(event);
                }}>
              <div className="lv-pa-adv-clip">
                <div className="lv-pa-adv-content">
              <div className="lv-pa-adv-head">
                <h4 id="pre-analysis-bulk-title">まとめて役割を決める</h4>
                {session.preset === "custom" ? <span className="lv-pa-adv-manual" data-testid="pre-analysis-manual-pill">● 手動設定中</span> : null}
              </div>
              <p>パートの役割を、一度に入れ替えます。</p>
              <SegmentedControl
                className="lv-pa-adv-pills"
                label="まとめて役割を決める"
                value={session.preset}
                onChange={(next) => setPreset(next)}
                options={[
                  { value: "auto", label: "自動", testId: "bulk-preset-auto" },
                  { value: "harmony-bass", label: "コード+ベース", testId: "bulk-preset-harmony-bass" },
                  { value: "accompaniment-only", label: "伴奏のみ", testId: "bulk-preset-accompaniment-only" },
                  { value: "all-pitched", label: "全部", testId: "bulk-preset-all-pitched" },
                ]}
              />
              <hr className="lv-pa-adv-divider" />
              <h4>前回と同じ設定</h4>
              <p>同じ構成の MIDI なら、前回の役割を引き継げます（線の高さは今回の曲に合わせて提案）。</p>
              <Button
                variant="secondary"
                className="lv-pa-adv-wide"
                data-testid="pre-analysis-use-memory"
                disabled={!memoryApplied?.changed}
                onClick={applyMemory}
              >
                前回の設定を使う
              </Button>
              <p className="lv-pa-adv-note" data-reserve="true">
                {memoryApplied?.changed ? null : <span data-testid="pre-analysis-memory-empty">適用できる前回の設定がありません。</span>}
              </p>
                </div>
              </div>
            </div>
          )}</Presence>
        </div>
        {/* P23-31 P7 / V420-UI-3: 「詳しい設定」, 「キャンセル」, 「解析する」 in this order at the right; the warnings stay on the left. */}
        <Button variant="secondary" className="lv-pa-cancel" data-testid="pre-analysis-cancel" disabled={busy} onClick={onCancel}>キャンセル</Button>
        {/* V433 U19: the quiet button left of 解析する — the same save the result screen's 曲全体を保存 makes. */}
        {onAnalyzeAndSave ? (
          <Button
            variant="secondary"
            className="lv-pa-save"
            data-testid="pre-analysis-analyze-and-save"
            disabled={busy || analyzedCount === 0}
            onClick={onAnalyzeAndSave}
            aria-describedby={analyzedCount === 0 ? "pre-analysis-disabled-reason" : undefined}
          >
            解析して保存
            <Kbd className="lv-pa-save-kbd">Ctrl+Enter</Kbd>
          </Button>
        ) : null}
        <Button
          variant="primary"
          className="lv-pa-go"
          data-testid="pre-analysis-analyze"
          disabled={busy || analyzedCount === 0}
          onClick={onAnalyze}
          aria-describedby={analyzedCount === 0 ? "pre-analysis-disabled-reason" : undefined}
        >
          {busy ? "準備中…" : "解析する"}
        </Button>
      </footer>
      <span className="sr-only" data-testid="pre-analysis-part-count">
        {session.voices.length}パート中 {analyzedCount}パートを解析します
      </span>
    </section>
  );
}

interface OverviewApi {
  moveHead(beat: number): void;
}

/** The whole-song strip: the frame is what the roll shows, the white line is where playback is. */
function OverviewBand({
  session,
  totalBeats,
  visibleBeats,
  viewportStartBeat,
  playheadBeat,
  apiRef,
  onSeek,
  onMoveWindow,
}: {
  session: AnalysisSession;
  totalBeats: number;
  visibleBeats: number;
  viewportStartBeat: number;
  playheadBeat: number;
  /** The playing loop moves the head through this, without rendering the screen. */
  apiRef: MutableRefObject<OverviewApi | null>;
  onSeek: (beat: number) => void;
  onMoveWindow: (beat: number) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const total = Math.max(1, totalBeats);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    frame.style.left = `${(viewportStartBeat / total) * 100}%`;
    frame.style.width = `${Math.min(1, visibleBeats / total) * 100}%`;
  }, [total, viewportStartBeat, visibleBeats]);

  // The head: where the position is when stopped; while playing the loop moves it (and paging does not move it back).
  useEffect(() => {
    if (headRef.current) headRef.current.style.left = `${(playheadBeat / total) * 100}%`;
  }, [playheadBeat, total]);

  useEffect(() => {
    apiRef.current = {
      moveHead(beat) {
        if (headRef.current) headRef.current.style.left = `${(beat / total) * 100}%`;
      },
    };
    return () => { apiRef.current = null; };
  }, [apiRef, total]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const box = containerRef.current;
    if (!canvas || !box) return;
    const width = Math.max(1, Math.floor(box.clientWidth));
    const height = Math.max(1, Math.floor(box.clientHeight));
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.clearRect(0, 0, width, height);
    const voices = new Map(session.voices.map((voice) => [voice.id, voice]));
    const notes = visibleNotes(session);
    // V411-02 §5-1: the mini view keeps the same pitch span however the 👁 leaves the parts.
    const pitches = pitchRangeNotes(session).map((note) => note.pitch);
    if (!pitches.length) return;
    const low = Math.min(...pitches);
    const high = Math.max(...pitches);
    const span = Math.max(1, high - low);
    context.globalAlpha = 0.75;
    for (const note of notes) {
      const voice = voices.get(note.voiceId);
      if (!voice) continue;
      const role = voiceRoleView(voice);
      if (role === "off") continue;
      context.fillStyle = ROLE_COLOR[role];
      const x = (note.startBeat / total) * width;
      const y = 2 + (1 - (note.pitch - low) / span) * Math.max(1, height - 6);
      context.fillRect(x, y, Math.max(1, (note.durationBeats / total) * width), 2);
    }
  }, [session, total]);

  return (
    <div className="lv-pa-overview">
      <TimelineNavigator
        frameRef={frameRef}
        headRef={headRef}
        containerRef={containerRef}
        onSeek={(fraction) => onSeek(fraction * total)}
        onMoveWindow={(left) => onMoveWindow(left * total)}
        label="曲全体の帯"
        testId="pre-analysis-overview"
        heightClass="h-9"
      >
        <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true" />
      </TimelineNavigator>
    </div>
  );
}

/** 「このパートを線で分ける」 in a chord part's card: the line, how to move it, and what is said about it. */
function SplitTool({
  name,
  line,
  notes,
  onStart,
  onMove,
  onRemove,
}: {
  name: string;
  line: number | undefined;
  notes: readonly PreAnalysisNote[];
  onStart: () => void;
  onMove: (pitch: number) => void;
  onRemove: () => void;
}) {
  if (line === undefined) {
    return (
      <div className="lv-pa-split">
        <button
          type="button"
          className="lv-pa-mini"
          data-testid="pre-analysis-split-start"
          onClick={(event) => { event.stopPropagation(); onStart(); }}
        >
          このパートを線で分ける
        </button>
      </div>
    );
  }
  const highest = notes.reduce((value, note) => Math.max(value, note.pitch), 0);
  const none = line > highest;
  const chords = !none && chordsAboveLine(notes, line);
  return (
    <div className="lv-pa-split" data-active data-testid="pre-analysis-split" onClick={(event) => event.stopPropagation()}>
      <div className="lv-pa-split-row">
        <span>
          線：<b data-testid="pre-analysis-split-pitch">{pitchLabel(line)}</b> より上をメロディに
        </span>
        <button type="button" className="lv-pa-mini" aria-label={`${name}の線を半音上げる`} onClick={() => onMove(line + 1)}>▲</button>
        <button type="button" className="lv-pa-mini" aria-label={`${name}の線を半音下げる`} onClick={() => onMove(line - 1)}>▼</button>
        <button type="button" className="lv-pa-mini" data-testid="pre-analysis-split-remove" onClick={onRemove}>線を外す</button>
      </div>
      <p className="lv-pa-pmeta lv-pa-split-note" data-testid="pre-analysis-split-check">
        線より上の音は解析に使いません。和音の音が混ざっていないか、色で確かめてください（消さず、解析の後に表示だけ戻します）。このパートでは、線がパート全体の設定より優先されます。音域が重なる曲では分けきれない簡易的な方法です。
      </p>
      {none ? (
        <p className="lv-pa-split-warn" role="status" data-testid="pre-analysis-split-none">
          自動では線の位置を決められませんでした。線を置けば分けられます
        </p>
      ) : null}
      {chords ? (
        <p className="lv-pa-split-warn" role="status" data-testid="pre-analysis-split-chords">
          線より上でも和音が鳴っている所があります。和音の音を切っている可能性があります
        </p>
      ) : null}
    </div>
  );
}

function followStart(
  start: number,
  beat: number,
  visibleBeats: number,
  maxStart: number,
): number {
  if (beat >= start && beat <= start + visibleBeats * 0.8) return start;
  return clamp(beat - visibleBeats * 0.2, 0, maxStart);
}

function sessionBeatsPerBar(session: AnalysisSession): number {
  const source = session.sources.find((candidate) =>
    candidate.id === session.masterSourceId) ?? session.sources[0];
  const meter = source?.timeSignatures[0];
  return meter ? meter.numerator * 4 / meter.denominator : 4;
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

function formatClock(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, "0")}`;
}

/** V411-02 §5-3-4: 1 → 1.5 → 2 → 3, stopping at both ends. */
function nextRowScale(current: number, direction: 1 | -1): number {
  const index = ROW_SCALES.indexOf(current as (typeof ROW_SCALES)[number]);
  const at = index < 0 ? 0 : index;
  return ROW_SCALES[Math.max(0, Math.min(ROW_SCALES.length - 1, at + direction))]!;
}

function sourceSummary(source: AnalysisSession["sources"][number]): string {
  const bpm = source.representativeBpm ?? 120;
  const meter = source.timeSignatures[0];
  const perBar = meter ? meter.numerator * 4 / meter.denominator : 4;
  const bars = Math.max(1, Math.ceil(source.durationBeats / perBar));
  const seconds = Math.max(0, Math.round(source.durationBeats * 60 / bpm));
  return [
    `${bars}小節`,
    `♩${Math.round(bpm)}`,
    meter ? `${meter.numerator}/${meter.denominator}` : "4/4",
    formatClock(seconds),
    tempoVariationLabel(source),
  ].filter(Boolean).join(" ・ ");
}

function tempoVariationLabel(
  source: AnalysisSession["sources"][number],
): string | undefined {
  const low = source.tempoDiagnostics?.weightedP05Bpm;
  const high = source.tempoDiagnostics?.weightedP95Bpm;
  if (!hasRobustTempoVariation(source.tempoDiagnostics) || low === undefined || high === undefined) {
    return undefined;
  }
  return `テンポ変動あり ${Math.round(low)}〜${Math.round(high)} BPM`;
}

function voiceMetadata(voice: AnalysisSession["voices"][number]): string {
  const range = voice.minPitch !== undefined && voice.maxPitch !== undefined
    ? `${midiPitchName(voice.minPitch)}〜${midiPitchName(voice.maxPitch)}`
    : "音域不明";
  return [
    `ch${voice.channel + 1}`,
    voice.gmProgramName && !voice.isDrum ? `音色: ${voice.gmProgramName}` : undefined,
    `${voice.noteCount}音`,
    range,
  ].filter(Boolean).join(" ・ ");
}

function midiPitchName(pitch: number): string {
  const names = ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];
  return `${names[pitch % 12]}${Math.floor(pitch / 12) - 1}`;
}

function requestFrame(callback: () => void): number {
  return globalThis.requestAnimationFrame
    ? globalThis.requestAnimationFrame(callback)
    : (globalThis.setTimeout(callback, 16) as unknown as number);
}

function cancelFrame(id: number | undefined): void {
  if (id === undefined) return;
  if (globalThis.cancelAnimationFrame) globalThis.cancelAnimationFrame(id);
  else globalThis.clearTimeout(id);
}

function performanceNow(): number {
  return globalThis.performance?.now() ?? Date.now();
}

type NoticeActionKind = "use-both" | "use-memory";

interface Notice {
  id: string;
  text: string;
  /** "info" is a plain statement; the others ask to be looked at. */
  tone: "info" | "warning";
  voiceId?: string;
  actions: Array<{ label: string; kind: NoticeActionKind; testId: string }>;
}

/**
 * The band at the top: what the files say that is worth a look, with a button where it can be fixed.
 * (P15-03) Closing a notice with 「このまま」 hides it for as long as the files are open.
 */
function buildNotices(input: {
  session: AnalysisSession;
  names: ReadonlyMap<string, string>;
}): Notice[] {
  const { session, names } = input;
  const notices: Notice[] = [];
  const sourceName = (id: string) =>
    session.sources.find((source) => source.id === id)?.displayName ?? id;
  const several = session.sources.length > 1;
  const label = (source: AnalysisSession["sources"][number], text: string) =>
    several ? `「${source.displayName}」${text}` : text;

  for (const source of session.sources) {
    if (tempoVariationLabel(source) !== undefined) {
      const bpm = Math.round(source.representativeBpm ?? 120);
      notices.push({
        id: `tempo:${source.id}`,
        text: label(source, `途中でテンポが変わっています（${bpm}BPM前後を使います）`),
        tone: "info",
        actions: [],
      });
    }
    const meter = source.timeSignatures[0];
    // Information only: the meter of the file is never rewritten (KNOWN-FAILURES: do not rewrite the
    // source meter; P5.38 keeps meter, totalBars and the timeline as the source truth).
    if (meter && isUnusualMeter(meter.numerator, meter.denominator)) {
      notices.push({
        id: `meter:${source.id}`,
        text: label(
          source,
          `拍子が ${meter.numerator}/${meter.denominator} と書かれています。解析は書かれた拍子のまま行います`,
        ),
        tone: "info",
        actions: [],
      });
    }
  }

  const voiceById = new Map(session.voices.map((voice) => [voice.id, voice]));
  const partLabel = (voiceId: string) => {
    const voice = voiceById.get(voiceId);
    const name = names.get(voiceId) ?? voice?.displayName ?? voiceId;
    return several && voice ? `${name}（${sourceName(voice.sourceId)}）` : name;
  };
  const seen = new Set<string>();
  for (const warning of session.warnings) {
    const [first, second] = warning.sourceIds;
    const key = `${warning.code}:${warning.sourceIds.join(",")}:${warning.voiceIds?.join(",") ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (warning.code === "exact-duplicate") {
      const [kept, duplicate] = warning.voiceIds ?? [];
      if (!kept || !duplicate || voiceById.get(duplicate)?.included) continue;
      notices.push({
        id: `duplicate:${duplicate}`,
        text: `${partLabel(kept)} と ${partLabel(duplicate)} は同じ内容なので、片方だけ使います`,
        tone: "warning",
        voiceId: duplicate,
        actions: [{ label: "両方使う", kind: "use-both", testId: "pre-analysis-use-both" }],
      });
      continue;
    }
    if (warning.code === "near-duplicate") {
      const [left, right] = warning.voiceIds ?? [];
      if (!left || !right) continue;
      notices.push({
        id: `near:${left}:${right}`,
        text: `${partLabel(left)} と ${partLabel(right)} はよく似ています。自動では外さず、両方を残しています`,
        tone: "info",
        actions: [],
      });
      continue;
    }
    const master = first ? sourceName(first) : "最初のファイル";
    const other = second ? sourceName(second) : "追加したファイル";
    const text = warning.code === "tempo-map-mismatch"
      ? `「${other}」のテンポが「${master}」と違います。「${master}」のテンポを使います`
      : warning.code === "time-signature-mismatch"
        ? `「${other}」の拍子が「${master}」と違います`
        : warning.code === "duration-mismatch"
          ? `「${other}」の長さが「${master}」と大きく違います`
          : `「${other}」の開始位置が「${master}」と合っていない可能性があります。自動では直しません`;
    notices.push({ id: `${warning.code}:${second ?? ""}`, text, tone: "warning", actions: [] });
  }

  return notices;
}
