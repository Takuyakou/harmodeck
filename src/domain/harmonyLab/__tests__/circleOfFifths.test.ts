import { describe, expect, it } from "vitest";
import {
  COF_CADENCE_BASS_FINGERINGS, COF_ORDER, MAJOR_SCALE_STEPS, cofCompletion, cofScaleFingerLabels, cofStep1Guide,
  cofStep2BassFinger, cofStep2Chords, cofStep3BassFinger, cofStep3Cadence, judgeCofStep1, judgeCofStep2, judgeCofStep3,
  startCofPartial, startCofSession, COF_SCALE_FINGERINGS, cofKeyFreshness, recommendedCofKey,
} from "../circleOfFifths";
import { HarmonyLabRepository } from "../records";
import type { PracticeStorage, PracticeStoredDocument } from "../../../features/bass-practice/infra/repository/practiceRepository";

class MemoryStorage implements PracticeStorage {
  doc?: PracticeStoredDocument;
  async readCommitted() { return this.doc; }
  async listRecoveryArtifacts() { return []; }
  async commit(contents: string, _token: string, expectedRevision?: number) {
    if (expectedRevision !== undefined && expectedRevision !== this.doc?.revision) throw new Error("stale revision");
    const revision = (expectedRevision ?? 0) + 1;
    this.doc = { contents, revision, token: `t${revision}` };
    return revision;
  }
  async quarantineCommitted(): Promise<string> { throw new Error("not needed"); }
  async listBackups() { return []; }
  async readBackup(): Promise<PracticeStoredDocument> { throw new Error("not needed"); }
  async restoreBackup(): Promise<PracticeStoredDocument> { throw new Error("not needed"); }
}

/** Plays the whole 19-input pass from Step 1 (8 notes + 7 chords + 4 cadence chords). */
function playWholePass(session: ReturnType<typeof startCofSession>, stopBeforeLast = false) {
  const root = 60 + session.key;
  const notes = MAJOR_SCALE_STEPS.map((step) => root + step);
  for (const note of notes) expect(judgeCofStep1(session, note).advance).toBe(true);
  for (const chord of cofStep2Chords(session.key)) expect(judgeCofStep2(session, chord.expectedVoicing).advance).toBe(true);
  const cadence = cofStep3Cadence(session.key);
  for (let index = 0; index < cadence.length; index += 1) {
    if (stopBeforeLast && index === cadence.length - 1) break;
    expect(judgeCofStep3(session, cadence[index]!.expectedVoicing).advance).toBe(true);
  }
}

