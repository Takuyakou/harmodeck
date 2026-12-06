import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const tone = vi.hoisted(() => {
  class AudioNode {
    volume = { value: 0 };
    dispose = vi.fn();
    releaseAll = vi.fn();
    triggerAttack = vi.fn();
    triggerRelease = vi.fn();
    chain() { return this; }
    toDestination() { return this; }
  }
  const samplers: Array<AudioNode & { options: unknown }> = [];
  const gains: Array<AudioNode & { gain: Record<string, ReturnType<typeof vi.fn>> }> = [];
  class Gain extends AudioNode {
    gain = {
      getValueAtTime: vi.fn(() => 1),
      cancelScheduledValues: vi.fn(),
      setValueAtTime: vi.fn(),
      linearRampToValueAtTime: vi.fn(),
    };
    constructor() {
      super();
      gains.push(this as unknown as Gain);
    }
  }
  class Sampler extends AudioNode {
    options: unknown;
    constructor(options: unknown) {
      super();
      this.options = options;
      samplers.push(this);
    }
  }
  return {
    AudioNode,
    Gain,
    gains,
    Sampler,
    samplers,
    loaded: vi.fn(async () => undefined),
    start: vi.fn(async () => undefined),
    immediate: vi.fn(() => 12.5),
  };
});

const electricPiano = vi.hoisted(() => {
  const instruments: Array<{
    triggerAttack: ReturnType<typeof vi.fn>;
    triggerRelease: ReturnType<typeof vi.fn>;
    triggerAttackRelease: ReturnType<typeof vi.fn>;
    releaseAll: ReturnType<typeof vi.fn>;
    dispose: ReturnType<typeof vi.fn>;
  }> = [];
  const create = vi.fn(async () => {
    const instrument = {
      triggerAttack: vi.fn(),
      triggerRelease: vi.fn(),
      triggerAttackRelease: vi.fn(),
      releaseAll: vi.fn(),
      dispose: vi.fn(),
    };
    instruments.push(instrument);
    return instrument;
  });
  return { create, instruments };
});

vi.mock("tone", () => ({
  Compressor: tone.AudioNode,
  Filter: tone.AudioNode,
  Gain: tone.Gain,
  Sampler: tone.Sampler,
  getDestination: vi.fn(() => new tone.AudioNode()),
  loaded: tone.loaded,
  start: tone.start,
  immediate: tone.immediate,
}));

vi.mock("./chordPreview", () => ({
  createElectricPianoInstrument: electricPiano.create,
}));

import { createMidiInputPianoMonitor, setMidiMonitorSound } from "./midiInputPianoMonitor";
import { setMidiMonitorMuted } from "./midiMonitorMutePreference";

beforeEach(() => {
  setMidiMonitorSound("piano");
  tone.samplers.length = 0;
  tone.gains.length = 0;
  electricPiano.instruments.length = 0;
  electricPiano.create.mockClear();
  tone.loaded.mockClear();
  tone.start.mockClear();
  setMidiMonitorMuted(false);
});

afterEach(() => {
  setMidiMonitorMuted(false);
});

