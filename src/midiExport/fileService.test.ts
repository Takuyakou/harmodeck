import { describe, expect, it, vi } from "vitest";
import { buildProgressionMidi } from "../domain/midiExport";
import { makeChordSymbol } from "../domain/chords";
import type { SavedProgressionBlock } from "../domain/types";
import {
  DEFAULT_PROGRESSION_MIDI_FILE_NAME,
  ensureMidiExtension,
  prepareProgressionDragFile,
  sanitizeProgressionMidiFileName,
  saveProgressionMidi,
  type MidiExportFileDependencies,
} from "./fileService";

describe("Progression MIDI file service", () => {
  it("treats save dialog cancellation as a normal result", async () => {
    const dependencies = dependenciesWith(null);
    const result = await saveProgressionMidi(exportResult(), dependencies);

    expect(result).toEqual({ status: "cancelled" });
    expect(dependencies.invoke).toHaveBeenCalledWith("save_progression_midi", {
      fileName: DEFAULT_PROGRESSION_MIDI_FILE_NAME, bytes: expect.any(Array),
    });
  });

  it("sends a suggested name and bytes, never a destination path", async () => {
    const dependencies = dependenciesWith({bytesLength:4});
    const midi = exportResult();
    expect(await saveProgressionMidi(midi, dependencies, "夜の進行.mid")).toEqual({ status: "saved", bytesLength: 4 });
    expect(dependencies.invoke).toHaveBeenCalledWith("save_progression_midi", {
      fileName: "夜の進行.mid", bytes: Array.from(midi.bytes),
    });
  });

  it("passes the exact common exporter bytes to both save and temp preparation", async () => {
    const midi = exportResult();
    const saveDependencies = dependenciesWith(null);
    vi.mocked(saveDependencies.invoke).mockResolvedValue({ bytesLength: midi.bytes.length });
    const prepareInvoke = vi.fn().mockResolvedValue({
      dragToken: "drag-token",
      fileName: DEFAULT_PROGRESSION_MIDI_FILE_NAME,
      tempPath: "C:\\Cache\\hash.mid",
      bytesLength: midi.bytes.length,
      preparedAt: 1,
      expiresAt: 2,
      contentHash: "hash",
      reused: false,
    });

    await saveProgressionMidi(midi, saveDependencies);
    await prepareProgressionDragFile(midi, "夜の進行.mid", { invoke: prepareInvoke });

    const saveBytes = vi.mocked(saveDependencies.invoke).mock.calls[0]?.[1]?.bytes;
    const dragBytes = prepareInvoke.mock.calls[0]?.[1]?.bytes;
    expect(saveBytes).toEqual(Array.from(midi.bytes));
    expect(dragBytes).toEqual(saveBytes);
    expect(prepareInvoke.mock.calls[0]?.[1]?.fileName).toBe("夜の進行.mid");
  });

  it("sanitizes Windows file names without leaking arbitrary source text", () => {
    expect(sanitizeProgressionMidiFileName("CON")).toBe("harmodeck-progression.mid");
    expect(sanitizeProgressionMidiFileName("my: progression?  ")).toBe("my-progression.mid");
    expect(sanitizeProgressionMidiFileName("a".repeat(150))).toHaveLength(100);
    expect(ensureMidiExtension("clip.midi")).toBe("clip.midi");
    // P26 C9f: a progression's name keeps its own letters; only what Windows refuses is replaced.
    expect(sanitizeProgressionMidiFileName("夜の進行")).toBe("夜の進行.mid");
    expect(sanitizeProgressionMidiFileName("A/B\\C*D\u0001E")).toBe("A-B-C-D-E.mid");
    expect(sanitizeProgressionMidiFileName("区切り1（1〜70小節）...  ")).toBe("区切り1（1〜70小節）.mid");
    expect(sanitizeProgressionMidiFileName("")).toBe("harmodeck-progression.mid");
    expect(sanitizeProgressionMidiFileName("?*")).toBe("harmodeck-progression.mid");
  });

  it("does not mutate the saved progression when native writing fails", async () => {
    const block = savedBlock();
    const before = structuredClone(block);
    const dependencies = dependenciesWith(null);
    vi.mocked(dependencies.invoke).mockRejectedValue(new Error("write failed"));

    await expect(saveProgressionMidi(buildProgressionMidi(block), dependencies))
      .rejects.toThrow("write failed");
    expect(block).toEqual(before);
  });
});

function dependenciesWith(result: {bytesLength:number} | null): MidiExportFileDependencies {
  return { invoke: vi.fn().mockResolvedValue(result) };
}

function exportResult() {
  return buildProgressionMidi(savedBlock());
}

function savedBlock(): SavedProgressionBlock {
  return {
    id: "block",
    summaryText: "Private title",
    chords: [{
      bar: 1,
      beat: 1,
      durationBeats: 4,
      chord: makeChordSymbol(0, "maj7"),
      confidence: 1,
      alternatives: [],
      warnings: [],
    }],
    bpm: 120,
    timeSignature: "4/4",
    tags: [],
    capturedAt: "2026-07-30T00:00:00.000Z",
    analyzerVersion: "test",
  };
}

