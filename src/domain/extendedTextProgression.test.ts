import { describe, expect, it } from "vitest";
import corpus from "../../docs/contracts/phase8.5-pre/extended-v1-canonical-v1.json";
import { parseExtendedTextProgression } from "./extendedTextProgression";

const semanticErratum = new Set([
  "EV1-070", "EV1-071", "EV1-072", "EV1-073",
  "EV1-074", "EV1-075", "EV1-076", "EV1-077",
]);
const exactTimingErratum = new Set(["EV1-087"]);

describe("P8.8 extended-v1 frozen corpus", () => {
  it.each(corpus.fixtures)("$fixtureId $category", fixture => {
    const result = parseExtendedTextProgression(fixture.rawText, fixture.inputMetadata);
    expect(result.source).toBe(fixture.rawText);
    expect(result.metadata).toEqual(fixture.expectedMetadata);
    expect(result.sections.map(section => ({ kind: section.kind, line: section.line })))
      .toEqual(fixture.expectedSections);
    for (const diagnostic of result.diagnostics) {
      expect(diagnostic.span.start).toBeGreaterThanOrEqual(0);
      expect(diagnostic.span.end).toBeLessThanOrEqual(fixture.rawText.length);
      expect(diagnostic.line).toBeGreaterThanOrEqual(1);
      expect(diagnostic.column).toBeGreaterThanOrEqual(1);
    }
    if (fixture.disposition === "positive" || semanticErratum.has(fixture.fixtureId) || exactTimingErratum.has(fixture.fixtureId)) {
      expect(result.state, JSON.stringify(result.diagnostics)).toBe("VALID");
      expect(result.canConvert).toBe(true);
      if (!semanticErratum.has(fixture.fixtureId) && !exactTimingErratum.has(fixture.fixtureId)) {
        expect(result.bars).toEqual(fixture.expectedBars);
        expect(result.slots.map(slot => ({
          bar: slot.bar, slot: slot.slot, startBeat: slot.startBeat,
          durationBeats: slot.durationBeats, kind: slot.kind,
        }))).toEqual(fixture.expectedEvents.map(event => ({
          bar: event.bar, slot: event.slot, startBeat: event.startBeat,
          durationBeats: event.durationBeats, kind: event.kind,
        })));
      }
    } else if (fixture.disposition === "empty") {
      expect(result.state).toBe("EMPTY");
      expect(result.diagnostics).toEqual([]);
    } else {
      expect(result.canConvert).toBe(false);
      for (const code of fixture.expectedDiagnostics) {
        expect(result.diagnostics.map(diagnostic => diagnostic.code)).toContain(code);
      }
    }
  });

  it("keeps one harmonic span for percent reattacks and holds", () => {
    const result = parseExtendedTextProgression("Cm %|= =|_ Cm|Cm %");
    expect(result.state).toBe("VALID");
    const first = result.harmonicSpans[0];
    expect(first?.attacks.map(attack => attack.kind)).toEqual(["written", "repeat"]);
    expect(first?.durationBeats).toBe(8);
    expect(result.harmonicSpans[1]?.attacks.map(attack => attack.kind)).toEqual(["written", "written", "repeat"]);
  });
});
describe("V420-REL 1-8: two parenthesized chords in one bar, and an unreadable one named alone", () => {
  it("reads a bar with two ( … ) chords, and an add11, with no error", () => {
    const result = parseExtendedTextProgression("| Bbmaj9 Am7 | Gm7(add11) Fmaj9 B9(#11) |", { beat: "4/4" });
    expect(result.diagnostics.filter((diagnostic) => diagnostic.severity === "ERROR")).toEqual([]);
    expect(result.state).toBe("VALID");
    expect(result.harmonicSpans.length).toBe(5);
    expect(result.harmonicSpans.map((span) => span.writtenChord)).toContain("Gm7(add11)");
  });

  it("names the unreadable chord alone (INVALID_CHORD, not SEMANTIC_GAP)", () => {
    const result = parseExtendedTextProgression("| Gm7(add12) Fmaj9 B9(#11) |", { beat: "4/4" });
    const errors = result.diagnostics.filter((diagnostic) => diagnostic.severity === "ERROR");
    expect(errors).toHaveLength(1);
    expect(errors[0]!.code).toBe("INVALID_CHORD");
    expect(errors[0]!.rawToken).toBe("Gm7(add12)");
  });
});
describe("V420-REL 1-8: the most specific unreadable word is named", () => {
  it("takes the emoji's character error over an earlier malformed slash", () => {
    const result = parseExtendedTextProgression("| /Dm/ 😀 |", { beat: "4/4" });
    const errors = result.diagnostics.filter((diagnostic) => diagnostic.severity === "ERROR");
    expect(errors).toHaveLength(1);
    expect(errors[0]!.code).toBe("UNKNOWN_CHARACTER");
    expect(errors[0]!.span).toEqual({ start: 7, end: 9 });
    expect(errors[0]!.rawToken).toBe("😀");
  });
});
describe("V420-REL 1-10: the front-weighted bar (3 in 4/4 is 2・1・1)", () => {
  const beats = (source: string, meter: string) => {
    const result = parseExtendedTextProgression(source, { beat: meter });
    expect(result.diagnostics.filter((diagnostic) => diagnostic.severity === "ERROR"), source).toEqual([]);
    return {
      durations: result.slots.map((slot) => slot.durationBeats),
      starts: result.slots.map((slot) => slot.startBeat),
    };
  };

  it("gives whole beats from the front when the slots do not divide the meter", () => {
    expect(beats("| Gm7 Fmaj9 B9(#11) |", "4/4")).toEqual({ durations: [2, 1, 1], starts: [1, 3, 4] });
    expect(beats("| C G |", "3/4")).toEqual({ durations: [2, 1], starts: [1, 3] });
    expect(beats("| C G |", "5/4")).toEqual({ durations: [3, 2], starts: [1, 4] });
    expect(beats("| C D E |", "5/4")).toEqual({ durations: [2, 2, 1], starts: [1, 3, 5] });
    expect(beats("| C D E F |", "6/4")).toEqual({ durations: [2, 2, 1, 1], starts: [1, 3, 5, 6] });
    expect(beats("| C G |", "7/4")).toEqual({ durations: [4, 3], starts: [1, 5] });
  });

  it("keeps the equal division everywhere else", () => {
    expect(beats("| C G |", "4/4")).toEqual({ durations: [2, 2], starts: [1, 3] });
    expect(beats("| C D E F G A |", "4/4").durations).toEqual([4 / 6, 4 / 6, 4 / 6, 4 / 6, 4 / 6, 4 / 6]);
  });

  it("holds still extend the sounding chord by their own slot", () => {
    const held = parseExtendedTextProgression("| Gm7 Fmaj9 = B9 |", { beat: "4/4" });
    expect(held.harmonicSpans.map((span) => span.durationBeats)).toEqual([1, 2, 1]);
    const repeated = parseExtendedTextProgression("| C % G |", { beat: "4/4" });
    expect(repeated.harmonicSpans.map((span) => span.durationBeats)).toEqual([3, 1]);
  });
});