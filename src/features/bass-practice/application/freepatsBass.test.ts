import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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

type FetchSample = (url: string, signal?: AbortSignal) => Promise<{ ok: boolean; arrayBuffer(): Promise<ArrayBuffer> }>;
type DecodedSample = { readonly length: number; readonly url: string };

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((complete) => { resolve = complete; });
  return { promise, resolve };
}
const audio = vi.hoisted(() => {
  const urls = new WeakMap<ArrayBuffer, string>();
  const fetchSample: FetchSample = async (url) => {
    const bytes = new ArrayBuffer(1);
    urls.set(bytes, url);
    return { ok: true, arrayBuffer: async () => bytes };
  };
  const decodeSample = async (bytes: ArrayBuffer): Promise<DecodedSample> => ({ length: 1, url: urls.get(bytes)! });
  return {
    loaded: () => Promise.resolve(),
    disposed: 0,
    released: 0,
    destination: {} as object,
    samplers: [] as SamplerEntry[],
    fetch: fetchSample,
    decode: decodeSample,
    fetchSample,
    decodeSample,
  };
});

vi.mock("tone", () => {
  class Node {
    connect() { return this; }
    chain(..._nodes: unknown[]) { return this; }
    dispose() { audio.disposed += 1; }
  }
  class Sampler extends Node {
    readonly volume = { value: 0 };
    readonly entry: SamplerEntry;
    readonly loaded: boolean;
    constructor(options: { urls: Record<string, string | DecodedSample>; release?: number }) {
      super();
      this.loaded = Object.values(options.urls).every((sample) => typeof sample !== "string" && sample.length > 0);
      const urls = Object.fromEntries(Object.entries(options.urls).map(([key, sample]) =>
        [key, typeof sample === "string" ? sample : sample.url]));
      this.entry = { urls, release: options.release ?? 0.1, volume: this.volume, calls: [] };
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
  const context = { state: "running", decodeAudioData: (bytes: ArrayBuffer) => audio.decode(bytes) };
  return { Sampler, Filter, Compressor, Gain, PolySynth, FMSynth: class {}, getDestination: () => audio.destination,
    getContext: () => context, loaded: () => audio.loaded() };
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
  audio.fetch = audio.fetchSample;
  audio.decode = audio.decodeSample;
  vi.stubGlobal("fetch", (url: string, init?: RequestInit) => audio.fetch(url, init?.signal ?? undefined));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("Electric bass sample engine", () => {
  it("uses the synth fallback when sample decoding/preload fails", async () => {
    audio.loaded = () => Promise.reject(new Error("decode failed"));
    audio.decode = async () => { throw new Error("decode failed"); };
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
  it("does not publish a partial sampler when a later sample fails before an older one", async () => {
    const early = deferred();
    // The Tone global queue can report success for earlier work after the later
    // rejection was removed. The owning preload must still observe that rejection.
    audio.loaded = () => early.promise;
    let requests = 0;
    const signals: AbortSignal[] = [];
    audio.fetch = async (url, signal) => {
      if (signal) signals.push(signal);
      const request = ++requests;
      if (request === 1) {
        await early.promise;
        if (signal?.aborted) throw new Error("aborted earlier sample");
      }
      if (request === 2) throw new Error("later sample failed first");
      return audio.fetchSample(url);
    };
    const pending = createFreepatsBassInstrument("finger");
    await new Promise((resolve) => globalThis.setTimeout(resolve, 0));
    early.resolve();
    const voice = await pending;
    expect(voice.source).toBe("synth-fallback");
    expect(audio.samplers).toHaveLength(0);
    expect(signals.length).toBeGreaterThan(1);
    expect(signals.every((signal) => signal.aborted)).toBe(true);
    voice.dispose();

    // A fully loaded retry again uses every original sampled layer.
    audio.fetch = audio.fetchSample;
    const retry = await createFreepatsBassInstrument("finger");
    expect(retry.source).toBe("freepats");
    expect(audio.samplers).toHaveLength(4);
    expect(audio.samplers.flatMap((sampler) => Object.values(sampler.urls))).toHaveLength(64);
    retry.dispose();
  });

  it("owns at most six fetch-plus-decode tasks across simultaneous voices and publishes after decoding", async () => {
    const decodeGate = deferred();
    let active = 0;
    let peak = 0;
    let decoded = 0;
    audio.fetch = async (url) => {
      active += 1;
      peak = Math.max(peak, active);
      return audio.fetchSample(url);
    };
    audio.decode = async (bytes) => {
      await decodeGate.promise;
      try { return await audio.decodeSample(bytes); }
      finally { active -= 1; decoded += 1; }
    };
    const voices = Promise.all([createFreepatsBassInstrument("finger"), createFreepatsBassInstrument("pick")]);
    try {
      await vi.waitFor(() => expect(active).toBe(6));
      expect(audio.samplers).toHaveLength(0);
      expect(peak).toBe(6);
    } finally {
      decodeGate.resolve();
    }
    const prepared = await voices;
    expect(peak).toBe(6);
    expect(decoded).toBe(128);
    expect(active).toBe(0);
    expect(prepared.map((voice) => voice.source)).toEqual(["freepats", "freepats"]);
    prepared.forEach((voice) => voice.dispose());
  });

  it("aborts only its own stalled fetches at the existing deadline", async () => {
    vi.useFakeTimers();
    const seen: AbortSignal[] = [];
    audio.fetch = (_url, signal) => new Promise((_, reject) => {
      seen.push(signal!);
      signal!.addEventListener("abort", () => reject(new Error("load aborted")), { once: true });
    });
    const pending = createFreepatsBassInstrument("finger");
    await vi.advanceTimersByTimeAsync(10_000);
    expect(seen).toHaveLength(6);
    expect(seen.every((signal) => signal.aborted)).toBe(true);
    const fallback = await pending;
    expect(fallback.source).toBe("synth-fallback");
    expect(audio.samplers).toHaveLength(0);
    fallback.dispose();
  });
});
