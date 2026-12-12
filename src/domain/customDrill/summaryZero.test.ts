import { describe, expect, it } from "vitest";
import { selfPacedSummary, SELF_PACED_START } from "./sequenceStage";

/**
 * V434-R1 M-22: an empty Custom Drill lap must not report NaN as its pitch ratio.
 */
describe("V434-R1 M-22 the empty self-paced lap", () => {
  it("reports a finite ratio for no target and no wrong note", () => {
    const summary = selfPacedSummary(SELF_PACED_START, 0, "2026-12-12T00:00:00.000Z");
    expect(summary.pitchRatio).toBe(0);
    expect(Number.isFinite(summary.pitchRatio)).toBe(true);
  });
});
