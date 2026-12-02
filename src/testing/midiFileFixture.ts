/**
 * Deterministic synthetic MIDI fixture builder (privacy-safe / synthetic).
 *
 * P26 B1: promoted from `scripts/p534/fixtures.ts` so the frozen-contract test
 * `src/testing/contracts/p537ProductionIntegration.test.ts` can live on the
 * product side. The builder is behaviour-identical to the archived copy; only
 * `buildMidi` (the part the contract test uses) moved.
 */

import { writeMidi } from "midi-file";
import type { MidiEvent } from "midi-file";

export interface SyntheticNote {
  pitch: number;
  startTick: number;
  durationTick: number;
  velocity?: number;
  channel?: number;
}

export interface BuildMidiOptions {
  ticksPerBeat?: number;
  numerator?: number;
  denominator?: number;
  tempoMicrosPerBeat?: number;
  notes: SyntheticNote[];
}

/** Builds a single-track MIDI file from absolute-tick notes. */
export function buildMidi(options: BuildMidiOptions): Uint8Array {
  const ticksPerBeat = options.ticksPerBeat ?? 96;
  const events: MidiEvent[] = [];

  if (options.tempoMicrosPerBeat !== undefined) {
    events.push({
      deltaTime: 0,
      meta: true,
      type: "setTempo",
      microsecondsPerBeat: options.tempoMicrosPerBeat,
    });
  }
  if (options.numerator !== undefined) {
    events.push({
      deltaTime: 0,
      meta: true,
      type: "timeSignature",
      numerator: options.numerator,
      denominator: options.denominator ?? 4,
      metronome: 24,
      thirtyseconds: 8,
    });
  }

  const absolute: Array<{ tick: number; event: MidiEvent }> = [];
  for (const note of options.notes) {
    const channel = note.channel ?? 0;
    absolute.push({
      tick: note.startTick,
      event: {
        deltaTime: 0,
        type: "noteOn",
        channel,
        noteNumber: note.pitch,
        velocity: note.velocity ?? 100,
      },
    });
    absolute.push({
      tick: note.startTick + note.durationTick,
      event: {
        deltaTime: 0,
        type: "noteOff",
        channel,
        noteNumber: note.pitch,
        velocity: 0,
      },
    });
  }

  // noteOff before noteOn at an equal tick (stable ordering).
  absolute.sort(
    (a, b) => a.tick - b.tick || (a.event.type === "noteOff" ? -1 : 1),
  );

  let previousTick = 0;
  for (const { tick, event } of absolute) {
    event.deltaTime = tick - previousTick;
    previousTick = tick;
    events.push(event);
  }
  events.push({ deltaTime: 0, meta: true, type: "endOfTrack" });

  return Uint8Array.from(
    writeMidi({
      header: { format: 0, numTracks: 1, ticksPerBeat },
      tracks: [events],
    }),
  );
}
