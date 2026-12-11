import { beforeEach, describe, expect, it, vi } from "vitest";

interface SamplerCall {
  readonly notes: unknown;
  readonly velocity: unknown;
}

interface SamplerEntry {
  readonly urls: Record<string, string>;
  readonly release: number;
  readonly volume: { value: number };
  readonly calls: SamplerCall[];
}

const audio = vi.hoisted(() => ({
  loaded: () => Promise.resolve(),
  disposed: 0,
  released: 0,
  destination: {} as object,
  samplers: [] as SamplerEntry[],
}));

vi.mock("tone", () => {
  class Node {
    connect() { return this; }
    chain(..._nodes: unknown[]) { return this; }
    dispose() { audio.disposed += 1; }
  }
  class Sampler extends Node {
    readonly volume = { value: 0 };
    readonly entry: SamplerEntry;
    constructor(options: { urls: Record<string, string>; release?: number }) {
      super();
      this.entry = { urls: options.urls, release: options.release ?? 0.1, volume: this.volume, calls: [] };
      audio.samplers.push(this.entry);
    }
    triggerAttackRelease(notes: unknown, _duration: unknown, _time: unknown, velocity: unknown) {
      this.entry.calls.push({ notes, velocity });
    }
    releaseAll() { audio.released += 1; }
  }
  class Filter extends Node {}
  class Compressor extends Node {}
  /** V433 FIX1 §4: the instrument's fallback output joins the app bus. */
  class Gain extends Node { gain = { value: 1 }; }
  class PolySynth extends Node { volume = { value: 0 }; triggerAttackRelease() {} releaseAll() { audio.released += 1; } }
  return { Sampler, Filter, Compressor, Gain, PolySynth, FMSynth: class {}, getDestination: () => audio.destination, loaded: () => audio.loaded() };
});

import {
  ELECTRIC_BASS_LAYERS,
  bassGainFor,
  bassLayerFor,
  createFreepatsBassInstrument,
} from "./freepatsBass";

beforeEach(() => {
  audio.loaded = () => Promise.resolve();
  audio.disposed = 0;
  audio.released = 0;
  audio.samplers = [];
});

describe("Electric bass sample engine", () => {
  it("uses the synth fallback when sample decoding/preload fails", async () => {
    audio.loaded = () => Promise.reject(new Error("decode failed"));
    const instrument = await createFreepatsBassInstrument("finger");
    expect(instrument.source).toBe("synth-fallback");
    instrument.triggerAttackRelease("E1", .2); instrument.releaseAll(); instrument.dispose();
    expect(audio.released).toBeGreaterThan(0);
  });

  it("can rapidly create, release, and dispose preloaded picked voices without retaining a voice", async () => {
    const voices = await Promise.all(Array.from({ length: 5 }, () => createFreepatsBassInstrument("pick")));
    for (const voice of voices) { voice.triggerAttackRelease("C2", .08); voice.releaseAll(); voice.dispose(); }
    expect(voices.every((voice) => voice.source === "freepats")).toBe(true);
    // Four layer samplers per voice; releaseAll and dispose both reach every one.
    expect(audio.released).toBe(20);
    expect(audio.disposed).toBe(30);
  });

  it("plays the layer the velocity selects, at the gain the velocity table gives", async () => {
    const instrument = await createFreepatsBassInstrument("finger");
    expect(audio.samplers).toHaveLength(ELECTRIC_BASS_LAYERS.length);
    for (const velocity of [0.2, 0.4, 0.6, 0.8, 1]) {
      const layer = bassLayerFor(velocity);
      const target = audio.samplers.find((sampler) =>
        Object.values(sampler.urls).every((url) => url.endsWith(`-${layer}.mp3`)));
      expect(target, `a sampler for layer ${layer}`).toBeDefined();
      const before = new Map(audio.samplers.map((sampler) => [sampler, sampler.calls.length]));
      instrument.triggerAttackRelease("C2", 1, 0, velocity);
      expect(target!.calls).toHaveLength(before.get(target!)! + 1);
      expect(target!.calls[before.get(target!)!]!.velocity).toBeCloseTo(bassGainFor(velocity, layer), 10);
      for (const sampler of audio.samplers) {
        if (sampler === target) continue;
        expect(sampler.calls, `layer ${layer} is the only one played at ${velocity}`).toHaveLength(before.get(sampler)!);
      }
    }
    instrument.dispose();
  });

  it("plays finger samples for \"finger\" and bridge samples for \"pick\"", async () => {
    await createFreepatsBassInstrument("finger");
    const fingerUrls = audio.samplers.flatMap((sampler) => Object.values(sampler.urls));
    expect(fingerUrls.length).toBeGreaterThan(0);
    expect(fingerUrls.every((url) => url.includes("/electric-bass/finger/"))).toBe(true);

    audio.samplers = [];
    await createFreepatsBassInstrument("pick");
    const pickUrls = audio.samplers.flatMap((sampler) => Object.values(sampler.urls));
    expect(pickUrls.length).toBe(fingerUrls.length);
    expect(pickUrls.every((url) => url.includes("/electric-bass/bridge/"))).toBe(true);
    expect(pickUrls.some((url) => url.includes("/finger/"))).toBe(false);
  });

  it("keeps the release times and the preview volume, and honours a caller's volume", async () => {
    await createFreepatsBassInstrument("finger");
    expect(audio.samplers.every((sampler) => sampler.release === 0.5)).toBe(true);
    expect(audio.samplers.every((sampler) => sampler.volume.value === -1)).toBe(true);

    audio.samplers = [];
    await createFreepatsBassInstrument("pick");
    expect(audio.samplers.every((sampler) => sampler.release === 0.12)).toBe(true);

    audio.samplers = [];
    await createFreepatsBassInstrument("finger", { volumeDb: -5 });
    expect(audio.samplers.every((sampler) => sampler.volume.value === -5)).toBe(true);
  });
});
