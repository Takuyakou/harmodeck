import { describe, expect, it } from "vitest";
import { parseKeyName } from "./keyName";

describe("parseKeyName (V433 review #37)", () => {
  it.each([
    ["C", 0, "major"], ["C major", 0, "major"], ["CM", 0, "major"], ["Cm", 0, "minor"], ["C minor", 0, "minor"],
    ["Am", 9, "minor"], ["am", 9, "minor"], ["A Minor", 9, "minor"], ["F# minor", 6, "minor"], ["Eb", 3, "major"],
    ["B♭m", 10, "minor"], ["Cb", 11, "major"], ["Fb major", 4, "major"], ["E#", 5, "major"], ["B#m", 0, "minor"],
    ["bb", 10, "major"], ["bbm", 10, "minor"], ["Ebmajor", 3, "major"],
  ])("%s", (text, tonicPc, mode) => {
    expect(parseKeyName(text)).toMatchObject({ tonicPc, mode });
  });

  it("reads CM as C major, not C minor", () => {
    expect(parseKeyName("CM")?.mode).toBe("major");
    expect(parseKeyName("AM")?.mode).toBe("major");
  });

  it.each(["", "H", "C dorian", "Cmaj7", "C mM", "X minor"])("rejects %s", (text) => {
    expect(parseKeyName(text)).toBeUndefined();
  });
});
