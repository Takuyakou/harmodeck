import { expect, it } from "vitest";
import { LOOP24_LEFT_FINGERS, LOOP24_RIGHT_FINGERS } from "../../../domain/harmonyLab/loop24";
import { loop24FingerLabels } from "./loop24FingerLabels";

it("shows each C once for C D E C", () => {
  const labels = loop24FingerLabels("both", { left: [48, 50, 52, 48], right: [60, 62, 64, 60] },
    LOOP24_LEFT_FINGERS[0]!, LOOP24_RIGHT_FINGERS[0]!);
  expect(labels.get(48)).toBe("5");
  expect(labels.get(60)).toBe("1");
});

it("orders changes within the hand and separates hands", () => {
  const notes = { left: [60], right: [60, 60] };
  expect(loop24FingerLabels("right", notes, [5], [1, 2]).get(60)).toBe("1→2");
  expect(loop24FingerLabels("both", notes, [5], [1, 2]).get(60)).toBe("5·1→2");
});
