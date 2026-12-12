import type { MidiPreviewNote } from "../../../audio/chordPreview";
import { loop24GuideNotes, LOOP24_KEYS, loop24Offsets, type Loop24Session } from "../../../domain/harmonyLab/loop24";
import { createTenTriadSession, TEN_TRIADS, tenTriadArpeggioIndices, tenTriadCurrentNotes, type TenTriadSession } from "../../../domain/harmonyLab/tenTriads";

export interface ModelStep {
  readonly card: number;
  readonly index: number;
  readonly pitches: readonly number[];
}

export interface WarmupModel {
  readonly steps: readonly ModelStep[];
  readonly interval: number;
  readonly previewCard?: number;
}

export function triadModel(session: TenTriadSession, previewCard?: number): WarmupModel {
  const { mode, repeats } = session;
  const count = mode === "chord" ? 1 : tenTriadArpeggioIndices(repeats).length;
  const model = createTenTriadSession(session);
  const steps = TEN_TRIADS.flatMap((_, card) => {
    if (previewCard !== undefined && card !== previewCard) return [];
    return Array.from({ length: count }, (__, index) => ({
      card, index,
      pitches: tenTriadCurrentNotes({ ...model, triadIndex: card, stepIndex: index }),
    }));
  });
  return { steps, interval: mode === "chord" ? 2 : 1 / 3, previewCard };
}

export function loopModel(session: Loop24Session, previewCard?: number): WarmupModel {
  const steps = loop24Offsets(LOOP24_KEYS[session.keyIndex]!).flatMap((offsets, card) => {
    if (previewCard !== undefined && card !== previewCard) return [];
    const { left, right } = loop24GuideNotes({ ...session, stepIndex: card * 4 });
    return offsets.map((_, index) => ({
      card, index, pitches: [left[index], right[index]].filter((pitch): pitch is number => pitch !== undefined),
    }));
  });
  return { steps, interval: 1 / 4, previewCard };
}

// Rebook from the sounding step on tempo changes, including the 20 ms re-strike at the new tempo.
export function modelNotes({ steps, interval }: WarmupModel, bpm: number, from = 0): MidiPreviewNote[] {
  return steps.slice(from).flatMap(({ pitches }, i, remaining) => {
    const next = remaining[i + 1];
    return pitches.map((pitch) => ({
      pitch, startBeat: i * interval, velocity: 0.72,
      durationBeats: !next ? 1 : next.pitches.includes(pitch) ? interval - 0.020 * bpm / 60 : interval,
    }));
  });
}
