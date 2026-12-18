import { useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent, MutableRefObject, PointerEvent } from "react";
import type {
  AnalysisSession,
  AnalysisSessionVoice,
  PreAnalysisNote,
} from "../../domain/midi/preAnalysis";
import { ROLE_COLOR, voiceRoleView } from "./sessionView";

/** Pixels per beat at zoom 1. Notes are never stretched sideways to fill a wide window. */
export const BASE_PIXELS_PER_BEAT = 26;
export const MIN_ROW_HEIGHT = 6;
const MIN_COMPACT_ROW_HEIGHT = 3;
export const MAX_ROW_HEIGHT = 16;
export const PIANO_ROLL_GUTTER = 38;
export const PIANO_ROLL_RULER = 22;
/** The playhead: the accent colour of the app (Stage 01 §3). */
export const PLAYHEAD_COLOR = "#42d8c6";

interface NoteHitArea {
  voiceId: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PianoRollLayout {
  minPitch: number;
  maxPitch: number;
  rowHeight: number;
  /** Height of the whole roll including the ruler; larger than `height` when it has to scroll. */
  contentHeight: number;
}

/** Multiple-source notices use some of the plot's space, but cannot make the bass register disappear. */
export function usesCompactPreAnalysisPitchFit(skin: string | undefined, width: number, height: number, sourceCount: number): boolean {
  return (skin === "paper" || skin === "moss") && width < 620 && (height >= 220 || sourceCount > 1);
}

/**
 * Rows are sized from the room there is: the range of pitches in use ±2 semitones is fitted to
 * `height` with 6〜16 px per semitone. A shorter range is widened so the roll leaves no empty
 * space below; one that does not fit even at 6 px scrolls. The narrow R6 Paper and Moss layouts
 * can keep the playing register in view at 3〜5 px per row when the measured roll is shorter.
 *
 * V411-02 §5-1: the range comes from every part of the song (drums left out; a drum-only song uses
 * them all), not from the parts the 👁 leaves visible — hiding a part never moves the other rows.
 * V411-02 §5-3-4: `rowScale` is the vertical zoom (1, 1.5, 2, 3); at 1 the numbers are what they were.
 */
export function pianoRollLayout(
  session: AnalysisSession,
  height: number,
  rowScale = 1,
  compactPitchFit = false,
): PianoRollLayout {
  const pitches = pitchRangeNotes(session).map((note) => note.pitch);
  let minPitch = (pitches.length ? Math.min(...pitches) : 60) - 2;
  let maxPitch = (pitches.length ? Math.max(...pitches) : 72) + 2;
  minPitch = Math.max(0, minPitch);
  maxPitch = Math.min(127, maxPitch);
  const avail = Math.max(1, height - PIANO_ROLL_RULER);
  const count = maxPitch - minPitch + 1;
  const minRowHeight = compactPitchFit ? MIN_COMPACT_ROW_HEIGHT : MIN_ROW_HEIGHT;
  const baseRowHeight = Math.max(
    minRowHeight,
    Math.min(MAX_ROW_HEIGHT, Math.floor(avail / count)),
  );
  const rowHeight = Math.max(minRowHeight, Math.min(32, Math.floor(baseRowHeight * rowScale)));
  if (rowScale <= 1) {
    const extra = Math.floor((avail - count * rowHeight) / rowHeight);
    if (extra > 0) {
      maxPitch = Math.min(127, maxPitch + Math.ceil(extra / 2));
      minPitch = Math.max(0, minPitch - Math.floor(extra / 2));
    }
  }
  const rows = maxPitch - minPitch + 1;
  return {
    minPitch,
    maxPitch,
    rowHeight,
    contentHeight: Math.max(height, PIANO_ROLL_RULER + rows * rowHeight),
  };
}

/** V411-02 §5-1: every non-drum part of the song; a song of drums only falls back to all its notes. */
export function pitchRangeNotes(session: AnalysisSession): PreAnalysisNote[] {
  const voices = new Map(session.voices.map((voice) => [voice.id, voice]));
  const melodic = session.notes.filter((note) => !voices.get(note.voiceId)?.isDrum);
  return melodic.length ? melodic : session.notes;
}

/**
 * What the playing loop of the parent calls, once per frame. The upper layer is drawn from here, so
 * the screen is not rendered again for a frame (spec v2.5 §7.3); the lower layer is not touched.
 */
export interface PianoRollOverlayApi {
  /** Playing: the line at `beat`, and the notes that sound lit. */
  frame(beat: number, sounding: readonly PreAnalysisNote[]): void;
  /** Stopped: no light, the line stays where it stopped. */
  rest(beat: number): void;
}

interface PreAnalysisPianoRollProps {
  session: AnalysisSession;
  selectedVoiceId?: string;
  /** P23-30 A3: while a part row is under the pointer, its notes are the bright ones and the others fade. */
  highlightVoiceId?: string;
  /** Width and height of the area the roll may use (measured by the parent). */
  width: number;
  height: number;
  /** V411-02 §5-3-4: the vertical zoom (1 is the fitted height). */
  rowScale?: number;
  pixelsPerBeat: number;
  viewportStartBeat: number;
  playheadBeat: number;
  /** 「アプリに任せる」: the weight Harmonic Core gives each note (see harmonicCorePreview). */
  multipliers?: ReadonlyMap<PreAnalysisNote, number>;
  /** 「線で分ける」: part id → the pitch the melody starts at. Notes at or above it are drawn as melody. */
  splits?: Readonly<Record<string, { melodyFrom: number }>>;
  onSplitChange?: (voiceId: string, melodyFrom: number) => void;
  onSelectVoice: (voiceId: string) => void;
  onViewportStartChange: (beat: number) => void;
  onPlayheadBeatChange: (beat: number) => void;
  onZoomStep?: (direction: 1 | -1) => void;
  overlayApiRef?: MutableRefObject<PianoRollOverlayApi | null>;
}

const NO_NOTES: readonly PreAnalysisNote[] = [];

export function PreAnalysisPianoRoll({
  session,
  selectedVoiceId,
  highlightVoiceId,
  width,
  height,
  rowScale = 1,
  pixelsPerBeat,
  viewportStartBeat,
  playheadBeat,
  multipliers,
  splits,
  onSplitChange,
  onSelectVoice,
  onViewportStartChange,
  onPlayheadBeatChange,
  onZoomStep,
  overlayApiRef,
}: PreAnalysisPianoRollProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const overlayState = useRef({ beat: playheadBeat, sounding: NO_NOTES, playing: false });
  const hitAreasRef = useRef<NoteHitArea[]>([]);
  const pointerRef = useRef<number>();
  const lineDragRef = useRef<{ pointerId: number; voiceId: string }>();
  const [skin, setSkin] = useState(() => typeof document === "undefined" ? undefined : document.documentElement.dataset.appSkin);
  const paper = skin === "paper";
  const darkPlot = useMemo(() => {
    if (skin !== "mono" && skin !== "rose") return undefined;
    const style = getComputedStyle(document.documentElement);
    const color = (name: string) => style.getPropertyValue("--lv-" + name).trim();
    return {
      base: color("bg"), keys: color("bg-subtle"), black: color("bg"), white: color("library-panel"),
      bar: color("border-strong"), beat: color("line"), label: color("text-secondary"),
      number: color("text-secondary"), split: color("bg-subtle"),
    };
  }, [skin]);
  useEffect(() => {
    const root = canvasRef.current?.ownerDocument.documentElement;
    if (!root) return undefined;
    const readSkin = () => setSkin(root.dataset.appSkin);
    readSkin();
    if (typeof MutationObserver === "undefined") return undefined;
    const observer = new MutationObserver(readSkin);
    observer.observe(root, { attributes: true, attributeFilter: ["data-app-skin"] });
    return () => observer.disconnect();
  }, []);
  // This is the actual plot's width/height, not the surrounding page or a fixture's range.
  const compactPitchFit = usesCompactPreAnalysisPitchFit(skin, width, height, session.sources.length);
  const layout = useMemo(
    () => pianoRollLayout(session, height, rowScale, compactPitchFit),
    [session, height, rowScale, compactPitchFit],
  );
  const visibleBeats = Math.max(1, (width - PIANO_ROLL_GUTTER) / pixelsPerBeat);
  const voiceById = useMemo(() => new Map(session.voices.map((voice) => [voice.id, voice])), [session.voices]);
  const shownSources = useMemo(
    () => new Set(session.sources.filter((source) => source.visible).map((source) => source.id)),
    [session.sources],
  );
  // The upper layer is drawn from the latest of these, by the effect below and by the playing loop.
  const latest = useRef({ width, layout, pixelsPerBeat, viewportStartBeat, voiceById, shownSources, splits });
  latest.current = { width, layout, pixelsPerBeat, viewportStartBeat, voiceById, shownSources, splits };

  const drawOverlay = () => {
    const canvas = overlayRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const view = latest.current;
    const state = overlayState.current;
    const lit = drawPlaybackOverlay(context, view.width, view.layout, {
      voiceById: view.voiceById,
      shownSources: view.shownSources,
      pixelsPerBeat: view.pixelsPerBeat,
      viewportStartBeat: view.viewportStartBeat,
      beat: state.beat,
      sounding: state.playing ? state.sounding : NO_NOTES,
      splits: view.splits,
    });
    const value = String(lit);
    if (canvas.dataset.soundingCount !== value) canvas.dataset.soundingCount = value;
  };

  useEffect(() => {
    const canvas = overlayRef.current;
    if (!canvas) return;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(layout.contentHeight * ratio);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${layout.contentHeight}px`;
    canvas.getContext("2d")?.setTransform(ratio, 0, 0, ratio, 0, 0);
    drawOverlay();
  }, [width, layout.contentHeight]);

  // Not playing: the line is where the position is. Playing: the loop moves it; this only redraws it after the
  // view changed (paging, zoom, a different part selected).
  useEffect(() => {
    if (!overlayState.current.playing) overlayState.current.beat = playheadBeat;
    drawOverlay();
  }, [playheadBeat, viewportStartBeat, pixelsPerBeat, layout, voiceById, shownSources, splits]);

  useEffect(() => {
    if (!overlayApiRef) return undefined;
    overlayApiRef.current = {
      frame(beat, sounding) {
        overlayState.current = { beat, sounding, playing: true };
        drawOverlay();
      },
      rest(beat) {
        overlayState.current = { beat, sounding: NO_NOTES, playing: false };
        drawOverlay();
      },
    };
    return () => { overlayApiRef.current = null; };
  }, [overlayApiRef]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(layout.contentHeight * ratio);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${layout.contentHeight}px`;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    drawPianoRoll(context, width, layout, {
      session,
      selectedVoiceId,
      highlightVoiceId,
      pixelsPerBeat,
      viewportStartBeat,
      multipliers,
      splits,
      paper,
      darkPlot,
    }, hitAreasRef);
  }, [
    layout,
    paper,
    darkPlot,
    multipliers,
    splits,
    pixelsPerBeat,
    selectedVoiceId,
    highlightVoiceId,
    session,
    viewportStartBeat,
    width,
  ]);

  // Ctrl + wheel zooms. A listener of our own, because React's wheel handler cannot cancel the page zoom.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !onZoomStep) return undefined;
    const handler = (event: WheelEvent) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      onZoomStep(event.deltaY < 0 ? 1 : -1);
    };
    canvas.addEventListener("wheel", handler, { passive: false });
    return () => canvas.removeEventListener("wheel", handler);
  }, [onZoomStep]);

  function totalBeats() {
    return sessionDuration(session);
  }

  /** The part whose line is under the pointer (within a few pixels), if any. */
  function lineAt(event: PointerEvent<HTMLCanvasElement>): string | undefined {
    if (!splits) return undefined;
    const bounds = event.currentTarget.getBoundingClientRect();
    const y = event.clientY - bounds.top;
    const near = (melodyFrom: number) =>
      Math.abs(y - lineY(layout, melodyFrom)) <= 6;
    if (selectedVoiceId && splits[selectedVoiceId] && near(splits[selectedVoiceId]!.melodyFrom)) {
      return selectedVoiceId;
    }
    return Object.keys(splits).find((id) => near(splits[id]!.melodyFrom));
  }

  function pitchAtLine(event: PointerEvent<HTMLCanvasElement>): number {
    const bounds = event.currentTarget.getBoundingClientRect();
    const y = event.clientY - bounds.top;
    return Math.round(layout.maxPitch + 1 - (y - PIANO_ROLL_RULER) / layout.rowHeight);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLCanvasElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const total = totalBeats();
    const maxStart = Math.max(0, total - visibleBeats);
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      const direction = event.key === "ArrowLeft" ? -1 : 1;
      if (event.shiftKey) {
        onViewportStartChange(clamp(viewportStartBeat + direction * visibleBeats / 16, 0, maxStart));
        return;
      }
      const beat = Math.round(overlayState.current.beat) + direction;
      const next = clamp(beat, 0, total);
      if (next < viewportStartBeat || next >= viewportStartBeat + visibleBeats) {
        onViewportStartChange(clamp(next - visibleBeats / 2, 0, maxStart));
      }
      onPlayheadBeatChange(next);
    } else if (event.key === "Home") {
      event.preventDefault();
      onViewportStartChange(0);
    }
  }

  function updatePlayheadFromPointer(event: PointerEvent<HTMLCanvasElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    const beat = viewportStartBeat
      + (event.clientX - bounds.left - PIANO_ROLL_GUTTER) / pixelsPerBeat;
    onPlayheadBeatChange(clamp(beat, 0, totalBeats()));
  }

  return (
    <div
      className="lv-pa-roll-scroll"
      style={{ height }}
      data-testid="pre-analysis-roll-scroll"
    >
      <div className="lv-pa-roll-stack" style={{ width, height: layout.contentHeight }}>
      <canvas
        ref={canvasRef}
        className="lv-pa-roll"
        role="img"
        tabIndex={0}
        aria-label="パートを役割の色で表したピアノロール。クリックした位置から再生できます。左右キーで再生位置を1拍ずつ変更。Shift＋左右で表示範囲を動かせます。"
        data-testid="pre-analysis-piano-roll"
        data-pixels-per-beat={pixelsPerBeat}
        data-row-height={layout.rowHeight}
        data-min-pitch={layout.minPitch}
        data-max-pitch={layout.maxPitch}
        data-viewport-start-beat={viewportStartBeat}
        data-playhead-beat={playheadBeat}
        data-visible-note-count={visibleNotes(session).length}
        data-weighted-note-count={multipliers?.size ?? 0}
        onKeyDown={handleKeyDown}
        onPointerDown={(event) => {
          const bounds = event.currentTarget.getBoundingClientRect();
          const dragged = lineAt(event);
          if (dragged && onSplitChange) {
            lineDragRef.current = { pointerId: event.pointerId, voiceId: dragged };
            event.currentTarget.setPointerCapture?.(event.pointerId);
            onSelectVoice(dragged);
            return;
          }
          if (event.clientX - bounds.left < PIANO_ROLL_GUTTER) return;
          pointerRef.current = event.pointerId;
          event.currentTarget.setPointerCapture?.(event.pointerId);
          const x = event.clientX - bounds.left;
          const y = event.clientY - bounds.top;
          const hit = [...hitAreasRef.current].reverse().find((area) =>
            x >= area.x && x <= area.x + area.width
            && y >= area.y && y <= area.y + area.height);
          if (hit) onSelectVoice(hit.voiceId);
          updatePlayheadFromPointer(event);
        }}
        onPointerMove={(event) => {
          const drag = lineDragRef.current;
          if (drag && drag.pointerId === event.pointerId) {
            onSplitChange?.(drag.voiceId, pitchAtLine(event));
            return;
          }
          event.currentTarget.style.cursor = lineAt(event) ? "ns-resize" : "";
          if (pointerRef.current !== event.pointerId) return;
          updatePlayheadFromPointer(event);
        }}
        onPointerUp={(event) => {
          if (lineDragRef.current?.pointerId === event.pointerId) {
            lineDragRef.current = undefined;
            event.currentTarget.releasePointerCapture?.(event.pointerId);
            return;
          }
          if (pointerRef.current !== event.pointerId) return;
          pointerRef.current = undefined;
          event.currentTarget.releasePointerCapture?.(event.pointerId);
        }}
        onPointerCancel={() => { pointerRef.current = undefined; }}
      />
      <canvas
        ref={overlayRef}
        className="lv-pa-roll-overlay"
        aria-hidden="true"
        data-testid="pre-analysis-roll-overlay"
      />
      </div>
    </div>
  );
}

