import { describe, expect, it } from "vitest";
import { readBassPracticeTimbreSetting, writeBassPracticeTimbreSetting } from "./freepatsBassSettings";

describe("bass timbre setting (the stored value names stay the old ones)", () => {
  it("defaults to the rendered-sample timbre, stored as \"freepats\", and keeps the explicit synth rollback", () => {
    const values = new Map<string, string>();
    const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) };
    expect(readBassPracticeTimbreSetting(storage)).toBe("freepats");
    writeBassPracticeTimbreSetting("synth", storage);
    expect(readBassPracticeTimbreSetting(storage)).toBe("synth");
    writeBassPracticeTimbreSetting("freepats", storage);
    expect(readBassPracticeTimbreSetting(storage)).toBe("freepats");
  });
});