import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const tone = vi.hoisted(() => {
  class AudioNode {
    volume = { value: 0 };
    dispose = vi.fn();
    releaseAll = vi.fn();
    triggerAttack = vi.fn();
    triggerRelease = vi.fn();
    connections: unknown[] = [];
    constructor() { nodes.push(this); }
    connect(to?: unknown) { this.connections.push(to); return this; }
    chain() { return this; }
    toDestination() { return this; }
  }
  const gains: Array<AudioNode & { gain: Record<string, ReturnType<typeof vi.fn>> }> = [];
  const nodes: AudioNode[] = [];
  class Gain extends AudioNode {
    gain = {
      getValueAtTime: vi.fn(() => 1),
      cancelScheduledValues: vi.fn(),
      cancelAndHoldAtTime: vi.fn(),
      setValueAtTime: vi.fn(),
      linearRampToValueAtTime: vi.fn(),
    };
    constructor() {
      super();
      gains.push(this as unknown as Gain);
    }
  }
  class WaveShaper extends AudioNode {}
  return {
    AudioNode,
    Filter: AudioNode,
    Gain,
    WaveShaper,
    gains,
    nodes,
    start: vi.fn(async () => undefined),
    immediate: vi.fn(() => 12.5),
  };
});

interface FakeInstrument {
  readonly triggerAttack: ReturnType<typeof vi.fn>;
  readonly triggerRelease: ReturnType<typeof vi.fn>;
  readonly triggerAttackRelease: ReturnType<typeof vi.fn>;
  readonly releaseAll: ReturnType<typeof vi.fn>;
  readonly dispose: ReturnType<typeof vi.fn>;
}

const piano = vi.hoisted(() => {
  const instruments: FakeInstrument[] = [];
  const create = vi.fn(async () => {
    const instrument = { triggerAttack: vi.fn(), triggerRelease: vi.fn(), triggerAttackRelease: vi.fn(), releaseAll: vi.fn(), dispose: vi.fn() };
    instruments.push(instrument);
    return instrument;
  });
  return { create, instruments };
});

const electricPiano = vi.hoisted(() => {
  const instruments: FakeInstrument[] = [];
  const create = vi.fn(async () => {
    const instrument = { triggerAttack: vi.fn(), triggerRelease: vi.fn(), triggerAttackRelease: vi.fn(), releaseAll: vi.fn(), dispose: vi.fn() };
    instruments.push(instrument);
    return instrument;
  });
  return { create, instruments };
});

vi.mock("tone", () => ({
  Filter: tone.Filter,
  Gain: tone.Gain,
  WaveShaper: tone.WaveShaper,
  ToneAudioNode: tone.AudioNode, // V432-VL3: SoftClip extends it
  getDestination: vi.fn(() => new tone.AudioNode()),
  start: tone.start,
  immediate: tone.immediate,
}));

vi.mock("./chordPreview", () => ({
  createCachedPianoInstrument: piano.create,
  createElectricPianoInstrument: electricPiano.create,
}));

import { createMidiInputPianoMonitor, setMidiMonitorSound } from "./midiInputPianoMonitor";
import { getMidiKeyboardBus } from "./audioBuses";
import { setMidiMonitorMuted } from "./midiMonitorMutePreference";

beforeEach(() => {
  setMidiMonitorSound("piano");
  tone.gains.length = 0;
  tone.nodes.length = 0;
  piano.instruments.length = 0;
  piano.create.mockClear();
  electricPiano.instruments.length = 0;
  electricPiano.create.mockClear();
  tone.start.mockClear();
  setMidiMonitorMuted(false);
});

afterEach(() => {
  setMidiMonitorMuted(false);
});

