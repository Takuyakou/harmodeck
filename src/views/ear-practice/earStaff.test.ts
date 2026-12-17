import { describe, expect, it } from "vitest";
import { chordFromDegreeToken } from "../../domain/earPractice/spelling";
import { voiceForEar } from "../../domain/earPractice/voicing";
import { chordSnapshot, earAnswerSnapshot, earScoreCaption, heldSnapshot } from "./earStaff";

/** The notes on the practice staff (the answer and the sounded chord) are spelled from the chord's degrees for mMaj7 and 7alt. */
const written = (token: string, tonic: number, mode: "major" | "minor" = "major") => {
  const symbol = chordFromDegreeToken(token, tonic, mode);
  const snapshot = chordSnapshot("t", symbol, voiceForEar(symbol), tonic, mode)!;
  return snapshot.notes.map((note) => `${note.spelling.step}${note.spelling.alter}`).sort();
};

describe("練習中の楽譜(earStaff)でも、mMaj7 と 7alt は度数で綴る", () => {
  it("GmMaj7 は G B♭ D F♯", () => expect(written("ImMaj7", 7, "minor")).toEqual(["B-1", "D0", "F1", "G0"]));
  it("G7alt は G B F A♭ E♭", () => expect(written("I7alt", 7)).toEqual(["A-1", "B0", "E-1", "F0", "G0"]));
  it("A♭7alt は A♭ C G♭ B𝄫 F♭(B は −2)", () => expect(written("I7alt", 8)).toEqual(["A-1", "B-2", "C0", "F-1", "G-1"]));
  it("B7alt は B D♯ A C G", () => expect(written("I7alt", 11)).toEqual(["A0", "B0", "C0", "D1", "G0"]));
  it("ほかのコードの綴りは今までどおり(B♭7 の A♭)", () => expect(written("I7", 10)).toContain("A-1"));
});

describe("Ear score source and answer display roles", () => {
  const symbol = chordFromDegreeToken("I7alt", 7, "major");
  const notes = voiceForEar(symbol);
  const chord = { symbol, notes, label: symbol.label, startBeat: 0, durationBeats: 4, bar: 1, judge: "pitchset" as const };

  it.each(["bank", "builtin"] as const)("uses only the documented bass and upper roles for %s", (source) => {
    const answer = earAnswerSnapshot("answer", chord, source, 7, "major")!;
    expect(answer.midiNotes).toEqual(notes);
    expect(answer.notes.filter((note) => note.hand === "left").map((note) => note.midi)).toEqual(notes.slice(0, 1));
    expect(answer.notes.filter((note) => note.hand === "right").map((note) => note.midi)).toEqual(notes.slice(1));
    expect(answer.notes.every((note) => note.finger === undefined)).toBe(true);
    expect(answer.notes.map((note) => note.spelling)).toEqual(chordSnapshot("old", symbol, notes, 7, "major")!.notes.map((note) => note.spelling));
  });

  it("does not label saved, manually held, or unavailable pitches as synthetic bass and upper roles", () => {
    const saved = earAnswerSnapshot("answer", { ...chord, notes: [64, 48, 79, 64] }, "collection", 7, "major")!;
    expect(saved.midiNotes).toEqual([64, 48, 79, 64]);
    expect(saved.notes.every((note) => note.hand === "unknown" && note.finger === undefined)).toBe(true);
    expect(heldSnapshot([48], 7, "major")).toMatchObject({ chordSymbol: "押している音", notes: [{ midi: 48, hand: "unknown" }] });
    expect(heldSnapshot([], 7, "major")).toBeUndefined();
  });

  it("distinguishes silent, played, held, and revealed answer states", () => {
    expect(earScoreCaption(false, undefined, false)).toBeUndefined();
    expect(earScoreCaption(false, undefined, true)).toBe("答えの音");
    expect(earScoreCaption(true, undefined, false)).toBe("押している音");
    expect(earScoreCaption(true, undefined, true)).toBe("押している音／答えの音");
    expect(earScoreCaption(false, "G7", true)).toBe("G7 · 鳴った音／答えの音");
  });
});
