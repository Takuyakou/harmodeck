import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const tone = vi.hoisted(() => {
  class Synth {}
  class FMSynth {}

  class AudioNode {
    wet = { value: 0 };
    volume = { value: 0 };
    dispose = vi.fn();
    cancel = vi.fn();
    releaseAll = vi.fn();
    triggerAttackRelease = vi.fn();
    triggerAttack = vi.fn();
    triggerRelease = vi.fn();
    connect = vi.fn(() => this);
    disconnect = vi.fn();

    chain = vi.fn((..._nodes: AudioNode[]) => this);

    start = vi.fn(() => this);

    toDestination() {
      return this;
    }
  }

  const gains: Gain[] = [];
  const voices: unknown[] = [];
  const samplers: AudioNode[] = [];
  const samplerOptions: unknown[] = [];
  const polySynths: AudioNode[] = [];
  const panners: Panner[] = [];
  const pannerOptions: unknown[] = [];
  const lfos: LFO[] = [];
  const lfoOptions: unknown[] = [];
  let audioNow = 0;

  /** The gain at the end of an instrument's chain: what is brought down when a preview is stopped. */
  class Gain extends AudioNode {
    get blockTime() { return 128 / context.sampleRate; }

    /** The level the gain was made at; the pan depth starts at 0 and the attack fade at 1. */
    initialValue: number | undefined;
    gain = {
      getValueAtTime: vi.fn(() => 1),
      cancelScheduledValues: vi.fn(),
      cancelAndHoldAtTime: vi.fn(),
      setValueAtTime: vi.fn(),
      linearRampToValueAtTime: vi.fn(),
    };

    constructor(initialValue?: number) {
      super();
      this.initialValue = initialValue;
      gains.push(this);
    }
  }

  class PolySynth extends AudioNode {
    constructor(voice: unknown) {
      super();
      voices.push(voice);
      polySynths.push(this);
    }
  }

  class Sampler extends AudioNode {
    constructor(options?: unknown) {
      super();
      samplerOptions.push(options);
      samplers.push(this);
    }
  }

  class Panner extends AudioNode {
    pan = { value: 0 };

    constructor(options?: unknown) {
      super();
      pannerOptions.push(options);
      panners.push(this);
    }
  }

  /** One slow modulation source per audio context, feeding every electric piano instrument's pan depth. */
  class LFO extends AudioNode {
    constructor(options?: unknown) {
      super();
      lfoOptions.push(options);
      lfos.push(this);
    }
  }

  const buffer = { length: 100, numberOfChannels: 2, sampleRate: 48000 };
  const newContext = () => ({
    sampleRate: 48000,
    state: "running",
    decodeAudioData: vi.fn().mockImplementation(async () => ({ ...buffer })),
    on: vi.fn(), off: vi.fn(),
  });
  let context = newContext();

  return {
    AudioNode,
    FMSynth,
    Gain,
    LFO,
    Panner,
    PolySynth,
    Sampler,
    Synth,
    gains,
    lfoOptions,
    lfos,
    immediate: vi.fn(() => audioNow),
    loaded: vi.fn().mockResolvedValue(undefined),
    now: vi.fn(() => audioNow),
    pannerOptions,
    panners,
    polySynths,
    samplers,
    samplerOptions,
    getContext: () => context,
    newContext,
    setContext(next: typeof context) { context = next; },
    start: vi.fn().mockResolvedValue(undefined),
    setAudioNow(value: number) {
      audioNow = value;
    },
    voices,
  };
});

vi.mock("tone", () => ({
  Chebyshev: tone.AudioNode,
  Chorus: tone.AudioNode,
  Compressor: tone.AudioNode,
  FMSynth: tone.FMSynth,
  Filter: tone.AudioNode,
  Freeverb: tone.AudioNode,
  Gain: tone.Gain,
  LFO: tone.LFO,
  Panner: tone.Panner,
  PolySynth: tone.PolySynth,
  Sampler: tone.Sampler,
  Synth: tone.Synth,
  getDestination: vi.fn(() => new tone.AudioNode()),
  immediate: tone.immediate,
  loaded: tone.loaded,
  now: tone.now,
  start: tone.start,
  getContext: tone.getContext,
}));

import {
  ELECTRIC_PIANO_LAYERS,
  createPreviewInstrument,
  createSamplerSet,
  previewChord,
  previewChordTimeline,
  previewIsSounding,
  previewMidiNotes,
  setPreviewMidiNotesBpm,
  getPreviewMidiNotesBeatAt,
  stopPreview,
  toneGainFor,
  toneLayerFor,
} from "./chordPreview";
import { voiceChordForPreview } from "../domain/chordVoicing";

const chord = {
  root: 0,
  quality: "maj7" as const,
  tensions: [],
  label: "Cmaj7",
};

describe("electric piano velocity mapping", () => {
  it.each([
    [127, 118, 1],
    [118, 118, 1],
    [100, 92, 1],
    [64, 64, 1],
    [50, 40, 1],
    [30, 40, undefined],
    [10, 40, undefined],
  ] as const)("velocity %i uses layer %i", (velocity, layer, fullGain) => {
    expect(toneLayerFor(velocity)).toBe(layer);
    const gain = toneGainFor(velocity, layer);
    if (fullGain === 1) expect(gain).toBe(1);
    else expect(gain).toBeLessThan(1);
    expect(gain).toBeGreaterThan(0);
  });

  it("takes a 0..1 preview velocity, rounds it to MIDI and never leaves 1..127", () => {
    expect(toneLayerFor(0.5)).toBe(64);
    expect(toneLayerFor(1)).toBe(118);
    expect(toneLayerFor(0)).toBe(40);
    expect(toneLayerFor(200)).toBe(118);
    expect(toneGainFor(1, 40)).toBe(1);
  });
});

