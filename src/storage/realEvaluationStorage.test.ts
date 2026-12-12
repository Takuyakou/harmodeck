import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MIDI_INTAKE_LIMITS } from "../security/intakeBudgets";
import type { SongIdea } from "../domain/types";
import { MAX_LOCAL_MIDI_SOURCE_ASSETS, openRealEvaluationFolder, rebuildLocalMidiSourceIndex } from "./realEvaluationStorage";

const fs = vi.hoisted(() => ({
  BaseDirectory: { AppData: 14 },
  exists: vi.fn(),
  mkdir: vi.fn(),
  readFile: vi.fn(),
  remove: vi.fn(),
  stat: vi.fn(),
  writeTextFile: vi.fn(),
}));

vi.mock("@tauri-apps/plugin-fs", () => fs);
const opener = vi.hoisted(() => ({ openPath: vi.fn() }));
vi.mock("@tauri-apps/plugin-opener", () => opener);
vi.mock("@tauri-apps/api/path", async () => {
  const { posix } = await import("node:path");
  // Tauri's appDataDir has no trailing separator; join puts one in, as the real command does.
  return { appDataDir: vi.fn(async () => "/data/app"), join: vi.fn(async (...parts: string[]) => posix.join(...parts)) };
});

function ideaWithMidi(path: string): SongIdea {
  return { assets: [{ id: "asset-1", type: "midi", path }] } as unknown as SongIdea;
}

describe("rebuildLocalMidiSourceIndex", () => {
  beforeEach(() => {
    vi.stubGlobal("window", { __TAURI_INTERNALS__: {} });
    for (const mock of [fs.exists, fs.mkdir, fs.readFile, fs.remove, fs.stat, fs.writeTextFile]) mock.mockReset();
  });
  afterEach(() => vi.unstubAllGlobals());

  // review #17: the file was read whole before its size was known.
  it("checks the size before reading and leaves out a file over the MIDI limit", async () => {
    fs.stat.mockResolvedValue({ isFile: true, size: MIDI_INTAKE_LIMITS.maxBytesPerFile + 1 });
    fs.readFile.mockResolvedValue(Uint8Array.from([1, 2, 3]));

    await expect(rebuildLocalMidiSourceIndex([ideaWithMidi("C:/big.mid")])).resolves.toBe(0);
    expect(fs.readFile).not.toHaveBeenCalled();
  });

  it("leaves out a path that is not a file without reading it", async () => {
    fs.stat.mockResolvedValue({ isFile: false, isDirectory: true, size: 0 });

    await expect(rebuildLocalMidiSourceIndex([ideaWithMidi("C:/folder.mid")])).resolves.toBe(0);
    expect(fs.readFile).not.toHaveBeenCalled();
  });

  it("indexes a MIDI file within the limit", async () => {
    fs.stat.mockResolvedValue({ isFile: true, size: 3, mtime: new Date("2026-12-10T00:00:00Z") });
    fs.readFile.mockResolvedValue(Uint8Array.from([1, 2, 3]));

    await expect(rebuildLocalMidiSourceIndex([ideaWithMidi("C:/songs/a.mid")])).resolves.toBe(2);
    expect(fs.stat.mock.invocationCallOrder[0]).toBeLessThan(fs.readFile.mock.invocationCallOrder[0]);
  });

  // V434-R1 M-12: an imported asset path is not trusted: only a plain local .mid/.midi is stat'ed, and the walk
  // stops at the shared cap instead of reading an unlimited number of assets.
  it("does not stat a URL, a UNC path or a non-MIDI extension", async () => {
    fs.stat.mockResolvedValue({ isFile: true, size: 3 });
    fs.readFile.mockResolvedValue(Uint8Array.from([1, 2, 3]));
    await expect(rebuildLocalMidiSourceIndex([
      ideaWithMidi("https://example.test/a.mid"),
      ideaWithMidi("//server/share/a.mid"),
      ideaWithMidi("C:/songs/a.txt"),
      ideaWithMidi("C:/songs/../a.mid"),
      ideaWithMidi("C:/songs/a.exe:stream.mid"),
    ])).resolves.toBe(0);
    expect(fs.stat).not.toHaveBeenCalled();
    expect(fs.readFile).not.toHaveBeenCalled();
  });

  it("stops at the total asset cap", async () => {
    fs.stat.mockResolvedValue({ isFile: true, size: 3 });
    fs.readFile.mockResolvedValue(Uint8Array.from([1, 2, 3]));
    const assets = Array.from({ length: MAX_LOCAL_MIDI_SOURCE_ASSETS + 5 }, (_, index) => `C:/songs/${index}.mid`);
    const idea = { assets: assets.map((path, index) => ({ id: `asset-${index}`, type: "midi", path })) } as unknown as SongIdea;
    await rebuildLocalMidiSourceIndex([idea]);
    expect(fs.stat.mock.calls.length).toBeLessThanOrEqual(MAX_LOCAL_MIDI_SOURCE_ASSETS);
  });
});

describe("openRealEvaluationFolder", () => {
  beforeEach(() => {
    vi.stubGlobal("window", { __TAURI_INTERNALS__: {} });
    fs.mkdir.mockReset();
    opener.openPath.mockReset();
  });
  afterEach(() => vi.unstubAllGlobals());

  // review #31: the app data folder and the evaluation folder were joined without a separator.
  it("opens the evaluation folder inside the app data folder", async () => {
    await openRealEvaluationFolder();
    expect(opener.openPath).toHaveBeenCalledWith("/data/app/loopvault/evaluation");
  });
});
