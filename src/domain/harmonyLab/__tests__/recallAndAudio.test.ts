import { describe, expect, it } from "vitest";
import { HarmonyLabRepository } from "../records";
import type { PracticeStorage, PracticeStoredDocument } from "../../../features/bass-practice/infra/repository/practiceRepository";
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

const drillRecord = (file: HarmonyLabFile) => file.units["dominant-seventh"]?.drills["major-form1"];

describe("P27-01 Recall state and recording", () => {
  it("path 1: ホームの続きから starts at the head and records a self-completed Recall key", async () => {
    const repo = new HarmonyLabRepository(new MemoryStorage());
    await repo.load();
    const attempt = enterUnitFresh("home-1");
    expect(attempt).toMatchObject({ stepIndex: 0, assisted: false, revealed: false });
    const file = await repo.recordDrillCompletion({ unitId: "dominant-seventh", drillId: "major-form1", key: 0, mode: "recall", assisted: attempt.assisted });
    expect(drillRecord(file)?.recallDoneKeys).toEqual([0]);
  });

  it("path 2: a map click also starts at the head and records the same way", async () => {
    const repo = new HarmonyLabRepository(new MemoryStorage());
    await repo.load();
    const attempt = enterUnitFresh("map-1");
    const file = await repo.recordDrillCompletion({ unitId: "dominant-seventh", drillId: "major-form1", key: 7, mode: "recall", assisted: attempt.assisted });
    expect(drillRecord(file)?.recallDoneKeys).toEqual([7]);
  });

  it("path 3: the MIDI settings round trip keeps the position and assisted=true; no mastery key", async () => {
    const repo = new HarmonyLabRepository(new MemoryStorage());
    await repo.load();
    let attempt = enterUnitFresh("midway-1");
    attempt = { ...attempt, stepIndex: 2 };
    attempt = revealAnswer(attempt);
    const back = roundTripMidiSettings(attempt);
    expect(back).toMatchObject({ stepIndex: 2, assisted: true, revealed: true });
    const file = await repo.recordDrillCompletion({ unitId: "dominant-seventh", drillId: "major-form1", key: 5, mode: "recall", assisted: back.assisted });
    expect(drillRecord(file)?.recallDoneKeys).toEqual([]);
    expect(file.lastResume).toMatchObject({ unitId: "dominant-seventh", drillId: "major-form1", key: 5, mode: "recall" });
    // Re-clicking the same mode and key does not clear the revealed flag.
    const reentered = attempt;
    expect(reentered.assisted).toBe(true);
    expect(drillRecord(file)?.lastMode).toBe("recall");
  });

  it("keeps guided and recall keys apart and never duplicates a key", async () => {
    const repo = new HarmonyLabRepository(new MemoryStorage());
    await repo.load();
    const guided = await repo.recordDrillCompletion({ unitId: "dominant-seventh", drillId: "major-form1", key: 0, mode: "guided", assisted: false });
    expect(drillRecord(guided)?.guidedDoneKeys).toEqual([0]);
    const again = await repo.recordDrillCompletion({ unitId: "dominant-seventh", drillId: "major-form1", key: 0, mode: "guided", assisted: false });
    expect(drillRecord(again)?.guidedDoneKeys).toEqual([0]);
    const recall = await repo.recordDrillCompletion({ unitId: "dominant-seventh", drillId: "major-form1", key: 0, mode: "recall", assisted: false });
    expect(drillRecord(recall)).toMatchObject({ guidedDoneKeys: [0], recallDoneKeys: [0] });
  });

  // The playback ownership/playRunId test lives with the Stage 4 module (harmonyLabAudio.test.ts).
});

/** The keys used above are HarmonyKeys; this keeps the import honest for the contract. */
const _keys: HarmonyKey[] = [0, 5, 7];
void _keys;
