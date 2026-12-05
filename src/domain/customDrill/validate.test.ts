import { describe, expect, it } from "vitest";
import { textIntakeSeedOf } from "./intake";
import { buildCreatePrompt, buildRepairRequest } from "./prompt";
import { SAMPLE_PACKS, SEQUENCE_SAMPLE } from "./samples";
import { extractPastedJson, readPastedPack, readProgressionVoicings } from "./validate";

const NEOSOUL = {
  schemaVersion: 1, kind: "comping", title: "ネオソウル 16分裏の食い",
  goal: "2拍目裏と4拍目裏の食いを、左手のベースと分けて安定して弾く", focus: "右手の裏は軽く",
  key: "C", timeSignature: "4/4", bpm: 82, slotsPerBeat: 4, swing: 0.14,
  chart: "| Dm9 | G13 | Cmaj9 | A7b13 |", voicing: { shape: "rootless", tension: true },
  pattern: { rh: ["X..X|..X.|..X.|.X..", "X..X|..X.|..>.|X..."], lh: ["B...|....|B...|....", "B...|....|B...|...."] },
};
const paste = (value: unknown) => `もちろんです！用意しました。\n\n\`\`\`json\n${JSON.stringify(value, null, 2)}\n\`\`\`\n\nほかにも作れます。`;
const errorsOf = (raw: string, kind: "comping" | "sequence" | "progression" = "comping") => {
  const result = readPastedPack(raw, kind);
  if (result.ok) throw new Error("expected errors");
  return result.errors.map((issue) => `${issue.path}: ${issue.message}`);
};

describe("extractPastedJson", () => {
  it("reads the first object with words around it, fenced or not", () => {
    expect(extractPastedJson(paste({ a: 1 }))).toMatchObject({ ok: true, value: { a: 1 } });
    expect(extractPastedJson("はい {\"a\": {\"b\": \"}{\"}} 以上")).toMatchObject({ ok: true, value: { a: { b: "}{" } } });
  });
  it("forgives curly quotes and trailing commas", () => {
    expect(extractPastedJson("{“a”: [1, 2,], }")).toMatchObject({ ok: true, value: { a: [1, 2] } });
  });
  it("says what is wrong when there is nothing to read", () => {
    expect(extractPastedJson("  ")).toMatchObject({ ok: false, error: { message: "空です。AI の返事を貼ってください" } });
    expect(extractPastedJson("JSON はありません")).toMatchObject({ ok: false, error: { message: "JSON（{ で始まる所）が見つかりません" } });
    expect(extractPastedJson("{\"a\": 1")).toMatchObject({ ok: false });
    expect(extractPastedJson("x".repeat(20_001))).toMatchObject({ ok: false, error: { message: "長すぎます（20,000 文字まで）" } });
  });
});

