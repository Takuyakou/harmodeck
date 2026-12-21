import type { KeyboardRange } from "../components/music-keyboard";
import type { ProgressionPracticeVoicingResolution } from "../domain/progressionVoicingPractice";

export interface VoicingLoopKeyboardWindow {
  readonly range: KeyboardRange;
  readonly kind: "used" | "standard" | "shifted" | "expanded";
}

const LOW = 9;
const HIGH = 96;
const STANDARD_SPAN = HIGH - LOW;
const LAST_MIDI = 127;
const STANDARD: VoicingLoopKeyboardWindow = Object.freeze({
  range: Object.freeze({ minMidiNote: LOW, maxMidiNote: HIGH }),
  kind: "standard",
});

/**
 * Main Learn keyboard only. Size the display from the whole resolved sequence
 * (including an independent guide bass), not from a currently sounding card,
 * range loop, or played note. Recall must not disclose the answer's range.
 */
export function voicingLoopKeyboardWindow(
  guideVisible: boolean,
  events?: readonly ProgressionPracticeVoicingResolution[],
  zoom = false,
): VoicingLoopKeyboardWindow {
  if (!guideVisible || !events?.length) return STANDARD;

  let min = LAST_MIDI;
  let max = 0;
  const include = (note: number | undefined) => {
    if (note === undefined || !Number.isInteger(note) || note < 0 || note > LAST_MIDI) return;
    min = Math.min(min, note);
    max = Math.max(max, note);
  };
  for (const resolution of events) {
    if (resolution.status !== "SUPPORTED") continue;
    for (const note of resolution.voicing.midiNotes) include(note);
    include(resolution.voicing.referenceBassNote);
  }
  // Keep at least C2–C6 in FL notation. Wider passages grow by octaves
  // until the full keyboard is a better fit.
  if (zoom && min <= max) {
    const start = Math.min(24, Math.floor(min / 12) * 12);
    const end = Math.min(LAST_MIDI, Math.max(72, Math.ceil(max / 12) * 12));
    if (end - start < STANDARD_SPAN) {
      return { kind: "used", range: { minMidiNote: start, maxMidiNote: end } };
    }
  }
  if (min >= LOW && max <= HIGH) return STANDARD;

  // Smallest shift away from A0–C8 that keeps all 88 keys and every guide in view.
  const firstAllowed = Math.max(0, max - STANDARD_SPAN);
  const lastAllowed = Math.min(min, LAST_MIDI - STANDARD_SPAN);
  if (firstAllowed <= lastAllowed) {
    const start = Math.min(lastAllowed, Math.max(firstAllowed, LOW));
    return { kind: "shifted", range: { minMidiNote: start, maxMidiNote: start + STANDARD_SPAN } };
  }
  // Some scores span more than 88 keys; expand the view over the actual span
  // rather than silently dropping a written note or moving the sounding pitch.
  return { kind: "expanded", range: { minMidiNote: min, maxMidiNote: max } };
}
