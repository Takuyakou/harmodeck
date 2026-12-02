import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { allHarmonyDrills, getAllUnits, getDrillSpec } from "../curriculum/allUnits";
import { renderKeyText } from "../keyText";
import type { HarmonyKey, HarmonyTonality } from "../types";

/**
 * P27-03-fix-2 F4: every curriculum word is written in C and rendered per key. This test freezes the C rendering to
 * `hl-text-c-baseline.json` (committed before the tokens were added). Only the C texts that F5, F6 and F7 change on
 * purpose may differ; this record is that complete list (key → the new C text), so a change nobody reviewed fails here.
 */
const BASELINE = JSON.parse(
  readFileSync(new URL("./fixtures/hl-text-c-baseline.json", import.meta.url), "utf8"),
) as Record<string, string>;
const KEYS: readonly HarmonyKey[] = Array.from({ length: 12 }, (_, index) => index as HarmonyKey);

/** The reviewed C changes of F5 (Unit 14's borrowed half) / F6 (Unit 17's rebuild) / F7 (the Japanese words). */
const C_TEXT_CHANGES: Readonly<Record<string, string>> = {
  // F5: Unit 14's borrowed half keeps the destination key's letters.
  "dominant-tensions/chromatic-loop-ii-v/example/B/title": "半音下のキーへループ（ii9 – V13 – Imaj7 を半音下で）",
  "dominant-tensions/chromatic-loop-ii-v/hint/3": "半音下の C♯m9 へ、共通音 B4 を残して移ります",
  "dominant-tensions/chromatic-loop-ii-v/hint/4": "半音下のキーの V13（F♯13）です",
  // F6: Unit 17's two drills are rebuilt (five and six voices, the upper triad named).
  "chromatic-tension-scales/altered-two-triads/example/B/title": "オルタードの 2 トライアド",
  "chromatic-tension-scales/altered-two-triads/hint/0": "3度 B と 7度 F の上に、E♭ の三和音（E♭-G-B♭）を重ねます",
  "chromatic-tension-scales/altered-two-triads/hint/1": "三和音を全音下の D♭（D♭-F-A♭）へ平行に下げます",
  "chromatic-tension-scales/altered-two-triads/hint/2": "A♭ を G へ、D♭ を D へ動かして 6/9 に着地します",
  "chromatic-tension-scales/altered-two-triads/summary": "右手で V7 の3度・7度を保ち、上の三和音を全音下へ平行に動かします",
  "chromatic-tension-scales/altered-two-triads/title": "2. オルタードの 2 トライアド（E♭ → D♭ を V7 の上に）",
  "chromatic-tension-scales/diminished-scale-v7/hint/1": "G を A♭（♭9）、D を E（13）へ上げます",
  "chromatic-tension-scales/diminished-scale-v7/hint/2": "A♭ を G へ、F を E へ下げて Imaj7 に着地します",
  "chromatic-tension-scales/diminished-scale-v7/summary": "V7 の上に ♭9 と 13 を足し、ディミニッシュ・スケールの響きで Imaj7 へ解決します",
  "chromatic-tension-scales/diminished-scale-v7/title": "1. ディミニッシュ色彩（V7 – V13♭9 – Imaj7）",
  // F7: the English mode and completeness words become Japanese.
  "diatonic-7th-cycle/cycle-8chords/example/B/title": "完全形から始め viiø7 の減5度を保つ交互サイクル",
  "diatonic-7th-cycle/cycle-8chords/hint/0": "完全形（1-3-5-7）から始めます",
  "diatonic-7th-cycle/cycle-8chords/hint/1": "省略形。5度（C）を省き、3度と7度を残します",
  "diatonic-7th-cycle/cycle-8chords/hint/2": "完全形。減5度の F を同じ高さに保ちます",
  "diatonic-7th-cycle/cycle-8chords/hint/3": "省略形。5度（B）を省きます",
  "diatonic-7th-cycle/cycle-8chords/hint/4": "完全形。7th は次の和音の3度へ下行します",
  "diatonic-7th-cycle/cycle-8chords/hint/5": "省略形。5度（A）を省きます",
  "diatonic-7th-cycle/cycle-8chords/hint/6": "完全形。7th の F が次の I の3度 E へ解決します",
  "diatonic-7th-cycle/cycle-8chords/hint/7": "省略形。第7音を半音下げて着地します",
  "diatonic-7th-cycle/cycle-8chords/principle": "第7音の順次下行と 完全形 ⇄ 省略形",
  "diatonic-7th-cycle/cycle-8chords/title": "2. 4度サイクル 8 和音（完全形 ⇄ 省略形）",
  "dominant-tensions/major-9-13/example/A/title": "ナチュラルテンション→メジャー（G13 → Cmaj7）",
  "dominant-tensions/major-9-13/example/B/title": "フラットテンション→マイナー（G7♭13 → Cm6/9）",
  "dominant-tensions/minor-b9-b13/example/A/title": "ナチュラルテンション→メジャー（G13 → Cmaj7）",
  "dominant-tensions/minor-b9-b13/example/B/title": "フラットテンション→マイナー（G7♭13 → Cm6/9）",
  "minor-scales-in-practice/harmonic-minor/example/B/title": "和声的短音階（V7 → i）",
  "minor-scales-in-practice/harmonic-minor/title": "2. 和声的短音階（i – iv – V7 – i）",
  "minor-scales-in-practice/melodic-minor/example/C/title": "旋律的短音階（IV – V → i）",
  "minor-scales-in-practice/melodic-minor/title": "3. 旋律的短音階（i – IV – V – i）",
  "minor-scales-in-practice/mixed-minor-line/example/A/title": "自然的 → 和声的短音階の混用",
  "minor-scales-in-practice/natural-minor/example/A/title": "自然的短音階（v → i）",
  "minor-scales-in-practice/natural-minor/title": "1. 自然的短音階（i – iv – v – i）",
  "modal-triads-and-blending/blend-dorian-aeolian/example/A/title": "ドリアンのみ（i – IV/i – i）",
  "modal-triads-and-blending/blend-dorian-aeolian/principle": "ドリアンと自然的短音階の1音差ブレンド",
  "modal-triads-and-blending/blend-dorian-aeolian/title": "4. 1音差ブレンド：ドリアン ＋ 自然的短音階（♮6→♭6）",
  "modal-triads-and-blending/blend-major-lydian/example/A/title": "メジャーのみ（I – IV – I）",
  "modal-triads-and-blending/blend-major-lydian/principle": "メジャーとリディアンの1音差ブレンド",
  "modal-triads-and-blending/blend-major-lydian/title": "3. 1音差ブレンド：メジャー ＋ リディアン（♯4→♮4）",
  "modal-triads-and-blending/blend-major-mixolydian/example/A/title": "メジャーのみ（I – IV – V7 – I）",
  "modal-triads-and-blending/blend-major-mixolydian/principle": "メジャーとミクソリディアンの1音差ブレンド",
  "modal-triads-and-blending/blend-major-mixolydian/title": "2. 1音差ブレンド：メジャー ＋ ミクソリディアン（♭7→♮7）",
  "seven-modes/mode-dorian/example/A/title": "自然的短音階（i – iv – i）",
  "seven-modes/mode-dorian/example/B/title": "ドリアン（i – IV/i – i）",
  "seven-modes/mode-locrian/example/A/title": "ドリアン（i – IV/i – i）",
  "seven-modes/mode-locrian/example/B/title": "ロクリアン（iø7 – ♭IImaj7 – iø7）",
  "seven-modes/mode-phrygian/example/A/title": "自然的短音階（i – iv – i）",
  "seven-modes/mode-phrygian/example/B/title": "フリジアン（i – ♭II – i）",
  "unit/diatonic-7th-cycle/abSummary": "同じ位置へ飛び直す vs 完全形⇄省略形交互連結",
  "unit/diatonic-7th-cycle/summary": "残りの7th 3種を確かめ、完全形 ⇄ 省略形で4度循環を巡ります",
  "unit/minor-scales-in-practice/abSummary": "自然的 vs 和声的・旋律的",
  "unit/seven-modes/abSummary": "イオニアン（C-F-C） vs リディアン（C-D/C-C）",
};

