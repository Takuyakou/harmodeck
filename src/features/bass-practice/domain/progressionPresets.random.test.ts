import { describe, expect, it } from "vitest";
import { createSeededRandom } from "./determinism";
import { BASSLINE_PROGRESSION_PRESETS, buildBasslinePresetSnapshot, pickRandomBasslineQuestion, type BasslineRandomQuestion } from "./progressionPresets";

describe("V431-A §3: random chord-progression bass questions", () => {
  const draw = (seed: string, count: number): BasslineRandomQuestion[] => {
    const random = createSeededRandom(seed).next;
    const questions: BasslineRandomQuestion[] = [];
    for (let index = 0; index < count; index += 1) questions.push(pickRandomBasslineQuestion(random, questions[index - 1]));
    return questions;
  };

  it("never repeats the previous preset and key, and moves across presets and keys", () => {
    const questions = draw("v431a", 200);
    questions.slice(1).forEach((question, index) => {
      expect(question.presetId === questions[index]!.presetId && question.key === questions[index]!.key).toBe(false);
    });
    expect(new Set(questions.slice(0, 20).map((question) => question.presetId)).size).toBeGreaterThanOrEqual(2);
    expect(new Set(questions.slice(0, 20).map((question) => question.key)).size).toBeGreaterThanOrEqual(2);
  });

  it("keeps each preset's own mode, so every question builds", () => {
    for (const question of draw("modes", 200)) {
      const preset = BASSLINE_PROGRESSION_PRESETS.find((candidate) => candidate.id === question.presetId)!;
      expect(question.key.split(" ")[1]).toBe(preset.defaultKey.split(" ")[1]);
      expect(buildBasslinePresetSnapshot(question).ok).toBe(true);
    }
  });

  it("gives the same order for the same seed", () => {
    expect(draw("same", 10)).toEqual(draw("same", 10));
  });

  it("skips the previous pair even when the draw lands on it", () => {
    const first = pickRandomBasslineQuestion(() => 0);
    expect(pickRandomBasslineQuestion(() => 0, first)).not.toEqual(first);
  });
});