describe("MIDI input piano monitor", () => {
  it("V433 FIX1 §4: feeds the MIDI keyboard bus from after the soft clip, never before it", async () => {
    const monitor = await createMidiInputPianoMonitor();
    const bus = getMidiKeyboardBus();
    // Exactly one node of the chain connects to the bus; it is the soft clip (the only non-gain node created),
    // so the bus's gain is applied after the strong-strike limiter.
    const toBus = tone.nodes.filter((node) => node.connections.includes(bus));
    expect(toBus).toHaveLength(1);
    expect(tone.gains.includes(toBus[0] as never)).toBe(false);
    expect(toBus[0]!.connections).toEqual([bus]);
    monitor.dispose();
  });

  it("attacks each new pitch with the velocity it was struck at and releases it once", async () => {
    const monitor = await createMidiInputPianoMonitor();
    const instrument = piano.instruments[0]!;
    expect(tone.start).toHaveBeenCalledOnce();

    monitor.noteOn(60, 127);
    monitor.noteOn(64, 30);
    monitor.noteOn(64, 30);
    expect(instrument.triggerAttack.mock.calls.map(([note, at]) => [note, at])).toEqual([
      ["C4", 12.5],
      ["E4", 12.5],
    ]);
    expect(instrument.triggerAttack.mock.calls[0]![2]).toBe(1);
    expect(instrument.triggerAttack.mock.calls[1]![2]).toBeCloseTo(0.301893, 6);
    // 127 and 1 are the same gain; a tiny velocity never goes below 0.08.
    monitor.noteOn(67, 1);
    expect(instrument.triggerAttack).toHaveBeenLastCalledWith("G4", 12.5, 0.08);

    monitor.noteOff(60);
    monitor.noteOff(60);
    expect(instrument.triggerRelease.mock.calls).toEqual([["C4", 12.5]]);

    monitor.stop();
    expect(instrument.releaseAll).toHaveBeenCalledWith(12.5);
    monitor.dispose();
    expect(instrument.dispose).toHaveBeenCalledOnce();
    monitor.noteOn(72, 100);
    expect(instrument.triggerAttack).toHaveBeenCalledTimes(3);
  });

  it("review #19: on the electric piano a key struck again softly or hard is released as often as it was struck", async () => {
    setMidiMonitorSound("electric-piano");
    const monitor = await createMidiInputPianoMonitor();
    const electric = electricPiano.instruments[electricPiano.instruments.length - 1]!;
    // struck soft, let go, struck hard, let go
    monitor.noteOn(60, 30);
    monitor.noteOff(60);
    monitor.noteOn(60, 120);
    monitor.noteOff(60);
    // struck soft, struck hard again without a note off, let go once
    monitor.noteOn(62, 30);
    monitor.noteOn(62, 120);
    monitor.noteOff(62);
    const count = (calls: unknown[][], note: string) => calls.filter(([name]) => name === note).length;
    for (const note of ["C4", "D4"]) {
      expect(count(electric.triggerRelease.mock.calls, note)).toBe(count(electric.triggerAttack.mock.calls, note));
    }
    expect(count(electric.triggerAttack.mock.calls, "C4")).toBe(2);
    monitor.dispose();
    setMidiMonitorSound("piano");
  });

  it("keeps the old 0.68 for a caller that hands in a plain note set", async () => {
    const monitor = await createMidiInputPianoMonitor();
    const instrument = piano.instruments[0]!;
    monitor.updateNotes([60, 64, 64, -1, 128]);
    expect(instrument.triggerAttack.mock.calls).toEqual([
      ["C4", 12.5, 0.68],
      ["E4", 12.5, 0.68],
    ]);
    monitor.updateNotes([64, 67]);
    expect(instrument.triggerRelease).toHaveBeenCalledWith("C4", 12.5);
    expect(instrument.triggerAttack).toHaveBeenCalledTimes(3);
    monitor.dispose();
  });

  it("sounds a pitch pressed and released inside one batch, briefly", async () => {
    const monitor = await createMidiInputPianoMonitor();
    const instrument = piano.instruments[0]!;
    monitor.noteOn(60, 100);
    monitor.noteOff(60);
    expect(instrument.triggerAttack).toHaveBeenCalledWith("C4", 12.5, expect.closeTo(0.820055, 6));
    expect(instrument.triggerRelease).toHaveBeenCalledWith("C4", 12.5);
    monitor.dispose();
  });

  it("reports the event's arrival time when it books an attack", async () => {
    const onScheduled = vi.fn();
    const monitor = await createMidiInputPianoMonitor({ onScheduled });
    monitor.noteOn(60, 90, 1_000);
    expect(onScheduled).toHaveBeenCalledWith(1_000);
    monitor.dispose();
  });

  it("stays silent while the MIDI keyboard sound is muted, cuts what was sounding and plays a fresh key after", async () => {
    const monitor = await createMidiInputPianoMonitor();
    const instrument = piano.instruments[0]!;
    monitor.noteOn(60, 90);
    monitor.noteOn(64, 90);
    expect(instrument.triggerAttack).toHaveBeenCalledTimes(2);
    expect(instrument.releaseAll).not.toHaveBeenCalled();

    setMidiMonitorMuted(true);
    expect(instrument.releaseAll).toHaveBeenCalledOnce();
    monitor.noteOn(65, 90);
    expect(instrument.triggerAttack).toHaveBeenCalledTimes(2);

    setMidiMonitorMuted(false);
    monitor.noteOn(67, 90);
    expect(instrument.triggerAttack).toHaveBeenCalledTimes(3);
    monitor.dispose();
  });

  it("review #19: a key struck while muted stays silent when the sound is switched", async () => {
    const monitor = await createMidiInputPianoMonitor();
    setMidiMonitorMuted(true);
    monitor.noteOn(60, 90);
    setMidiMonitorSound("electric-piano");
    await vi.waitFor(() => expect(electricPiano.instruments).toHaveLength(1));
    await new Promise((resolve) => globalThis.setTimeout(resolve, 0));
    expect(electricPiano.instruments[0]!.triggerAttack).not.toHaveBeenCalled();
    monitor.dispose();
  });

  it("V434-R1 H-11: a key released while the new sound loads is not left stuck down", async () => {
    const monitor = await createMidiInputPianoMonitor();
    monitor.noteOn(60, 100);
    let releaseBuild!: () => void;
    const gate = new Promise<void>((resolve) => { releaseBuild = resolve; });
    const original = electricPiano.create.getMockImplementation()!;
    electricPiano.create.mockImplementationOnce(async () => {
      await gate;
      return original();
    });
    setMidiMonitorSound("electric-piano");
    await vi.waitFor(() => expect(electricPiano.create).toHaveBeenCalled());
    monitor.noteOff(60);
    releaseBuild();
    await vi.waitFor(() => expect(electricPiano.instruments).toHaveLength(1));
    await new Promise((resolve) => globalThis.setTimeout(resolve, 0));
    const electric = electricPiano.instruments[0]!;
    monitor.noteOn(60, 100);
    expect(electric.triggerAttack).toHaveBeenCalledWith("C4", 12.5, expect.any(Number));
    monitor.dispose();
  });

  it("answers with the electric piano when the switch chooses it, and with the piano again when it comes back", async () => {
    setMidiMonitorSound("electric-piano");
    const monitor = await createMidiInputPianoMonitor();
    expect(electricPiano.create).toHaveBeenCalledOnce();
    expect(piano.create).not.toHaveBeenCalled();
    const electric = electricPiano.instruments[0]!;

    monitor.noteOn(60, 100);
    monitor.noteOn(64, 100);
    expect(electric.triggerAttack.mock.calls.map(([note, at]) => [note, at])).toEqual([
      ["C4", 12.5],
      ["E4", 12.5],
    ]);
    for (const call of electric.triggerAttack.mock.calls) expect(call[2]).toBeCloseTo(0.820055, 6);

    // Back to the piano: the held keys are played on the new instrument, so the switch never silences the player.
    setMidiMonitorSound("piano");
    await vi.waitFor(() => expect(piano.instruments).toHaveLength(1));
    await new Promise((resolve) => globalThis.setTimeout(resolve, 0));
    const acoustic = piano.instruments[0]!;
    expect(acoustic.triggerAttack.mock.calls.map(([note, at]) => [note, at])).toEqual([
      ["C4", 12.5],
      ["E4", 12.5],
    ]);
    for (const call of acoustic.triggerAttack.mock.calls) expect(call[2]).toBeCloseTo(0.820055, 6);
    expect(electric.releaseAll).toHaveBeenCalledWith(12.5);

    monitor.dispose();
    expect(electric.dispose).toHaveBeenCalled();
  });
});
