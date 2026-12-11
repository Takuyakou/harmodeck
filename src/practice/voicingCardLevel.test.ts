import { describe, expect, it } from "vitest";
import { voicingCardLevel, voicingStrikePeakEstimate, type VoicingSamples } from "./voicingCardLevel";

/** A one-channel buffer at 1000 Hz: enough of AudioBuffer for the sum. */
function buffer(values: readonly number[]): AudioBuffer {
  const data = Float32Array.from(values);
  return { sampleRate: 1000, numberOfChannels: 1, length: data.length, getChannelData: () => data } as unknown as AudioBuffer;
}

// The piano is read as it is (no pan): its sample at MIDI 60 is 0.5 for 10 ms, then 0.2.
const piano = (gain: number): VoicingSamples => ({
  sound: "piano",
  gain,
  buffers: new Map([[60, buffer([...Array<number>(10).fill(0.5), ...Array<number>(990).fill(0.2)])]]),
});

describe("V433 B1 voicing card level", () => {
  it("adds the notes of a chord at the velocity's gain, with a little room", () => {
    const strikes = [{ atSeconds: 0, notes: [60, 60, 60] }, { atSeconds: 0.5, notes: [] }];
    expect(voicingStrikePeakEstimate(piano(1), strikes, 0, 1)).toBeCloseTo(1.5 * 1.02);
    expect(voicingStrikePeakEstimate(piano(0.5), strikes, 0, 1)).toBeCloseTo(0.75 * 1.02);
  });

  it("adds the release tail of the strike before at the head", () => {
    // The first strike is 0.2 by the second one's head 15 ms later, where it is released.
    const strikes = [{ atSeconds: 0, notes: [60] }, { atSeconds: 0.015, notes: [60] }, { atSeconds: 0.5, notes: [] }];
    expect(voicingStrikePeakEstimate(piano(1), strikes, 1, 1)).toBeCloseTo(0.7 * 1.02);
  });

  it("lowers only a card over 0.9, to 0.9", () => {
    expect(voicingCardLevel(0.9)).toBe(1);
    expect(voicingCardLevel(1.2) * 1.2).toBeCloseTo(0.9);
  });
});
