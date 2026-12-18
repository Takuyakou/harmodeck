import { describe, expect, it } from "vitest";
import {
  TEN_TRIAD_KEYS, createTenTriadSession, judgeTenTriadChord, judgeTenTriadNoteOn,
  localDateKey, recommendedTenTriadKey, tenTriadArpeggioIndices, tenTriadClearCount,
  tenTriadsForKey, tenTriadInputCount, tenTriadReachedTwelve, tenTriadTodayClearKeys, nextTenTriadKey,
  displayTenTriadDegree, tenTriadGuideNotes, tenTriadExpected, tenTriadCurrentNotes,
} from "../tenTriads";

const C_TABLE = [
  ["Ⅰ", "C", "t"],
  ["Ⅰm", "Cm", "none"],
  ["Ⅳ", "F/C", "sd"],
  ["Ⅳm", "Fm/C", "sdm"],
  ["Ⅵm", "Am/C", "t"],
  ["♭Ⅵ", "A♭/C", "sdm"],
  ["Ⅰdim", "Cdim", "none"],
  ["Ⅰaug", "Caug", "none"],
  ["Ⅵdim", "Adim/C", "none"],
  ["♯Ⅳdim", "F♯dim/C", "none"],
] as const;

describe("V440 the ten triads", () => {
  it("has ten distinct triads in every key, all with the octave frame", () => {
    for (const key of TEN_TRIAD_KEYS) {
      const triads = tenTriadsForKey(key);
      expect(triads).toHaveLength(10);
      expect(new Set(triads.map((triad) => triad.notes.join(","))).size).toBe(10);
      for (const triad of triads) {
        expect(triad.notes[3]! - triad.notes[0]!).toBe(12);
        expect(triad.notes[0]! % 12).toBe(key);
      }
      expect(triads.filter((triad) => triad.chord.quality === "maj")).toHaveLength(3);
      expect(triads.filter((triad) => triad.chord.quality === "min")).toHaveLength(3);
      expect(triads.filter((triad) => triad.chord.quality === "dim")).toHaveLength(3);
      expect(triads.filter((triad) => triad.chord.quality === "aug")).toHaveLength(1);
    }
  });

  it("shows the app's C degrees, symbols and functions", () => {
    const triads = tenTriadsForKey(0);
    expect(triads.map((triad) => [triad.degree, triad.symbol, triad.role])).toEqual(C_TABLE);
  });

  it("writes the card degrees in the same wide roman form in all twelve keys", () => {
    const expected = ["Ⅰ", "Ⅰm", "Ⅳ", "Ⅳm", "Ⅵm", "♭Ⅵ", "Ⅰdim", "Ⅰaug", "Ⅵdim", "♯Ⅳdim"];
    for (const key of TEN_TRIAD_KEYS) {
      expect(tenTriadsForKey(key).map((triad) => displayTenTriadDegree(triad.degreeLabel))).toEqual(expected);
    }
    expect(displayTenTriadDegree("i")).toBe("Ⅰm");
    expect(displayTenTriadDegree("iv")).toBe("Ⅳm");
    expect(displayTenTriadDegree("vidim")).toBe("Ⅵdim");
    expect(displayTenTriadDegree("♯ivdim")).toBe("♯Ⅳdim");
  });

  it("counts 60 inputs for one arpeggio lap and 120 for two", () => {
    expect(tenTriadInputCount("arpeggio", 1)).toBe(60);
    expect(tenTriadInputCount("arpeggio", 2)).toBe(120);
    expect(tenTriadInputCount("chord", 1)).toBe(10);
    expect(tenTriadArpeggioIndices(1)).toEqual([0, 1, 2, 3, 2, 1]);
    expect(tenTriadArpeggioIndices(2)).toEqual([0, 1, 2, 3, 2, 1, 0, 1, 2, 3, 2, 1]);
  });

  it("never repeats the same pitch inside a lap or at a triad boundary", () => {
    const steps = tenTriadArpeggioIndices(1);
    for (const key of TEN_TRIAD_KEYS) {
      const triads = tenTriadsForKey(key);
      for (const triad of triads) {
        for (let index = 1; index < steps.length; index += 1) {
          expect(triad.notes[steps[index]!]).not.toBe(triad.notes[steps[index - 1]!]);
        }
      }
      for (let index = 0; index < triads.length - 1; index += 1) {
        expect(triads[index]!.notes[steps[steps.length - 1]!]).not.toBe(triads[index + 1]!.notes[0]);
      }
    }
  });

  it("lets both hands arrive in either order", () => {
    const base = createTenTriadSession({ key: 0, mode: "arpeggio", hand: "both", repeats: 1, sessionId: "a" });
    const low = judgeTenTriadNoteOn(base, 48).session;
    const afterLow = judgeTenTriadNoteOn(low, 60).session;
    expect(afterLow.stepIndex).toBe(1);
    const highFirst = judgeTenTriadNoteOn(base, 60).session;
    expect(judgeTenTriadNoteOn(highFirst, 48).session.stepIndex).toBe(1);
  });

  it("passes both-hand chords with the shared C4 counted once", () => {
    const session = createTenTriadSession({ key: 0, mode: "chord", hand: "both", repeats: 1, sessionId: "b" });
    const anchored = { ...session, lhAnchor: 48, rhAnchor: 60 };
    // C3 E3 G3 C4 + C4 E4 G4 C5 -> seven distinct keys.
    expect(judgeTenTriadChord(anchored, [48, 52, 55, 60, 64, 67, 72]).result).toBe("pass");
  });

  it("clears the date at local midnight and counts only today's keys", () => {
    const before = new Date(2026, 11, 11, 23, 59, 0);
    const after = new Date(2026, 11, 12, 0, 1, 0);
    const records = { 0: { count: 1, lastPracticedAt: before.toISOString() }, 1: { count: 1, lastPracticedAt: after.toISOString() } };
    expect(tenTriadTodayClearKeys(records, localDateKey(after))).toEqual(new Set([1]));
    expect(tenTriadClearCount(records)).toBe(2);
  });

  it("raises the 12-key moment only when the twelfth key becomes cleared", () => {
    const eleven = new Set(TEN_TRIAD_KEYS.slice(0, 11));
    const twelve = new Set(TEN_TRIAD_KEYS);
    expect(tenTriadReachedTwelve(eleven, twelve)).toBe(true);
    expect(tenTriadReachedTwelve(twelve, twelve)).toBe(false);
    expect(tenTriadReachedTwelve(new Set(), new Set([0]))).toBe(false);
  });

  it("recommends the first unplayed key and then the next not-cleared key in order", () => {
    expect(recommendedTenTriadKey({})).toBe(0);
    expect(nextTenTriadKey(0, "chromatic", {}).key).toBe(1);
  });
});

