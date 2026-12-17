// @vitest-environment jsdom
import { describe, expect, test } from "vitest";
import { compareBassNotes, type BassAnalysis } from "../midi/analysis";
import { suggestedRating, takeNotes } from "./useJudgedTake";

// P23-62: the rating the stage offers after a judged take. The player may still change it (1–4).
describe("P23-62 suggestedRating", () => {
  test("everything right without hints is easy; one hint makes it good", () => {
    expect(suggestedRating(4, 4, 0)).toBe("easy");
    expect(suggestedRating(4, 4, 1)).toBe("good");
  });

  test("three of four is good, half is hard, less is again", () => {
    expect(suggestedRating(3, 4, 0)).toBe("good");
    expect(suggestedRating(2, 4, 0)).toBe("hard");
    expect(suggestedRating(1, 4, 0)).toBe("again");
  });

  test("no notes at all is again, never easy", () => {
    expect(suggestedRating(0, 0, 0)).toBe("again");
    expect(suggestedRating(0, 4, 0)).toBe("again");
  });
});

// P23-64-fix-1: a note played outside the judging tolerance turns miss + extra into one clear box on the lane.
describe("P23-64-fix-1 takeNotes", () => {
  const bpm = 120; // 1 beat = 500ms
  const target = [{ startBeat: 2, durationBeats: 1 }];
  const makeAnalysis = (onsetBeat: number): BassAnalysis => ({
    marks: [{ kind: "miss", targetIndex: 0 }],
    extras: [{ pitch: 45, onsetMs: onsetBeat * 500, offsetMs: (onsetBeat + 0.5) * 500 }],
    counts: { correct: 0, wrongPitch: 0, timing: 0, missed: 1, extra: 1, total: 1 },
    meanOffsetMs: 0,
    latencyCorrectionMs: 0,
  });

  test("merges a missed note (beat 2) with a nearby late extra (beat 2.3) into one 「遅い」 box", () => {
    const notes = takeNotes(makeAnalysis(2.3), bpm, 4, target);
    expect(notes).toHaveLength(1);
    expect(notes[0]?.kind).toBe("late");
    expect(notes[0]?.text).toBe("遅い");
    expect(notes[0]?.sub).toBe("A2");
    expect(notes[0]?.label).toBe("自分 1 音目 大きく遅い A2(判定の幅の外)");
  });

  test("merges a missed note (beat 2) with a nearby early extra (beat 1.7) into one 「早い」 box", () => {
    const notes = takeNotes(makeAnalysis(1.7), bpm, 4, target);
    expect(notes).toHaveLength(1);
    expect(notes[0]?.kind).toBe("early");
    expect(notes[0]?.text).toBe("早い");
    expect(notes[0]?.sub).toBe("A2");
    expect(notes[0]?.label).toBe("自分 1 音目 大きく早い A2(判定の幅の外)");
  });

  test("keeps both 「抜け」 and 「＋」 boxes when an extra note is far away (beat 3.6)", () => {
    const notes = takeNotes(makeAnalysis(3.6), bpm, 4, target);
    expect(notes).toHaveLength(2);
    expect(notes.map((n) => n.kind)).toEqual(["miss", "extra"]);
    expect(notes.map((n) => n.text)).toEqual(["抜け", "＋"]);
  });
});

describe("Rhythm judged note labels", () => {
  const target = [0, 1, 2, 3, 4, 5, 6, 7].map(startBeat => ({ startBeat, durationBeats: 0.5, pitch: 40, velocity: 0.8 }));
  const played = [8, 490.7, 1000, 1612, 1892, 2700, 2850, 3900]
    .map((onsetMs, i) => ({ pitch: [46, 43, 35, 49, 45, 46, 40, 46][i]!, onsetMs, offsetMs: onsetMs + 90 }));

  test("uses corrected signed offsets, including associated far events, without exposing pitch or moving cells", () => {
    const result = compareBassNotes(target, 120, played, { pitchRule: "ignore", timingToleranceMs: 70,
      octaveCountsAsCorrect: false, autoLatencyCorrection: false });
    const original = structuredClone(result);
    const notes = takeNotes(result, 120, 8, target, "rhythm");
    expect(notes.map(n => [n.kind, n.text, n.sub, n.label])).toEqual([
      ["ok", "✓", "+8ms", "自分 1 音目 合った +8ms"],
      ["ok", "✓", "-9ms", "自分 2 音目 合った -9ms"],
      ["ok", "✓", "0ms", "自分 3 音目 合った 0ms"],
      ["late", "遅い", "+112ms", "自分 4 音目 遅い +112ms"],
      ["early", "早い", "-108ms", "自分 5 音目 早い -108ms"],
      ["late", "遅い", "+200ms", "自分 6 音目 大きく遅い(判定の幅の外) +200ms"],
      ["early", "早い", "-150ms", "自分 7 音目 大きく早い(判定の幅の外) -150ms"],
      ["miss", "抜け", undefined, "自分 8 音目 抜け"],
      ["extra", "＋", undefined, "自分 余分な音"],
    ]);
    expect(notes.map(n => n.signedTiming)).toEqual([true, true, true, true, true, true, true, undefined, undefined]);
    const pitched = takeNotes(result, 120, 8, target);
    expect(pitched[0]?.sub).toBe("B♭2");
    expect(pitched[pitched.length - 1]?.label).toBe("自分 余分な音 B♭2");
    const shape = ({ startBeat, durationBeats, kind }: typeof notes[number]) => ({ startBeat, durationBeats, kind });
    expect(notes.map(shape)).toEqual(pitched.map(shape));
    expect(result).toEqual(original);
  });

  test("does not fabricate an offset for missing measurement or an unidentified target", () => {
    const result: BassAnalysis = {
      ...compareBassNotes(target.slice(0, 3), 120, [], { pitchRule: "ignore", timingToleranceMs: 70,
        octaveCountsAsCorrect: true, autoLatencyCorrection: false }),
      marks: [{ kind: "miss", targetIndex: 0 },
        { kind: "ok", targetIndex: 1, played: played[1] },
        { kind: "ok", targetIndex: 2, played: played[2], offsetMs: -0.3 }],
      extras: [played[0]!],
    };
    const notes = takeNotes(result, 120, 8, undefined, "rhythm");
    expect(notes.map(({ kind, sub }) => [kind, sub])).toEqual([
      ["miss", undefined], ["ok", undefined], ["ok", "0ms"], ["extra", undefined],
    ]);
  });
});