describe("readPastedPack", () => {
  it("accepts the requirements' comping example as pasted", () => {
    const result = readPastedPack(paste(NEOSOUL), "comping");
    expect(result).toMatchObject({ ok: true, kind: "comping", chart: { bars: 4, slotsPerBar: 16 } });
  });

  it("names a short pattern row with the meter", () => {
    const pack = { ...NEOSOUL, pattern: { ...NEOSOUL.pattern, rh: ["X..X|..X.|..X.|.X..", "X..X|..X.|..>.|X.."] } };
    expect(errorsOf(paste(pack))).toEqual(["pattern.rh[1]: 4/4・16分では 16 マス必要ですが、15 マスです"]);
  });

  it("names an unreadable chord by its bar", () => {
    const pack = { ...NEOSOUL, chart: "| Dm9 | G7alt9#13 | Cmaj9 | A7b13 |" };
    const [first] = errorsOf(paste(pack));
    expect(first).toMatch(/^chart の 2 小節目: G7alt9#13 は読めません（使える書き方: /);
  });

  it("refuses unknown fields, a wrong kind, a tempo the slots cannot take, and swing on triplets", () => {
    expect(errorsOf(paste({ ...NEOSOUL, steps: [] }))).toEqual(["全体: 知らない項目 steps があります。消してください"]);
    expect(errorsOf(paste(NEOSOUL), "sequence")[0]).toBe("kind: \"sequence\" にしてください（選んだ種類は単音ライン、返事は 「バッキング」（comping））");
    expect(errorsOf(paste({ ...NEOSOUL, bpm: 160 }))).toEqual(["bpm: 16分では 150 以下にしてください（1 マスが 100ms より短くなります）"]);
    const triplets = { ...NEOSOUL, slotsPerBeat: 3, pattern: { rh: ["X..|X..|X..|X.."] } };
    expect(errorsOf(paste(triplets))).toEqual(["swing: slotsPerBeat が 3（3連）の時は書けません"]);
  });

  it("checks the left hand against the right hand and wants at least one strike", () => {
    expect(errorsOf(paste({ ...NEOSOUL, pattern: { rh: NEOSOUL.pattern.rh, lh: ["B...|....|B...|...."] } })))
      .toEqual(["pattern.lh: rh と同じ 2 個にしてください（今は 1 個）"]);
    expect(errorsOf(paste({ ...NEOSOUL, pattern: { rh: ["....|....|....|...."] } }))).toEqual(["pattern.rh: 打つマス（X）が 1 つもありません"]);
    expect(errorsOf(paste({ ...NEOSOUL, pattern: { rh: ["X..Y|..X.|..X.|.X.."] } }))).toEqual(["pattern.rh[0]: 使えない記号 「Y」 があります（使えるのは X > P ~ .）"]);
  });

  it("checks the right hands the pack wrote: one per chord, C3–C6, and the chord's notes", () => {
    const withVoicings = { ...NEOSOUL, voicings: ["C4 E4 F4 A4", "B3 E4 F4 A4", "B3 D4 E4 G4", "C#4 F4 G4 B4"] };
    expect(readPastedPack(paste(withVoicings), "comping").ok).toBe(true);
    expect(errorsOf(paste({ ...withVoicings, voicings: withVoicings.voicings.slice(0, 3) })))
      .toEqual(["voicings: chart のコードは 4 個（Dm9 G13 Cmaj9 A7b13）ですが、3 個です。コード 1 つに 1 つ、出てくる順に書いてください"]);
    expect(errorsOf(paste({ ...withVoicings, voicings: ["C4 E4 F4 A4", "B3 E4 F4 A4", "B3 D4 E4 G4", "C#4 E4 G4 B4"] })))
      .toEqual(["voicings[3]（A7b13）: A7b13 の音になっていません（無いと A7b13 に聞こえない音 F）"]);
    expect(errorsOf(paste({ ...withVoicings, voicings: ["C4 Eb4 F4 A4", "B3 E4 F4 A4", "B3 D4 E4 G4", "C#4 F4 G4 B4"] }))[0])
      .toMatch(/^voicings\[0\]（Dm9）: Dm9 の音になっていません（コードに無い音 Eb/);
    expect(errorsOf(paste({ ...withVoicings, voicings: ["D2 F3 A3 C4", "B3 E4 F4 A4", "B3 D4 E4 G4", "C#4 F4 G4 B4"] })))
      .toEqual(["voicings[0]（Dm9）: C3〜C6 の間で書いてください（左手のベースは書かない）"]);
    expect(errorsOf(paste({ ...withVoicings, voicings: ["C4 E4 H4 A4", "B3 E4 F4 A4", "B3 D4 E4 G4", "C#4 F4 G4 B4"] })))
      .toEqual(["voicings[0]（Dm9）: 「C4 E4 H4 A4」を読めません（\"A3 C4 E4 G4\" のように、音名を空白で区切って）"]);
  });

  it("reads a sequence and warns (without refusing) about outside notes and big leaps", () => {
    const line = { ...SEQUENCE_SAMPLE, lines: ["C4 E4 D4 F4 E4 G4 F4 A4", "G4 B4 A4 C5 B4 D5 C5 E5", "D5 B4 C5 A4 B4 G4 A4 F4", "G4 E4 F4 Db4 C6 ~ ~ ."] };
    const result = readPastedPack(paste(line), "sequence");
    expect(result.ok).toBe(true);
    if (result.ok && result.kind !== "progression") {
      expect(result.warnings.map((issue) => issue.path)).toEqual(["lines[3] の 4 個目", "lines[3] の 5 個目"]);
    }
    expect(errorsOf(paste({ ...SEQUENCE_SAMPLE, lines: SEQUENCE_SAMPLE.lines.slice(0, 3) }), "sequence"))
      .toEqual(["lines: 4 個必要ですが（chart が 4 小節）、3 個です"]);
    expect(errorsOf(paste({ ...SEQUENCE_SAMPLE, lines: ["C4 E4 D4 H4 E4 G4 F4 A4", ...SEQUENCE_SAMPLE.lines.slice(1)] }), "sequence"))
      .toEqual(["lines[0] の 4 個目: 「H4」は読めません（F4・F#4・Bb4 の形で。A0〜C8）"]);
  });

  it("reads a progression import with a memo, up to 64 bars over several lines", () => {
    const progression = { schemaVersion: 1, kind: "progression", title: "転調", key: "C", timeSignature: "4/4", bpm: 84, chart: "| Fmaj9{F2 C3 A3 E4 G4} | Fm9{F2 C3 Ab3 Eb4 G4} |\n| Ebmaj9{Eb2 Bb2 G3 D4 F4} | Ab13{Ab2 Gb3 C4 F4} |", memo: "聴き所" };
    expect(readPastedPack(paste(progression), "progression")).toMatchObject({ ok: true, kind: "progression", chart: { bars: 4 } });
    expect(errorsOf(paste({ ...progression, memo: "あ".repeat(401) }), "progression")).toEqual(["memo: 400 文字までにしてください"]);
  });

  // V420-REL 1-2 f: the AI writes the voicing of every chord in `{ }`; the drill reads the chart without them.
  describe("progression voicings", () => {
    const progression = (chart: string) => ({ schemaVersion: 1, kind: "progression", title: "押さえ方", key: "C", timeSignature: "4/4", bpm: 84, chart });
    const VOICED = "| Fmaj9{F2 C3 A3 E4 G4} | Fm9{F2 C3 Ab3 Eb4 G4} | Ebmaj9{Eb2 Bb2 G3 D4 F4} | Ab13{Ab2 Gb3 C4 F4} |";

    it("reads the chart with the braces taken out, and keeps them in the progression", () => {
      const result = readPastedPack(paste(progression(VOICED)), "progression");
      expect(result.ok).toBe(true);
      if (!result.ok || result.kind !== "progression") return;
      expect(result.chart.chords.map((entry) => entry.label)).toEqual(["Fmaj9", "Fm9", "Ebmaj9", "Ab13"]);
      expect(result.progression.chart).toBe(VOICED);
    });

    it("wants a `{ }` after every chord's name", () => {
      expect(errorsOf(paste(progression("| Fmaj9{F2 C3 A3 E4 G4} | Fm9 | Ebmaj9{Eb2 Bb2 G3 D4 F4} | Ab13{Ab2 Gb3 C4 F4} |")), "progression"))
        .toEqual(["chart: Fm9 の押さえ方がありません。コード名のすぐ後に { } で書いてください"]);
      expect(readPastedPack(paste(progression("| Fmaj9 {F2 C3 A3 E4 G4} | Fm9{F2 C3 Ab3 Eb4 G4} | Ebmaj9{Eb2 Bb2 G3 D4 F4} | Ab13{Ab2 Gb3 C4 F4} |")), "progression").ok).toBe(true);
    });

    it("checks each chord's braces: notes, count, range, the bass at the bottom and the chord's notes above", () => {
      expect(errorsOf(paste(progression("| Fmaj9{H2 C3 A3 E4 G4} |")), "progression"))
        .toEqual(["chart: Fmaj9 の { } の中の「H2」は読めません（F#4・Bb3 のように）"]);
      expect(errorsOf(paste(progression("| Fmaj9{C3 A3} |")), "progression"))
        .toEqual(["chart: Fmaj9 の押さえ方は 3〜6 音にしてください（今は 2 音）"]);
      expect(errorsOf(paste(progression("| Fmaj9{F2 C3 A3 E4 G4 A4 B4} |")), "progression"))
        .toEqual(["chart: Fmaj9 の押さえ方は 3〜6 音にしてください（今は 7 音）"]);
      expect(errorsOf(paste(progression("| Fmaj9{F1 C3 A3 E4 G4} |")), "progression"))
        .toEqual(["chart: Fmaj9 の押さえ方は C2〜C6 の間で書いてください"]);
      expect(errorsOf(paste(progression("| Fm9{E2 C3 Ab3 Eb4 G4} |")), "progression"))
        .toEqual(["chart: Fm9 の一番低い音は F にしてください"]);
      expect(errorsOf(paste(progression("| Fmaj9{F2 C3 Ab3 E4 G4} |")), "progression")[0])
        .toMatch(/^chart: Fmaj9 の音になっていません（コードに無い音 Ab/);
    });

    it("needs no `{ }` on `%`, `=` and `_`", () => {
      const result = readPastedPack(paste(progression("| Fmaj9{F2 C3 A3 E4 G4} | % | = | _ |")), "progression");
      expect(result.ok).toBe(true);
      expect(readPastedPack(paste(progression("| Cmaj7{C3 E4 G4 B4} = |")), "progression").ok).toBe(true);
    });

    it("shows the chart without the braces and gives the intake the braced one", () => {
      expect(readProgressionVoicings(VOICED).plain).toBe("| Fmaj9 | Fm9 | Ebmaj9 | Ab13 |");
      expect(textIntakeSeedOf({ schemaVersion: 1, kind: "progression", title: "押さえ方", key: "C", timeSignature: "4/4", bpm: 84, chart: VOICED }).text)
        .toContain(VOICED);
    });
  });

  it("accepts every built-in sample with no warning", () => {
    for (const sample of [...SAMPLE_PACKS.map((entry) => entry.pack), SEQUENCE_SAMPLE]) {
      const result = readPastedPack(JSON.stringify(sample), sample.kind);
      expect(result.ok, sample.title).toBe(true);
      if (result.ok && result.kind !== "progression") expect(result.warnings, sample.title).toEqual([]);
    }
  });
});

describe("prompts", () => {
  it("each prompt's own example passes the reader (the LLM is shown a valid shape)", () => {
    for (const kind of ["comping", "sequence", "progression"] as const) {
      const prompt = buildCreatePrompt(kind, "テーマ");
      expect(prompt).toContain("# テーマ\nテーマ");
      expect(readPastedPack(prompt, kind).ok, kind).toBe(true);
    }
  });
  it("puts the Vault chart in and asks only for the rhythm", () => {
    const prompt = buildCreatePrompt("comping", "16分", { title: "夜の曲", key: "Eb", timeSignature: "4/4", chart: "| Fm9 | Bb13 |" });
    expect(prompt).toContain("- chart: | Fm9 | Bb13 |");
    expect(prompt).toContain("リズムの型だけを考えてください");
  });
  it("asks for the chosen length and for the voicing shape", () => {
    const prompt = buildCreatePrompt("comping", "16分", undefined, { bars: 8 });
    expect(prompt).toContain("# 長さ\nchart は 8 小節にしてください。");
    expect(prompt).toContain("- \"voicings\": 右手の押さえ方（必ず書く）");
    expect(buildCreatePrompt("comping", "16分", { title: "夜", timeSignature: "4/4", chart: "| C | F |" }, { bars: 8 })).not.toContain("# 長さ");
    expect(buildCreatePrompt("comping", "16分")).not.toContain("# 長さ");
  });
  it("the repair request lists the errors and the JSON", () => {
    const text = buildRepairRequest("comping", [{ path: "pattern.rh[1]", message: "15 マスです" }], "{\"a\":1}");
    expect(text).toContain("- pattern.rh[1]: 15 マスです");
    expect(text).toContain("```json\n{\"a\":1}\n```");
  });
});
