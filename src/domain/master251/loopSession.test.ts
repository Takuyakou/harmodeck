import { describe, expect, it } from "vitest";
import type { CellKey, MasterCell } from "./model";
import { withCells } from "./model";
import { quantizeMasterBpm, recordAttempt } from "./policy";
import {
  Master251LoopSession, lapRecordDecision, LOOP_BEATS,
  type LoopKeyTarget, type LoopLap,
} from "./loopSession";

const II = [60, 64, 67];
const V = [62, 65, 69];
const I = [60, 64, 65];
const II2 = [61, 65, 68];
const V2 = [63, 66, 70];
const I2 = [61, 65, 66];

const target = (key: number, chords: [number[], number[], number[]] = [II, V, I]): LoopKeyTarget =>
  ({ cell: `A:${key}` as CellKey, notes: [chords[0], chords[1], chords[2]] });

const keys = (count: number): LoopKeyTarget[] =>
  Array.from({ length: count }, (_, index) => index % 2 === 0 ? target(index, [II, V, I]) : target(index, [II2, V2, I2]));

/** One look at the ear's position; the third call gives the settler its 60 ms and asks again. */
function look(session: Master251LoopSession, beat: number, atMs: number, held: readonly number[]) {
  return session.update({ beat, atMs, held });
}
function hitAt(session: Master251LoopSession, beat: number, held: readonly number[]) {
  look(session, beat, beat * 750, []);
  look(session, beat + 0.1, beat * 750 + 50, held);
  return look(session, beat + 0.3, beat * 750 + 150, held);
}

const cellOf = (id = "A:0" as CellKey, store = withCells(undefined)): MasterCell => store.cells[id]!;
const lap = (overrides: Partial<LoopLap> = {}): LoopLap => ({
  cell: "A:0" as CellKey, keyIndex: 0, pass: 0, hit: [true, true, true], anyHit: true, allHit: true,
  answerShown: false, recallSec: 0.23, bpm: 80, ...overrides,
});

