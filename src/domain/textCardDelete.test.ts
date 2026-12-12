import { describe, expect, it } from "vitest";
import { parseUnifiedText } from "./textUnified";
import { deleteTextCard } from "./textCardDelete";

/**
 * V434-R1 H-28: a line without `|` is still a chart (`C G Am F`). Deleting one card removes that card and its
 * separators, not the whole line; a `{…}` right after the card goes with it.
 */
const at = (text: string, token: string) => text.indexOf(token);
const options = { beat: "4/4" } as const;

describe("V434-R1 H-28 deleting one card on a line without bar lines", () => {
  it("keeps the other cards", () => {
    const text = "C G Am F";
    const result = deleteTextCard(text, options, at(text, "G"));
    expect(result.removed).toBe(true);
    expect(result.text).toBe("C Am F");
  });

  it("takes the following {…} with the card", () => {
    const text = "C{60,64,67} G";
    const result = deleteTextCard(text, options, 0);
    expect(result.removed).toBe(true);
    expect(result.text).toBe("G");
  });

  it("still removes a bar between | lines", () => {
    const text = "| C | G |";
    const result = deleteTextCard(text, options, at(text, " C") + 1);
    expect(result.text).toBe("| G |");
    expect(parseUnifiedText(result.text).state).not.toBe("INVALID");
  });
});