describe("two-hand guide and judging", () => {
  const base = createTenTriadSession({ key: 0, mode: "arpeggio", hand: "both", repeats: 2, sessionId: "guide" });
  it.each(TEN_TRIAD_KEYS)("keeps both frames separate in key %i for all ten cards", key => {
    const session = { ...base, key };
    expect(tenTriadExpected(session)).toEqual({ lh: 36 + key, rh: 60 + key });
    expect(tenTriadCurrentNotes({ ...session, hand: "left" })).toEqual([48 + key]);
    expect(tenTriadCurrentNotes({ ...session, hand: "right" })).toEqual([60 + key]);
    for (let triadIndex = 0; triadIndex < 10; triadIndex++) {
      const chord = { ...session, triadIndex, mode: "chord" as const };
      const { leftNotes, rightNotes } = tenTriadGuideNotes(chord);
      expect([leftNotes[0], leftNotes[3], rightNotes[0], rightNotes[3]]).toEqual([36, 48, 60, 72].map(n => n + key));
      const held = [...leftNotes, ...rightNotes];
      expect(new Set(held).size).toBe(8);
      expect(judgeTenTriadChord(chord, held.slice(1)).result).toBe("ignore");
      expect(judgeTenTriadChord(chord, held).result).toBe("pass");
    }
  });
  it("keeps the initial guide stable on the first tonic, then follows the locked pair", () => {
    const first = judgeTenTriadNoteOn(base, 60).session;
    expect(tenTriadCurrentNotes(first)).toEqual([36, 60]);
    const second = judgeTenTriadNoteOn(first, 48).session;
    expect(tenTriadCurrentNotes(second)).toEqual([52, 64]);
    expect(tenTriadGuideNotes(second).leftNotes).toEqual([48, 52, 55, 60]);
  });
});
