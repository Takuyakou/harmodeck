import { describe, expect, it } from "vitest";
import { MemoryPracticeStorage } from "../../../features/bass-practice/infra/repository/practiceStorage";
import { HarmonyLabRepository, parseHarmonyLab } from "../records";

const V2 = {
  app: "loopvault-harmony-lab",
  fileVersion: 2,
  version: 1,
  contentVersion: 1,
  revision: 4,
  units: {},
  circleOfFifthsKeys: { 0: { count: 2, lastPracticedAt: "2026-12-01T00:00:00.000Z" } },
  circleOfFifthsLastKey: 0,
};

describe("V440 ten-triad records", () => {
  it("moves a v2 file to v3 with an empty ten-triad map, keeping everything else", () => {
    const parsed = parseHarmonyLab(JSON.stringify(V2));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.file.fileVersion).toBe(3);
    expect(parsed.file.tenTriadKeys).toEqual({});
    expect(parsed.file.circleOfFifthsKeys["0"]?.count).toBe(2);
  });

  it("rejects a future version instead of rewriting it", () => {
    expect(parseHarmonyLab(JSON.stringify({ ...V2, fileVersion: 4 })).ok).toBe(false);
    // V5.0.1 review D4-M01: a newer contentVersion alone is a future file, not invalid-shape (which restores a backup).
    expect(parseHarmonyLab(JSON.stringify({ ...V2, fileVersion: 3, contentVersion: 2 }))).toEqual({ ok: false, error: "future-version" });
  });

  it("counts one ten-triad pass per session and stores the key", async () => {
    const repo = new HarmonyLabRepository(new MemoryPracticeStorage());
    await repo.load();
    const first = await repo.recordTenTriadCompletion({ key: 3, sessionId: "a", completedAt: "2026-12-12T00:10:00.000Z" });
    expect(first.tenTriadKeys["3"]).toMatchObject({ count: 1, lastPracticedAt: "2026-12-12T00:10:00.000Z" });
    expect(first.tenTriadLastKey).toBe(3);
    const again = await repo.recordTenTriadCompletion({ key: 3, sessionId: "a", completedAt: "2026-12-12T00:11:00.000Z" });
    expect(again.tenTriadKeys["3"]?.count).toBe(1);
    const second = await repo.recordTenTriadCompletion({ key: 3, sessionId: "b", completedAt: "2026-12-12T00:12:00.000Z" });
    expect(second.tenTriadKeys["3"]?.count).toBe(2);
  });
});
