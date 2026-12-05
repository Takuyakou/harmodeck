import { describe, expect, it } from "vitest";
import { calibrationText, cardMeta, kindLabel, lastPlayedText, shapeLabel, stateLabel } from "./drillLabels";
import type { CompingPackV1 } from "../../domain/customDrill/types";

const pack = (over: Partial<CompingPackV1> = {}): CompingPackV1 => ({
  schemaVersion: 1, kind: "comping", title: "t", goal: "g", focus: "f", key: "C", timeSignature: "4/4",
  bpm: 96, slotsPerBeat: 2, chart: "| Cmaj7 |", pattern: { rh: ["X...X..."] }, ...over,
});

describe("Custom Drill's words", () => {
  it("names the four states", () => {
    expect([stateLabel("open"), stateLabel("active"), stateLabel("tomorrow"), stateLabel("clear")])
      .toEqual(["未着手", "進行中", "翌日に確かめる", "クリア"]);
  });

  it("names the two kinds", () => {
    expect(kindLabel("comping")).toBe("バッキング");
    expect(kindLabel("sequence")).toBe("単音ライン");
  });

  it("says when it was last played (today / yesterday / n days / never)", () => {
    const now = new Date("2026-12-05T12:00:00.000Z");
    expect(lastPlayedText("2026-12-05T01:00:00.000Z", now)).toBe("最後に弾いた日 今日");
    expect(lastPlayedText("2026-12-04T01:00:00.000Z", now)).toBe("最後に弾いた日 昨日");
    expect(lastPlayedText("2026-12-02T01:00:00.000Z", now)).toBe("最後に弾いた日 3日前");
    expect(lastPlayedText(undefined, now)).toBe("まだ弾いていません");
  });

  it("writes the card's meta line, with swing only when there is some", () => {
    expect(cardMeta(pack())).toBe("C · 96 BPM · 8分");
    expect(cardMeta(pack({ swing: 0.14, slotsPerBeat: 4 }))).toBe("C · 96 BPM · 16分 · スウィング 14%");
  });

  it("writes the shape, adding the tension", () => {
    expect(shapeLabel(pack({ voicing: { shape: "rootless", tension: true } }))).toBe("ルートレス＋テンション");
    expect(shapeLabel(pack({ voicing: { shape: "shell" } }))).toBe("シェル");
    expect(shapeLabel(pack())).toBe("シェル");
    expect(shapeLabel(pack({ voicing: { shape: "quartal" } }))).toBe("4度");
  });

  it("writes the calibration pill (+ / − / none)", () => {
    expect(calibrationText(undefined)).toBe("未設定");
    expect(calibrationText({ offsetMs: 20, at: "2026-12-03T04:00:00.000Z" })).toMatch(/^\+20ms · \d+\/\d+$/);
    expect(calibrationText({ offsetMs: -12, at: "2026-12-03T04:00:00.000Z" })).toMatch(/^−12ms · \d+\/\d+$/);
  });
});
