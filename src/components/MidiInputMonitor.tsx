import { useEffect, useState } from "react";
import { AudioLines } from "lucide-react";
import { useStore } from "zustand";
import { heldNotes, parseNoteKey } from "../domain/liveMidi";
import { noteNameFromPitchClass } from "../domain/chords";
import { defaultLiveMidiStore } from "../liveMidi/defaultLiveMidiStore";
import { LiveMidiKeyStrip } from "./LiveMidiKeyStrip";

const noteName = (pitch: number) => noteNameFromPitchClass(pitch) + (Math.floor(pitch / 12) - 1);

// Observe the shared connection only. No new MIDI listener, audio or scoring path.
export function MidiInputMonitor({ full = false }: { full?: boolean }) {
  const notes = useStore(defaultLiveMidiStore, state => state.notes);
  const pressed = heldNotes(notes);
  const [last, setLast] = useState<number>();
  const [wide, setWide] = useState(false);
  let newest: { note: number; at: number; velocity: number } | undefined;
  for (const [key, held] of notes.held) {
    if (!newest || held.lastEventMs >= newest.at) {
      newest = { note: parseNoteKey(key).note, at: held.lastEventMs, velocity: held.velocity };
    }
  }
  const pitch = newest?.note;
  useEffect(() => {
    if (pitch !== undefined) { setLast(pitch); return; }
    const timer = setTimeout(() => setLast(undefined), 850);
    return () => clearTimeout(timer);
  }, [pitch]);

  const shown = pitch ?? last;
  const level = Math.ceil((newest?.velocity ?? 0) * 14 / 127);
  // Widen instead of hiding a bass note or an upper-register key outside the centre.
  const outside = pressed.some(note => note < 48 || note > 84);
  useEffect(() => { if (outside) setWide(true); }, [outside]);
  const middle = !full && !wide && !outside;
  return (
    <div className="lv-midi-monitor" data-middle={middle}>
      <div className="lv-midi-readout">
        <AudioLines size={16} aria-hidden="true" />
        <span>{pressed.length ? "入力中" : "鍵盤を弾いて確認"}</span>
        <span className="lv-midi-note">{shown === undefined ? "—" : noteName(shown)}</span>
        <span className="lv-midi-velocity" role="meter" aria-label="打鍵の強さ"
          aria-valuenow={newest?.velocity ?? 0} aria-valuemin={0} aria-valuemax={127}>
          {Array.from({ length: 14 }, (_, i) => <i key={i} data-lit={i < level || undefined} />)}
        </span>
      </div>
      <LiveMidiKeyStrip pressed={pressed} middle={middle} className="lv-midi-keybed" testId="midi-input-keys" />
    </div>
  );
}
