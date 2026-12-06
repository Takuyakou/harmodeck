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

    chain = vi.fn((..._nodes: AudioNode[]) => this);

    start() {
      return this;
    }

    toDestination() {
      return this;
    }
  }

  const gains: Gain[] = [];
  const voices: unknown[] = [];
  const samplers: AudioNode[] = [];
  const samplerOptions: unknown[] = [];
  const polySynths: AudioNode[] = [];
  const autoPanners: AudioNode[] = [];
  const autoPannerOptions: unknown[] = [];
  let audioNow = 0;

  /** The gain at the end of an instrument's chain: what is brought down when a preview is stopped. */
  class Gain extends AudioNode {
    gain = {
      getValueAtTime: vi.fn(() => 1),
      cancelScheduledValues: vi.fn(),
      setValueAtTime: vi.fn(),
      linearRampToValueAtTime: vi.fn(),
    };

    constructor() {
      super();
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

  class AutoPanner extends AudioNode {
    constructor(options?: unknown) {
      super();
      autoPannerOptions.push(options);
      autoPanners.push(this);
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
    AutoPanner,
    FMSynth,
    Gain,
    gains,
    autoPannerOptions,
    autoPanners,
    PolySynth,
    Sampler,
    Synth,
    immediate: vi.fn(() => audioNow),
    loaded: vi.fn().mockResolvedValue(undefined),
    now: vi.fn(() => audioNow),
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
  AutoPanner: tone.AutoPanner,
  Chebyshev: tone.AudioNode,
  Chorus: tone.AudioNode,
  Compressor: tone.AudioNode,
  FMSynth: tone.FMSynth,
  Filter: tone.AudioNode,
  Freeverb: tone.AudioNode,
  Gain: tone.Gain,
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
  previewChord,
  previewChordTimeline,
  previewMidiNotes,
  setPreviewMidiNotesBpm,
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
    [100, 118, undefined],
    [64, 64, 1],
    [50, 64, undefined],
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
  it("routes sampled Piano and the four sampled Electric Piano layers through one auto-panner into the caller-owned output", async () => {
    const output = new tone.AudioNode();
    const piano = await createPreviewInstrument("piano", output as never);
    const sampler = tone.samplers[tone.samplers.length - 1]!;
    expect(sampler.connect).toHaveBeenCalledWith(output);
    piano.triggerAttack?.(["C4"], 1, 0.72);
    expect(sampler.triggerAttack).toHaveBeenCalledWith(["C4"], 1, 0.72);

    const samplerCount = tone.samplers.length;
    const pannerCount = tone.autoPanners.length;
    const ep = await createPreviewInstrument("electric-piano", output as never);
    const epSamplers = tone.samplers.slice(samplerCount);
    expect(epSamplers).toHaveLength(4);
    expect(tone.autoPanners).toHaveLength(pannerCount + 1);
    const panner = tone.autoPanners[pannerCount]!;
    expect(tone.autoPannerOptions[pannerCount]).toEqual({ frequency: 3.3, depth: 0.4 });
    for (const layerSampler of epSamplers) {
      expect(layerSampler.connect).toHaveBeenCalledWith(panner);
    }
    expect(panner.connect).toHaveBeenCalledWith(output);
    // Every layer Sampler holds its own 25 key samples and releases in 0.25 s.
    const layerOptions = tone.samplerOptions.slice(-4) as {
      urls: Record<string, AudioBuffer>;
      release: number;
    }[];
    expect(layerOptions.map((options) => options.release)).toEqual([0.25, 0.25, 0.25, 0.25]);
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
    ep.dispose();
    piano.dispose();
    expect(output.dispose).not.toHaveBeenCalled();
    tone.samplers.length = 0;
    tone.polySynths.length = 0;
    tone.voices.length = 0;
    tone.samplerOptions.length = 0;
    tone.autoPanners.length = 0;
    tone.autoPannerOptions.length = 0;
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
    await expect(createPreviewInstrument("piano")).rejects.toThrow("timeout");
    expect(fetch).toHaveBeenCalledTimes(8);
    pending.forEach(resolve => resolve({ length: 100, numberOfChannels: 2 }));
    await vi.advanceTimersByTimeAsync(0);
    context.decodeAudioData.mockImplementation(async () => ({ length: 100, numberOfChannels: 2 }));
    (await createPreviewInstrument("piano")).dispose();
    expect(fetch).toHaveBeenCalledTimes(16);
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
    const pannerCount = tone.autoPanners.length;
    await previewChord(chord, "electric-piano", { onEnded: ended });
    const samplers = tone.samplers.slice(samplerCount);
    const panner = tone.autoPanners[pannerCount]!;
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

  it.each(["piano", "electric-piano"] as const)(
    "preserves retirement and %s playback when chord cards are clicked rapidly",
    async (sound) => {
      const ended = vi.fn();
      const samplerCount = tone.samplers.length;
      const pannerCount = tone.autoPanners.length;
      const isPiano = sound === "piano";

      await previewChord(chord, sound, { onEnded: ended });
      const activeSamplers = isPiano
        ? [tone.samplers[samplerCount]!]
        : tone.samplers.slice(samplerCount);
      const activePanner = isPiano ? undefined : tone.autoPanners[pannerCount]!;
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
      undefined,
      playedGain,
    );
    await vi.advanceTimersByTimeAsync(1_000);
    expect(layerSampler.triggerAttackRelease).toHaveBeenNthCalledWith(
      2,
      voiceChordForPreview(fallbackChord).notes.map(midiNoteName),
      1,
      undefined,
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
      0,
      toneGainFor(100, toneLayerFor(100)),
    );
    expect(ended).not.toHaveBeenCalled();
    const output = tone.gains[tone.gains.length - 1]!;
    stopPreview();
    expect(ended).toHaveBeenCalledWith("stopped");
    for (const sampler of active) expect(sampler.releaseAll).toHaveBeenCalled();
    // not thrown away on the spot: the gain at the end of the chain is brought to zero over 30 ms, and a timer throws it away 80 ms later
    expect(output.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 0.03);
    expect(output.gain.cancelScheduledValues).toHaveBeenCalled();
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
      10,
      100 / 127,
    );
    tone.setAudioNow(11.2);
    await vi.advanceTimersByTimeAsync(200);
    expect(bass.triggerAttackRelease).toHaveBeenNthCalledWith(
      2,
      "E4",
      0.5,
      12,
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
    const pannerCount = tone.autoPanners.length;
    await previewMidiNotes([{ pitch: 60, startBeat: 0, durationBeats: 1, velocity: 100 }], 120, "electric-piano");
    expect(tone.gains).toHaveLength(gainsBefore + 1);
    const output = tone.gains[gainsBefore]!;
    const active = tone.samplers.slice(samplerCount);
    const panner = tone.autoPanners[pannerCount]!;
    // the last node of the chain is that gain: every layer Sampler joins the auto-panner, the auto-panner the gain
    for (const sampler of active) expect(sampler.connect).toHaveBeenCalledWith(panner);
    expect(panner.connect).toHaveBeenCalledWith(output);
    // a natural end is unchanged: after the tail it is released and thrown away on the spot, with its gain
    await vi.advanceTimersByTimeAsync(500 + 1_100);
    for (const sampler of active) {
      expect(sampler.releaseAll).toHaveBeenCalledOnce();
      expect(sampler.dispose).toHaveBeenCalledOnce();
    }
    expect(panner.dispose).toHaveBeenCalledOnce();
    expect(output.dispose).toHaveBeenCalledOnce();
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
    const made: Array<InstanceType<typeof tone.AutoPanner>> = [];
    for (let index = 0; index < 6; index += 1) {
      await previewMidiNotes(note, 120, "electric-piano");
      made.push(tone.autoPanners[tone.autoPanners.length - 1]!);
      stopPreview();
    }
    expect(made[0]!.dispose).toHaveBeenCalledOnce();
    expect(made[1]!.dispose).toHaveBeenCalledOnce();
    expect(made[2]!.dispose).not.toHaveBeenCalled();
    expect(made[5]!.dispose).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(80);
    for (const instrument of made) expect(instrument.dispose).toHaveBeenCalledOnce();
  });

  it("the next preview starts at once with a new instrument while the old one fades (the audio clock does not have to run)", async () => {
    const note = [{ pitch: 60, startBeat: 0, durationBeats: 1, velocity: 100 }];
    const pannerCount = tone.autoPanners.length;
    const samplerCount = tone.samplers.length;
    await previewMidiNotes(note, 120, "electric-piano");
    const first = tone.autoPanners[pannerCount]!;
    await previewMidiNotes(note, 120, "electric-piano");
    const second = tone.autoPanners[pannerCount + 1]!;
    expect(second).not.toBe(first);
    const secondSamplers = tone.samplers.slice(samplerCount + 4);
    expect(secondSamplers).toHaveLength(4);
    expect(secondSamplers.some((sampler) => sampler.triggerAttackRelease.mock.calls.length > 0)).toBe(true);
    expect(first.dispose).not.toHaveBeenCalled();
    // the audio time stays where it is: the timer throws the old one away all the same
    await vi.advanceTimersByTimeAsync(80);
    expect(first.dispose).toHaveBeenCalledOnce();
    expect(second.dispose).not.toHaveBeenCalled();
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