export interface PianoRollDrawOptions {
  session: AnalysisSession;
  selectedVoiceId?: string;
  /** P23-30 A3: the part whose notes stay bright while a part row is under the pointer. */
  highlightVoiceId?: string;
  pixelsPerBeat: number;
  viewportStartBeat: number;
  multipliers?: ReadonlyMap<PreAnalysisNote, number>;
  paper?: boolean;
  darkPlot?: Record<"base" | "keys" | "black" | "white" | "bar" | "beat" | "label" | "number" | "split", string>;
  splits?: Readonly<Record<string, { melodyFrom: number }>>;
}

/** Where a line is drawn: between the row of `melodyFrom − 1` and the row of `melodyFrom`. */
export function lineY(layout: PianoRollLayout, melodyFrom: number): number {
  return PIANO_ROLL_RULER + (layout.maxPitch - melodyFrom + 1) * layout.rowHeight;
}

/** The colour a note is drawn in: the role of its part (greyed and faint when the part is not used). */
export function noteColor(voice: AnalysisSessionVoice): string {
  return ROLE_COLOR[voiceRoleView(voice)];
}

/** How opaque a note is: muted / not soloed parts and unused parts are faint; weighted notes follow their weight. */
export function noteAlpha(
  voice: AnalysisSessionVoice,
  anySolo: boolean,
  selected: boolean,
  multiplier = 1,
): number {
  if (voice.muted || (anySolo && !voice.solo)) return 0.25;
  const base = voiceRoleView(voice) === "off" ? 0.45 : selected ? 1 : 0.88;
  return base * Math.min(1, Math.max(0.2, multiplier));
}

