import { describe, expect, it } from "vitest";
import { parseTextBatchBlock, splitTextProgressionBlocks } from "./textBatch";

/**
 * V433 FIX7: a chord right after `=` `%` `_` also carries the rechord spellings (the batch retry's head), and
 * `omit` in its other placements. Shapes are self-made; a block that reads before is untouched (the golden guards it).
 */
function labelsOf(body: string): string[] {
  const split = splitTextProgressionBlocks(`| ${body} |\n---\n| C |`);
  const entry = parseTextBatchBlock(split.blocks[0]!, { beat: "4/4" });
  expect(entry.state, `${body}: ${entry.message ?? ""}`).toBe("ready");
  return entry.parsed?.spans.map((span) => span.chord.label) ?? [];
}

describe("V433 FIX7 a chord right after a rhythm mark", () => {
  it.each([
    ["C==F/C===Dm-5", ["C", "F/C", "Ddim"]],
    ["F#=_F#m-5====", ["F#", "F#dim"]],
    ["=======C#φ", ["C#m7b5"]],
    ["Em7b5_Eφ=_Eφ=_", ["Em7b5", "Em7b5", "Em7b5"]],
    ["Amaj9_AΔ9=_AΔ9=_", ["Amaj9", "Amaj9", "Amaj9"]],
    ["Em==G/D==DbΦ=========", ["Em", "G/D", "Dbm7b5"]],
    ["FM7__FM7=%_Bφ", ["FM7", "FM7", "Bm7b5"]],
    ["Bm7omit5======Bm7", ["Bm7(omit5)", "Bm7"]],
    ["_Ebm7(9)omit3==", ["Ebm7(9,omit3)"]],
    ["=Dm7omit5add9==", ["Dm7(omit5,add9)"]],
    ["G======C#m♭5/G", ["G", "C#dim/G"]],
  ])("reads %s", (body, labels) => {
    expect(labelsOf(body)).toEqual(labels);
  });

  it("leaves what the grammar cannot hold, and the unreadable long line stays an error", () => {
    for (const body of ["Bm7==E7=A#9-5==", "Ab/Eb/G"]) {
      const entry = parseTextBatchBlock(splitTextProgressionBlocks(`| ${body} |\n---\n| C |`).blocks[0]!, { beat: "4/4" });
      expect(entry.state, body).toBe("error");
    }
  });
});

describe("V433 FIX7 omit placements", () => {
  it.each([
    ["G#omit5m7(11)", ["G#m7(omit5,11)"]],
    ["Cmomit5C#momit5", ["Cm(omit5)", "C#m(omit5)"]],
    ["Fomit3Eomit3Ebomit3D(omit3)", ["F(omit3)", "E(omit3)", "Eb(omit3)", "D(omit3)"]],
    ["Eb7sus4(9)omit5", ["Eb7sus4(9,omit5)"]],
    ["E7b13omit5", ["E7b13(omit5)"]],
    ["B(b13)omit5/F", ["B(b13,omit5)/F"]],
  ])("reads %s", (body, labels) => {
    expect(labelsOf(body)).toEqual(labels);
  });

  it("keeps `9-5` (not representable today) as an error", () => {
    const entry = parseTextBatchBlock(splitTextProgressionBlocks("| Em7Eb9-5(omit3) |\n---\n| C |").blocks[0]!, { beat: "4/4" });
    expect(entry.state).toBe("error");
  });
});
