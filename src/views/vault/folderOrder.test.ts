import { describe, it, expect } from "vitest";
import { moveVaultFolder, orderedVaultFolders, parseFolderOrder } from "./folderOrder";

const a = { id: "stable-a", name: "A", createdAt: "2026-12-01" };
const b = { id: "stable-b", name: "B", createdAt: "2026-11-01" };
const c = { id: "stable-c", name: "C", createdAt: "2026-10-01" };

describe("R6 device-local folder order", () => {
  it("falls back to alphabetical and changes only the requested adjacent rank", () => {
    const folders = [b, c, a];
    const ordered = orderedVaultFolders(folders, []);
    expect(ordered).toEqual([a, b, c]);
    expect(moveVaultFolder(ordered, b.id, -1)).toEqual([b.id, a.id, c.id]);
    expect(moveVaultFolder(ordered, a.id, -1)).toBeUndefined();
    expect(moveVaultFolder(ordered, c.id, 1)).toBeUndefined();
    expect(moveVaultFolder(ordered, "missing", 1)).toBeUndefined();
    expect(folders).toEqual([b, c, a]);
  });

  it("preserves order through rename, ignores restored/deleted unknown IDs and appends new folders", () => {
    const renamed = { ...b, name: "Z", createdAt: "1900-01-01" };
    expect(orderedVaultFolders([c, a, renamed], [b.id, "deleted", a.id])).toEqual([renamed, a, c]);
    expect(orderedVaultFolders([c, a], [b.id, a.id])).toEqual([a, c]);
  });

  it("discards corrupt storage, invalid values and duplicate IDs", () => {
    expect(parseFolderOrder("{")).toEqual([]);
    expect(parseFolderOrder('{"folders": []}')).toEqual([]);
    expect(parseFolderOrder('["stable-b",0,"  ","stable-b","stable-a"]')).toEqual([b.id, a.id]);
  });
});
