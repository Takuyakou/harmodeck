import { describe, expect, it } from "vitest";
import { parseUnifiedText } from "./textUnified";

/**
 * V434-R1 M-17: `#` comment lines and the `<`/`>` marker lines are not charts, so a Roman numeral in them is not
 * a degree without a key. And an error this entry adds (degree, `.` or `?`) must make the result INVALID.
 */
describe("V434-R1 M-17 comment and marker lines stay out of the degree scan", () => {
  it("does not report the I/V inside a # comment as a degree without a key", () => {
    const result = parseUnifiedText("# I V\nC");
    expect(result.state).toBe("VALID");
    expect(result.diagnostics).toEqual([]);
  });

  it("keeps the comment line out when a key is confirmed too", () => {
    const result = parseUnifiedText("# I V\nC", { confirmed: true, key: "C major" });
    expect(result.state).toBe("VALID");
    expect(result.diagnostics).toEqual([]);
    // The comment is not a chart; its words are not rewritten into chord names.
    expect(result.text.split("\n")[0]).toBe("# I V");
  });

  it("reads the marker lines as structure, not degrees", () => {
    const result = parseUnifiedText("<\nC\n>\nC");
    expect(result.diagnostics.filter((entry) => entry.code === "degree-requires-confirmed-key")).toEqual([]);
  });

  it("makes an added . or ? error INVALID", () => {
    const dot = parseUnifiedText("., C");
    expect(dot.state).toBe("INVALID");
    expect(dot.diagnostics.some((entry) => entry.code === "repeat-without-chord")).toBe(true);
    const question = parseUnifiedText("C, ?, G");
    expect(question.state).toBe("INVALID");
    expect(question.diagnostics.some((entry) => entry.code === "question-mark")).toBe(true);
  });
});