const C_KEY = 0 as HarmonyKey;
const contextOf = (keyPc: HarmonyKey, tonality: HarmonyTonality) => ({ keyPc, tonality });
/** V410-01: Units 18–19 and Unit 5-4 are new content; the frozen baseline has no words for them. */
const NEW_CONTENT = /^(?:unit\/(?:pedal-and-line-cliche|passing-diminished)|(?:pedal-and-line-cliche|passing-diminished)\/|triad-inversions\/canon-descending-bass)/;

function cTexts(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const unit of getAllUnits()) {
    out[`unit/${unit.unitId}/title`] = unit.title;
    out[`unit/${unit.unitId}/summary`] = unit.summary;
    out[`unit/${unit.unitId}/abSummary`] = unit.abSummary;
  }
  for (const meta of allHarmonyDrills()) {
    const base = `${meta.unitId}/${meta.drillId}`;
    const context = contextOf(C_KEY, meta.tonality);
    out[`${base}/title`] = renderKeyText(meta.title, context);
    out[`${base}/summary`] = renderKeyText(meta.summary, context);
    out[`${base}/principle`] = renderKeyText(meta.principle, context);
    if (meta.shortLabel !== undefined) out[`${base}/shortLabel`] = meta.shortLabel;
    const spec = getDrillSpec(meta.unitId, meta.drillId, C_KEY)!;
    spec.steps.forEach((step, index) => {
      out[`${base}/hint/${index}`] = step.voiceHintOnMismatch;
    });
    for (const example of spec.examples) out[`${base}/example/${example.id}/title`] = example.title;
  }
  return out;
}

