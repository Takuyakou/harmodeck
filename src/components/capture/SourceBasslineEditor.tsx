import { useEffect, useId, useRef, useState } from "react";
import { samePlaybackSource, type PlaybackController, type PlayingSource } from "../../audio/playbackController";
import { usePlaybackState } from "../../hooks/usePlaybackState";
import { noteName } from "../../domain/customDrill/notes";
import { type ExactBeat, type SourceBasslineSnapshotV1 } from "../../domain/sourceBassline";
import { usePreviewSound } from "../PreviewSoundProvider";

export interface BasslinePitchEditing {
  key: string;
  controller: PlaybackController;
  bpm?: number;
  pitches: ReadonlyMap<number, number>;
  onPitch: (index: number, pitch: number) => void;
  onReset: () => void;
}

const beats = ({ numerator, denominator }: ExactBeat) => numerator / denominator;
const limit = (pitch: number) => Math.min(127, Math.max(0, pitch));

export function SourceBasslineEditor({ snapshot, startBar, editing }: { snapshot: SourceBasslineSnapshotV1; startBar: number; editing: BasslinePitchEditing }) {
  const id = useId();
  const { controller, pitches, onPitch, onReset } = editing;
  const playback = usePlaybackState(controller);
  const source: PlayingSource = { kind: "capture", id: `source-bassline-${id}` };
  const playing = playback.status !== "idle" && samePlaybackSource(playback.source, source);
  const { sound } = usePreviewSound();
  const [selected, setSelected] = useState<number>();
  const [error, setError] = useState(false);
  const drag = useRef<{ pointer: number; index: number; y: number; pitch: number }>();
  useEffect(() => () => {
    if (controller.getState().source?.id === `source-bassline-${id}`) controller.stop();
  }, [controller, id]);
  const notes = snapshot.notes.map((note, index) => ({ ...note, pitch: pitches.get(index) ?? note.pitch }));
  const lower = Math.max(0, Math.min(...snapshot.notes.map((note) => note.pitch), ...notes.map((note) => note.pitch)) - 3);
  const upper = Math.min(127, Math.max(...snapshot.notes.map((note) => note.pitch), ...notes.map((note) => note.pitch)) + 3);
  const span = Math.max(6, upper - lower + 1);
  const length = beats(snapshot.length);
  const meter = snapshot.capturedMeter.numerator;
  const pitchTop = (pitch: number) => 20 + 70 * (upper - pitch) / span;
  const setPitch = (index: number, pitch: number) => {
    if (playing) controller.stop();
    if (notes[index]?.pitch !== pitch) onPitch(index, limit(pitch));
  };
  const audition = () => {
    setError(false);
    void controller.toggle(source, { type: "notes", bpm: editing.bpm ?? 96, sound,
      notes: notes.map((note) => ({ pitch: note.pitch, startBeat: beats(note.start), durationBeats: beats(note.duration), velocity: note.velocity })),
    }).catch(() => setError(true));
  };
  return <div className="lv-cw-bass-review" aria-label="ベースの音を確認・調整">
    <div className="lv-cw-bass-review-tools">
      <button type="button" className="lv-cw-btn" aria-pressed={playing} onClick={audition}>
        {playing ? "ベースを停止" : "ベースだけ試聴"}
      </button>
      <button type="button" className="lv-cw-btn" aria-label="半音下げる" disabled={selected === undefined || notes[selected]?.pitch === 0}
        onClick={() => { if (selected !== undefined) setPitch(selected, notes[selected]!.pitch - 1); }}>−半音</button>
      <button type="button" className="lv-cw-btn" aria-label="半音上げる" disabled={selected === undefined || notes[selected]?.pitch === 127}
        onClick={() => { if (selected !== undefined) setPitch(selected, notes[selected]!.pitch + 1); }}>＋半音</button>
      <button type="button" className="lv-cw-btn" disabled={!pitches.size} onClick={() => { if (playing) controller.stop(); onReset(); }}>元の音に戻す</button>
    </div>
    <div className="lv-cw-bass-review-grid">
      <div className="lv-cw-bass-review-pitch-axis" aria-label="音の高さ">
        {[upper, lower].map(pitch => <span key={pitch} style={{ top: `${pitchTop(pitch)}%` }}>{noteName(pitch)}</span>)}
      </div>
      <div className="lv-cw-bass-review-roll" aria-label="試聴するベースライン">
      {Array.from({ length: Math.ceil(length / meter) }, (_, bar) => (
        <span className="lv-cw-bass-review-bar" key={bar} aria-hidden="true"
          style={{ left: `${bar * meter * 100 / length}%` }}>{startBar + bar} 小節</span>
      ))}
      {notes.map((note, index) => (
        <button type="button" key={index} className="lv-cw-bass-review-note" data-testid="source-bassline-pitch"
          aria-label={`${index + 1} 音目: ${noteName(note.pitch)}`} aria-pressed={selected === index}
          style={{ left: `${beats(note.start) / length * 100}%`, top: `${pitchTop(note.pitch)}%`,
            width: `${beats(note.duration) / length * 100}%` }}
          onClick={() => setSelected(index)} onFocus={() => setSelected(index)}
          onKeyDown={(event) => {
            if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
            event.preventDefault(); event.stopPropagation();
            setPitch(index, note.pitch + (event.key === "ArrowUp" ? 1 : -1));
          }}
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            setSelected(index);
            drag.current = { pointer: event.pointerId, index, y: event.clientY, pitch: note.pitch };
            event.currentTarget.setPointerCapture?.(event.pointerId);
          }}
          onPointerMove={(event) => {
            const current = drag.current;
            if (!current || current.pointer !== event.pointerId) return;
            setPitch(current.index, limit(current.pitch + Math.round((current.y - event.clientY) / 6)));
          }}
          onLostPointerCapture={() => { drag.current = undefined; }}
          onPointerUp={() => { drag.current = undefined; }}
          onPointerCancel={() => { drag.current = undefined; }}
        ><span aria-hidden="true">{noteName(note.pitch)}</span></button>
      ))}
      </div>
    </div>
    {error ? <p role="alert">ベースラインを試聴できませんでした。</p> : null}
    {pitches.size ? <p>保存をオンにすると、修正した音が練習用に入ります。</p> : null}
  </div>;
}