export function drawPianoRoll(
  context: CanvasRenderingContext2D,
  width: number,
  layout: PianoRollLayout,
  options: PianoRollDrawOptions,
  hitAreasRef: { current: NoteHitArea[] },
) {
  const { session, selectedVoiceId, highlightVoiceId, pixelsPerBeat, viewportStartBeat, multipliers, splits, paper = false } = options;
  const { minPitch, maxPitch, rowHeight, contentHeight } = layout;
  const gutter = PIANO_ROLL_GUTTER;
  const ruler = PIANO_ROLL_RULER;
  const noteWidth = width - gutter;
  const endBeat = viewportStartBeat + noteWidth / pixelsPerBeat;
  const master = session.sources.find((source) => source.id === session.masterSourceId)
    ?? session.sources[0];
  const meter = master?.timeSignatures[0];
  const beatsPerBar = meter ? meter.numerator * 4 / meter.denominator : 4;
  const voiceById = new Map(session.voices.map((voice) => [voice.id, voice]));
  const anySolo = session.voices.some((voice) => voice.solo);

  // Only the plot surface follows the skin; note roles, selection and the playhead remain data colours.
  const plot = paper
    ? { base: "#efebe2", keys: "#e5dfd4", black: "#eee8dc", white: "#faf7ef", bar: "#a29887", beat: "#d5cdbf", label: "#655c51", number: "#655c51", split: "#faf7ef" }
    : options.darkPlot ?? { base: "#1c2320", keys: "#1a201d", black: "#1c2320", white: "#222926", bar: "#68776e", beat: "#39443e", label: "#b8c3ba", number: "#b8c3ba", split: "#1a201d" };
  const melodyColor = paper ? "#20576d" : ROLE_COLOR.melody;
  const paperRole = { chord: "#76531c", bass: "#524290", melody: melodyColor, off: "#776f64" };
  context.clearRect(0, 0, width, contentHeight);
  context.fillStyle = plot.base;
  context.fillRect(0, 0, width, contentHeight);
  context.fillStyle = plot.keys;
  context.fillRect(0, ruler, gutter, contentHeight - ruler);
  context.font = "10px system-ui";
  context.textAlign = "right";
  context.textBaseline = "middle";

  for (let pitch = minPitch; pitch <= maxPitch; pitch += 1) {
    const y = ruler + (maxPitch - pitch) * rowHeight;
    const pitchClass = pitch % 12;
    context.fillStyle = [1, 3, 6, 8, 10].includes(pitchClass) ? plot.black : plot.white;
    context.fillRect(gutter, y, noteWidth, rowHeight);
    if (pitchClass === 0) {
      context.fillStyle = plot.label;
      context.fillText(`C${Math.floor(pitch / 12) - 1}`, gutter - 5, y + rowHeight / 2);
    }
  }

  context.textAlign = "left";
  context.textBaseline = "middle";
  for (let beat = Math.floor(viewportStartBeat); beat <= endBeat; beat += 1) {
    const x = gutter + (beat - viewportStartBeat) * pixelsPerBeat;
    if (x < gutter) continue;
    const isBar = Math.abs(beat / beatsPerBar - Math.round(beat / beatsPerBar)) < 1e-6;
    context.strokeStyle = isBar ? plot.bar : plot.beat;
    context.lineWidth = isBar ? 1.2 : 0.5;
    context.beginPath();
    context.moveTo(x, ruler);
    context.lineTo(x, contentHeight);
    context.stroke();
    if (isBar) {
      context.fillStyle = plot.number;
      context.fillText(String(Math.round(beat / beatsPerBar) + 1), x + 4, ruler / 2);
    }
  }

  const hitAreas: NoteHitArea[] = [];
  const selectedNotes: Array<{ x: number; y: number; w: number; h: number }> = [];
  for (const note of visibleNotes(session)) {
    if (note.startBeat + note.durationBeats < viewportStartBeat || note.startBeat > endBeat) continue;
    const voice = voiceById.get(note.voiceId);
    if (!voice) continue;
    const x = gutter + (note.startBeat - viewportStartBeat) * pixelsPerBeat;
    const y = ruler + (maxPitch - note.pitch) * rowHeight + 1;
    const clippedX = Math.max(gutter, x);
    const clippedEnd = Math.min(width, x + note.durationBeats * pixelsPerBeat);
    const rectWidth = Math.max(2, clippedEnd - clippedX);
    const rectHeight = Math.max(2, rowHeight - 2);
    const selected = note.voiceId === selectedVoiceId;
    const split = splits?.[note.voiceId];
    const aboveLine = split !== undefined && note.pitch >= split.melodyFrom;
    // Notes above a line are not analysed; they are drawn as melody (the colour says how they are treated).
    const faded = highlightVoiceId !== undefined && note.voiceId !== highlightVoiceId;
    context.globalAlpha = (aboveLine
      ? (selected ? 0.95 : 0.8)
      : noteAlpha(voice, anySolo, selected, multipliers?.get(note))) * (faded ? 0.25 : 1);
    context.fillStyle = aboveLine ? melodyColor : paper ? paperRole[voiceRoleView(voice)] : noteColor(voice);
    context.fillRect(clippedX, y, rectWidth, rectHeight);
    if (selected) selectedNotes.push({ x: clippedX, y, w: rectWidth, h: rectHeight });
    hitAreas.push({ voiceId: note.voiceId, x: clippedX, y, width: rectWidth, height: rectHeight });
  }
  // The selected part is outlined, so it can be found without dimming the others.
  context.globalAlpha = 1;
  context.strokeStyle = paper ? "#544430" : "#ffffff";
  context.lineWidth = 1;
  for (const rect of selectedNotes) context.strokeRect(rect.x, rect.y, rect.w, rect.h);

  // Lines (dashed). The selected part's line carries its pitch name.
  for (const [partId, split] of Object.entries(splits ?? {})) {
    if (split.melodyFrom < minPitch || split.melodyFrom > maxPitch + 1) continue;
    const y = lineY(layout, split.melodyFrom);
    const isSelected = partId === selectedVoiceId;
    context.strokeStyle = melodyColor;
    context.lineWidth = isSelected ? 1.8 : 1;
    context.setLineDash?.([6, 5]);
    context.beginPath();
    context.moveTo(gutter, y);
    context.lineTo(width, y);
    context.stroke();
    context.setLineDash?.([]);
    if (isSelected) {
      const label = `⇕ メロディとの境目 ${pitchName(split.melodyFrom)}`;
      context.fillStyle = plot.split;
      context.fillRect(gutter + 6, y - 20, 150, 18);
      context.strokeStyle = melodyColor;
      context.lineWidth = 1;
      context.strokeRect(gutter + 6, y - 20, 150, 18);
      context.fillStyle = melodyColor;
      context.textAlign = "left";
      context.fillText(label, gutter + 12, y - 11);
    }
  }

  hitAreasRef.current = hitAreas;
}