describe("P29-01 the 8-beat loop", () => {
  it("counts eight beats, switches the key at the next head, and keeps the last two beats of I for the move", () => {
    const session = new Master251LoopSession({ keys: keys(2), bpm: 80, guide: "chord" });
    expect(LOOP_BEATS).toBe(8);
    const start = session.update({ beat: 0, atMs: 0, held: [] });
    expect(start.keyIndex).toBe(0);
    expect(start.degree).toBe("ii");
    expect(start.inPreparation).toBe(false);
    const late = session.update({ beat: 5.9, atMs: 100, held: [] });
    expect(late.keyIndex).toBe(0);
    expect(late.degree).toBe("I");
    const preparation = session.update({ beat: 6.2, atMs: 200, held: [] });
    expect(preparation.inPreparation).toBe(true);
    const next = session.update({ beat: 8, atMs: 300, held: [] });
    expect(next.keyIndex).toBe(1);
    expect(next.degree).toBe("ii");
    expect(next.pass).toBe(0);
    expect(next.lap?.hit).toEqual([false, false, false]);
    const second = session.update({ beat: 16, atMs: 400, held: [] });
    expect(second.keyIndex).toBe(0);
    expect(second.pass).toBe(1);
  });

  it("turns one key's three chords into one lap with the actual BPM and the recall seconds", () => {
    const session = new Master251LoopSession({ keys: keys(1), bpm: 80, guide: "chord" });
    look(session, 0, 0, []);
    let out = hitAt(session, 0, II);
    expect(out.hits).toEqual([true, false, false]);
    out = hitAt(session, 2, V);
    expect(out.hits).toEqual([true, true, false]);
    out = hitAt(session, 4, I);
    expect(out.hits).toEqual([true, true, true]);
    const end = look(session, 8, 8000, []);
    expect(end.lap).toBeDefined();
    expect(end.lap!.allHit).toBe(true);
    expect(end.lap!.anyHit).toBe(true);
    expect(end.lap!.bpm).toBe(80);
    // ii settled 0.3 beats after the head: 0.3 × 750 ms = 0.225 s, rounded to two places.
    expect(end.lap!.recallSec).toBe(0.23);
  });

  it("lets a corrected chord inside the same window pass and names the wrong one", () => {
    const session = new Master251LoopSession({ keys: keys(1), bpm: 80, guide: "chord" });
    look(session, 0.1, 75, [61, 65, 68]);
    const error = look(session, 0.3, 225, [61, 65, 68]);
    expect(error.hits[0]).toBe(false);
    expect(error.error).toContain("余分な音");
    look(session, 0.5, 375, II);
    const settled = look(session, 0.7, 525, II);
    expect(settled.hits[0]).toBe(true);
    expect(settled.error).toBeUndefined();
  });

  it("does not count a chord before its window opens", () => {
    const session = new Master251LoopSession({ keys: keys(1), bpm: 80, guide: "chord" });
    look(session, 6.4, 4800, II2);
    const out = session.update({ beat: 6.6, atMs: 4950, held: II2 });
    expect(out.hits).toEqual([false, false, false]);
    expect(out.inPreparation).toBe(true);
  });

  it("forgives the previous chord's late release for 220 ms into the next window", () => {
    const session = new Master251LoopSession({ keys: keys(1), bpm: 80, guide: "chord" });
    hitAt(session, 0, II);
    // V's head at beat 2; the keys of ii are still held 0.1 beat (75 ms) into V's early window.
    look(session, 1.5, 1125, II);
    look(session, 1.6, 1200, [...II, ...V]);
    const out = session.update({ beat: 1.7, atMs: 1275, held: [...II, ...V] });
    expect(out.hits[1]).toBe(true);
  });

  it("does not call an untouched window a miss, but still reports a window that was played and left unsettled", () => {
    // 放置: one whole key (8 beats) with no key pressed — no tick may report an error.
    const idle = new Master251LoopSession({ keys: keys(1), bpm: 80, guide: "chord" });
    const errors: (string | undefined)[] = [];
    for (let step = 0; step <= 8; step += 0.25) {
      errors.push(idle.update({ beat: step, atMs: Math.round(step * 750), held: [] }).error);
    }
    expect(errors.every((error) => error === undefined)).toBe(true);

    // 触ったのに揃わない: one wrong note in ii, then the window closes — that is still a miss.
    const missed = new Master251LoopSession({ keys: keys(1), bpm: 80, guide: "chord" });
    missed.update({ beat: 0, atMs: 0, held: [] });
    missed.update({ beat: 0.2, atMs: 150, held: [61] });
    const closing = missed.update({ beat: 2, atMs: 1_500, held: [] });
    expect(closing.error).toBe("2拍の中で和音がそろいませんでした");
  });

  it("keeps the last two beats of I free: the next key's ii can only land in its own early window", () => {
    const session = new Master251LoopSession({ keys: keys(1), bpm: 80, guide: "chord" });
    look(session, 6.4, 4800, II);
    const out = session.update({ beat: 6.6, atMs: 4950, held: II });
    expect(out.hits).toEqual([false, false, false]);
    // The early window of the next pass opens at 7.5.
    look(session, 7.5, 5625, []);
    look(session, 7.6, 5700, II);
    look(session, 7.8, 5850, II);
    const finished = session.update({ beat: 8.0, atMs: 6000, held: II });
    expect(finished.lap?.hit).toEqual([false, false, false]);
    const next = session.update({ beat: 8.2, atMs: 6150, held: II });
    expect(next.hits[0]).toBe(true);
  });

  it("abandons the key being played on a pause, and carries nothing into the record", () => {
    const session = new Master251LoopSession({ keys: keys(1), bpm: 80, guide: "chord" });
    hitAt(session, 0, II);
    hitAt(session, 2, V);
    session.abandon();
    const end = session.update({ beat: 8, atMs: 8000, held: [] });
    expect(end.lap).toBeUndefined();
    // The next pass is a fresh lap.
    const next = session.update({ beat: 16, atMs: 16000, held: [] });
    expect(next.lap).toBeDefined();
  });

  it("follows the transport when it loops back and still completes the key it left", () => {
    const session = new Master251LoopSession({ keys: keys(1), bpm: 80, guide: "chord" });
    hitAt(session, 0, II);
    look(session, 5.9, 4425, []);
    // The transport restarts the 8-beat loop: the raw beat drops back to the top.
    const wrapped = session.update({ beat: 0.2, atMs: 5000, held: [] });
    expect(wrapped.pass).toBe(1);
    expect(wrapped.lap).toBeDefined();
    expect(wrapped.lap!.hit[0]).toBe(true);
  });
});

