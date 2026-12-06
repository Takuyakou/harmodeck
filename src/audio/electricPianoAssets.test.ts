import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import mapping from "./assets/electric-piano/mapping.json";

const assetDirectory = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "assets/electric-piano",
);

describe("Electric piano asset gate", () => {
  it("bundles the 25 keys at all 4 velocity layers the mapping names", () => {
    expect(mapping.keys).toHaveLength(25);
    expect(mapping.layers).toEqual([40, 64, 92, 118]);
    const expected = mapping.keys
      .flatMap((key) => mapping.layers.map((layer) => `${key}-${layer}.mp3`))
      .sort();
    expect(expected).toHaveLength(100);
    expect(readdirSync(assetDirectory).filter((name) => name.endsWith(".mp3")).sort())
      .toEqual(expected);
    for (const name of expected) {
      expect(statSync(resolve(assetDirectory, name)).size, name).toBeGreaterThan(0);
    }
  });

  it("keeps the velocity table the layer gain reads", () => {
    expect(mapping.velocityTable.map((point) => [point.velocity, point.level_db])).toEqual([
      [32, -16.9],
      [64, -8.3],
      [96, -3.6],
      [127, 0],
    ]);
    expect(mapping.sampleRate).toBe(48_000);
  });

  it("says where the samples come from, that the sound engine's own code is not bundled, and what the rights are", () => {
    const readme = readFileSync(resolve(assetDirectory, "README.md"), "utf8");
    expect(readme).toContain("作者が作った物理モデリング音源で書き出したエレピの音です。");
    expect(readme).toContain("音源の中身（ソース・WASM）は含みません。");
    expect(readme).toContain("権利はリポジトリの LICENSE のとおりです。");
  });
});
