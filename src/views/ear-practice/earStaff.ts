import { targetSnapshot, type TargetDisplayPlan, type TargetSnapshot } from "../../domain/chordDojo/targetSnapshot";
import { keySpelling, type EarMode, type EarQuestion } from "../../domain/earPractice";
import { degreeSpelledPitch } from "../../domain/earPractice/degreeSpelling";
import type { ChordSymbol } from "../../domain/types";

/** A chord that stands for nothing: its notes are spelled by the key only (flats in a flat key, else sharps). */
const NEUTRAL: ChordSymbol = { root: 0, quality: "power", tensions: [], label: "C5" };

const spellingHint = (tonic: number, mode: EarMode) => (keySpelling(tonic, mode) === "flat" ? "b" : "#");

/** The keys that are down, as notes on the staff. Spelled by the key; no hand, no finger. */
export function heldSnapshot(notes: readonly number[], tonic: number, mode: EarMode): TargetSnapshot | undefined {
  if (!notes.length) return undefined;
  return { ...targetSnapshot("ear:held", NEUTRAL, notes, undefined, spellingHint(tonic, mode)), chordSymbol: "押している音" };
}

/** Spell from the chord (B♭7 has an A♭); use the original right-hand column unless another display plan is supplied. */
export function chordSnapshot(id: string, symbol: ChordSymbol, notes: readonly number[], tonic: number, mode: EarMode,
  displayPlan: TargetDisplayPlan = { hands: { left: [], right: notes } },
): TargetSnapshot | undefined {
  if (!notes.length) return undefined;
  const snapshot = targetSnapshot(id, symbol, notes, displayPlan, spellingHint(tonic, mode));
  // mMaj7 and 7alt are not known to the Dojo's spelling: they are written from their degrees here.
  return { ...snapshot, notes: snapshot.notes.map((note) => ({ ...note, spelling: degreeSpelledPitch(symbol, note.midi) ?? note.spelling })) };
}

/** Bank and standard questions use voiceForEar's known bass and upper voices, lowest first.
 * A saved progression supplies pitches but no hand assignment. Never guess its hand or fingers.
 */
export function earAnswerSnapshot(
  id: string, chord: EarQuestion["chords"][number], source: EarQuestion["source"], tonic: number, mode: EarMode,
): TargetSnapshot | undefined {
  const { notes, symbol } = chord;
  const plan = source === "collection" ? {} : { hands: { left: notes.slice(0, 1), right: notes.slice(1) } };
  return chordSnapshot(id, symbol, notes, tonic, mode, plan);
}

/** Do not describe an empty staff or an unplayed guide as notes being pressed. */
export function earScoreCaption(held: boolean, sounded: string | undefined, answer: boolean): string | undefined {
  const input = held ? "押している音" : sounded ? sounded + " · 鳴った音" : undefined;
  return answer ? (input ? input + "／答えの音" : "答えの音") : input;
}
