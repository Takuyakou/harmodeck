import { describe, expect, it, vi } from "vitest";
import {
  createEmptyVault,
  type VaultBackup,
  type VaultImportOptions,
  type VaultLoadResult,
  type VaultRepository,
} from "../domain/repository";
import type { VaultFile } from "../domain/types";
import { parseTextBatchBlocks, splitTextProgressionBlocks, textBatchSaveDraft } from "../domain/textBatch";
import { createVaultStore } from "./vaultStore";

/** V433 U20: the batch save goes into the Deck once, and 「取り消す」 takes exactly it back. */
class FakeRepository implements VaultRepository {
  loadResult: VaultLoadResult = { vault: createEmptyVault(), quarantine: [], created: false };
  saved: VaultFile[] = [];
  backups: VaultBackup[] = [];
  async load(): Promise<VaultLoadResult> {
    return this.loadResult;
  }
  async save(vault: VaultFile): Promise<void> {
    this.saved.push(structuredClone(vault));
  }
  async exportTo(_path: string): Promise<void> {}
  async importFrom(_path: string, _options?: VaultImportOptions): Promise<VaultLoadResult> {
    return this.loadResult;
  }
  async listBackups(): Promise<VaultBackup[]> {
    return this.backups;
  }
  async restore(_backupName: string): Promise<VaultLoadResult> {
    return this.loadResult;
  }
}

function fiveHundredDrafts() {
  const input = Array.from({ length: 500 }, (_value, index) => [
    `# 曲 ${index + 1}`,
    `Key: ${["C", "Am", "Dm", "G"][index % 4]}`,
    `BPM: ${60 + (index % 120)}`,
    `| C | G | Am | F |`,
  ].join("\n")).join("\n---\n");
  const entries = parseTextBatchBlocks(splitTextProgressionBlocks(input).blocks, { beat: "4/4" });
  return entries.map((entry) => textBatchSaveDraft(entry, { nextAction: "" })!);
}

describe("V433 U20 createIdeasFromTextProgressions", () => {
  it("adds 500 ideas in one Deck change", async () => {
    const repository = new FakeRepository();
    const store = createVaultStore({ repository, now: () => new Date("2026-12-10T00:00:00Z") });
    await store.getState().initialize();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    const result = store.getState().createIdeasFromTextProgressions(fiveHundredDrafts(), {});
    unsubscribe();
    expect(result?.ids).toHaveLength(500);
    expect(store.getState().ideas).toHaveLength(500);
    // One `applyVaultChange` = one `set`, however many ideas it carried.
    expect(listener.mock.calls.length).toBe(1);
    expect(new Set(store.getState().ideas.map((idea) => idea.id)).size).toBe(500);
    expect(store.getState().ideas[0]?.title).toBe("曲 1");
    expect(store.getState().ideas[0]?.bpm).toBe(60);
  });

  it("adds nothing when one draft is refused (all or nothing)", async () => {
    const repository = new FakeRepository();
    const store = createVaultStore({ repository, now: () => new Date("2026-12-10T00:00:00Z") });
    await store.getState().initialize();
    const drafts = fiveHundredDrafts();
    const broken = drafts.map((draft, index) => index === 250 ? { ...draft, confirmedKey: "not a key" } : draft);
    expect(store.getState().createIdeasFromTextProgressions(broken, {})).toBeUndefined();
    expect(store.getState().ideas).toHaveLength(0);
  });

  it("puts the batch in the chosen folder, and refuses nothing when the folder is unknown", async () => {
    const repository = new FakeRepository();
    const store = createVaultStore({ repository, now: () => new Date("2026-12-10T00:00:00Z") });
    await store.getState().initialize();
    const folder = store.getState().createFolder("練習");
    expect(folder.ok).toBe(true);
    const folderId = folder.ok ? folder.id : "";
    const result = store.getState().createIdeasFromTextProgressions(fiveHundredDrafts().slice(0, 2), { folderId });
    expect(result?.ids).toHaveLength(2);
    expect(store.getState().ideas.every((idea) => idea.progressionBlocks?.[0]?.folderId === folderId)).toBe(true);
    const unknown = store.getState().createIdeasFromTextProgressions(fiveHundredDrafts().slice(0, 1), { folderId: "missing" });
    expect(unknown?.ids).toHaveLength(1);
    expect(store.getState().ideas[2]?.progressionBlocks?.[0]?.folderId).toBeUndefined();
  });

  it("undo removes only the ideas nobody changed since the save", async () => {
    const repository = new FakeRepository();
    let clock = Date.parse("2026-12-10T00:00:00Z");
    const store = createVaultStore({ repository, now: () => new Date(clock) });
    await store.getState().initialize();
    const result = store.getState().createIdeasFromTextProgressions(fiveHundredDrafts().slice(0, 3), {});
    expect(result?.ideas).toHaveLength(3);
    const changed = result!.ideas[1]!;
    clock += 60_000;
    expect(store.getState().updateIdea(changed.id, { title: "直した曲" })).toBe(true);
    const undo = store.getState().removeTextBatchIdeas(result!.ideas);
    expect(undo).toEqual({ removed: 2, kept: 1 });
    expect(store.getState().ideas.map((idea) => idea.title)).toEqual(["直した曲"]);
  });

  it("estimates the 16 MiB room without changing anything", async () => {
    const repository = new FakeRepository();
    const store = createVaultStore({ repository, now: () => new Date("2026-12-10T00:00:00Z") });
    await store.getState().initialize();
    const room = store.getState().textBatchRoom(2048, 10);
    expect(room.over).toBe(false);
    expect(room.maxIdeas).toBeGreaterThan(100);
    expect(store.getState().ideas).toHaveLength(0);
  });
});
