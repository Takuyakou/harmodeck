import { describe, expect, it } from "vitest";
import { cloneChord, createEditableProgression, replaceEditableChords } from ".";
import { makeCandidate } from "./testFixtures";

/**
 * V434-R1 M-18: the chord identity used before a silent replace compares every written fact (`altered`,
 * `omissions`), and a copied chord does not share its omissions array with the original.
 */
describe("V434-R1 M-18 the chord identity and the copy", () => {
  it("replaces C with C(omit3) instead of ignoring it", () => {
    const editable = createEditableProgression(makeCandidate());
    const slot = editable.slots[0]!;
    const replaced = replaceEditableChords(editable, [slot.id], {
      ...slot.currentChord,
      omissions: ["3"],
      label: "C(omit3)",
    }, "manual-label");
    expect(replaced).not.toBe(editable);
    expect(replaced.slots[0]!.currentChord.omissions).toEqual(["3"]);
  });

  it("replaces G7 with G7alt", () => {
    const editable = createEditableProgression(makeCandidate());
    const slot = editable.slots[0]!;
    const replaced = replaceEditableChords(editable, [slot.id], {
      root: 7,
      quality: "dom7",
      tensions: [],
      altered: true,
      label: "G7alt",
    }, "manual-label");
    expect(replaced).not.toBe(editable);
    expect(replaced.slots[0]!.currentChord.altered).toBe(true);
  });

  it("gives the copy its own omissions array", () => {
    const original = { root: 0, quality: "maj" as const, tensions: [], omissions: ["3"] as ("3" | "5")[], label: "C(omit3)" };
    const copy = cloneChord(original);
    expect(copy).toEqual(original);
    expect(copy.omissions).not.toBe(original.omissions);
    copy.omissions!.push("5");
    expect(original.omissions).toEqual(["3"]);
  });
});
