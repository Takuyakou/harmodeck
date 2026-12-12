import { describe, expect, it } from "vitest";
import { getDrillSpec } from "./track1";

/**
 * V434-R1 H-31: the pedal-bass comparison examples IV/I and V/I must sound C3 in the bass, matching their
 * written slash bass.
 */
describe("V434-R1 H-31 the Harmony Lab pedal examples", () => {
  it("keeps C3 under IV/I and V/I", () => {
    for (const drillId of ["i-iv-i", "i-v-i"]) {
      const spec = getDrillSpec("triad-foundation", drillId);
      expect(spec, drillId).toBeDefined();
      const pedal = spec!.examples.find((example) => example.id === "A")!;
      const step = pedal.steps[1]!;
      expect(step.expectedVoicing[0]).toBe(48);
      expect(step.requiredBassPc).toBe(0);
    }
  });
});
