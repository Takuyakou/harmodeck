// @vitest-environment node
import { describe, expect, it } from "vitest";
import { makeChordSymbol, parseChordLabel } from "../../domain/chords";
import { buildProgressionMidi } from "../../domain/midiExport";
import type { ChordSymbol, ChordTimelineItem, SavedProgressionBlock, SongIdea, VaultFolder } from "../../domain/types";
import { makeIdea } from "../../domain/testFactory";
import {
  DECK_EXPORT_JSON_FILE,
  DECK_EXPORT_MAX_SEGMENT_LENGTH,
  buildDeckExport,
  encodeBase64,
  flushBeforeDeckExport,
  groupRowsForExport,
  localIsoTimestamp,
  sanitizeExportSegment,
  uniqueExportName,
  type DeckExportRow,
  type HarmodeckProgressionsDocumentV1,
} from "./deckExport";

const EXPORTED_AT = "2026-12-10T12:00:00+09:00";
const APP_VERSION = "4.3.3";

function savedBlock(
  id: string,
  chords: ChordTimelineItem[],
  overrides: Partial<SavedProgressionBlock> = {},
): SavedProgressionBlock {
  return {
    id,
    summaryText: `summary ${id}`,
    chords,
    tags: [],
    capturedAt: "2026-12-01T00:00:00.000Z",
    analyzerVersion: "test",
    ...overrides,
  };
}

function chord(label: string, bar: number, beat: number, durationBeats: number): ChordTimelineItem {
  return chordOf(parseChordLabel(label)!, bar, beat, durationBeats);
}

function chordOf(chordSymbol: ChordSymbol, bar: number, beat: number, durationBeats: number): ChordTimelineItem {
  return {
    eventId: `${chordSymbol.label}-${bar}-${beat}-${durationBeats}`,
    bar,
    beat,
    durationBeats,
    chord: chordSymbol,
    confidence: 1,
    alternatives: [],
    warnings: [],
  };
}

function deckRow(
  name: string,
  block: SavedProgressionBlock,
  options: { folderId?: string; idea?: Partial<SongIdea> } = {},
): DeckExportRow {
  const idea = makeIdea({ id: `idea-${block.id}`, title: name, progressionBlocks: [block], ...options.idea });
  return { idea, block, name, ...(options.folderId ? { folderId: options.folderId } : {}) };
}

function folder(id: string, name: string): VaultFolder {
  return { id, name, createdAt: "2026-11-01T00:00:00.000Z" };
}

function exportDocument(rows: readonly DeckExportRow[], folders: readonly VaultFolder[] = []): HarmodeckProgressionsDocumentV1 {
  const plan = buildDeckExport({ rows, folders, exportedAt: EXPORTED_AT, appVersion: APP_VERSION });
  return JSON.parse(plan.json) as HarmodeckProgressionsDocumentV1;
}

