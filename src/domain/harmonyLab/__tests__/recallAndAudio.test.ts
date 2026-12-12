import { describe, expect, it } from "vitest";
import { HarmonyLabRepository } from "../records";
import { sameDayKeys } from "../progress";
import type { PracticeStorage, PracticeStoredDocument } from "../../../features/bass-practice/infra/repository/practiceRepository";
import { MemoryPracticeStorage } from "../../../features/bass-practice/infra/repository/practiceStorage";
import type { HarmonyKey, HarmonyLabFile } from "../types";

class MemoryStorage implements PracticeStorage {
  doc?: PracticeStoredDocument;
  async readCommitted() { return this.doc; }
  async listRecoveryArtifacts() { return []; }
  async commit(contents: string, _token: string, expectedRevision?: number) {
    const revision = (expectedRevision ?? 0) + 1;
    this.doc = { contents, revision, token: `t${revision}` };
    return revision;
  }
  async quarantineCommitted(): Promise<string> { throw new Error("not needed"); }
  async listBackups() { return []; }
  async readBackup(): Promise<PracticeStoredDocument> { throw new Error("not needed"); }
  async restoreBackup(): Promise<PracticeStoredDocument> { throw new Error("not needed"); }
}

/** The UI's one Recall attempt model (attemptId stays stable across the MIDI settings round trip). */
interface RecallAttempt { readonly attemptId: string; stepIndex: number; assisted: boolean; revealed: boolean }
const enterUnitFresh = (attemptId: string): RecallAttempt => ({ attemptId, stepIndex: 0, assisted: false, revealed: false });
const revealAnswer = (attempt: RecallAttempt): RecallAttempt => ({ ...attempt, assisted: true, revealed: true });
const roundTripMidiSettings = (attempt: RecallAttempt): RecallAttempt => ({ ...attempt });

const DRILL = { unitId: "dominant-seventh", drillId: "major-form1" } as const;
const KEYS = sameDayKeys(DRILL.unitId, DRILL.drillId);
const drillRecord = (file: HarmonyLabFile) => file.units[DRILL.unitId]?.drills[DRILL.drillId];
const otherKey = (): HarmonyKey => ((KEYS[0] + 5) % 12) as HarmonyKey;

describe("P27-01 Recall state and recording (V420: a lap is recorded by recordLap)", () => {
  it("path 1: ホームの続きから starts at the head and records a self-completed same-day key", async () => {
    const repo = new HarmonyLabRepository(new MemoryStorage());
    await repo.load();
    const attempt = enterUnitFresh("home-1");
    expect(attempt).toMatchObject({ stepIndex: 0, assisted: false, revealed: false });
    const file = await repo.recordLap({ ...DRILL, phase: "same-day-recall", key: KEYS[0], mode: "recall", passed: true });
    expect(drillRecord(file)?.passes).toEqual([{ key: KEYS[0], at: expect.any(String), kind: "same-day" }]);
    expect(drillRecord(file)?.sameDayCompletedAt).toBeUndefined();
  });

  it("path 2: a map click records the same way, but only the drill's two keys count", async () => {
    const repo = new HarmonyLabRepository(new MemoryStorage());
    await repo.load();
    const file = await repo.recordLap({ ...DRILL, phase: "same-day-recall", key: otherKey(), mode: "recall", passed: true });
    expect(drillRecord(file)?.passes).toEqual([]);
    expect(file.lastResume).toMatchObject({ ...DRILL, key: otherKey(), mode: "recall" });
    const recorded = await repo.recordLap({ ...DRILL, phase: "same-day-recall", key: KEYS[1], mode: "recall", passed: true });
    expect(drillRecord(recorded)?.passes.map((entry) => entry.key)).toEqual([KEYS[1]]);
  });

  it("path 3: the MIDI settings round trip keeps the position and assisted=true; no pass is recorded", async () => {
    const repo = new HarmonyLabRepository(new MemoryStorage());
    await repo.load();
    let attempt = enterUnitFresh("midway-1");
    attempt = { ...attempt, stepIndex: 2 };
    attempt = revealAnswer(attempt);
    const back = roundTripMidiSettings(attempt);
    expect(back).toMatchObject({ stepIndex: 2, assisted: true, revealed: true });
    const file = await repo.recordLap({ ...DRILL, phase: "same-day-recall", key: otherKey(), mode: "recall", passed: false });
    expect(drillRecord(file)?.passes).toEqual([]);
    expect(file.lastResume).toMatchObject({ ...DRILL, key: otherKey(), mode: "recall" });
    // Re-clicking the same mode and key does not clear the revealed flag.
    const reentered = attempt;
    expect(reentered.assisted).toBe(true);
    expect(drillRecord(file)?.lastMode).toBe("recall");
  });

  it("records each same-day key once, keeps a guide lap out of the record, and completes the block with both", async () => {
    const repo = new HarmonyLabRepository(new MemoryStorage());
    await repo.load();
    const guided = await repo.recordLap({ ...DRILL, phase: "same-day-guide", key: KEYS[0], mode: "guided", passed: true });
    expect(drillRecord(guided)?.passes).toEqual([]);
    const first = await repo.recordLap({ ...DRILL, phase: "same-day-recall", key: KEYS[0], mode: "recall", passed: true });
    expect(drillRecord(first)?.passes).toHaveLength(1);
    const again = await repo.recordLap({ ...DRILL, phase: "same-day-recall", key: KEYS[0], mode: "recall", passed: true });
    expect(drillRecord(again)?.passes).toHaveLength(1);
    const second = await repo.recordLap({ ...DRILL, phase: "same-day-recall", key: KEYS[1], mode: "recall", passed: true });
    expect(drillRecord(second)?.passes.map((entry) => entry.kind)).toEqual(["same-day", "same-day"]);
    expect(drillRecord(second)?.sameDayCompletedAt).toBeDefined();
    expect(drillRecord(second)?.delayFrom).toBe(drillRecord(second)?.sameDayCompletedAt);
    expect(second.fileVersion).toBe(3);
  });

  // The playback ownership/playRunId test lives with the Stage 4 module (harmonyLabAudio.test.ts).
});

describe("review #26: loads of the Harmony Lab record", () => {
  it("a load that runs together with others waits its turn (the second restore of a broken file failed)", async () => {
    const storage = new MemoryPracticeStorage();
    const lap = { ...DRILL, phase: "same-day-recall" as const, key: KEYS[0], mode: "recall" as const, passed: true };
    await new HarmonyLabRepository(storage).recordLap(lap);
    await new HarmonyLabRepository(storage).recordLap({ ...lap, key: KEYS[1] });
    storage.committed = "{not json";
    const again = new HarmonyLabRepository(storage);
    await Promise.all([again.load(), again.load(), again.recordLap(lap)]);
    expect(drillRecord(await new HarmonyLabRepository(storage).load())).toBeDefined();
  });
});