describe("P29-01 the recording table", () => {
  it("passes a hinted success as a learn attempt, and never passes a hinted miss", () => {
    expect(lapRecordDecision(lap({ answerShown: true }), cellOf())).toEqual({ ok: true, usedHint: true, mode: "learn" });
    expect(lapRecordDecision(lap({ answerShown: true, allHit: false }), cellOf())).toBeUndefined();
  });

  it("drops a hinted-free lap with no chord at all", () => {
    expect(lapRecordDecision(lap({ hit: [false, false, false], anyHit: false, allHit: false }), cellOf())).toBeUndefined();
  });

  it("passes a hinted-free success with the cell's own mode, and a partial lap as a miss", () => {
    expect(lapRecordDecision(lap(), cellOf())).toEqual({ ok: true, usedHint: false, mode: "learn" });
    const learning = { ...cellOf(), status: "learning" as const };
    expect(lapRecordDecision(lap(), learning)).toEqual({ ok: true, usedHint: false, mode: "recall" });
    expect(lapRecordDecision(lap({ hit: [true, false, false], allHit: false }), learning)).toEqual({ ok: false, usedHint: false, mode: "recall" });
    expect(lapRecordDecision(lap(), { ...learning, currentBpm: 60 })).toEqual({ ok: true, usedHint: false, mode: "tempo" });
  });

  it("lets a new cell reach 合格 on its second hinted-free lap (the first is only learning)", () => {
    const cell = cellOf();
    const attempt = { at: "2026-12-01T00:00:00.000Z", ok: true, usedHint: false, recallSec: 0.23, bpm: 80 };
    const first = lapRecordDecision(lap(), cell)!;
    const afterFirst = recordAttempt(cell, { ...attempt, usedHint: first.usedHint }, first.mode);
    expect(afterFirst.status).toBe("learning");
    const second = lapRecordDecision(lap(), afterFirst)!;
    expect(second.mode).toBe("recall");
    const afterSecond = recordAttempt(afterFirst, { ...attempt, at: "2026-12-02T00:00:00.000Z", usedHint: second.usedHint }, second.mode);
    expect(afterSecond.status).toBe("passed");
    expect(afterSecond.learnedAt).toBe("2026-12-02T00:00:00.000Z");
  });

  it("marks every lap of the keys guide as an answer-shown lap", () => {
    const session = new Master251LoopSession({ keys: keys(1), bpm: 80, guide: "keys" });
    hitAt(session, 0, II);
    hitAt(session, 2, V);
    hitAt(session, 4, I);
    const end = session.update({ beat: 8, atMs: 8000, held: [] });
    expect(end.lap!.answerShown).toBe(true);
    expect(lapRecordDecision(end.lap!, cellOf())).toEqual({ ok: true, usedHint: true, mode: "learn" });
  });

  it("review #27 (30): a lap whose BPM changed mid-way is not recorded; the next lap is", () => {
    const session = new Master251LoopSession({ keys: keys(1), bpm: 60, guide: "chord" });
    hitAt(session, 0, II);
    hitAt(session, 2, V);
    hitAt(session, 4, I);
    session.update({ beat: 6.5, atMs: 6500, held: [] });
    session.setBpm(80);
    const end = session.update({ beat: 8, atMs: 8000, held: [] });
    expect(end.lap!.bpmChanged).toBe(true);
    expect(lapRecordDecision(end.lap!, cellOf())).toBeUndefined();
    session.setBpm(80);
    hitAt(session, 8, II);
    hitAt(session, 10, V);
    hitAt(session, 12, I);
    const next = session.update({ beat: 16, atMs: 16000, held: [] });
    expect(next.lap!.bpmChanged).toBeUndefined();
    expect(next.lap!.bpm).toBe(80);
    expect(lapRecordDecision(next.lap!, cellOf())).toEqual({ ok: true, usedHint: false, mode: "learn" });
  });

  it("counts a lap where the answer was shown mid-way as a hinted lap", () => {
    const session = new Master251LoopSession({ keys: keys(1), bpm: 80, guide: "chord" });
    hitAt(session, 0, II);
    session.markAnswerShown();
    hitAt(session, 2, V);
    hitAt(session, 4, I);
    const end = session.update({ beat: 8, atMs: 8000, held: [] });
    expect(end.lap!.answerShown).toBe(true);
    expect(lapRecordDecision(end.lap!, cellOf())).toEqual({ ok: true, usedHint: true, mode: "learn" });
  });
});

describe("P29-01 BPM rounding", () => {
  it("keeps the five-step record ladder while the slider stays free", () => {
    expect(quantizeMasterBpm(80)).toBe(80);
    expect(quantizeMasterBpm(140)).toBe(80);
    expect(quantizeMasterBpm(88)).toBe(80);
    expect(quantizeMasterBpm(79)).toBe(70);
    expect(quantizeMasterBpm(70)).toBe(70);
    expect(quantizeMasterBpm(65)).toBe(60);
    expect(quantizeMasterBpm(40)).toBe(40);
    expect(quantizeMasterBpm(39)).toBe(40);
    expect(quantizeMasterBpm(10)).toBe(40);
  });
});