describe("P27-01 5度圏 warm-up", () => {
  it("records only a full 19-input pass, once (18 → 0, 19 → 1, 20 → 1)", async () => {
    const storage = new MemoryStorage();
    const repo = new HarmonyLabRepository(storage);
    await repo.load();

    const short = startCofSession(0, "short");
    playWholePass(short, true);
    expect(cofCompletion(short)).toBeUndefined();

    const full = startCofSession(0, "full");
    playWholePass(full);
    const completion = cofCompletion(full, "2026-11-30T00:00:00.000Z");
    expect(completion).toEqual({ sessionId: "full", key: 0, at: "2026-11-30T00:00:00.000Z" });
    expect(cofCompletion(full)).toBeUndefined(); // a second return is refused
    // a 20th input does nothing
    expect(judgeCofStep3(full, [48, 60, 64, 67]).status).toBe("waiting");

    const file = await repo.recordCofCompletion({ key: 0, sessionId: "full", completedAt: completion!.at });
    expect(file.circleOfFifthsKeys["0"]).toEqual({ count: 1, lastPracticedAt: completion!.at, lastSessionId: "full" });
  });

  it("starts at every entry point as the same fresh session (home / map / direct)", () => {
    for (const entry of ["home", "map", "direct"] as const) {
      const session = startCofSession(COF_ORDER[3]!, `${entry}-session`);
      expect(session).toMatchObject({ key: COF_ORDER[3], step: 1, subIndex: 0, sessionEligible: true, sessionId: `${entry}-session` });
      expect(session.scaleRootMidi).toBeUndefined();
    }
  });

  it("does not record a partial Step 2 / Step 3 practice", () => {
    const session = startCofSession(0, "partial");
    session.step = 2;
    startCofPartial(session, 2);
    for (const chord of cofStep2Chords(0)) judgeCofStep2(session, chord.expectedVoicing);
    for (const chord of cofStep3Cadence(0)) judgeCofStep3(session, chord.expectedVoicing);
    expect(session.sessionEligible).toBe(false);
    expect(cofCompletion(session)).toBeUndefined();
  });

  it("accepts both the four-note guide and the three-note right hand, and refuses an inversion", () => {
    const four = startCofSession(0, "four");
    four.step = 2;
    expect(cofStep2Chords(0)[0]!.expectedVoicing).toEqual([48, 60, 64, 67]);
    expect(judgeCofStep2(four, [48, 60, 64, 67]).advance).toBe(true);
    const three = startCofSession(0, "three");
    three.step = 2;
    expect(judgeCofStep2(three, [60, 64, 67]).advance).toBe(true);
    const inversion = startCofSession(0, "inversion");
    inversion.step = 2;
    const result = judgeCofStep2(inversion, [64, 67, 72]);
    expect(result.status).toBe("wrong");
    expect(result.message).toContain("最低音");
  });

  it("gives every key eight standard fingers, both hands, and starts a black key on a white thumb", () => {
    const black = [1, 3, 6, 8, 10];
    for (const key of COF_ORDER) {
      for (const hand of ["right", "left"] as const) {
        const fingers = COF_SCALE_FINGERINGS[key][hand];
        expect(fingers, `${key} ${hand}`).toHaveLength(8);
        expect(fingers.every((finger) => finger >= 1 && finger <= 5)).toBe(true);
        const root = 60 + key;
        const labels = cofScaleFingerLabels(key, root, hand);
        expect(labels.size).toBe(8);
        if (black.includes(key)) {
          const thumbIndex = fingers.indexOf(1);
          const thumbPc = (root + MAJOR_SCALE_STEPS[thumbIndex]!) % 12;
          expect(black, `${key} ${hand}: thumb on a white key`).not.toContain(thumbPc);
        }
      }
    }
    expect(cofStep1Guide(startCofSession(7, "guide"))).toEqual([55, 57, 59, 60, 62, 64, 66, 67]);
  });

  it("saves one count per session idempotently (A, A → 1; B → 2)", async () => {
    const repo = new HarmonyLabRepository(new MemoryStorage());
    await repo.load();
    const first = await repo.recordCofCompletion({ key: 7, sessionId: "A", completedAt: "2026-11-30T00:00:00.000Z" });
    const again = await repo.recordCofCompletion({ key: 7, sessionId: "A", completedAt: "2026-11-30T00:01:00.000Z" });
    expect(again.circleOfFifthsKeys["7"]).toEqual(first.circleOfFifthsKeys["7"]);
    expect(again.circleOfFifthsKeys["7"]!.count).toBe(1);
    const second = await repo.recordCofCompletion({ key: 7, sessionId: "B", completedAt: "2026-11-30T00:02:00.000Z" });
    expect(second.circleOfFifthsKeys["7"]!.count).toBe(2);
  });

  it("keeps a key's freshness marks and the recommendation in wheel order", async () => {
    const now = Date.parse("2026-11-30T00:00:00.000Z");
    expect(cofKeyFreshness(undefined, now)).toBe("none");
    expect(cofKeyFreshness({ count: 1, lastPracticedAt: "2026-11-25T00:00:00.000Z" }, now)).toBe("fresh");
    expect(cofKeyFreshness({ count: 1, lastPracticedAt: "2026-11-01T00:00:00.000Z" }, now)).toBe("stale");
    expect(recommendedCofKey({})).toBe(0);
    expect(recommendedCofKey({ "0": { count: 2, lastPracticedAt: "2026-11-29T00:00:00.000Z" }, "7": { count: 1, lastPracticedAt: "2026-11-01T00:00:00.000Z" } })).toBe(2);
  });

  // The audio ownership test lives in the Stage 4 file (harmonyLabAudio.ts is created there).
  it.todo("audio ownership: a replaced harmony-lab run never stops the new source");

  it("V410-01: Step 2 uses the key's scale left hand and Step 3 its fifths position", () => {
    for (const key of COF_ORDER) {
      expect(Array.from({ length: 7 }, (_, index) => cofStep2BassFinger(key, index)))
        .toEqual([...COF_SCALE_FINGERINGS[key].left.slice(0, 7)]);
      const cadence = Array.from({ length: 4 }, (_, index) => cofStep3BassFinger(key, index));
      expect(cadence).toEqual([...COF_CADENCE_BASS_FINGERINGS[key]]);
      expect(cadence[0]).toBe(5);
      expect(cadence[3]).toBe(5);
      // The thumb never lands on a black V: the five black-V keys are B, F♯, D♭, A♭ and E♭.
      if ([11, 6, 1, 8, 3].includes(key)) expect(cadence[2], `key ${key} black V`).toBe(2);
      else expect(cadence[2], `key ${key} white V`).toBe(1);
    }
  });
});

// V434-R1 H-34: a partial retry forgets the old tonic, and a root too high to finish the scale is refused.
describe("V434-R1 H-34 the circle-of-fifths start", () => {
  it("forgets the previous tonic on a partial retry", () => {
    const session = startCofSession(0, "partial");
    expect(judgeCofStep1(session, 60).status).toBe("pass");
    startCofPartial(session, 1);
    expect(session.scaleRootMidi).toBeUndefined();
    expect(judgeCofStep1(session, 60).status).toBe("pass");
  });

  it("refuses a root that leaves no room for the seventh degree", () => {
    const session = startCofSession(0, "high");
    // 120 is C9; the seventh degree would be 131, outside MIDI.
    expect(judgeCofStep1(session, 120)).toMatchObject({ status: "wrong", advance: false });
    expect(session.scaleRootMidi).toBeUndefined();
  });
});