describe("V433 U18 Deck export JSON", () => {
  it("writes the header, the app version and the fixed file name", () => {
    const block = savedBlock("block-1", [chord("C", 1, 1, 4)]);
    const plan = buildDeckExport({ rows: [deckRow("曲", block)], folders: [], exportedAt: EXPORTED_AT, appVersion: APP_VERSION });
    const document = JSON.parse(plan.json) as HarmodeckProgressionsDocumentV1;

    expect(document.format).toBe("harmodeck.progressions");
    expect(document.version).toBe(1);
    expect(document.exportedAt).toBe(EXPORTED_AT);
    expect(document.app).toEqual({ name: "HarmoDeck", version: "4.3.3" });
    expect(plan.files[0]).toEqual({ relativePath: DECK_EXPORT_JSON_FILE, contents: plan.json, encoding: "utf8" });
    expect(plan.total).toBe(1);
    expect(plan.midiSkipped).toBe(0);
  });

  it("keeps the chord structure of chordSymbolSchema: G7, G7(b9,#11) and G7alt stay different", () => {
    const altered: ChordSymbol = { ...makeChordSymbol(7, "dom7"), altered: true, label: "G7alt" };
    const block = savedBlock("block-1", [
      chord("G7", 1, 1, 4),
      chord("G7(b9,#11)", 2, 1, 4),
      chordOf(altered, 3, 1, 4),
    ]);
    const document = exportDocument([deckRow("構造", block)]);
    const chords = document.progressions[0]!.chords;

    expect(chords.map((item) => item.quality)).toEqual(["dom7", "dom7", "dom7"]);
    expect(chords[0]).toMatchObject({ tensions: [], omissions: [], altered: false });
    expect(chords[1]).toMatchObject({ tensions: ["b9", "#11"], omissions: [], altered: false });
    expect(chords[2]).toMatchObject({ tensions: [], omissions: [], altered: true });
    expect(document.progressions[0]!.midiFile).toBeNull();
    expect(document.progressions[0]!.midiSkippedReason).toBeTruthy();
  });

  it("writes root and bass names with the label's own spelling", () => {
    const bFlat: ChordSymbol = { ...makeChordSymbol(10, "dom7"), label: "Bb7" };
    const aSharp: ChordSymbol = { ...makeChordSymbol(10, "dom7"), label: "A#7" };
    const slash: ChordSymbol = { ...makeChordSymbol(0, "maj7", [], 10), label: "Cmaj7/Bb" };
    const block = savedBlock("block-1", [
      chordOf(bFlat, 1, 1, 4),
      chordOf(aSharp, 2, 1, 4),
      chordOf(slash, 3, 1, 4),
    ]);
    const document = exportDocument([deckRow("綴り", block)]);
    const chords = document.progressions[0]!.chords;

    expect(chords[0]).toMatchObject({ root: 10, rootName: "Bb", bass: null, bassName: null });
    expect(chords[1]).toMatchObject({ root: 10, rootName: "A#", bass: null, bassName: null });
    expect(chords[2]).toMatchObject({ root: 0, rootName: "C", bass: 10, bassName: "Bb" });
  });

  it("spells a name the label cannot give by the key, and by ♭ when there is no key", () => {
    const unknown: ChordSymbol = { ...makeChordSymbol(3, "maj"), label: "?" };
    const flatKey = savedBlock("flat", [chordOf(unknown, 1, 1, 4)], { detectedKey: "F major" });
    const sharpKey = savedBlock("sharp", [chordOf(unknown, 1, 1, 4)], { detectedKey: "A major" });
    const noKey = savedBlock("none", [chordOf(unknown, 1, 1, 4)]);
    const document = exportDocument([
      deckRow("フラット", flatKey),
      deckRow("シャープ", sharpKey),
      deckRow("キーなし", noKey, { idea: { key: undefined } }),
    ]);

    expect(document.progressions[0]!.chords[0]!.rootName).toBe("Eb");
    expect(document.progressions[1]!.chords[0]!.rootName).toBe("D#");
    expect(document.progressions[2]!.chords[0]!.rootName).toBe("Eb");
    expect(document.progressions[2]!.key).toBeNull();
  });

  it("takes the chord order, startBeat, durationBeats, voicing and voicingSource from the MIDI model", () => {
    const block = savedBlock("block-1", [
      chord("Cmaj7", 5, 1, 4),
      chord("G7", 1, 1, 4),
      chord("Dm7", 3, 1, 4),
    ], { bpm: 92, timeSignature: "4/4", detectedKey: "C major" });
    const midi = buildProgressionMidi(block);
    const document = exportDocument([deckRow("並び", block)]);
    const chords = document.progressions[0]!.chords;

    expect(chords.map((item) => item.label)).toEqual(["G7", "Dm7", "Cmaj7"]);
    expect(chords.map((item) => item.startBeat)).toEqual(midi.events.map((event) => event.startTick / midi.ppq));
    expect(chords.map((item) => item.durationBeats)).toEqual(midi.events.map((event) => event.durationTicks / midi.ppq));
    expect(chords.map((item) => item.voicing)).toEqual(midi.events.map((event) => [...event.midiNotes]));
    expect(chords.map((item) => item.voicingSource)).toEqual(midi.events.map((event) => event.voicingSource ?? null));
    // The original Deck positions ride along, even when the model has moved the first chord to 0.
    expect(chords.map((item) => [item.bar, item.beat])).toEqual([[1, 1], [3, 1], [5, 1]]);
  });

  it("keeps the model's timing for a progression that starts in the middle of a bar", () => {
    const block = savedBlock("block-1", [
      chord("Am7", 4, 3, 2),
      chord("D7", 5, 1, 4),
    ], { bpm: 120, timeSignature: "4/4" });
    const midi = buildProgressionMidi(block);
    const document = exportDocument([deckRow("途中から", block)]);
    const chords = document.progressions[0]!.chords;

    expect(chords[0]!.startBeat).toBe(0);
    expect(chords[1]!.startBeat).toBe(2);
    expect(chords.map((item) => item.startBeat)).toEqual(midi.events.map((event) => event.startTick / midi.ppq));
    expect(chords[0]!.bar).toBe(4);
    expect(chords[1]!.bar).toBe(5);
  });

  it("puts the chords of the model's order, and the JSON keeps only the documented fields", () => {
    const block = savedBlock("block-1", [chord("Dm9", 1, 1, 4), chord("G13", 2, 1, 4)], {
      bpm: 92,
      timeSignature: "4/4",
      detectedKey: "C major",
      tags: ["jazz"],
      memo: "メモ",
      pinned: true,
      practice: { schemaVersion: 1, progressionFingerprint: "fingerprint" },
      confidence: 0.8,
      sourceFileName: "private.mid",
      sourceFingerprint: "fingerprint",
      sourceAssetId: "00000000-0000-4000-8000-000000000001",
      suppressedAutoTags: [{ tagId: "source.manual", taxonomyVersion: 1 }],
    });
    const plan = buildDeckExport({ rows: [deckRow("秘密", block)], folders: [], exportedAt: EXPORTED_AT, appVersion: APP_VERSION });
    const document = JSON.parse(plan.json) as HarmodeckProgressionsDocumentV1;
    const entry = document.progressions[0]!;

    expect(entry).toMatchObject({ id: "block-1", name: "秘密", folder: null, tags: ["jazz"], favorite: true, memo: "メモ" });
    expect(entry.autoTags).not.toContain("source.manual");
    for (const key of [
      "practice", "confidence", "alternatives", "analyzerVersion", "warnings",
      "sourceFileName", "sourceFingerprint", "sourceAssetId", "textSource", "suppressedAutoTags",
    ]) {
      expect(plan.json).not.toContain(`"${key}"`);
    }
    expect(plan.json.endsWith("\n")).toBe(true);
    expect(plan.json.charCodeAt(0)).not.toBe(0xfeff);
    expect(plan.json.split("\n")[1]!.startsWith("  \"")).toBe(true);
  });

  it("writes degree, pitchClasses and the progression's identity", () => {
    const block = savedBlock("block-1", [chord("Dm9", 1, 1, 4)], { detectedKey: "C major" });
    const document = exportDocument([deckRow("度数", block)]);
    const entry = document.progressions[0]!;

    expect(entry.id).toBe("block-1");
    expect(entry.chords[0]!.degree).toBe("ii9");
    expect(entry.chords[0]!.pitchClasses).toEqual([2, 5, 9, 0, 4]);
    expect(entry.chords[0]!.root).toBe(2);
    expect(entry.chords[0]!.rootName).toBe("D");
  });

  it("leaves bpm, timeSignature, lengthBars and key null when the progression has none", () => {
    const block = savedBlock("block-1", [chord("C", 1, 1, 4)]);
    const document = exportDocument([deckRow("空", block, { idea: { key: undefined, bpm: undefined } })]);
    const entry = document.progressions[0]!;

    expect(entry.bpm).toBeNull();
    expect(entry.timeSignature).toBeNull();
    expect(entry.lengthBars).toBeNull();
    expect(entry.key).toBeNull();
    expect(entry.chords[0]!.degree).toBeNull();
    // The MIDI file still gets the existing fallbacks: 96 BPM, 4/4 (the current buildProgressionMidi).
    expect(entry.midiFile).not.toBeNull();
  });

  it("builds line with two chords in a bar, % for a held bar and N.C. for a gap", () => {
    const block = savedBlock("block-1", [
      chord("C", 1, 1, 8),
      chord("Dm7", 3, 1, 2),
      chord("G7", 3, 3, 2),
    ], { timeSignature: "4/4", lengthBars: 4, startBar: 1, endBar: 4 });
    const document = exportDocument([deckRow("行", block)]);

    expect(document.progressions[0]!.line).toBe("| C | % | Dm7 G7 | N.C. |");
  });

  it("writes a MIDI file beside the JSON and says why one is missing", () => {
    const altered: ChordSymbol = { ...makeChordSymbol(7, "dom7"), altered: true, label: "G7alt" };
    const good = savedBlock("good", [chord("Cmaj7", 1, 1, 4)], { bpm: 120 });
    const bad = savedBlock("bad", [chordOf(altered, 1, 1, 4)], { bpm: 120 });
    const plan = buildDeckExport({
      rows: [deckRow("良い進行", good), deckRow("オルター", bad)],
      folders: [folder("f1", "Jazz")],
      exportedAt: EXPORTED_AT,
      appVersion: APP_VERSION,
    });
    const document = JSON.parse(plan.json) as HarmodeckProgressionsDocumentV1;

    expect(plan.total).toBe(2);
    expect(plan.midiSkipped).toBe(1);
    expect(document.progressions[0]!.midiFile).toBe("midi/未分類/良い進行.mid");
    expect(document.progressions[1]!.midiFile).toBeNull();
    expect(document.progressions[1]!.chords[0]!.voicing).toBeNull();
    // The altered dominant keeps the colours the app's text audition uses.
    expect(document.progressions[1]!.chords[0]!.pitchClasses).toEqual([7, 11, 5, 10, 3]);

    const midi = plan.files.find((file) => file.relativePath.endsWith(".mid"))!;
    expect(midi.encoding).toBe("base64");
    const midiBytes = Uint8Array.from(atob(midi.contents), (character) => character.charCodeAt(0));
    expect([...midiBytes.slice(0, 4)]).toEqual([77, 84, 104, 100]);
    // The same bytes the progression editor's 「MIDI を DAW へ」 builds.
    expect([...midiBytes]).toEqual([...buildProgressionMidi(good).bytes]);
  });

  it("exports rows of closed folders too, folders by name and 未分類 last", () => {
    const folders = [folder("b", "B フォルダ"), folder("a", "A フォルダ")];
    const rows = [
      deckRow("A の 1", savedBlock("a1", [chord("C", 1, 1, 4)]), { folderId: "a" }),
      deckRow("B の 1", savedBlock("b1", [chord("C", 1, 1, 4)]), { folderId: "b" }),
      deckRow("未分類 1", savedBlock("u1", [chord("C", 1, 1, 4)])),
      deckRow("A の 2", savedBlock("a2", [chord("C", 1, 1, 4)]), { folderId: "a" }),
    ];
    const groups = groupRowsForExport(rows, folders);

    expect(groups.map((group) => group.folderName)).toEqual(["A フォルダ", "B フォルダ", null]);
    expect(groups.flatMap((group) => group.rows.map((row) => row.name))).toEqual(["A の 1", "A の 2", "B の 1", "未分類 1"]);

    const document = exportDocument(rows, folders);
    expect(document.progressions.map((entry) => entry.name)).toEqual(["A の 1", "A の 2", "B の 1", "未分類 1"]);
    expect(document.progressions.map((entry) => entry.id)).toEqual(["a1", "a2", "b1", "u1"]);
    expect(document.progressions.map((entry) => entry.folder)).toEqual(["A フォルダ", "A フォルダ", "B フォルダ", null]);
    expect(document.progressions[2]!.midiFile).toBe("midi/B フォルダ/B の 1.mid");
    expect(document.progressions[3]!.midiFile).toBe("midi/未分類/未分類 1.mid");
  });

  it("treats a missing folder as 未分類", () => {
    const document = exportDocument(
      [deckRow("迷子", savedBlock("lost", [chord("C", 1, 1, 4)]), { folderId: "gone" })],
      [folder("there", "ある")],
    );

    expect(document.progressions[0]!.folder).toBeNull();
    expect(document.progressions[0]!.midiFile).toBe("midi/未分類/迷子.mid");
  });
});

