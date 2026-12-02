import { describe, expect, it } from "vitest";
import { tallKeyHeight, tallMarkScale } from "./tallKeyHeight";

describe("UI-01 tall keyboards", () => {
  it("keeps 128px up to 760px and grows to 200px", () => {
    expect(tallKeyHeight(720)).toBe(128);
    expect(tallKeyHeight(760)).toBe(128);
    expect(tallKeyHeight(821)).toBe(162);
    expect(tallKeyHeight(900)).toBe(200);
    expect(tallKeyHeight(1080)).toBe(200);
  });
  it("grows the marks with the keys, at most 1.4", () => {
    expect(tallMarkScale(128)).toBe(1);
    expect(tallMarkScale(162)).toBe(1.27);
    expect(tallMarkScale(200)).toBe(1.4);
  });
});