describe("P27-03-fix-2 F4: the C text baseline", () => {
  it("renders every templated word in C exactly as the frozen baseline, but for the reviewed F5/F6/F7 changes", () => {
    const actual = cTexts();
    const differences: string[] = [];
    for (const key of [...new Set([...Object.keys(actual), ...Object.keys(BASELINE), ...Object.keys(C_TEXT_CHANGES)])].sort()) {
      const expected = C_TEXT_CHANGES[key] ?? BASELINE[key];
      if (expected === undefined && actual[key] !== undefined && NEW_CONTENT.test(key)) continue;
      if (actual[key] !== expected) {
        differences.push(`${key}\n  expected: ${expected ?? "(none)"}\n  now:      ${actual[key] ?? "(none)"}`);
      }
    }
    // The record may only name texts that really differ from the baseline, and every one must still be rendered.
    for (const [key, changed] of Object.entries(C_TEXT_CHANGES)) {
      if (actual[key] === undefined) differences.push(`${key}: listed as changed but not rendered`);
      if (changed === BASELINE[key]) differences.push(`${key}: listed as changed but equals the baseline`);
    }
    expect(differences, differences.join("\n")).toEqual([]);
  });

  it("leaves no token behind in any of the 64 drills × 12 keys", () => {
    const leftovers: string[] = [];
    for (const meta of allHarmonyDrills()) {
      for (const key of KEYS) {
        const texts = [renderKeyText(meta.title, contextOf(key, meta.tonality)), renderKeyText(meta.summary, contextOf(key, meta.tonality)), renderKeyText(meta.principle, contextOf(key, meta.tonality))];
        const spec = getDrillSpec(meta.unitId, meta.drillId, key)!;
        for (const step of spec.steps) texts.push(step.voiceHintOnMismatch);
        for (const example of spec.examples) texts.push(example.title);
        for (const text of texts) if (text.includes("{")) leftovers.push(`${meta.unitId}/${meta.drillId} ${key}: ${text}`);
      }
    }
    expect(leftovers).toEqual([]);
  });

  it("writes the two G cases in G", () => {
    const branch = getDrillSpec("modulation-techniques", "dim7-branch-1", 7)!;
    expect(branch.steps[0]!.voiceHintOnMismatch).toBe("G の I から減7へ入ります");
    const major913 = getDrillSpec("dominant-tensions", "major-9-13", 7)!;
    expect(major913.steps[2]!.voiceHintOnMismatch).toBe("第7音 C4 を半音下げて Imaj7 の3度へ解決します");
  });
});
