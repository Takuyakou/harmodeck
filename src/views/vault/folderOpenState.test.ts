// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { loadOpenFolders, saveOpenFolders } from "./folderOpenState";

describe("P26 C5: the folder-open memory", () => {
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("round-trips the open ids and ignores a broken value", () => {
    saveOpenFolders(new Set(["folder-a", "folder-b"]));
    expect([...loadOpenFolders()]).toEqual(["folder-a", "folder-b"]);
    localStorage.setItem("loop-vault:vault-folders-open:v1", "{not json");
    expect(loadOpenFolders().size).toBe(0);
    localStorage.setItem("loop-vault:vault-folders-open:v1", JSON.stringify([1, "folder-a", null]));
    expect([...loadOpenFolders()]).toEqual(["folder-a"]);
  });

  it("never throws when storage is unavailable", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked"); });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
    expect(loadOpenFolders().size).toBe(0);
    expect(() => saveOpenFolders(new Set(["x"]))).not.toThrow();
  });
});
