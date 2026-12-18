import { describe, expect, it } from "vitest";
import { TEXT_BATCH_LIMITS } from "../../domain/textBatch";
import { readDroppedTextSources } from "./textDropIntake";

describe("V5.0.1 review D5-M02 dropped text files", () => {
  it("refuses files whose sum passes the whole input's limit before reading them", async () => {
    const half = "C ".repeat(TEXT_BATCH_LIMITS.maxInputLength / 4 + 1);
    const files = ["a.txt", "b.txt", "c.txt"].map((name) => new File([half], name, { type: "text/plain" }));
    const outcome = await readDroppedTextSources({ kind: "files", files });
    expect(outcome.ok).toBe(false);
  });

  it("still reads files within the limit", async () => {
    const outcome = await readDroppedTextSources({ kind: "files", files: [new File(["| C | G |"], "a.txt")] });
    expect(outcome.ok).toBe(true);
  });
});
