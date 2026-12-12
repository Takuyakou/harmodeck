import { describe, expect, it } from "vitest";
import { EXTENDED_TEXT_LIMITS } from "./extendedTextBudgets";
import { parseUnifiedText } from "./textUnified";

/**
 * V434-R1 H-27: the input budget is the typed text, not what survives comment/heading removal. A file of
 * `#` lines over the budget was normalized first, shrank below the budget, and its huge `source` was saved.
 */
describe("V434-R1 H-27 the input budget is checked before normalization", () => {
  const overBudget = "# a comment line that the normalizer drops\n".repeat(2000) + "C";

  it("refuses the typed length even when the code lines are short", () => {
    expect(overBudget.length).toBeGreaterThan(EXTENDED_TEXT_LIMITS.maxInputCodeUnits);
    const result = parseUnifiedText(overBudget);
    expect(result.state).toBe("INVALID");
    expect(result.canConvert).toBe(false);
    expect(result.source).toBe(overBudget);
    expect(result.diagnostics.map((entry) => entry.code)).toEqual(["input-too-long"]);
    expect(result.diagnostics[0]!.message).toContain(String(EXTENDED_TEXT_LIMITS.maxInputCodeUnits));
  });

  it("answers at once, without normalizing the whole text", () => {
    const huge = "C".repeat(2_000_000);
    const start = performance.now();
    const result = parseUnifiedText(huge);
    const ms = performance.now() - start;
    expect(result.state).toBe("INVALID");
    expect(ms).toBeLessThan(50);
  });

  it("still reads a text at the budget", () => {
    const atLimit = "C".repeat(EXTENDED_TEXT_LIMITS.maxInputCodeUnits);
    const result = parseUnifiedText(atLimit);
    expect(result.diagnostics.some((entry) => entry.code === "input-too-long")).toBe(false);
  });
});
