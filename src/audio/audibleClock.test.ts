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

describe("V433 FIX1: a broken output timestamp on the real app (WebView2)", () => {
  function fakeRaw(currentTime: () => number, stamp: () => { contextTime: number; performanceTime: number }, latency = 0.08) {
    return {
      get currentTime() { return currentTime(); },
      outputLatency: latency,
      baseLatency: 0,
      createAnalyser: () => undefined,
      getOutputTimestamp: stamp,
    };
  }

  it("keeps to the device delay while the stamp is still 0 (the start of a take)", () => {
    fake.raw = fakeRaw(() => 10, () => ({ contextTime: 0, performanceTime: 0 }), 0.08);
    expect(Math.abs(audibleAudioTime() - 10)).toBeLessThanOrEqual(0.001);
    expect(Math.abs(audibleDelaySecondsFor(10.5) - (0.5 + 0.08))).toBeLessThanOrEqual(0.002);
  });

  it("carries a short freeze forward on the last moving stamp (not currentTime, which is one delay apart)", () => {
    let wall = 0;
    const now = vi.spyOn(performance, "now").mockImplementation(() => 10_000 + wall * 1_000);
    fake.raw = fakeRaw(() => 10 + wall, () => ({ contextTime: 9.8, performanceTime: 10_000 }), 0.05);
    try {
      // Fresh on the first read: the stamp is the ear's clock.
      expect(audibleAudioTime()).toBeCloseTo(9.8, 2);
      wall = 1;
      // One second later it has not moved: the render clock minus the delay takes over.
      expect(audibleAudioTime()).toBeCloseTo(10.8, 2);
    } finally {
      now.mockRestore();
    }
  });

  it("returns to the stamp once it moves again", () => {
    let wall = 0;
    let stampContext = 19.8;
    const now = vi.spyOn(performance, "now").mockImplementation(() => 20_000 + wall * 1_000);
    fake.raw = fakeRaw(() => 20 + wall, () => ({ contextTime: stampContext, performanceTime: 20_000 + wall * 1_000 }), 0.05);
    try {
      expect(audibleAudioTime()).toBeCloseTo(stampContext, 2);
      wall = 2; // frozen for two seconds: carried forward on the last moving value
      expect(audibleAudioTime()).toBeCloseTo(21.8, 2);
      wall = 3;
      stampContext = 22.9; // moving again
      expect(audibleAudioTime()).toBeCloseTo(22.9, 2);
    } finally {
      now.mockRestore();
    }
  });

  // V434-R1 H-12: a suspended context does not advance; extrapolating it on the wall clock runs the picture
  // ahead and leaves it frozen after resume.
  it("does not extrapolate while the context is suspended", () => {
    let wall = 0;
    let state = "suspended";
    let current = 10;
    let stampContext = 9.8;
    const now = vi.spyOn(performance, "now").mockImplementation(() => 30_000 + wall * 1_000);
    fake.raw = {
      get state() { return state; },
      get currentTime() { return current; },
      outputLatency: 0.05,
      baseLatency: 0,
      createAnalyser: () => undefined,
      getOutputTimestamp: () => ({ contextTime: stampContext, performanceTime: 30_000 + wall * 1_000 }),
    };
    try {
      expect(audibleAudioTime()).toBeCloseTo(10, 2);
      wall = 2;
      expect(audibleAudioTime()).toBeCloseTo(10, 2);
      state = "running";
      current = 10.1;
      stampContext = 10.0;
      wall = 3;
      expect(audibleAudioTime()).toBeLessThanOrEqual(10.2);
      wall = 4;
      current = 11.1;
      stampContext = 11.0;
      expect(audibleAudioTime()).toBeCloseTo(11, 2);
    } finally {
      now.mockRestore();
    }
  });
});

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
