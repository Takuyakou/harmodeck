import { describe, expect, it } from "vitest";
import { preflightSmf } from "./smfPreflight";
import { parseRawSmf } from "./rawSmf";
import type { MidiData } from "midi-file";
import { IntakeBudgetError } from "../../security/intakeBudgets";
import { assertRawSmfStructureBudget, type RawSmfStructureLimits } from "./rawSmf";

const limits: RawSmfStructureLimits = {
  maxTracks: 2,
  maxEvents: 3,
  maxNotes: 1,
  maxMetadataCodeUnitsPerEvent: 4,
  maxMetadataCodeUnitsTotal: 5,
  maxDurationBeats: 4,
};

function midi(tracks: MidiData["tracks"]): MidiData {
  return {
    header: { format: 1, numTracks: tracks.length, ticksPerBeat: 96 },
    tracks,
  };
}

describe("raw SMF structure budget", () => {
  const file = (data:number[]) => Uint8Array.of(
    77,84,104,100,0,0,0,6,0,0,0,1,0,96,77,84,114,107,0,0,0,data.length,...data,
  );
  it("checks chunk sizes, declared tracks and running-status events before decoding", () => {
    const bytes=file([0,144,60,100,1,60,0,0,255,47,0]);
    expect(()=>preflightSmf(bytes,limits)).not.toThrow();
    expect(()=>preflightSmf(bytes,{...limits,maxEvents:2})).toThrow(IntakeBudgetError);
    expect(()=>preflightSmf(bytes.subarray(0,-1))).toThrow();
    bytes[11]=3;
    expect(()=>preflightSmf(bytes,limits)).toThrow(IntakeBudgetError);
    expect(()=>preflightSmf(file([0,255,3,5,65,66,67,68,69]),limits)).toThrow(IntakeBudgetError);
  });
  it("pairs overlapping equal pitches FIFO and repairs only unclosed notes", () => {
    const bytes=file([0,144,60,80,1,60,90,1,60,100,1,60,0,2,60,0,3,255,47,0]);
    expect(parseRawSmf(bytes).notes.map(n=>[n.startTick,n.durationTick])).toEqual([[0,3],[1,4],[2,6]]);
  });
  it("accepts an exact-boundary structure deterministically", () => {
    const value = midi([[
      { deltaTime: 0, type: "trackName", meta: true, text: "bass" },
      { deltaTime: 0, type: "noteOn", channel: 0, noteNumber: 36, velocity: 100 },
      { deltaTime: 384, type: "noteOff", channel: 0, noteNumber: 36, velocity: 0 },
    ]]);
    expect(() => assertRawSmfStructureBudget(value, limits)).not.toThrow();
    expect(() => assertRawSmfStructureBudget(value, limits)).not.toThrow();
  });

  it.each([
    ["tracks", midi([[], [], []])],
    ["events", midi([[
      { deltaTime: 0, type: "endOfTrack", meta: true },
      { deltaTime: 0, type: "endOfTrack", meta: true },
      { deltaTime: 0, type: "endOfTrack", meta: true },
      { deltaTime: 0, type: "endOfTrack", meta: true },
    ]])],
    ["notes", midi([[
      { deltaTime: 0, type: "noteOn", channel: 0, noteNumber: 36, velocity: 100 },
      { deltaTime: 0, type: "noteOn", channel: 0, noteNumber: 38, velocity: 100 },
    ]])],
    ["metadata", midi([[{ deltaTime: 0, type: "trackName", meta: true, text: "12345" }]])],
    ["duration", midi([[{ deltaTime: 385, type: "endOfTrack", meta: true }]])],
  ])("rejects an over-limit %s structure", (_name, value) => {
    expect(() => assertRawSmfStructureBudget(value, limits)).toThrow(IntakeBudgetError);
  });

  it("rejects invalid delta times", () => {
    const value = midi([[{ deltaTime: Number.NaN, type: "endOfTrack", meta: true }]]);
    expect(() => assertRawSmfStructureBudget(value, limits)).toThrow(IntakeBudgetError);
  });
});
