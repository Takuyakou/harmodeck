import { describe, expect, it } from "vitest";
import { parseUnifiedText } from "./textUnified";

describe("P26 R1/R16/R17: braces, madd9 and #Key", () => {
  it("reads a space (or tab) between the chord and its braces", () => {
    const parsed = parseUnifiedText("| Dmaj13 {D2 A3 C#4 F#4 B4 E5} | G7\t{G2 F3 A3 B3} |");
    expect(parsed.diagnostics).toEqual([]);
    expect(parsed.bars).toEqual([["Dmaj13"], ["G7"]]);
    expect(parsed.normalized.voicings.map((entry) => entry.notes)).toEqual([
      [38, 57, 61, 66, 71, 76],
      [43, 53, 57, 59],
    ]);
  });

  it("keeps an unreadable spaced brace on a code line as a fixable place", () => {
    const parsed = parseUnifiedText("| Dmaj13 {C3 Z9} |");
    expect(parsed.canConvert).toBe(false);
    expect(parsed.diagnostics.some((entry) => entry.code === "voicing-notes")).toBe(true);
    expect(parsed.normalized.skipped).toHaveLength(0);
  });

  it("keeps a lyric brace and a setting line out of the voicings", () => {
    const parsed = parseUnifiedText("{title: Song}\n歌詞 {ことば}\n| Cmaj7 |");
    expect(parsed.normalized.voicings).toHaveLength(0);
    expect(parsed.bars).toEqual([["Cmaj7"]]);
  });

  it("counts ## and bb as two semitones", () => {
    const parsed = parseUnifiedText("| Cmaj7 {C##3 Ebb4} |");
    expect(parsed.normalized.voicings[0]?.notes).toEqual([50, 62]);
    expect(parsed.diagnostics).toEqual([]);
  });

  it("reads madd9, m(add9), madd2 and m(add2) as a minor triad plus 9", () => {
    for (const label of ["Dmadd9", "Dm(add9)", "Dmadd2", "Dm(add2)"]) {
      const parsed = parseUnifiedText(`| ${label} |`);
      expect(parsed.diagnostics, label).toEqual([]);
      expect(parsed.spans[0]?.chord.quality, label).toBe("min");
      expect(parsed.spans[0]?.chord.tensions, label).toContain("9");
      expect(parsed.spans[0]?.chord.label, label).toBe(label);
    }
    expect(parseUnifiedText("| Dm9 |").spans[0]?.chord.quality).toBe("min9");
  });

  it("C12p: reads Am6/9 in a bar as one chord with no place to fix", () => {
    const parsed = parseUnifiedText("| Amaj9 Am6/9 |");
    expect(parsed.diagnostics).toEqual([]);
    expect(parsed.spans.map((span) => span.chord.label)).toEqual(["Amaj9", "Am6/9"]);
    expect(parsed.spans[1]?.chord).toMatchObject({ quality: "min6", tensions: ["9"] });
  });

  it("reads #Key = Dm and Key：Dm as settings, not headings", () => {
    for (const line of ["#Key = Dm", "# Key：Dm", "Key = Dm"]) {
      const parsed = parseUnifiedText(`${line}\n| Dm7 | G7 |`);
      expect(parsed.normalized.settings.key, line).toBe("D minor");
      expect(parsed.normalized.lines[0]?.kind, line).toBe("setting");
      expect(parsed.normalized.headings, line).toHaveLength(0);
    }
  });
});

describe("P25-06 E/E2 in the one reading", () => {
  it("turns the degrees of a separated line into the key's chords", () => {
    const parsed = parseUnifiedText("I, V, vi, IV", { beat: "4/4", key: "C major", confirmed: true });
    expect(parsed.bars).toEqual([["C"], ["G"], ["Am"], ["F"]]);
  });

  it("names a dot with no chord before it, on the dot", () => {
    const parsed = parseUnifiedText("., C", { beat: "4/4" });
    const notice = parsed.diagnostics.find((entry) => entry.code === "repeat-without-chord");
    expect(notice?.message).toBe("「.」の前にコードがありません。");
    expect(notice?.rawSpan).toEqual({ start: 0, end: 1 });
    expect(notice?.line).toBe(1);
    expect(notice?.column).toBe(1);
  });

  it("names a question mark", () => {
    const parsed = parseUnifiedText("C, ?, G", { beat: "4/4" });
    const notice = parsed.diagnostics.find((entry) => entry.code === "question-mark");
    expect(notice?.message).toBe("「?」は読めません。");
    expect(notice?.rawSpan).toEqual({ start: 3, end: 4 });
  });

  it("reads 歌詞の中のコード as one chord per bar", () => {
    const parsed = parseUnifiedText("[C]きょうも[G]あるく[Am]みちを[F]", { beat: "4/4" });
    expect(parsed.bars).toEqual([["C"], ["G"], ["Am"], ["F"]]);
    expect(parsed.canConvert).toBe(true);
    expect(parsed.normalized.lyricChordLines).toHaveLength(1);
  });

  it("reads a bar line with the separators", () => {
    const parsed = parseUnifiedText("| C, G | Am, F |", { beat: "4/4" });
    expect(parsed.bars).toEqual([["C", "G"], ["Am", "F"]]);
    expect(parsed.diagnostics).toEqual([]);
  });
});
