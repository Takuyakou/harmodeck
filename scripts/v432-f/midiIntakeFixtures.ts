// V432-R F: MIDI inputs for the two intake problems the lead fixes in src/domain/midi
// (a large file that freezes the import, and a tempo of 0). Built as bytes in the test,
// so no large file sits in the repository.
import { writeMidi } from "midi-file";
import type { MidiEvent } from "midi-file";
import { MIDI_INTAKE_LIMITS } from "../../src/security/intakeBudgets";

const TICKS_PER_BEAT = 480;
const SIXTEENTH = TICKS_PER_BEAT / 4;
const CHORD = [0, 4, 7, 11];
const ROOTS = [48, 53, 55, 50, 45, 52, 57, 43];

export interface LargeSustainMidi {
  bytes: Uint8Array;
  noteCount: number;
  pedalEvents: number;
  /** Notes left without a note-off: they all sit in the last bars and end at the end of the track. */
  notesEndedByTrackEnd: number;
}

/**
 * One track, 4/4, a four-note chord on every sixteenth (64 notes a bar), the sustain pedal (CC64)
 * down at each bar start and up just before the next bar. The intake allows 500,000 events in all,
 * so 250,000 notes and the pedal do not fit with a note-off for every note: the last notes are left
 * open and end at the end of the track, which the parser closes for them.
 */
export function buildLargeSustainMidi(noteCount = MIDI_INTAKE_LIMITS.maxNotes): LargeSustainMidi {
  const notesPerBar = 16 * CHORD.length;
  const bars = Math.ceil(noteCount / notesPerBar);
  const pedalEvents = bars * 2;
  const metaEvents = 3; // tempo, time signature, end of track
  const noteOffBudget = MIDI_INTAKE_LIMITS.maxEvents - noteCount - pedalEvents - metaEvents;
  const notesWithOff = Math.min(noteCount, noteOffBudget);

  const timed: { tick: number; order: number; event: MidiEvent }[] = [];
  const push = (tick: number, order: number, event: MidiEvent) => timed.push({ tick, order, event });
  let made = 0;
  for (let bar = 0; bar < bars; bar += 1) {
    const barTick = bar * 16 * SIXTEENTH;
    push(barTick, 1, { deltaTime: 0, type: "controller", channel: 0, controllerType: 64, value: 127 });
    push(barTick + 16 * SIXTEENTH - 1, 0, { deltaTime: 0, type: "controller", channel: 0, controllerType: 64, value: 0 });
    const root = ROOTS[bar % ROOTS.length];
    for (let step = 0; step < 16 && made < noteCount; step += 1) {
      const tick = barTick + step * SIXTEENTH;
      const octave = step % 2 === 0 ? 0 : 12;
      for (const interval of CHORD) {
        if (made >= noteCount) break;
        const noteNumber = root + interval + octave;
        push(tick, 2, { deltaTime: 0, type: "noteOn", channel: 0, noteNumber, velocity: 80 });
        if (made < notesWithOff) {
          push(tick + SIXTEENTH - 10, 0, { deltaTime: 0, type: "noteOff", channel: 0, noteNumber, velocity: 0 });
        }
        made += 1;
      }
    }
  }
  timed.sort((a, b) => a.tick - b.tick || a.order - b.order);
  const endTick = bars * 16 * SIXTEENTH;
  const events: MidiEvent[] = [
    { deltaTime: 0, type: "setTempo", microsecondsPerBeat: 500_000 },
    { deltaTime: 0, type: "timeSignature", numerator: 4, denominator: 4, metronome: 24, thirtyseconds: 8 },
  ];
  let last = 0;
  for (const { tick, event } of timed) {
    events.push({ ...event, deltaTime: tick - last });
    last = tick;
  }
  events.push({ deltaTime: endTick - last, type: "endOfTrack" });
  return {
    bytes: toBytes(events),
    noteCount: made,
    pedalEvents,
    notesEndedByTrackEnd: made - notesWithOff,
  };
}

/** A short two-bar C major chord loop whose only tempo event is setTempo with 0 microseconds a beat. */
export function buildZeroTempoMidi(): Uint8Array {
  const events: MidiEvent[] = [
    { deltaTime: 0, type: "setTempo", microsecondsPerBeat: 0 },
    { deltaTime: 0, type: "timeSignature", numerator: 4, denominator: 4, metronome: 24, thirtyseconds: 8 },
  ];
  for (let bar = 0; bar < 2; bar += 1) {
    const pitches = bar === 0 ? [48, 52, 55, 59] : [53, 57, 60, 64];
    pitches.forEach((noteNumber) => events.push({ deltaTime: 0, type: "noteOn", channel: 0, noteNumber, velocity: 80 }));
    pitches.forEach((noteNumber, index) => events.push({
      deltaTime: index === 0 ? 4 * TICKS_PER_BEAT : 0, type: "noteOff", channel: 0, noteNumber, velocity: 0,
    }));
  }
  events.push({ deltaTime: 0, type: "endOfTrack" });
  return toBytes(events);
}

function toBytes(events: MidiEvent[]): Uint8Array {
  return Uint8Array.from(writeMidi({
    header: { format: 0, numTracks: 1, ticksPerBeat: TICKS_PER_BEAT },
    tracks: [events],
  }, { running: true }));
}