export interface PlaybackOverlayOptions {
  voiceById: ReadonlyMap<string, AnalysisSessionVoice>;
  /** Ids of the files that are shown. */
  shownSources: ReadonlySet<string>;
  pixelsPerBeat: number;
  viewportStartBeat: number;
  beat: number;
  /** The notes that sound now (empty when stopped). */
  sounding: readonly PreAnalysisNote[];
  splits?: Readonly<Record<string, { melodyFrom: number }>>;
}

/**
 * The upper layer: what moves while playing. The playhead (the accent colour), the notes that sound lit
 * (their role colour, brighter, with a white edge), and the rows of the key column they are on.
 * Returns how many notes were lit. Draws nothing of the grid or the notes: that is the lower layer.
 */
export function drawPlaybackOverlay(
  context: CanvasRenderingContext2D,
  width: number,
  layout: PianoRollLayout,
  options: PlaybackOverlayOptions,
): number {
  const { voiceById, shownSources, pixelsPerBeat, viewportStartBeat, beat, sounding, splits } = options;
  const { contentHeight } = layout;
  const gutter = PIANO_ROLL_GUTTER;
  const endBeat = viewportStartBeat + (width - gutter) / pixelsPerBeat;
  context.clearRect(0, 0, width, contentHeight);

  let lit = 0;
  for (const note of sounding) {
    const voice = voiceById.get(note.voiceId);
    if (!voice) continue;
    const color = litColor(note, voice, splits);
    // A note of a hidden part is heard but not drawn: nothing to light.
    if (!voice.visible || !shownSources.has(note.sourceId)) continue;
    if (note.startBeat + note.durationBeats < viewportStartBeat || note.startBeat > endBeat) continue;
    const rect = noteRect(note, layout, width, viewportStartBeat, pixelsPerBeat);
    context.globalAlpha = 1;
    context.fillStyle = color;
    context.fillRect(rect.x, rect.y, rect.w, rect.h);
    context.globalAlpha = 0.4;
    context.fillStyle = "#ffffff";
    context.fillRect(rect.x, rect.y, rect.w, rect.h);
    context.globalAlpha = 1;
    context.strokeStyle = "#ffffff";
    context.lineWidth = 1.5;
    context.strokeRect(rect.x, rect.y, rect.w, rect.h);
    lit += 1;
  }
  // V411-02 §5-2-3: the key column keeps its own drawing; playing lights the notes and the line only.
  context.globalAlpha = 1;

  if (beat >= viewportStartBeat && beat <= endBeat) {
    const x = gutter + (beat - viewportStartBeat) * pixelsPerBeat;
    context.strokeStyle = PLAYHEAD_COLOR;
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(x, 0);
    context.lineTo(x, contentHeight);
    context.stroke();
  }
  return lit;
}

