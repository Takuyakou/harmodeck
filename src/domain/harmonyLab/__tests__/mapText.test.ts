import { describe, expect, it } from "vitest";
import { formatUnitRanges } from "../mapText";

describe("V410-01 Harmony Lab map text", () => {
  it("groups consecutive unit numbers and keeps separate runs apart", () => {
    expect(formatUnitRanges([5, 6, 7, 8, 18, 19])).toBe("Unit 5〜8・18〜19");
    expect(formatUnitRanges([19, 18, 5, 6, 7, 8])).toBe("Unit 5〜8・18〜19");
    expect(formatUnitRanges([1, 2, 3, 4])).toBe("Unit 1〜4");
    expect(formatUnitRanges([2])).toBe("Unit 2");
    expect(formatUnitRanges([])).toBe("");
  });
});
