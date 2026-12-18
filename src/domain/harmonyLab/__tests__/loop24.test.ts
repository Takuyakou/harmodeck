import { describe, expect, it } from "vitest";
import {
  LOOP24_KEYS, LOOP24_MAJOR_OFFSETS, LOOP24_MINOR_OFFSETS, LOOP24_POSITIONS,
  createLoop24Session, judgeLoop24NoteOn, localDateKey, loop24ClearCount, loop24NoteName,
  loop24TodayClearKeys, recommendedLoop24Key,
} from "../loop24";

describe("V440-U2 the 24-key loop", () => {
  it("has the 5度 circle order with a relative minor after every major", () => {
    expect(LOOP24_KEYS.map((key) => key.short)).toEqual([
      "C", "Am", "F", "Dm", "B♭", "Gm", "E♭", "Cm", "A♭", "Fm", "D♭", "B♭m",
      "F♯", "D♯m", "B", "G♯m", "E", "C♯m", "A", "F♯m", "D", "Bm", "G", "Em",
    ]);
    expect(LOOP24_KEYS[12]!.name).toBe("F♯ メジャー");
    expect(LOOP24_KEYS[13]!.name).toBe("D♯ マイナー");
  });

  it("uses the fixed eight-card tables for every major and minor key", () => {
    expect(LOOP24_MAJOR_OFFSETS).toHaveLength(8);
    expect(LOOP24_MINOR_OFFSETS).toHaveLength(8);
    expect(LOOP24_MAJOR_OFFSETS[4]).toEqual([2, 4, 5, 2]);
    expect(LOOP24_MINOR_OFFSETS[5]).toEqual([-1, 0, 2, -1]);
    expect(LOOP24_MINOR_OFFSETS[7]).toEqual([-2, 1, 0, -2]);
  });

  it("swaps at 5, 9, 12, 15, 19 and 22, alternating the hand", () => {
    expect(LOOP24_POSITIONS.map((position, index) => position.swapped ? index + 1 : 0).filter(Boolean)).toEqual([5, 9, 12, 15, 19, 22]);
    expect(LOOP24_POSITIONS.filter((position) => position.swapped).map((position) => position.swapDirection)).toEqual([
      "left-up", "right-up", "left-up", "right-up", "left-up", "right-up",
    ]);
  });

  it("spells the leading tone and the next key's note in the key, not as a chromatic flat", () => {
    expect(loop24NoteName(LOOP24_KEYS[1]!, 5, -1, 56)).toBe("G♯3");
    expect(loop24NoteName(LOOP24_KEYS[3]!, 5, -1, 49)).toBe("C♯3");
    expect(loop24NoteName(LOOP24_KEYS[1]!, 7, 1, 58)).toBe("B♭3");
  });

  it("clears a one-hand key after all 32 notes and returns to its first card in learn mode", () => {
    let session = createLoop24Session({ keyIndex: 0, mode: "learn", hand: "right", sessionId: "a" });
    const offsets = [...LOOP24_MAJOR_OFFSETS.flat()];
    for (const [index, offset] of offsets.entries()) {
      const step = judgeLoop24NoteOn(session, 60 + offset);
      if (index === 0) expect(step.result).toBe("pass");
      session = step.session;
    }
    expect(session.keyIndex).toBe(0);
    expect(session.stepIndex).toBe(0);
    expect(session.repeats).toBe(1);
  });

  it("judges one hand on the octave it anchored, the notes its guide shows (V5.0.1 review D4-H02)", () => {
    let session = createLoop24Session({ keyIndex: 0, mode: "learn", hand: "right", sessionId: "c" });
    const offsets = [...LOOP24_MAJOR_OFFSETS.flat()];
    session = judgeLoop24NoteOn(session, 72 + offsets[0]!).session;
    expect(session.anchorMidi).toBe(72);
    const guided = judgeLoop24NoteOn(session, 72 + offsets[1]!);
    expect(guided.result).toBe("pass");
    expect(judgeLoop24NoteOn(guided.session, 60 + offsets[2]!).result).toBe("wrong");
  });

  it("moves to the next key after 32 notes in loop mode and keeps a wrong note from stopping the clear", () => {
    let session = createLoop24Session({ keyIndex: 0, mode: "loop", hand: "both", sessionId: "b" });
    session = judgeLoop24NoteOn(session, 48).session;
    session = judgeLoop24NoteOn(session, 60).session;
    expect(session.anchorLow).toBe(48);
    expect(session.anchorHigh).toBe(60);
    const offsets = LOOP24_MAJOR_OFFSETS.flat();
    for (let index = 1; index < offsets.length; index += 1) {
      if (index === 5) {
        const wrong = judgeLoop24NoteOn(session, 99);
        expect(wrong.result).toBe("wrong");
        session = wrong.session;
      }
      session = judgeLoop24NoteOn(session, 48 + offsets[index]!).session;
      if (session.stepIndex !== index + 1) {
        session = judgeLoop24NoteOn(session, 60 + offsets[index]!).session;
      }
    }
    expect(session.keyIndex).toBe(1);
    expect(session.loopStreak).toBe(0);
  });

  it("counts today's keys, the total clears and the first not-fresh key", () => {
    const at = `${localDateKey()}T03:00:00.000Z`;
    expect([...loop24TodayClearKeys({ "0:major": { lastPracticedAt: at } })].slice(0, 1)).toEqual(["0:major"]);
    expect(loop24ClearCount({ "0:major": { count: 2 }, "9:minor": { count: 1 } })).toBe(3);
    expect(recommendedLoop24Key({})).toBe(0);
    const fresh = Object.fromEntries(LOOP24_KEYS.map((key) => [key.id, { count: 1, lastPracticedAt: at }]));
    expect(recommendedLoop24Key(fresh, Date.now(), "0:major")).toBe(1);
  });
});