describe("V433 U18 export names", () => {
  it("replaces the characters Windows refuses and drops trailing spaces and dots", () => {
    expect(sanitizeExportSegment('A/B:C*D?E"F<G>H|I\\J')).toBe("A_B_C_D_E_F_G_H_I_J");
    expect(sanitizeExportSegment("夜の 2-5-1")).toBe("夜の 2-5-1");
    expect(sanitizeExportSegment("終わり ...  ")).toBe("終わり");
    expect(sanitizeExportSegment(`tab\there`)).toBe("tab_here");
    expect(sanitizeExportSegment("")).toBe("_");
    expect(sanitizeExportSegment("...", "進行")).toBe("進行");
  });

  it("adds _ to a reserved device name and stops at 80 characters", () => {
    expect(sanitizeExportSegment("CON")).toBe("CON_");
    expect(sanitizeExportSegment("con")).toBe("con_");
    expect(sanitizeExportSegment("CON.mid")).toBe("CON_.mid");
    expect(sanitizeExportSegment("COM1")).toBe("COM1_");
    expect(sanitizeExportSegment("LPT9")).toBe("LPT9_");
    expect(sanitizeExportSegment("COM10")).toBe("COM10");
    expect([...sanitizeExportSegment("あ".repeat(120))]).toHaveLength(DECK_EXPORT_MAX_SEGMENT_LENGTH);
  });

  it("numbers names that collide, ignoring case", () => {
    const taken = new Set<string>();
    expect(uniqueExportName("Jazz", taken)).toBe("Jazz");
    expect(uniqueExportName("jazz", taken)).toBe("jazz (2)");
    expect(uniqueExportName("Jazz", taken)).toBe("Jazz (3)");
    const base = "あ".repeat(DECK_EXPORT_MAX_SEGMENT_LENGTH);
    expect(uniqueExportName(base, taken)).toBe(base);
    const long = uniqueExportName(base, taken);
    expect([...long].length).toBeLessThanOrEqual(DECK_EXPORT_MAX_SEGMENT_LENGTH);
    expect(long.endsWith(" (2)")).toBe(true);
  });

  it("numbers the MIDI folders and the files inside them after the replacements collide", () => {
    const folders = [folder("slash", "A/B"), folder("colon", "A:B")];
    const rows = [
      deckRow("同名", savedBlock("s1", [chord("C", 1, 1, 4)]), { folderId: "slash" }),
      deckRow("同名", savedBlock("c1", [chord("C", 1, 1, 4)]), { folderId: "colon" }),
    ];
    const document = exportDocument(rows, folders);

    expect(document.progressions[0]!.midiFile).toBe("midi/A_B/同名.mid");
    expect(document.progressions[1]!.midiFile).toBe("midi/A_B (2)/同名.mid");

    const sameFolder = exportDocument(
      [
        deckRow("同じ名前", savedBlock("x1", [chord("C", 1, 1, 4)])),
        deckRow("同じ名前", savedBlock("x2", [chord("C", 1, 1, 4)])),
      ],
      [],
    );
    expect(sameFolder.progressions.map((entry) => entry.midiFile)).toEqual([
      "midi/未分類/同じ名前.mid",
      "midi/未分類/同じ名前 (2).mid",
    ]);
  });
});

describe("V433 U18 export helpers", () => {
  it("writes the local time with its offset", () => {
    const stamp = localIsoTimestamp(new Date(2026, 11, 10, 12, 0, 0));
    expect(stamp.startsWith("2026-12-10T12:00:00")).toBe(true);
    expect(stamp).toMatch(/[+-]\d{2}:\d{2}$/);
  });

  it("encodes MIDI bytes as Base64", () => {
    expect(encodeBase64(Uint8Array.from([0x4d, 0x54, 0x68, 0x64]))).toBe("TVRoZA==");
  });

  it("waits for the Deck's flush and stops when a change could not be saved", async () => {
    const order: string[] = [];
    const saved = await flushBeforeDeckExport({
      flush: async () => { order.push("flush"); },
      getState: () => ({ unsaved: false }),
    });
    expect(saved).toEqual({ ok: true });
    expect(order).toEqual(["flush"]);

    const stopped = await flushBeforeDeckExport({
      flush: async () => undefined,
      getState: () => ({ unsaved: true, error: "ディスクがいっぱいです" }),
    });
    expect(stopped).toEqual({
      ok: false,
      message: "保存できていない変更があるため、書き出しを中止しました。（ディスクがいっぱいです）",
    });
  });
});
