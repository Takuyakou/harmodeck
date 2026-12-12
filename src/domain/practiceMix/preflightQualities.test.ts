import { describe, expect, it } from "vitest";
import { isSupportedMixChordQuality, MIX_CHORD_QUALITIES } from "./preflight";

/**
 * V434-R1 H-39: Practice Mix refused saved progressions using add13, minMaj7, power or dom11 because the
 * preflight list was hand-written and missed them.
 */
describe("V434-R1 H-39 the Practice Mix chord qualities", () => {
  it("accepts the four missing qualities", () => {
    for (const quality of ["add13", "minMaj7", "power", "dom11"] as const) {
      expect(isSupportedMixChordQuality(quality), quality).toBe(true);
    }
  });

  it("covers every ChordQuality value", () => {
    expect(Object.keys(MIX_CHORD_QUALITIES)).toHaveLength(25);
  });
});
