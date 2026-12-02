import { parseChordLabel } from "../../domain/chords";
import type { DojoChord } from "../../domain/chordDojo/builtins";
import { cellKey, type FormId, type MasterRange } from "../../domain/master251/model";
import { targetForMasterRange } from "../../domain/master251/register";
import type { ProgressionVoicingTransport } from "../../practice/ProgressionVoicingTransport";
import { tempoPlanData } from "./tempo";

/**
 * P29-01: one key is ii (2 beats) · V (2) · I (4) = 8 beats, played in the route's key order. The notes are the
 * answer the current 2-5-1 Master already judges (never a new voicing), and the clock is the shared Voicing Loop
 * transport (count-in 1 bar). `referencePart` decides which of those notes sounds.
 */
export type Master251ReferencePart = "all" | "bass" | "upper";

export const MASTER251_BEATS_PER_KEY = 8;
export const MASTER251_CHORD_BEATS = [2, 2, 4] as const;

export function master251DojoChords(form: FormId, keys: readonly number[], range: MasterRange): DojoChord[] {
  const chords: DojoChord[] = [];
  for (const key of keys) {
    const target = targetForMasterRange(cellKey(form, key), range);
    target.chords.forEach((chord, index) => {
      const symbol = parseChordLabel(chord.symbol);
      if (!symbol) throw new Error(`2-5-1 Master: cannot read ${chord.symbol}`);
      chords.push({
        chord: { ...symbol, label: chord.symbol },
        notes: [...chord.notes],
        beats: MASTER251_CHORD_BEATS[index]!,
      });
    });
  }
  return chords;
}

export function master251PlanData(form: FormId, keys: readonly number[], range: MasterRange, bpm: number) {
  const chords = master251DojoChords(form, keys, range);
  return { chords, ...tempoPlanData(chords, bpm) };
}

/**
 * ベース ON・お手本 ON → all / ベースだけ → bass / お手本だけ → upper / 両方 OFF → no reference sound.
 */
export function master251ReferenceInput(bassOn: boolean, modelSoundOn: boolean): {
  readonly referenceSoundEnabled: boolean;
  readonly referencePart: Master251ReferencePart;
} {
  if (!bassOn && !modelSoundOn) return { referenceSoundEnabled: false, referencePart: "all" };
  if (bassOn && modelSoundOn) return { referenceSoundEnabled: true, referencePart: "all" };
  if (bassOn) return { referenceSoundEnabled: true, referencePart: "bass" };
  return { referenceSoundEnabled: true, referencePart: "upper" };
}

export interface StartMaster251TransportOptions {
  readonly transport: ProgressionVoicingTransport;
  readonly form: FormId;
  readonly keys: readonly number[];
  readonly range: MasterRange;
  readonly bpm: number;
  readonly metronomeEnabled: boolean;
  readonly bassOn: boolean;
  readonly modelSoundOn: boolean;
  readonly onTransportBeat: (absoluteBeat: number, audioTime: number) => void;
}

export async function startMaster251Transport(options: StartMaster251TransportOptions): Promise<void> {
  const { snapshot, plan } = master251PlanData(options.form, options.keys, options.range, options.bpm);
  const reference = master251ReferenceInput(options.bassOn, options.modelSoundOn);
  await options.transport.start({
    snapshot, plan, bpm: options.bpm, countInBars: 1,
    metronomeEnabled: options.metronomeEnabled,
    referenceSoundEnabled: reference.referenceSoundEnabled,
    referencePart: reference.referencePart,
    onTransportBeat: options.onTransportBeat,
  });
}
