import { describe, expect, it } from "vitest";
import { MemoryPracticeStorage } from "../../../features/bass-practice/infra/repository/practiceStorage";
import { HarmonyLabRepository, parseHarmonyLab } from "../records";

const V3 = {
  app: "loopvault-harmony-lab",
  fileVersion: 3,
  version: 1,
  contentVersion: 1,
  revision: 4,
  units: {},
  circleOfFifthsKeys: {},
  tenTriadKeys: { 0: { count: 1, lastPracticedAt: "2026-12-01T00:00:00.000Z" } },
};

describe("V440-U2 loop records", () => {
  it("reads a version 3 file without loop24Keys as an empty map, not as a broken file", () => {
    const parsed = parseHarmonyLab(JSON.stringify(V3));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.file.fileVersion).toBe(3);
    expect(parsed.file.loop24Keys).toEqual({});
    expect(parsed.file.tenTriadKeys["0"]?.count).toBe(1);
  });

  it("adds loop24Keys to a v2 file while keeping the older records", () => {
    const parsed = parseHarmonyLab(JSON.stringify({ ...V3, fileVersion: 2, tenTriadKeys: undefined }));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.file.loop24Keys).toEqual({});
    expect(parsed.file.tenTriadKeys).toEqual({});
  });

  it("counts one key pass per session and remembers the last key", async () => {
    const repo = new HarmonyLabRepository(new MemoryPracticeStorage());
    await repo.load();
    const first = await repo.recordLoop24KeyCompletion({ keyId: "0:major", sessionId: "a", completedAt: "2026-12-12T00:10:00.000Z" });
    expect(first.loop24Keys["0:major"]).toMatchObject({ count: 1, lastPracticedAt: "2026-12-12T00:10:00.000Z" });
    expect(first.loop24LastKeyId).toBe("0:major");
    const again = await repo.recordLoop24KeyCompletion({ keyId: "0:major", sessionId: "a", completedAt: "2026-12-12T00:11:00.000Z" });
    expect(again.loop24Keys["0:major"]?.count).toBe(1);
    const second = await repo.recordLoop24KeyCompletion({ keyId: "9:minor", sessionId: "a", completedAt: "2026-12-12T00:12:00.000Z" });
    expect(second.loop24Keys["9:minor"]?.count).toBe(1);
  });
});
