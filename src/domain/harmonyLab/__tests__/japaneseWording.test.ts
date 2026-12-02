import { describe, expect, it } from "vitest";
import { allHarmonyDrills, getAllUnits, getDrillSpec } from "../curriculum/allUnits";
import { renderKeyText } from "../keyText";
import type { HarmonyKey } from "../types";

/**
 * P27-03-fix-2 F7: the curriculum is written in Japanese. No mode or chord-quality word may stay in English in any of
 * the words the stage and the map show (hints, titles, summaries, principles, A/B lines, tab labels, example titles).
 */
const C_KEY = 0 as HarmonyKey;
const ENGLISH = /\b(?:Major|Minor|Natural|Harmonic|Melodic|Ionian|Dorian|Phrygian|Lydian|Mixolydian|Aeolian|Locrian|Complete|Incomplete|Phase)\b/;

function wordsOfTheCurriculum(): readonly { readonly where: string; readonly text: string }[] {
  const out: { where: string; text: string }[] = [];
  for (const unit of getAllUnits()) {
    out.push({ where: `unit/${unit.unitId}/title`, text: unit.title });
    out.push({ where: `unit/${unit.unitId}/summary`, text: unit.summary });
    out.push({ where: `unit/${unit.unitId}/abSummary`, text: unit.abSummary });
  }
  for (const meta of allHarmonyDrills()) {
    const base = `${meta.unitId}/${meta.drillId}`;
    const context = { keyPc: C_KEY, tonality: meta.tonality } as const;
    out.push({ where: `${base}/title`, text: renderKeyText(meta.title, context) });
    out.push({ where: `${base}/summary`, text: renderKeyText(meta.summary, context) });
    out.push({ where: `${base}/principle`, text: renderKeyText(meta.principle, context) });
    if (meta.shortLabel !== undefined) out.push({ where: `${base}/shortLabel`, text: meta.shortLabel });
    const spec = getDrillSpec(meta.unitId, meta.drillId, C_KEY)!;
    spec.steps.forEach((step, index) => out.push({ where: `${base}/hint/${index}`, text: step.voiceHintOnMismatch }));
    for (const example of spec.examples) out.push({ where: `${base}/example/${example.id}/title`, text: example.title });
  }
  return out;
}

describe("P27-03-fix-2 F7: the curriculum's words are Japanese", () => {
  it("leaves no English mode, quality or completeness word in the 56 drills and the 17 units", () => {
    const words = wordsOfTheCurriculum();
    expect(words.length).toBeGreaterThan(56 * 6);
    const leftovers = words
      .map((entry) => ({ ...entry, match: ENGLISH.exec(entry.text)?.[0] }))
      .filter((entry) => entry.match !== undefined)
      .map((entry) => `${entry.where}: ${entry.match} in ${entry.text}`);
    expect(leftovers).toEqual([]);
  });

  it("uses the decided Unit 4 words", () => {
    const unit = getAllUnits().find((entry) => entry.unitId === "minor-scales-in-practice")!;
    expect(unit.abSummary).toBe("自然的 vs 和声的・旋律的");
    expect(getDrillSpec("minor-scales-in-practice", "natural-minor", C_KEY)!.meta.title).toBe("1. 自然的短音階（i – iv – v – i）");
    expect(getDrillSpec("minor-scales-in-practice", "harmonic-minor", C_KEY)!.meta.title).toBe("2. 和声的短音階（i – iv – V7 – i）");
    expect(getDrillSpec("minor-scales-in-practice", "melodic-minor", C_KEY)!.meta.title).toBe("3. 旋律的短音階（i – IV – V – i）");
    expect(getDrillSpec("minor-scales-in-practice", "mixed-minor-line", C_KEY)!.examples[0]!.title).toBe("自然的 → 和声的短音階の混用");
  });
});
