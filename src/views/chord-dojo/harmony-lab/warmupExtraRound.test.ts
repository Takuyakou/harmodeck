import { expect, it } from "vitest";
import { nextExtraRoundKey } from "./warmupExtraRound";

it("visits unplayed keys in the chosen order and never mutates live or daily marks", () => {
  const order = [0, 7, 2, 9] as const;
  const completed = new Set<0 | 7 | 2 | 9>([2, 9, 0]);
  expect(nextExtraRoundKey(2, order, completed)).toEqual({ key: 7, due: true });
  expect([...completed]).toEqual([2, 9, 0]);
  completed.add(7);
  expect(nextExtraRoundKey(2, order, completed)).toEqual({ key: 9, due: false });
});
