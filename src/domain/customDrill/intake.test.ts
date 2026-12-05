import { describe, expect, it } from "vitest";
import { textIntakeSeedOf } from "./intake";

const progression = {
  schemaVersion: 1 as const, kind: "progression" as const, title: "  テスト進行 3拍子  ",
  key: "Eb", timeSignature: "3/4" as const, bpm: 132,
  chart: "| Ebmaj7 | Cm7 | Fm7 | Bb7 |  ", memo: "Fm7 から Bb7 へ; 3 拍子のワルツ",
};

describe("textIntakeSeedOf", () => {
  it("writes the four setting lines and the chart", () => {
    expect(textIntakeSeedOf(progression).text).toBe("Key: Eb\nTime Signature: 3/4\nBPM: 132\n| Ebmaj7 | Cm7 | Fm7 | Bb7 |\n");
  });

  it("trims the title", () => {
    expect(textIntakeSeedOf(progression).title).toBe("テスト進行 3拍子");
  });

  it("writes the memo with 、 and one space at a time", () => {
    expect(textIntakeSeedOf(progression).memo).toBe("Fm7 から Bb7 へ、 3 拍子のワルツ");
  });

  it("leaves an empty memo out", () => {
    expect(textIntakeSeedOf({ ...progression, memo: " ; " }).memo).toBeUndefined();
    expect(textIntakeSeedOf({ ...progression, memo: undefined }).memo).toBeUndefined();
  });
});
