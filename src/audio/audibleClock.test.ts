import { describe, expect, it, vi } from "vitest";

/**
 * review #20: a fake output clock with a device delay of 0, 20 and 150 ms. `getOutputTimestamp().contextTime`
 * is the context time of the sample leaving the speakers, i.e. `currentTime - delay`.
 */
const fake = vi.hoisted(() => ({ raw: undefined as unknown }));

vi.mock("tone", () => ({
  getContext: () => ({ rawContext: fake.raw }),
  now: () => 0,
  immediate: () => 0,
}));

import { audibleAudioTime, audibleDelaySecondsFor } from "./audibleClock";

function fakeOutput(latency: number, withStamp: boolean) {
  const clock = { wall: 0 };
  const start = 10;
  fake.raw = {
    get currentTime() { return start + clock.wall; },
    outputLatency: latency,
    baseLatency: 0,
    createAnalyser: () => undefined,
    getOutputTimestamp: withStamp
      ? () => ({ contextTime: start + clock.wall - latency, performanceTime: performance.now() })
      : undefined,
  };
  return { clock, start };
}

describe("review #20: the delay to the ear is counted once", () => {
  for (const latencyMs of [0, 20, 150]) {
    it(`with the output timestamp and a ${latencyMs} ms device delay`, () => {
      const latency = latencyMs / 1000;
      const { clock, start } = fakeOutput(latency, true);
      const booked = start + 0.1;
      // The booked note leaves the speakers when the stamp reaches it: 0.1 s plus the device delay from now.
      const heardAfter = booked - (start - latency);
      expect(Math.abs(audibleDelaySecondsFor(booked) - heardAfter)).toBeLessThanOrEqual(0.02);
      clock.wall = heardAfter + 1;
      expect(Math.abs(audibleAudioTime() - (booked + 1))).toBeLessThanOrEqual(0.02);
    });

    it(`without the output timestamp (currentTime) and a ${latencyMs} ms device delay`, () => {
      const latency = latencyMs / 1000;
      const { start } = fakeOutput(latency, false);
      const booked = start + 0.1;
      // currentTime is the render clock: the device delay still has to be added once.
      expect(Math.abs(audibleDelaySecondsFor(booked) - (0.1 + latency))).toBeLessThanOrEqual(0.02);
    });
  }
});