describe("chord preview instruments", () => {
  it("routes sampled Piano and the four sampled Electric Piano layers through one Panner into the caller-owned output", async () => {
    tone.setAudioNow(0);
    const output = new tone.AudioNode();
    const piano = await createPreviewInstrument("piano", output as never);
    const sampler = tone.samplers[tone.samplers.length - 1]!;
    expect(sampler.connect).toHaveBeenCalledWith(output);
    piano.triggerAttack?.(["C4"], 1, 0.72);
    expect(sampler.triggerAttack).toHaveBeenCalledWith(["C4"], 1, 0.72);

    const samplerCount = tone.samplers.length;
    const pannerCount = tone.panners.length;
    const gainCount = tone.gains.length;
    const lfoCount = tone.lfos.length;
    const ep = await createPreviewInstrument("electric-piano", output as never);
    const epSamplers = tone.samplers.slice(samplerCount);
    expect(epSamplers).toHaveLength(4);
    // one Panner per instrument, with the mono channel count the mono samples need
    expect(tone.panners).toHaveLength(pannerCount + 1);
    const panner = tone.panners[pannerCount]!;
    expect(tone.pannerOptions[pannerCount]).toEqual({ channelCount: 1 });
    for (const layerSampler of epSamplers) {
      expect(layerSampler.connect).toHaveBeenCalledWith(panner);
    }
    // the chain is one path: every layer Sampler -> the instrument's Panner -> the caller's output
    const panDepth = tone.gains[gainCount]!;
    expect(panner.connect).toHaveBeenCalledOnce();
    expect(panner.connect).toHaveBeenCalledWith(output);
    expect(panner.connect).not.toHaveBeenCalledWith(panDepth);
    expect(panDepth.connect).not.toHaveBeenCalledWith(output);
    // one slow LFO for the whole context: 3.3 Hz, 0.4 either side, started once and eased into this instrument's depth
    expect(tone.lfos).toHaveLength(lfoCount + 1);
    const lfo = tone.lfos[lfoCount]!;
    expect(tone.lfoOptions[lfoCount]).toEqual({ frequency: 3.3, min: -0.4, max: 0.4 });
    expect(lfo.start).toHaveBeenCalledOnce();
    expect(lfo.start).toHaveBeenCalledWith(0);
    expect(lfo.connect).toHaveBeenCalledOnce();
    expect(lfo.connect).toHaveBeenCalledWith(panDepth);
    expect(panDepth.connect).toHaveBeenCalledWith(panner.pan);
    // the depth starts at zero and ramps towards full, so the first note starts centred and never lands on a step
    expect(panDepth.initialValue).toBe(0);
    expect(panDepth.gain.linearRampToValueAtTime).toHaveBeenCalledOnce();
    const depthRamp = panDepth.gain.linearRampToValueAtTime.mock.calls[0] as unknown as [number, number];
    expect(depthRamp[0]).toBe(1);
    expect(depthRamp[1]).toBeGreaterThan(tone.immediate());
    // Every layer Sampler holds its own 25 key samples and releases in 0.25 s.
    const layerOptions = tone.samplerOptions.slice(-4) as {
      urls: Record<string, AudioBuffer>;
      release: number;
      attack: number;
    }[];
    expect(layerOptions.map((options) => options.release)).toEqual([0.25, 0.25, 0.25, 0.25]);
    // V431-B: every note comes in over 2 ms, not only the first one.
    expect(layerOptions.map((options) => options.attack)).toEqual([0.002, 0.002, 0.002, 0.002]);
    expect(layerOptions.map((options) => Object.keys(options.urls).length)).toEqual([25, 25, 25, 25]);
    expect(layerOptions.every((options) =>
      Object.values(options.urls).every((url) => !/^https?:/u.test(String(url))))).toBe(true);

    ep.triggerAttack?.(["C4"], 2, 0.72);
    const playedLayer = toneLayerFor(0.72);
    expect(epSamplers[layerIndexFor(0.72)]!.triggerAttack).toHaveBeenCalledWith(
      ["C4"],
      2,
      toneGainFor(0.72, playedLayer),
    );
    // V431t §4: the first attack is left exactly as the sample has it — no ramp on the instrument's first note.
    expect(epSamplers[layerIndexFor(0.72)]!.triggerAttack).toHaveBeenCalledOnce();
    // a second instrument in the same context gets its own Panner and its own depth, but not another LFO
    const secondEp = await createPreviewInstrument("electric-piano", output as never);
    expect(tone.panners).toHaveLength(pannerCount + 2);
    const secondPanner = tone.panners[pannerCount + 1]!;
    const secondPanDepth = tone.gains[gainCount + 1]!;
    expect(secondPanner).not.toBe(panner);
    expect(secondPanner.connect).toHaveBeenCalledWith(output);
    expect(secondPanDepth.connect).toHaveBeenCalledWith(secondPanner.pan);
    expect(tone.lfos).toHaveLength(lfoCount + 1);
    expect(tone.lfos[lfoCount]).toBe(lfo);
    expect(lfo.connect).toHaveBeenCalledTimes(2);
    expect(lfo.connect).toHaveBeenCalledWith(secondPanDepth);

    secondEp.dispose();
    ep.dispose();
    piano.dispose();
    expect(output.dispose).not.toHaveBeenCalled();
    // the shared LFO outlives the instruments; each dispose only detaches that instrument's depth
    expect(lfo.disconnect).toHaveBeenCalledTimes(2);
    expect(lfo.disconnect).toHaveBeenCalledWith(panDepth);
    expect(lfo.dispose).not.toHaveBeenCalled();
    expect(panner.dispose).toHaveBeenCalledOnce();
    expect(panDepth.dispose).toHaveBeenCalledOnce();
    tone.samplers.length = 0;
    tone.polySynths.length = 0;
    tone.voices.length = 0;
    tone.samplerOptions.length = 0;
    tone.panners.length = 0;
    tone.pannerOptions.length = 0;
    tone.lfos.length = 0;
    tone.lfoOptions.length = 0;
  });
  beforeEach(() => {
    vi.useFakeTimers();
    tone.setContext(tone.newContext());
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => ({
      ok: true, arrayBuffer: async () => new ArrayBuffer(4),
    })));
  });

  afterEach(async () => {
    stopPreview();
    await vi.runAllTimersAsync();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("cancels a request while audio startup is pending", async () => {
    let resolveStart: (() => void) | undefined;
    tone.start.mockImplementationOnce(() => new Promise<void>((resolve) => {
      resolveStart = resolve;
    }));
    const started = vi.fn();
    const ended = vi.fn();
    const triggerCount = [...tone.samplers]
      .reduce((count, sampler) => count + sampler.triggerAttackRelease.mock.calls.length, 0);

    const pending = previewChord(chord, "piano", { onStarted: started, onEnded: ended });
    stopPreview();
    resolveStart?.();
    await pending;

    const nextTriggerCount = [...tone.samplers]
      .reduce((count, sampler) => count + sampler.triggerAttackRelease.mock.calls.length, 0);
    expect(started).not.toHaveBeenCalled();
    expect(ended).toHaveBeenCalledWith("stopped");
    expect(nextTriggerCount).toBe(triggerCount);
  });

  it("knows when a sound is still going out", async () => {
    expect(previewIsSounding()).toBe(false);
    await previewMidiNotes([{ pitch: 60, startBeat: 0, durationBeats: 4, velocity: 100 }], 60, "electric-piano");
    expect(previewIsSounding()).toBe(true);
    stopPreview();
    await vi.advanceTimersByTimeAsync(100);
    expect(previewIsSounding()).toBe(false);
  });
  it("decodes once across concurrent factories and gives each caller an independent disposable Sampler", async () => {
    const before = tone.samplers.length;
    const instruments = await Promise.all(Array.from({ length: 12 }, () => createPreviewInstrument("piano")));
    expect(fetch).toHaveBeenCalledTimes(8);
    expect(tone.getContext().decodeAudioData).toHaveBeenCalledTimes(8);
    const options = tone.samplerOptions.slice(-12) as { urls: Record<string, AudioBuffer>; release: number }[];
    expect(options.every(o => o.urls === options[0]!.urls && o.release === 1)).toBe(true);
    instruments[0]!.dispose();
    instruments[1]!.triggerAttackRelease("C4", 0.7, 2, 0.3);
    expect(tone.samplers[before + 1]!.triggerAttackRelease).toHaveBeenCalledWith("C4", 0.7, 2, 0.3);
    expect(tone.samplers[before + 1]!.dispose).not.toHaveBeenCalled();
    const warm = await createPreviewInstrument("piano");
    expect(fetch).toHaveBeenCalledTimes(8);
    instruments.slice(1).forEach(i => i.dispose());
    warm.dispose();
  });

  it("decodes the 100 electric piano samples once across concurrent electric piano factories and shares each layer's buffers", async () => {
    const instruments = await Promise.all(
      Array.from({ length: 6 }, () => createPreviewInstrument("electric-piano")),
    );
    expect(fetch).toHaveBeenCalledTimes(100);
    expect(tone.getContext().decodeAudioData).toHaveBeenCalledTimes(100);
    const options = tone.samplerOptions.slice(-24) as {
      urls: Record<string, AudioBuffer>;
      release: number;
    }[];
    expect(options.every((option) => option.release === 0.25)).toBe(true);
    for (let layer = 0; layer < 4; layer += 1) {
      const sameLayer = options.filter((_, index) => index % 4 === layer);
      expect(sameLayer).toHaveLength(6);
      expect(sameLayer.every((option) =>
        Object.entries(option.urls).every(([note, buffer]) => sameLayer[0]!.urls[note] === buffer)))
        .toBe(true);
      expect(Object.keys(sameLayer[0]!.urls)).toHaveLength(25);
    }
    instruments.forEach((instrument) => instrument.dispose());
    (await createPreviewInstrument("electric-piano")).dispose();
    expect(fetch).toHaveBeenCalledTimes(100);
  });

  it("loads the complete electric piano through a bounded fetch and decode queue", async () => {
    const inFlightLimit = 6;
    let pending = 0, peak = 0, completed = 0;
    vi.mocked(fetch).mockImplementation(async () => {
      pending += 1;
      peak = Math.max(peak, pending);
      if (pending > inFlightLimit) {
        pending -= 1;
        throw new TypeError("Synthetic browser transport exhausted its in-flight requests");
      }
      return { ok: true, arrayBuffer: async () => new ArrayBuffer(4) } as Response;
    });
    tone.getContext().decodeAudioData.mockImplementation(async () => {
      await Promise.resolve();
      pending -= 1;
      completed += 1;
      return { length: 100, numberOfChannels: 2 };
    });
    const instrument = await createPreviewInstrument("electric-piano");
    expect(peak).toBe(inFlightLimit);
    expect(completed).toBe(100);
    expect(pending).toBe(0);
    expect(fetch).toHaveBeenCalledTimes(100);
    instrument.dispose();
  });

  it("retries the electric piano after one failed asset without caching a partial bank", async () => {
    vi.mocked(fetch).mockRejectedValueOnce(new TypeError("Sample temporarily unavailable"));
    await expect(createPreviewInstrument("electric-piano")).rejects.toThrow("Sample temporarily unavailable");
    expect(fetch).toHaveBeenCalledTimes(100);
    expect(tone.getContext().decodeAudioData).toHaveBeenCalledTimes(99);
    const instrument = await createPreviewInstrument("electric-piano");
    expect(fetch).toHaveBeenCalledTimes(200);
    expect(tone.getContext().decodeAudioData).toHaveBeenCalledTimes(199);
    instrument.dispose();
  });

  it("does not queue new electric-piano requests after a load times out", async () => {
    const inflight: AbortSignal[] = [];
    vi.mocked(fetch).mockImplementation((_url, init) => {
      const signal = init?.signal;
      if (signal == null) throw new Error("Expected a cancellable sample request");
      inflight.push(signal);
      return new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true }));
    });
    const load = createPreviewInstrument("electric-piano");
    const timedOut = expect(load).rejects.toThrow("before timeout");
    await vi.advanceTimersByTimeAsync(15_000);
    await timedOut;
    expect(inflight).toHaveLength(6);
    expect(inflight.every(signal => signal.aborted)).toBe(true);
    vi.mocked(fetch).mockResolvedValue({ ok: true, arrayBuffer: async () => new ArrayBuffer(4) } as Response);
    (await createPreviewInstrument("electric-piano")).dispose();
    expect(fetch).toHaveBeenCalledTimes(106);
  });

  it("does not retain an electric piano sample set over the cache budget", async () => {
    const context = tone.getContext();
    context.sampleRate = 96_000;
    context.decodeAudioData.mockImplementation(async () => ({ length: 4_000_000, numberOfChannels: 2 }));
    (await createPreviewInstrument("electric-piano")).dispose();
    (await createPreviewInstrument("electric-piano")).dispose();
    expect(fetch).toHaveBeenCalledTimes(200);
  });

  it("retries a failed sample set without publishing a partial cache", async () => {
    vi.mocked(fetch).mockRejectedValueOnce(new Error("offline"));
    await expect(createPreviewInstrument("piano")).rejects.toThrow("offline");
    const next = await createPreviewInstrument("piano");
    expect(fetch).toHaveBeenCalledTimes(16);
    next.dispose();
  });

  it("does not resurrect a stopped or superseded preview when a shared decode finishes", async () => {
    const pending: Array<(buffer: unknown) => void> = [];
    tone.getContext().decodeAudioData.mockImplementation(() => new Promise(resolve => pending.push(resolve)));
    const oldStarted = vi.fn(), oldEnded = vi.fn(), nextStarted = vi.fn();
    const note = [{ pitch: 60, startBeat: 0, durationBeats: 1, velocity: 70 }];
    const old = previewMidiNotes(note, 120, "piano", { onStarted: oldStarted, onEnded: oldEnded });
    await vi.advanceTimersByTimeAsync(0);
    stopPreview();
    const next = previewMidiNotes(note, 120, "piano", { onStarted: nextStarted });
    await vi.advanceTimersByTimeAsync(0);
    pending.forEach(resolve => resolve({ length: 100, numberOfChannels: 2 }));
    await Promise.all([old, next]);
    expect(oldStarted).not.toHaveBeenCalled();
    expect(oldEnded).toHaveBeenCalledExactlyOnceWith("stopped");
    expect(nextStarted).toHaveBeenCalledOnce();
    expect(fetch).toHaveBeenCalledTimes(8);
  });

  it("serializes context replacement against pending decode and rejects the stale result", async () => {
    const pending: Array<(buffer: unknown) => void> = [];
    const oldContext = tone.getContext();
    oldContext.decodeAudioData.mockImplementation(() => new Promise(resolve => pending.push(resolve)));
    const old = createPreviewInstrument("piano");
    const rejection = expect(old).rejects.toThrow("context changed");
    await vi.advanceTimersByTimeAsync(0);
    tone.setContext(tone.newContext());
    const next = createPreviewInstrument("piano");
    expect(fetch).toHaveBeenCalledTimes(8);
    pending.forEach(resolve => resolve({ length: 100, numberOfChannels: 2 }));
    await rejection;
    (await next).dispose();
    expect(fetch).toHaveBeenCalledTimes(16);
    expect(tone.getContext().decodeAudioData).toHaveBeenCalledTimes(8);
  });

  it("times out without overlapping an unabortable decode, then allows a clean retry", async () => {
    const pending: Array<(buffer: unknown) => void> = [];
    const context = tone.getContext();
    context.decodeAudioData.mockImplementation(() => new Promise(resolve => pending.push(resolve)));
    const first = createPreviewInstrument("piano");
    const rejected = expect(first).rejects.toThrow("timeout");
    await vi.advanceTimersByTimeAsync(6000);
    await rejected;
    // V434-R1 M-08: the timed-out load releases the slot, so the retry tries again instead of waiting forever.
    const retry = createPreviewInstrument("piano");
    const retryRejected = expect(retry).rejects.toThrow("timeout");
    await vi.advanceTimersByTimeAsync(6000);
    await retryRejected;
    expect(fetch).toHaveBeenCalledTimes(16);
    pending.forEach(resolve => resolve({ length: 100, numberOfChannels: 2 }));
    await vi.advanceTimersByTimeAsync(0);
    context.decodeAudioData.mockImplementation(async () => ({ length: 100, numberOfChannels: 2 }));
    (await createPreviewInstrument("piano")).dispose();
    expect(fetch).toHaveBeenCalledTimes(24);
  });

  it("keeps the cache across suspend/resume, releases it on close, and never retains an oversized set", async () => {
    const context = tone.getContext();
    (await createPreviewInstrument("piano")).dispose();
    context.state = "suspended";
    (await createPreviewInstrument("piano")).dispose();
    context.state = "running";
    (await createPreviewInstrument("piano")).dispose();
    expect(fetch).toHaveBeenCalledTimes(8);
    context.state = "closed";
    context.on.mock.calls[0]![1]();
    await expect(createPreviewInstrument("piano")).rejects.toThrow("context changed");
    const replacement = tone.newContext();
    replacement.sampleRate = 96000;
    replacement.decodeAudioData.mockImplementation(async () => ({ length: 4_000_000, numberOfChannels: 2 }));
    tone.setContext(replacement);
    (await createPreviewInstrument("piano")).dispose();
    (await createPreviewInstrument("piano")).dispose();
    expect(fetch).toHaveBeenCalledTimes(24);
  });

  it("bounds a replacement caller's wait even if the previous decode never settles", async () => {
    const pending: Array<(buffer: unknown) => void> = [];
    tone.getContext().decodeAudioData.mockImplementation(() => new Promise(resolve => pending.push(resolve)));
    const old = createPreviewInstrument("piano");
    const oldRejected = expect(old).rejects.toThrow("timeout");
    await vi.advanceTimersByTimeAsync(0);
    tone.setContext(tone.newContext());
    const next = createPreviewInstrument("piano");
    const nextRejected = expect(next).rejects.toThrow("Previous piano decode");
    await vi.advanceTimersByTimeAsync(6000);
    await Promise.all([oldRejected, nextRejected]);
    expect(fetch).toHaveBeenCalledTimes(8);
    pending.forEach(resolve => resolve({ length: 100, numberOfChannels: 2 }));
    await vi.advanceTimersByTimeAsync(0);
  });

  it("notifies natural completion exactly once", async () => {
    const ended = vi.fn();
    const samplerCount = tone.samplers.length;
    const pannerCount = tone.panners.length;
    await previewChord(chord, "electric-piano", { onEnded: ended });
    const samplers = tone.samplers.slice(samplerCount);
    const panner = tone.panners[pannerCount]!;
    expect(samplers).toHaveLength(4);
    await vi.advanceTimersByTimeAsync(1_350);
    expect(ended).not.toHaveBeenCalled();
    for (const sampler of samplers) {
      expect(sampler.releaseAll).not.toHaveBeenCalled();
      expect(sampler.dispose).not.toHaveBeenCalled();
    }
    expect(panner.dispose).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_100);
    expect(ended).toHaveBeenCalledTimes(1);
    expect(ended).toHaveBeenCalledWith("completed");
    for (const sampler of samplers) {
      expect(sampler.releaseAll).toHaveBeenCalledOnce();
      expect(sampler.dispose).toHaveBeenCalledOnce();
    }
    expect(panner.dispose).toHaveBeenCalledOnce();
    stopPreview();
    expect(ended).toHaveBeenCalledTimes(1);
  });

  it("announces the booked first note of a single chord", async () => {
    tone.setAudioNow(0);
    const started = vi.fn();
    await previewChord(chord, "piano", { onStarted: started });
    await vi.advanceTimersByTimeAsync(0);
    const info = started.mock.calls[0]![0] as { audioStartTime?: number; audibleDelaySeconds?: number };
    expect(info.audioStartTime).toBe(0.015);
    expect(info.audibleDelaySeconds).toBeGreaterThanOrEqual(0);
    const sampler = tone.samplers[tone.samplers.length - 1]!;
    expect(sampler.triggerAttackRelease).toHaveBeenCalledWith(
      voiceChordForPreview(chord).notes.map(midiNoteName),
      1.35,
      info.audioStartTime,
      0.72,
    );
  });

  it("announces the booked first note of a timeline and counts the later chords from it", async () => {
    tone.setAudioNow(0);
    const started = vi.fn();
    await previewChordTimeline([
      { eventId: "a", bar: 1, beat: 1, durationBeats: 2, chord, confidence: 1, alternatives: [], warnings: [] },
      { eventId: "b", bar: 1, beat: 3, durationBeats: 2, chord: { ...chord, root: 2, label: "Dm7" }, confidence: 1, alternatives: [], warnings: [] },
    ], 120, "piano", { onStarted: started });
    // V431-B: no timer runs here — the first chord is booked at once, and before the screens are told.
    const info = started.mock.calls[0]![0] as { audioStartTime?: number };
    const sampler = tone.samplers[tone.samplers.length - 1]!;
    expect(info.audioStartTime).toBe(0.015);
    expect(sampler.triggerAttackRelease).toHaveBeenNthCalledWith(
      1, voiceChordForPreview(chord).notes.map(midiNoteName), 1, info.audioStartTime, 0.7,
    );
    expect(sampler.triggerAttackRelease.mock.invocationCallOrder[0]).toBeLessThan(started.mock.invocationCallOrder[0]!);
    // V431-C: the second chord (1 s in) is handed over 150 ms before its booked time, at its own booked time.
    await vi.advanceTimersByTimeAsync(849);
    expect(sampler.triggerAttackRelease).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(sampler.triggerAttackRelease).toHaveBeenNthCalledWith(
      2, voiceChordForPreview({ ...chord, root: 2, label: "Dm7" }).notes.map(midiNoteName), 1,
      info.audioStartTime! + 1, 0.7,
    );
  });

  it.each(["piano", "electric-piano"] as const)(
    "preserves retirement and %s playback when chord cards are clicked rapidly",
    async (sound) => {
      const ended = vi.fn();
      const samplerCount = tone.samplers.length;
      const pannerCount = tone.panners.length;
      const isPiano = sound === "piano";

      await previewChord(chord, sound, { onEnded: ended });
      const activeSamplers = isPiano
        ? [tone.samplers[samplerCount]!]
        : tone.samplers.slice(samplerCount);
      const activePanner = isPiano ? undefined : tone.panners[pannerCount]!;
      await previewChord(
        { ...chord, root: 2, label: "Dm7" },
        sound,
      );

      expect(tone.samplers).toHaveLength(samplerCount + (isPiano ? 2 : 8));
      // a chord has one velocity, so only its layer plays; the other layers only release.
      const played = isPiano ? activeSamplers[0]! : activeSamplers[layerIndexFor(0.72)]!;
      expect(played.triggerAttackRelease).toHaveBeenCalledTimes(1);
      for (const sampler of activeSamplers) {
        if (sampler !== played) expect(sampler.triggerAttackRelease).not.toHaveBeenCalled();
        expect(sampler.releaseAll).toHaveBeenCalledOnce();
        expect(sampler.dispose).not.toHaveBeenCalled();
      }
      expect(ended).toHaveBeenCalledOnce();
      expect(ended).toHaveBeenCalledWith("stopped");

      await vi.advanceTimersByTimeAsync(PREVIEW_RELEASE_TAIL_MS_FOR_TEST);
      for (const sampler of activeSamplers) expect(sampler.dispose).toHaveBeenCalledOnce();
      if (activePanner) expect(activePanner.dispose).toHaveBeenCalledOnce();
    },
  );

  it("uses explicit notes per timeline event and preserves generated fallback", async () => {
    const fallbackChord = {
      root: 2,
      quality: "min7" as const,
      tensions: [],
      label: "Dm7",
    };
    const timeline = [
      {
        eventId: "source",
        bar: 1,
        beat: 1,
        durationBeats: 2,
        chord,
        confidence: 1,
        alternatives: [],
        warnings: [],
      },
      {
        eventId: "fallback",
        bar: 1,
        beat: 3,
        durationBeats: 2,
        chord: fallbackChord,
        confidence: 1,
        alternatives: [],
        warnings: [],
      },
    ];
    const sourceNotes = [40, 52, 56, 59, 63];
    const samplerCount = tone.samplers.length;

    await previewChordTimeline(
      timeline,
      120,
      "electric-piano",
      {},
      4,
      { source: sourceNotes },
    );
    const layerSampler = tone.samplers[samplerCount + layerIndexFor(0.7)]!;
    expect(tone.samplers).toHaveLength(samplerCount + 4);
    const playedGain = toneGainFor(0.7, toneLayerFor(0.7));
    await vi.advanceTimersByTimeAsync(0);
    expect(layerSampler.triggerAttackRelease).toHaveBeenNthCalledWith(
      1,
      sourceNotes.map(midiNoteName),
      1,
      0.015,
      playedGain,
    );
    await vi.advanceTimersByTimeAsync(1_000);
    expect(layerSampler.triggerAttackRelease).toHaveBeenNthCalledWith(
      2,
      voiceChordForPreview(fallbackChord).notes.map(midiNoteName),
      1,
      1.015,
      playedGain,
    );
    // one velocity means one layer: the other three layers stay silent
    tone.samplers.slice(samplerCount)
      .filter((_, index) => index !== layerIndexFor(0.7))
      .forEach((sampler) => expect(sampler.triggerAttackRelease).not.toHaveBeenCalled());
  });

  it("plays raw MIDI notes in bounded windows and releases them on stop", async () => {
    tone.setAudioNow(0);
    const started = vi.fn();
    const ended = vi.fn();
    const samplerCount = tone.samplers.length;
    const gainsBefore = tone.gains.length;
    await previewMidiNotes([
      { pitch: 60, startBeat: 0, durationBeats: 1, velocity: 100 },
      { pitch: 64, startBeat: 8, durationBeats: 1, velocity: 100 },
    ], 120, "electric-piano", { onStarted: started, onEnded: ended });

    await vi.advanceTimersByTimeAsync(10);
    const active = tone.samplers.slice(samplerCount);
    const electric = active[layerIndexFor(100)]!;
    expect(started).toHaveBeenCalledOnce();
    expect(electric.triggerAttackRelease).toHaveBeenCalledWith(
      "C4",
      0.5,
      0.015,
      toneGainFor(100, toneLayerFor(100)),
    );
    expect(ended).not.toHaveBeenCalled();
    // the caller-owned gain is the first one made for this preview; the pan depth and attack fade follow it
    const output = tone.gains[gainsBefore]!;
    stopPreview();
    expect(ended).toHaveBeenCalledWith("stopped");
    for (const sampler of active) expect(sampler.releaseAll).toHaveBeenCalled();
    // not thrown away on the spot: the gain at the end of the chain is brought to zero over 30 ms, and a timer throws it away 80 ms later
    expect(output.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 0.03);
    // V450-REL: book both actions ahead of the render thread, still silent by 30 ms.
    const start = 2 * 128 / 48_000;
    expect(output.gain.cancelAndHoldAtTime).toHaveBeenCalledWith(start);
    for (const sampler of active) expect(sampler.releaseAll).toHaveBeenCalledWith(start);
    for (const sampler of active) expect(sampler.dispose).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(79);
    for (const sampler of active) expect(sampler.dispose).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    for (const sampler of active) expect(sampler.dispose).toHaveBeenCalledOnce();
    expect(output.dispose).toHaveBeenCalledOnce();
    const triggerCount = electric.triggerAttackRelease.mock.calls.length;
    await vi.advanceTimersByTimeAsync(5_000);
    expect(electric.triggerAttackRelease).toHaveBeenCalledTimes(triggerCount);
  });

  it("retimes future Text attacks and releases without disposing a sounding instrument", async () => {
    tone.setAudioNow(0);
    const samplerCount = tone.samplers.length;
    await previewMidiNotes([
      { pitch: 60, startBeat: 0, durationBeats: 4, velocity: 100 },
      { pitch: 64, startBeat: 4, durationBeats: 1, velocity: 100 },
    ], 120, "electric-piano", {}, undefined, { dynamicTempo: true });
    const electric = tone.samplers[samplerCount + layerIndexFor(100)]!;
    const playedGain = toneGainFor(100, toneLayerFor(100));
    expect(electric.triggerAttack).toHaveBeenCalledWith("C4", 0, playedGain);
    expect(electric.triggerRelease).not.toHaveBeenCalled();
    tone.setAudioNow(1);
    expect(setPreviewMidiNotesBpm(60)).toBe(true);
    expect(electric.releaseAll).not.toHaveBeenCalled();
    expect(electric.dispose).not.toHaveBeenCalled();
    tone.setAudioNow(3);
    await vi.advanceTimersByTimeAsync(30);
    expect(electric.triggerRelease).toHaveBeenCalledWith("C4", 3);
    expect(electric.triggerAttack).toHaveBeenCalledWith("E4", 3, playedGain);
    expect(electric.triggerAttack).toHaveBeenCalledTimes(2);
    stopPreview();
    expect(setPreviewMidiNotesBpm(90)).toBe(false);
  });

  it("uses the old tempo for output that has not yet reached newer tempo anchors", async () => {
    tone.setAudioNow(0);
    const start = vi.fn();
    await previewMidiNotes([
      { pitch: 60, startBeat: 0, durationBeats: 8, velocity: 90 },
      { pitch: 64, startBeat: 4, durationBeats: 3, velocity: 90 },
    ], 120, "electric-piano", { onStarted: start }, undefined, { dynamicTempo: true });
    expect(getPreviewMidiNotesBeatAt(0.75)).toBeCloseTo(1.5);
    tone.setAudioNow(1);
    expect(setPreviewMidiNotesBpm(60)).toBe(true);
    expect(getPreviewMidiNotesBeatAt(0.75)).toBeCloseTo(1.5);
    expect(getPreviewMidiNotesBeatAt(1.5)).toBeCloseTo(2.5);
    tone.setAudioNow(2);
    expect(setPreviewMidiNotesBpm(180)).toBe(true);
    expect(getPreviewMidiNotesBeatAt(1.5)).toBeCloseTo(2.5);
    expect(getPreviewMidiNotesBeatAt(2)).toBeCloseTo(3);
    expect(getPreviewMidiNotesBeatAt(2.5)).toBeCloseTo(4.5);
    expect(getPreviewMidiNotesBeatAt(Infinity)).toBeUndefined();
    expect(start).toHaveBeenCalledOnce();
    stopPreview();
    expect(getPreviewMidiNotesBeatAt(2.5)).toBeUndefined();
  });

  it("V432 review #19: a BPM that is not a finite number plays nothing and ends (its window timer never stopped)", async () => {
    for (const bpm of [Number.NaN, Number.POSITIVE_INFINITY]) {
      for (const dynamicTempo of [false, true]) {
        tone.setAudioNow(0);
        const started = vi.fn();
        const ended = vi.fn();
        const polySynthCount = tone.polySynths.length;
        await previewMidiNotes(
          [{ pitch: 60, startBeat: 0, durationBeats: 1, velocity: 100 }],
          bpm, "clean-bass", { onStarted: started, onEnded: ended }, undefined, { dynamicTempo },
        );
        tone.setAudioNow(60);
        await vi.advanceTimersByTimeAsync(60_000);
        expect(ended).toHaveBeenCalledWith("completed");
        expect(started).not.toHaveBeenCalled();
        for (const synth of tone.polySynths.slice(polySynthCount)) {
          expect(synth.triggerAttackRelease).not.toHaveBeenCalled();
          expect(synth.triggerAttack).not.toHaveBeenCalled();
        }
      }
    }
  });

  it("keeps note offsets on the audio clock when the rolling timer stalls", async () => {
    tone.setAudioNow(10);
    await previewMidiNotes([
      { pitch: 60, startBeat: 0, durationBeats: 1, velocity: 100 },
      { pitch: 64, startBeat: 4, durationBeats: 1, velocity: 100 },
    ], 120, "clean-bass");
    const bass = tone.polySynths[tone.polySynths.length - 1]!;

    expect(bass.triggerAttackRelease).toHaveBeenNthCalledWith(
      1,
      "C4",
      0.5,
      10.015,
      100 / 127,
    );
    tone.setAudioNow(11.2);
    await vi.advanceTimersByTimeAsync(200);
    expect(bass.triggerAttackRelease).toHaveBeenNthCalledWith(
      2,
      "E4",
      0.5,
      12.015,
      100 / 127,
    );
    stopPreview();
    expect(bass.dispose).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(80);
    expect(bass.dispose).toHaveBeenCalledOnce();
  });

  it("gives every instrument its own gain at the end of its chain, and throws it away with the instrument at the end of a preview", async () => {
    tone.setAudioNow(0);
    const gainsBefore = tone.gains.length;
    const samplerCount = tone.samplers.length;
    const pannerCount = tone.panners.length;
    await previewMidiNotes([{ pitch: 60, startBeat: 0, durationBeats: 1, velocity: 100 }], 120, "electric-piano");
    // V433 FIX1 §4: the caller-owned output, the shared app bus it joins (one per audio context), then the
    // instrument's pan depth.
    expect(tone.gains).toHaveLength(gainsBefore + 3);
    const output = tone.gains[gainsBefore]!;
    const appBus = tone.gains[gainsBefore + 1]!;
    const panDepth = tone.gains[gainsBefore + 2]!;
    const active = tone.samplers.slice(samplerCount);
    const panner = tone.panners[pannerCount]!;
    // the last node of the chain is that gain: every layer Sampler joins the Panner, the Panner the caller's
    // output, and the depth only modulates the Panner's pan.
    for (const sampler of active) expect(sampler.connect).toHaveBeenCalledWith(panner);
    expect(panner.connect).toHaveBeenCalledWith(output);
    expect(panner.connect).toHaveBeenCalledOnce();
    expect(output.connect).toHaveBeenCalledWith(appBus);
    expect(panDepth.connect).toHaveBeenCalledWith(panner.pan);
    expect(panDepth.connect).not.toHaveBeenCalledWith(output);
    // the depth starts at zero and ramps towards full; the exact easing time is the product's to tune
    expect(panDepth.initialValue).toBe(0);
    expect(panDepth.gain.linearRampToValueAtTime).toHaveBeenCalledOnce();
    const depthRamp = panDepth.gain.linearRampToValueAtTime.mock.calls[0] as unknown as [number, number];
    expect(depthRamp[0]).toBe(1);
    expect(depthRamp[1]).toBeGreaterThan(tone.immediate());
    // a natural end is unchanged: after the tail it is released and thrown away on the spot, with its gain
    // the first note is booked 15ms later than the press, so its end is 15ms later too
    await vi.advanceTimersByTimeAsync(500 + 1_100 + 15);
    for (const sampler of active) {
      expect(sampler.releaseAll).toHaveBeenCalledOnce();
      expect(sampler.dispose).toHaveBeenCalledOnce();
    }
    expect(panner.dispose).toHaveBeenCalledOnce();
    expect(panDepth.dispose).toHaveBeenCalledOnce();
    expect(output.dispose).toHaveBeenCalledOnce();
    // The bus is the app's, not the preview's: it outlives every preview.
    expect(appBus.dispose).not.toHaveBeenCalled();
    expect(output.gain.linearRampToValueAtTime).not.toHaveBeenCalled();
  });

  it("a card stop fades the output instead of releasing the shared synth", async () => {
    const gainsBefore = tone.gains.length;
    const samplerCount = tone.samplers.length;
    await previewChord(chord, "electric-piano");
    const active = tone.samplers.slice(samplerCount);
    const output = tone.gains[gainsBefore]!;
    stopPreview();
    for (const sampler of active) expect(sampler.releaseAll).toHaveBeenCalledOnce();
    expect(output.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 0.03);
    for (const sampler of active) expect(sampler.dispose).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(79);
    for (const sampler of active) expect(sampler.dispose).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    for (const sampler of active) expect(sampler.dispose).toHaveBeenCalledOnce();
    expect(output.dispose).toHaveBeenCalledOnce();
  });

  it("a burst of stops keeps at most four instruments fading: the oldest is thrown away at once, the others by the timer", async () => {
    const note = [{ pitch: 60, startBeat: 0, durationBeats: 1, velocity: 100 }];
    const made: Array<InstanceType<typeof tone.Panner>> = [];
    const lfoCount = tone.lfos.length;
    for (let index = 0; index < 6; index += 1) {
      await previewMidiNotes(note, 120, "electric-piano");
      made.push(tone.panners[tone.panners.length - 1]!);
      stopPreview();
    }
    // six instruments, still one LFO for the context
    expect(tone.lfos).toHaveLength(lfoCount + 1);
    expect(made[0]!.dispose).toHaveBeenCalledOnce();
    expect(made[1]!.dispose).toHaveBeenCalledOnce();
    expect(made[2]!.dispose).not.toHaveBeenCalled();
    expect(made[5]!.dispose).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(80);
    for (const instrument of made) expect(instrument.dispose).toHaveBeenCalledOnce();
  });

  it("the next preview starts at once with a new instrument while the old one fades (the audio clock does not have to run)", async () => {
    const note = [{ pitch: 60, startBeat: 0, durationBeats: 1, velocity: 100 }];
    const pannerCount = tone.panners.length;
    const samplerCount = tone.samplers.length;
    const lfoCount = tone.lfos.length;
    await previewMidiNotes(note, 120, "electric-piano");
    const first = tone.panners[pannerCount]!;
    await previewMidiNotes(note, 120, "electric-piano");
    const second = tone.panners[pannerCount + 1]!;
    expect(second).not.toBe(first);
    // two instruments in the same context share one modulation source, each through its own depth
    expect(tone.lfos).toHaveLength(lfoCount + 1);
    const lfo = tone.lfos[lfoCount]!;
    expect(lfo.connect).toHaveBeenCalledTimes(2);
    const secondSamplers = tone.samplers.slice(samplerCount + 4);
    expect(secondSamplers).toHaveLength(4);
    expect(secondSamplers.some((sampler) => sampler.triggerAttackRelease.mock.calls.length > 0)).toBe(true);
    expect(first.dispose).not.toHaveBeenCalled();
    // the audio time stays where it is: the timer throws the old one away all the same
    await vi.advanceTimersByTimeAsync(80);
    expect(first.dispose).toHaveBeenCalledOnce();
    expect(second.dispose).not.toHaveBeenCalled();
    expect(lfo.dispose).not.toHaveBeenCalled();
  });

  it("releases a key on the layer it was played on, and releaseAll reaches all four layers", async () => {
    const samplerCount = tone.samplers.length;
    const instrument = await createPreviewInstrument("electric-piano");
    const samplers = tone.samplers.slice(samplerCount);
    expect(samplers).toHaveLength(4);

    instrument.triggerAttack?.(["C4", "E4"], 1, 0.3);
    instrument.triggerAttack?.("G4", 1, 1);
    expect(samplers[layerIndexFor(0.3)]!.triggerAttack).toHaveBeenCalledWith(
      ["C4", "E4"], 1, toneGainFor(0.3, toneLayerFor(0.3)),
    );
    expect(samplers[layerIndexFor(1)]!.triggerAttack).toHaveBeenCalledWith(
      "G4", 1, toneGainFor(1, toneLayerFor(1)),
    );

    instrument.triggerRelease?.(["C4"], 2);
    expect(samplers[layerIndexFor(0.3)]!.triggerRelease).toHaveBeenCalledWith(["C4"], 2);
    expect(samplers[layerIndexFor(1)]!.triggerRelease).not.toHaveBeenCalled();
    instrument.triggerRelease?.("G4", 2);
    expect(samplers[layerIndexFor(1)]!.triggerRelease).toHaveBeenCalledWith("G4", 2);

    instrument.releaseAll(3);
    for (const sampler of samplers) expect(sampler.releaseAll).toHaveBeenCalledWith(3);
    instrument.dispose();
    for (const sampler of samplers) expect(sampler.dispose).toHaveBeenCalledOnce();
  });

  it("V431-C: a common tone struck again before the old chord's release keeps sounding (the release lets go of the old strike only)", async () => {
    const samplerCount = tone.samplers.length;
    const instrument = await createPreviewInstrument("electric-piano");
    const layer = layerIndexFor(0.72);
    // The old chord's C4 and the next chord's C4, both held; then the old chord's release.
    instrument.triggerAttack?.(["C4", "E4"], 1, 0.72);
    instrument.triggerAttack?.(["C4", "F4"], 2, 0.72);
    // A second Sampler is made for the layer only because C4 is held twice.
    const added = tone.samplers.slice(samplerCount + 4);
    expect(added).toHaveLength(1);
    const first = tone.samplers[samplerCount + layer]!;
    const second = added[0]!;
    expect(first.triggerAttack).toHaveBeenCalledWith(["C4", "E4"], 1, expect.any(Number));
    expect(first.triggerAttack).toHaveBeenCalledWith(["F4"], 2, expect.any(Number));
    expect(second.triggerAttack).toHaveBeenCalledWith(["C4"], 2, expect.any(Number));
    instrument.triggerRelease?.(["C4", "E4"], 2);
    expect(first.triggerRelease).toHaveBeenCalledWith(["C4", "E4"], 2);
    expect(second.triggerRelease).not.toHaveBeenCalled();
    // The next chord's own release reaches its C4 on the second Sampler.
    instrument.triggerRelease?.(["C4", "F4"], 3);
    expect(second.triggerRelease).toHaveBeenCalledWith(["C4"], 3);
    expect(first.triggerRelease).toHaveBeenCalledWith(["F4"], 3);
    instrument.releaseAll(4);
    for (const sampler of [...tone.samplers.slice(samplerCount)]) expect(sampler.releaseAll).toHaveBeenCalledWith(4);
    instrument.dispose();
    for (const sampler of [...tone.samplers.slice(samplerCount)]) expect(sampler.dispose).toHaveBeenCalledOnce();
  });

  it("review #19: a pitch struck again at another velocity layer leaves no layer held once every strike is released", async () => {
    const samplerCount = tone.samplers.length;
    const instrument = await createPreviewInstrument("electric-piano");
    const samplers = tone.samplers.slice(samplerCount);
    const soft = samplers[layerIndexFor(0.3)]!;
    const loud = samplers[layerIndexFor(1)]!;
    expect(soft).not.toBe(loud);
    // soft strike, loud strike of the same key, then a release for each strike
    instrument.triggerAttack?.("C4", 1, 0.3);
    instrument.triggerAttack?.("C4", 2, 1);
    instrument.triggerRelease?.("C4", 3);
    instrument.triggerRelease?.("C4", 4);
    expect(soft.triggerAttack).toHaveBeenCalledWith("C4", 1, expect.any(Number));
    expect(loud.triggerAttack).toHaveBeenCalledWith("C4", 2, expect.any(Number));
    expect(soft.triggerRelease).toHaveBeenCalledWith("C4", 3);
    expect(loud.triggerRelease).toHaveBeenCalledWith("C4", 4);
    // loud first, then soft, released in the same two steps
    instrument.triggerAttack?.("D4", 5, 1);
    instrument.triggerAttack?.("D4", 6, 0.3);
    instrument.triggerRelease?.("D4", 7);
    instrument.triggerRelease?.("D4", 8);
    expect(loud.triggerRelease).toHaveBeenCalledWith("D4", 7);
    expect(soft.triggerRelease).toHaveBeenCalledWith("D4", 8);
    instrument.dispose();
  });

  it("review #19: a Text preview striking one key again at another velocity releases the strikes on both layers", async () => {
    tone.setAudioNow(0);
    const samplerCount = tone.samplers.length;
    await previewMidiNotes([
      { pitch: 60, startBeat: 0, durationBeats: 2, velocity: 30 },
      { pitch: 60, startBeat: 1, durationBeats: 2, velocity: 120 },
    ], 120, "electric-piano", {}, undefined, { dynamicTempo: true });
    const soft = tone.samplers[samplerCount + layerIndexFor(30)]!;
    const loud = tone.samplers[samplerCount + layerIndexFor(120)]!;
    expect(soft).not.toBe(loud);
    for (const at of [0.5, 1, 1.5, 2]) {
      tone.setAudioNow(at);
      await vi.advanceTimersByTimeAsync(30);
    }
    expect(soft.triggerAttack).toHaveBeenCalledWith("C4", 0, expect.any(Number));
    expect(loud.triggerAttack).toHaveBeenCalledWith("C4", 0.5, expect.any(Number));
    expect(soft.triggerRelease).toHaveBeenCalledWith("C4", 1);
    expect(loud.triggerRelease).toHaveBeenCalledWith("C4", 1.5);
    stopPreview();
  });

  it("V431-C: a scheduled note never goes to the Sampler that holds the same pitch (its own release would cut the held one)", () => {
    const made: Array<Record<string, ReturnType<typeof vi.fn>>> = [];
    const set = createSamplerSet(() => {
      const voice = { triggerAttack: vi.fn(), triggerRelease: vi.fn(), triggerAttackRelease: vi.fn(), releaseAll: vi.fn(), dispose: vi.fn() };
      made.push(voice);
      return voice;
    });
    set.triggerAttack("G3", 0, 1);
    set.triggerAttackRelease("G3", 0.5, 1, 1);
    set.triggerAttackRelease("A3", 0.5, 1, 1);
    expect(made).toHaveLength(2);
    expect(made[0]!.triggerAttackRelease).toHaveBeenCalledWith("A3", 0.5, 1, 1);
    expect(made[1]!.triggerAttackRelease).toHaveBeenCalledWith("G3", 0.5, 1, 1);
    set.triggerRelease("G3", 2);
    expect(made[0]!.triggerRelease).toHaveBeenCalledWith("G3", 2);
    // A release of a pitch that is not held does nothing.
    set.triggerRelease("G3", 3);
    expect(made[0]!.triggerRelease).toHaveBeenCalledTimes(1);
    expect(made[1]!.triggerRelease).not.toHaveBeenCalled();
  });

  it("replaces the active practice timbre without leaving a second graph sounding", async () => {
    const bassEnded = vi.fn();
    const referenceEnded = vi.fn();
    const note = [{ pitch: 40, startBeat: 0, durationBeats: 1, velocity: 96 }];

    await previewMidiNotes(note, 120, "clean-bass", { onEnded: bassEnded });
    const bass = tone.polySynths[tone.polySynths.length - 1]!;
    await previewMidiNotes(note, 120, "singing-reference", { onEnded: referenceEnded });
    const reference = tone.polySynths[tone.polySynths.length - 1]!;

    expect(reference).not.toBe(bass);
    expect(bassEnded).toHaveBeenCalledOnce();
    expect(bassEnded).toHaveBeenCalledWith("stopped");
    expect(bass.releaseAll).toHaveBeenCalled();
    // the old graph is fading while the new one starts, and is thrown away by the timer
    expect(bass.dispose).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(80);
    expect(bass.dispose).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(460);
    expect(reference.triggerAttackRelease).toHaveBeenCalled();
    expect(referenceEnded).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_100);
    expect(referenceEnded).toHaveBeenCalledWith("completed");
  });

  // V434-R1 H-17: a bad tempo or meter must not schedule every chord at once.
  it("does not start a timeline with an invalid tempo or meter", async () => {
    const started = vi.fn();
    const timeline = [{ eventId: "a", bar: 1, beat: 1, durationBeats: 4, chord, confidence: 1, alternatives: [], warnings: [] }];
    await previewChordTimeline(timeline, 0, "piano", { onStarted: started });
    await previewChordTimeline(timeline, Number.NaN, "piano", { onStarted: started });
    await previewChordTimeline(timeline, 120, "piano", { onStarted: started }, 0);
    expect(started).not.toHaveBeenCalled();
  });
});

function layerIndexFor(velocity: number): number {
  const ordered = [...ELECTRIC_PIANO_LAYERS].sort((left, right) => left - right);
  return ordered.indexOf(toneLayerFor(velocity));
}

function midiNoteName(note: number): string {
  const pitchClasses = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  const pitchClass = pitchClasses[((note % 12) + 12) % 12]!;
  const octave = Math.floor(note / 12) - 1;
  return `${pitchClass}${octave}`;
}

const PREVIEW_RELEASE_TAIL_MS_FOR_TEST = 1_100;