import { afterEach, describe, expect, it, vi } from "vitest";
import { audibleElapsedAt } from "./useAudibleElapsed";

const clock = { now: 0 };
vi.mock("./audibleClock", () => ({
  audibleAudioTime: () => clock.now,
}));

describe("audibleElapsedAt", () => {
  afterEach(() => {
    clock.now = 0;
    vi.restoreAllMocks();
  });

  it("counts the audio clock from the booked first note", () => {
    clock.now = 5.2;
    const elapsed = audibleElapsedAt(1_000, 5);
    expect(elapsed.sounding).toBe(true);
    expect(elapsed.ms).toBeCloseTo(200, 6);
  });

  it("holds at zero while the first note has not reached the ear", () => {
    clock.now = 4.99;
    expect(audibleElapsedAt(1_000, 5)).toEqual({ ms: 0, sounding: false });
  });

  it("falls back to the press clock when there is no answer from an audio context", () => {
    clock.now = 0;
    vi.spyOn(performance, "now").mockReturnValue(1_250);
    expect(audibleElapsedAt(1_000, 5)).toEqual({ ms: 250, sounding: true });
  });

  it("falls back to the press clock when the first note's time is unknown", () => {
    clock.now = 5;
    vi.spyOn(performance, "now").mockReturnValue(1_250);
    expect(audibleElapsedAt(1_000)).toEqual({ ms: 250, sounding: true });
  });

  it("is silent before a playback starts", () => {
    expect(audibleElapsedAt(undefined, 5)).toEqual({ ms: 0, sounding: false });
  });
});
