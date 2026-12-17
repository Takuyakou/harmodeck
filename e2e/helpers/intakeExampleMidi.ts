import { writeMidi, type MidiEvent } from "midi-file";

/** Three synthetic parts for the MIDI drop and analysis workflow. */
export function createIntakeExampleMidi(): Uint8Array {
  const ticks = 480;
  const bar = ticks * 4;
  const eot: MidiEvent = { deltaTime: 0, type: "endOfTrack" };
  function part(name: string, channel: 0 | 1 | 2, programNumber: number, bars: readonly (readonly number[])[]): MidiEvent[] {
    const events: MidiEvent[] = [
      { deltaTime: 0, type: "trackName", text: name },
      { deltaTime: 0, type: "programChange", channel, programNumber },
    ];
    for (const notes of bars) {
      for (const noteNumber of notes) events.push({ deltaTime: 0, type: "noteOn", channel, noteNumber, velocity: 72 });
      notes.forEach((noteNumber, i) => events.push({ deltaTime: i === 0 ? bar : 0, type: "noteOff", channel, noteNumber, velocity: 0 }));
    }
    return [...events, eot];
  }
  return Uint8Array.from(writeMidi({
    header: { format: 1, numTracks: 4, ticksPerBeat: ticks },
    tracks: [
      [{ deltaTime: 0, type: "setTempo", microsecondsPerBeat: 600_000 },
        { deltaTime: 0, type: "timeSignature", numerator: 4, denominator: 4, metronome: 24, thirtyseconds: 8 }, eot],
      part("Piano", 0, 0, [[53, 57, 60, 64], [55, 59, 62, 65], [52, 55, 59, 62], [57, 60, 64, 67]]),
      part("Bass", 1, 33, [[41], [43], [40], [45]]),
      part("Lead", 2, 73, [[81], [79], [74], [76]]),
    ],
  }));
}
