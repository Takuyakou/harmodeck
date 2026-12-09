import { describe, expect, it } from "vitest";
import { createLiveNoteState, toNoteKey } from "../domain/liveMidi";
import { createMidiMonitorFeed, feedMidiMonitorSoundEvents } from "./midiMonitorFeed";

function held(notes: readonly number[]) {
  const state = createLiveNoteState();
  for (const note of notes) state.held.set(toNoteKey(0, note), { count: 1, velocity: 100, sinceMs: 0, lastEventMs: 0 });
  return state;
}

describe("the monitor's sound feed", () => {
  it("does not sound the keys that were already held when the monitor started", () => {
    const feed = createMidiMonitorFeed(held([48, 52]));
    const calls: string[] = [];
    feedMidiMonitorSoundEvents(feed, [], { noteOn: (pitch) => calls.push(`on:${pitch}`), noteOff: (pitch) => calls.push(`off:${pitch}`) });
    expect(calls).toEqual([]);
  });

  it("hands the batch's attacks and releases in order, with their velocity", () => {
    const feed = createMidiMonitorFeed(createLiveNoteState());
    const calls: string[] = [];
    feedMidiMonitorSoundEvents(feed, [
      { kind: "attack", note: 60, velocity: 110, timestampMs: 0 },
      { kind: "release", note: 60, velocity: 0, timestampMs: 4 },
      { kind: "attack", note: 64, velocity: 70, timestampMs: 8 },
    ], { noteOn: (pitch, velocity) => calls.push(`on:${pitch}:${velocity}`), noteOff: (pitch) => calls.push(`off:${pitch}`) });
    expect(calls).toEqual(["on:60:110", "off:60", "on:64:70"]);
  });

  it("lets a fresh physical attack through even when that pitch was suppressed at entry", () => {
    const feed = createMidiMonitorFeed(held([60]));
    const calls: number[] = [];
    feedMidiMonitorSoundEvents(feed, [{ kind: "attack", note: 60, velocity: 90, timestampMs: 0 }], {
      noteOn: (pitch) => calls.push(pitch),
      noteOff: () => undefined,
    });
    expect(calls).toEqual([60]);
  });
});