describe("MIDI input piano monitor", () => {
  it("tracks note-on and note-off without retriggering held notes", async () => {
    const monitor = await createMidiInputPianoMonitor();
    const sampler = tone.samplers[0]!;

    monitor.updateNotes([60, 64, 64, -1, 128]);
    expect(tone.start).toHaveBeenCalledOnce();
    expect(tone.loaded).toHaveBeenCalledOnce();
    expect(sampler.triggerAttack.mock.calls).toEqual([
      ["C4", 12.5, 0.68],
      ["E4", 12.5, 0.68],
    ]);

    monitor.updateNotes([64, 67]);
    expect(sampler.triggerRelease).toHaveBeenCalledWith("C4", 12.5);
    expect(sampler.triggerAttack).toHaveBeenLastCalledWith("G4", 12.5, 0.68);
    expect(sampler.triggerAttack).toHaveBeenCalledTimes(3);

    monitor.stop();
    expect(sampler.releaseAll).toHaveBeenCalledOnce();
    expect(sampler.releaseAll).toHaveBeenLastCalledWith(12.5);
    monitor.dispose();
    expect(sampler.releaseAll).toHaveBeenCalledTimes(2);
    expect(sampler.dispose).toHaveBeenCalledOnce();

    monitor.updateNotes([72]);
    expect(sampler.triggerAttack).toHaveBeenCalledTimes(3);
  });

  it("disposes the sampled graph instead of falling back to an electronic synth when decode fails", async () => {
    tone.loaded.mockRejectedValueOnce(new Error("decode failed"));

    await expect(createMidiInputPianoMonitor()).rejects.toThrow("decode failed");
    expect(tone.samplers[0]?.dispose).toHaveBeenCalledOnce();
  });
  it("stays silent while the MIDI keyboard sound is muted, cuts what was sounding and plays again when unmuted", async () => {
    const monitor = await createMidiInputPianoMonitor();
    const sampler = tone.samplers[0]!;

    monitor.updateNotes([60, 64]);
    expect(sampler.triggerAttack).toHaveBeenCalledTimes(2);
    expect(sampler.releaseAll).not.toHaveBeenCalled();

    // Turning the switch off cuts the notes that are sounding right now.
    setMidiMonitorMuted(true);
    expect(sampler.releaseAll).toHaveBeenCalledOnce();

    monitor.updateNotes([60, 64, 67]);
    expect(sampler.triggerAttack).toHaveBeenCalledTimes(2);

    setMidiMonitorMuted(false);
    monitor.updateNotes([60, 64, 67]);
    expect(sampler.triggerAttack).toHaveBeenCalledTimes(5);
    expect(sampler.triggerAttack).toHaveBeenLastCalledWith("G4", 12.5, 0.68);
    monitor.dispose();
  });

  it("loads only bundled Salamander samples and never creates a synth fallback", async () => {
    const monitor = await createMidiInputPianoMonitor();
    const sampler = tone.samplers[0]!;
    const urls = (sampler.options as { urls: Record<string, string> }).urls;

    expect(Object.keys(urls)).toEqual(["A0", "C1", "C2", "C3", "C4", "C5", "C6", "C7"]);
    expect(Object.values(urls)).toHaveLength(8);
    expect(Object.values(urls).every((url) => !/^https?:/u.test(url))).toBe(true);
    monitor.dispose();
  });

  // V430-FIX1 §1: the keyboard's sound is the one the ピアノ｜エレピ switch shows.
  it("answers with the electric piano when the switch chooses it, and with the piano again when it comes back", async () => {
    setMidiMonitorSound("electric-piano");
    const monitor = await createMidiInputPianoMonitor();
    expect(electricPiano.create).toHaveBeenCalledOnce();
    expect(tone.samplers).toHaveLength(0);
    const electric = electricPiano.instruments[0]!;

    monitor.updateNotes([60, 64]);
    expect(electric.triggerAttack.mock.calls).toEqual([
      ["C4", 12.5, 0.68],
      ["E4", 12.5, 0.68],
    ]);

    // Back to the piano: what was sounding stops before the other instrument is built.
    setMidiMonitorSound("piano");
    await vi.waitFor(() => expect(tone.samplers).toHaveLength(1));
    // The sampler exists before its samples finish loading; one turn of the loop lets the monitor install it.
    await new Promise((resolve) => globalThis.setTimeout(resolve, 0));
    expect(electric.releaseAll).toHaveBeenCalledWith(12.5);

    monitor.updateNotes([60, 64]);
    const piano = tone.samplers[0]!;
    expect(piano.triggerAttack.mock.calls).toEqual([
      ["C4", 12.5, 0.68],
      ["E4", 12.5, 0.68],
    ]);
    expect(electric.triggerAttack).toHaveBeenCalledTimes(2);

    // And to the electric piano with the monitor alive: the sounding piano notes stop first too.
    setMidiMonitorSound("electric-piano");
    await vi.waitFor(() => expect(electricPiano.instruments).toHaveLength(2));
    await new Promise((resolve) => globalThis.setTimeout(resolve, 0));
    expect(piano.releaseAll).toHaveBeenCalledWith(12.5);
    const electricAgain = electricPiano.instruments[1]!;
    monitor.updateNotes([60, 64]);
    expect(electricAgain.triggerAttack.mock.calls).toEqual([
      ["C4", 12.5, 0.68],
      ["E4", 12.5, 0.68],
    ]);

    monitor.dispose();
    expect(electric.dispose).toHaveBeenCalled();
  });
});
