// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import type { DeckExportPlan } from "./deckExport";
import { openLastDeckExportFolder, writeDeckExport, type DeckExportDependencies } from "./deckExportService";

const plan: DeckExportPlan = {
  files: [
    { relativePath: "harmodeck-progressions.json", contents: "{}\n", encoding: "utf8" },
    { relativePath: "midi/Jazz/進行.mid", contents: "MThk", encoding: "base64" },
  ],
  json: "{}\n",
  total: 1,
  midiSkipped: 0,
};

function dependencies(overrides: Partial<DeckExportDependencies> = {}): DeckExportDependencies {
  return {
    chooseDirectory: vi.fn(async () => "D:\\書き出し"),
    write: vi.fn(async (parentDir, files) => ({
      folderPath: `${parentDir}\\HarmoDeck 書き出し 2026-12-10 1200`,
      fileCount: files.length,
      totalBytes: 3,
    })),
    openLastFolder: vi.fn(async () => undefined),
    ...overrides,
  };
}

describe("V433 U18 deck export service", () => {
  it("does nothing when the person cancels the folder picker", async () => {
    const deps = dependencies({ chooseDirectory: vi.fn(async () => null) });
    const outcome = await writeDeckExport(plan, deps);

    expect(outcome).toEqual({ status: "cancelled" });
    expect(deps.write).not.toHaveBeenCalled();
  });

  it("writes the plan's files into the chosen folder", async () => {
    const deps = dependencies();
    const outcome = await writeDeckExport(plan, deps);

    expect(deps.write).toHaveBeenCalledWith("D:\\書き出し", plan.files);
    expect(outcome).toEqual({
      status: "written",
      result: { folderPath: "D:\\書き出し\\HarmoDeck 書き出し 2026-12-10 1200", fileCount: 2, totalBytes: 3 },
    });
  });

  it("lets a write error reach the screen", async () => {
    const deps = dependencies({ write: vi.fn(async () => { throw new Error("書き出しに失敗しました"); }) });

    await expect(writeDeckExport(plan, deps)).rejects.toThrow("書き出しに失敗しました");
  });

  it("opens the folder the export made (the Rust command remembers it)", async () => {
    const deps = dependencies();
    await openLastDeckExportFolder(deps);

    expect(deps.openLastFolder).toHaveBeenCalledTimes(1);
  });
});