/** Where a note is drawn (the lower layer and the lit note use the same rectangle). */
function noteRect(
  note: PreAnalysisNote,
  layout: PianoRollLayout,
  width: number,
  viewportStartBeat: number,
  pixelsPerBeat: number,
): { x: number; y: number; w: number; h: number } {
  const x = PIANO_ROLL_GUTTER + (note.startBeat - viewportStartBeat) * pixelsPerBeat;
  const y = PIANO_ROLL_RULER + (layout.maxPitch - note.pitch) * layout.rowHeight + 1;
  const clippedX = Math.max(PIANO_ROLL_GUTTER, x);
  const clippedEnd = Math.min(width, x + note.durationBeats * pixelsPerBeat);
  return { x: clippedX, y, w: Math.max(2, clippedEnd - clippedX), h: Math.max(2, layout.rowHeight - 2) };
}

/** The colour a note is drawn in: its part’s role, or melody above a line. */
function litColor(
  note: PreAnalysisNote,
  voice: AnalysisSessionVoice,
  splits: Readonly<Record<string, { melodyFrom: number }>> | undefined,
): string {
  const split = splits?.[note.voiceId];
  return split !== undefined && note.pitch >= split.melodyFrom ? ROLE_COLOR.melody : noteColor(voice);
}

/** Notes of the files and parts that are shown (every part is drawn; the unused ones are faint). */
export function visibleNotes(session: AnalysisSession): PreAnalysisNote[] {
  const voices = new Map(session.voices.map((voice) => [voice.id, voice]));
  const sources = new Map(session.sources.map((source) => [source.id, source]));
  return session.notes.filter((note) =>
    voices.get(note.voiceId)?.visible && sources.get(note.sourceId)?.visible);
}

export function sessionDuration(session: AnalysisSession): number {
  return Math.max(1, ...session.sources.map((source) => source.durationBeats));
}

export function pitchName(pitch: number): string {
  const names = ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];
  return `${names[pitch % 12]}${Math.floor(pitch / 12) - 1}`;
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}
