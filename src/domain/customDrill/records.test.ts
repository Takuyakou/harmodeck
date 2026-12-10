import { describe, expect, it } from "vitest";
import { MemoryPracticeStorage } from "../../features/bass-practice/infra/repository/practiceStorage";
import { CustomDrillLimitError, CustomDrillRepository, deletedSampleIds, parseCustomDrill } from "./records";
import { SAMPLE_PACKS } from "./samples";
import { CUSTOM_DRILL_APP } from "./types";

const fixedNow = () => new Date("2026-12-03T10:00:00.000Z");
let counter = 0;
const repo = (storage = new MemoryPracticeStorage()) => new CustomDrillRepository(storage, fixedNow, () => `pk-${++counter}`);
const PACK = SAMPLE_PACKS[0]!.pack;

describe("CustomDrillRepository", () => {
  it("a first open shows the samples without writing anything", async () => {
    const storage = new MemoryPracticeStorage();
    const file = await repo(storage).load();
    expect(Object.keys(file.entries)).toEqual(SAMPLE_PACKS.map((sample) => sample.id));
    expect(storage.committed).toBeUndefined();
  });

  it("adds, deletes and brings back samples; the calibration survives a delete", async () => {
    const storage = new MemoryPracticeStorage();
    const repository = repo(storage);
    const { id } = await repository.addPack({ ...PACK, title: "自分の" });
    await repository.saveCalibration({ offsetMs: -12, sdMs: 18.5, kept: 12 });
    await repository.deletePack("sample-shuffle");
    let file = await repository.deletePack(id);
    expect(Object.keys(file.entries)).toEqual(["sample-anticipation", "sample-thirds"]);
    expect(deletedSampleIds(file)).toEqual(["sample-shuffle"]);
    expect(file.calibration).toEqual({ offsetMs: -12, sdMs: 18.5, kept: 12, at: "2026-12-03T10:00:00.000Z" });
    // A reload does not seed the deleted sample again.
    expect(Object.keys((await repo(storage).load()).entries)).toEqual(["sample-anticipation", "sample-thirds"]);
    file = await repository.restoreSamples();
    expect(Object.keys(file.entries).sort()).toEqual(["sample-anticipation", "sample-shuffle", "sample-thirds"]);
    expect(deletedSampleIds(file)).toEqual([]);
    expect(JSON.parse(storage.committed!)).toMatchObject({ app: CUSTOM_DRILL_APP, fileVersion: 1, version: 1, contentVersion: 1 });
  });

  it("keeps the stages of a pack", async () => {
    const repository = repo();
    await repository.recordListened("sample-anticipation");
    const lap = { stage: 2 as const, at: "2026-12-03T10:00:00.000Z", passed: true, timingRatio: 0.9, pitchRatio: 1, meanDeviationMs: 4, sdMs: 22, misses: 1, extras: 0 };
    await repository.recordLap("sample-anticipation", lap);
    const file = await repository.recordLap("sample-anticipation", lap);
    expect(file.entries["sample-anticipation"]!.progress).toMatchObject({ passedStage: 2, last: lap });
  });

  it("refuses the 101st pack", async () => {
    const repository = repo();
    // 97 packs + the 3 samples = 100.
    for (let index = 0; index < 97; index += 1) await repository.addPack(PACK);
    await expect(repository.addPack(PACK)).rejects.toBeInstanceOf(CustomDrillLimitError);
  });

  it("keeps a future version and a broken file instead of writing over them", async () => {
    const storage = new MemoryPracticeStorage();
    await repo(storage).addPack(PACK);
    const future = { ...JSON.parse(storage.committed!), contentVersion: 2 };
    expect(parseCustomDrill(JSON.stringify(future))).toEqual({ ok: false, error: "future-version" });
    storage.committed = "{not json";
    // The backup of the earlier revision does not exist yet (one write only), so it cannot be read.
    await expect(repo(storage).load()).rejects.toThrow("Custom Drill の記録を読めません。この記録を保持しています。");
    expect(storage.committed).toBe("{not json");
  });

  it("review #26: a load that runs together with others waits its turn (the second restore of a broken file failed)", async () => {
    const storage = new MemoryPracticeStorage();
    await repo(storage).addPack(PACK);
    await repo(storage).addPack(PACK);
    storage.committed = "{not json";
    const again = repo(storage);
    await Promise.all([again.load(), again.load(), again.recordListened(SAMPLE_PACKS[0]!.id)]);
    expect(parseCustomDrill(storage.committed!).ok).toBe(true);
  });
});
