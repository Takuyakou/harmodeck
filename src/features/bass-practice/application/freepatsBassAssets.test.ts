import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import mapping from "../assets/electric-bass/mapping.json";
import {
  ELECTRIC_BASS_KEYS,
  ELECTRIC_BASS_LAYERS,
  ELECTRIC_BASS_VELOCITY_TABLE,
  bassGainFor,
  bassLayerFor,
  bassLevelDbFor,
  nearestBassKey,
  electricBassSamplePath,
} from "./freepatsBass";

const assetRoot = join(process.cwd(), "src", "features", "bass-practice", "assets", "electric-bass");

describe("Electric bass asset gate", () => {
  it("pins the Electric export: keys, layers, gain, and velocity table", () => {
    expect(mapping.source).toBe("作者が作った物理モデリング音源");
    expect(mapping.sampleRate).toBe(48_000);
    expect(mapping.keys).toEqual(Array.from({ length: 16 }, (_, index) => 23 + index * 3));
    expect(mapping.layers).toEqual([48, 72, 96, 118]);
    expect(mapping.gainDb).toBe(11.09);
    expect(mapping.velocityTable).toEqual([
      { velocity: 32, level_db: -23.9, brightness_db: -22.7 },
      { velocity: 64, level_db: -10.9, brightness_db: -20.1 },
      { velocity: 96, level_db: -4, brightness_db: -19 },
      { velocity: 127, level_db: 0, brightness_db: -16.2 },
    ]);
    expect(ELECTRIC_BASS_KEYS).toBe(mapping.keys);
    expect(ELECTRIC_BASS_LAYERS).toBe(mapping.layers);
    expect(ELECTRIC_BASS_VELOCITY_TABLE).toBe(mapping.velocityTable);
  });

  it("bundles every key/layer MP3 for finger and bridge with no unregistered files", () => {
    for (const timbre of ["finger", "pick"] as const) {
      const folder = electricBassSamplePath(timbre, mapping.keys[0]!, mapping.layers[0]!).split("/")[0]!;
      expect(readdirSync(join(assetRoot, folder)).sort()).toEqual(
        mapping.keys.flatMap((key) => mapping.layers.map((layer) => `${key}-${layer}.mp3`)).sort(),
      );
      for (const key of mapping.keys) {
        for (const layer of mapping.layers) {
          const bytes = readFileSync(join(assetRoot, electricBassSamplePath(timbre, key, layer)));
          expect(bytes.subarray(0, 3).toString("ascii")).toBe("ID3");
          expect(bytes.length).toBeGreaterThan(1_000);
        }
      }
    }
    expect(readdirSync(assetRoot).sort()).toEqual(["README.md", "bridge", "finger", "mapping.json"]);
  });

  it("selects the stage by the rendered layers: 0.2/0.4/0.6/0.8/1 play 48/72/96/118/118", () => {
    expect([0.2, 0.4, 0.6, 0.8, 1].map((velocity) => bassLayerFor(velocity))).toEqual([48, 72, 96, 118, 118]);
    // A layer is picked for a velocity at its exact value; one MIDI step above goes to the next.
    expect(bassLayerFor(48 / 127)).toBe(48);
    expect(bassLayerFor(49 / 127)).toBe(72);
    expect(bassLayerFor(127 / 127)).toBe(118);
  });

  it("turns the velocity table's levels into per-stage gains", () => {
    expect(bassLevelDbFor(32)).toBeCloseTo(-23.9, 6);
    expect(bassLevelDbFor(64)).toBeCloseTo(-10.9, 6);
    expect(bassLevelDbFor(96)).toBeCloseTo(-4, 6);
    expect(bassLevelDbFor(127)).toBeCloseTo(0, 6);
    // The gaps are joined by straight lines, and below the first point the first line continues.
    expect(bassLevelDbFor(102)).toBeCloseTo(-3.2258, 4);
    expect(bassLevelDbFor(25)).toBeCloseTo(-26.74375, 5);

    expect(bassGainFor(48 / 127, 48)).toBe(1);
    expect(bassGainFor(0.8, 118)).toBeCloseTo(0.78845, 5);
    expect(bassGainFor(0.2, 48)).toBeCloseTo(0.34105, 5);
    // The layer is never boosted above its own rendered level.
    expect(bassGainFor(1, 118)).toBe(1);
  });

  it("replaces the FreePats low-note detour: B0/C1/C#1 are no longer played on E1", () => {
    // Old FreePats: resolveFreepatsRegion("finger", 23|24|25) returned the E1 (28) sample,
    // and lowBassPitchOffsetSemitones played it 5, 4, 3 semitones low.
    const oldE1Root = 28;
    expect([23, 24, 25].map((note) => note - oldE1Root)).toEqual([-5, -4, -3]);
    // New Electric: the exported key set starts at B0 (23), so the nearest key is within one
    // semitone and no detour or pitch offset is needed.
    expect(nearestBassKey(23)).toEqual({ key: 23, semitones: 0 });
    expect(nearestBassKey(24)).toEqual({ key: 23, semitones: 1 });
    expect(nearestBassKey(25)).toEqual({ key: 26, semitones: -1 });
  });

  it("documents the rendered key each measured note plays", () => {
    expect([36, 40, 43, 48].map((note) => nearestBassKey(note))).toEqual([
      { key: 35, semitones: 1 },
      { key: 41, semitones: -1 },
      { key: 44, semitones: -1 },
      { key: 47, semitones: 1 },
    ]);
  });
});
