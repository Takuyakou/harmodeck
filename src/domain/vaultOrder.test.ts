import { describe, expect, it } from "vitest";
import type { SavedProgressionBlock, SongIdea } from "./types";
import { compareVaultOrder, normalizeVaultOrder, placeAtGroupEnd, placeInVaultOrder } from "./vaultOrder";

const block = (id: string, day: number, extra: Partial<SavedProgressionBlock> = {}): SavedProgressionBlock => ({
  id, summaryText: id, chords: [], tags: [], analyzerVersion: "test",
  capturedAt: `2026-11-${String(day).padStart(2, "0")}T00:00:00.000Z`, ...extra,
});
const idea = (id: string, blocks: SavedProgressionBlock[]): SongIdea => ({
  id, title: id, moods: [], status: "idea", nextAction: { text: "", updatedAt: "2026-11-01T00:00:00.000Z" },
  chordMemo: "", references: [], assets: [], progressionBlocks: blocks, statusHistory: [],
  createdAt: "2026-11-01T00:00:00.000Z", updatedAt: "2026-11-01T00:00:00.000Z",
});
const order = (ideas: SongIdea[]) => ideas.flatMap((entry) => entry.progressionBlocks ?? [])
  .sort(compareVaultOrder).map((entry) => entry.id);
const key = (blockId: string) => ({ ideaId: "i", blockId });

describe("P26 C8 vaultOrder (自分で並べた順)", () => {
  it("never ordered: the 新しい順 order, and the file is left as it was", () => {
    const ideas = [idea("i", [block("a", 1), block("b", 3), block("c", 2)])];
    expect(order(ideas)).toEqual(["b", "c", "a"]);
    expect(normalizeVaultOrder(ideas)).toBe(ideas);
  });

  it("moves a progression before / after another and ranks every progression", () => {
    const ideas = [idea("i", [block("a", 1), block("b", 3), block("c", 2)])];
    const moved = placeInVaultOrder(ideas, key("a"), key("b"), "before");
    expect(order(moved)).toEqual(["a", "b", "c"]);
    expect(moved[0]!.progressionBlocks!.map((entry) => entry.vaultOrder)).toEqual([0, 1, 2]);
    expect(order(placeInVaultOrder(moved, key("a"), key("c"), "after"))).toEqual(["b", "c", "a"]);
    // Onto itself: nothing changes.
    expect(order(placeInVaultOrder(moved, key("b"), key("b"), "after"))).toEqual(["a", "b", "c"]);
  });

  it("a newly saved progression (no rank yet) goes on top, also on top of its folder", () => {
    const folder = "f";
    const ordered = [idea("i", [block("a", 1, { vaultOrder: 0 }), block("b", 2, { vaultOrder: 1, folderId: folder }), block("c", 3, { vaultOrder: 2, folderId: folder })])];
    const saved = [{ ...ordered[0]!, progressionBlocks: [...ordered[0]!.progressionBlocks!, block("new", 4, { folderId: folder })] }];
    expect(order(saved)).toEqual(["new", "a", "b", "c"]);
    const inFolder = order(saved).filter((id) => saved[0]!.progressionBlocks!.find((entry) => entry.id === id)?.folderId === folder);
    expect(inFolder).toEqual(["new", "b", "c"]);
  });

  it("on load, missing and repeated ranks are renumbered in the shown order", () => {
    const ideas = [idea("i", [block("a", 1, { vaultOrder: 5 }), block("b", 2, { vaultOrder: 5 }), block("c", 3), block("d", 4, { vaultOrder: 1 })])];
    const normalized = normalizeVaultOrder(ideas);
    expect(order(normalized)).toEqual(["c", "d", "b", "a"]);
    expect(Object.fromEntries(normalized[0]!.progressionBlocks!.map((entry) => [entry.id, entry.vaultOrder]))).toEqual({ c: 0, d: 1, b: 2, a: 3 });
    expect(normalizeVaultOrder(normalized)).toBe(normalized);
  });

  it("moved to a folder: goes after the folder's last progression", () => {
    const ideas = [idea("i", [
      block("a", 1, { vaultOrder: 0 }),
      block("b", 2, { vaultOrder: 1, folderId: "f" }),
      block("c", 3, { vaultOrder: 2 }),
      block("d", 4, { vaultOrder: 3, folderId: "f" }),
      block("e", 5, { vaultOrder: 4 }),
    ])];
    const intoFolder = ideas.map((entry) => ({ ...entry, progressionBlocks: entry.progressionBlocks!.map((item) => item.id === "a" ? { ...item, folderId: "f" } : item) }));
    expect(order(placeAtGroupEnd(intoFolder, key("a"), (item) => item.folderId === "f"))).toEqual(["b", "c", "d", "a", "e"]);
  });
});
