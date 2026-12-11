import { describe, expect, it, vi } from "vitest";

const tone = vi.hoisted(() => {
  const gains: Array<{ gain: { value: number } }> = [];
  const connections: Array<{ from: unknown; to: unknown }> = [];
  const destination = { volume: { value: 5 }, mute: true, connect: vi.fn() };
  class Gain {
    readonly gain = { value: 1 };
    constructor(initial = 1) {
      this.gain.value = initial;
      gains.push(this);
    }
    connect(to: unknown) {
      connections.push({ from: this, to });
      return this;
    }
  }
  return { gains, connections, destination, Gain };
});

vi.mock("tone", () => ({
  Gain: tone.Gain,
  getDestination: vi.fn(() => tone.destination),
}));

import { getAppBus, getMidiKeyboardBus } from "./audioBuses";

describe("the two output buses (V433 FIX1 §4)", () => {
  it("builds one app bus and one MIDI keyboard bus, both at a fixed 0 dB destination", () => {
    const app = getAppBus();
    const midi = getMidiKeyboardBus();

    expect(app).not.toBe(midi);
    expect(getAppBus()).toBe(app);
    expect(getMidiKeyboardBus()).toBe(midi);
    expect(tone.gains).toHaveLength(2);
    expect(tone.gains[0]!.gain.value).toBe(1);
    expect(tone.gains[1]!.gain.value).toBe(1);

    // The destination's own volume is always 0 dB: the two header knobs are the only volume controls.
    expect(tone.destination.volume.value).toBe(0);
    expect(tone.destination.mute).toBe(false);
    expect(tone.connections).toEqual([
      { from: app, to: tone.destination },
      { from: midi, to: tone.destination },
    ]);
  });
});
