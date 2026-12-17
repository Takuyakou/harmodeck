import { describe, expect, it } from "vitest";
import { spreadCompactStaffFingers } from "./grandStaffCompactFingers";

describe("compact score finger callouts", () => {
  it("spreads tightly stacked real-style rows around their original centre", () => {
    expect(spreadCompactStaffFingers([43,66,89], 10, 130)).toEqual([31,66,101]);
  });
  it("keeps all five labels inside the existing surface at either edge", () => {
    expect(spreadCompactStaffFingers([-23,-19,0,4,12],0,180)).toEqual([18,53,88,123,158]);
    expect(spreadCompactStaffFingers([120,122,146,150,160],0,180)).toEqual([22,57,92,127,162]);
  });
  it("does not assign an enlarged layout for a hand whose labels cannot fit", () => {
    expect(spreadCompactStaffFingers([],0,40)).toEqual([]);
    expect(spreadCompactStaffFingers([20,25,40,60,80],0,140)).toBeUndefined();
  });
  it("does not manufacture any new room, even for a source span beyond both edges", () => {
    expect(spreadCompactStaffFingers([-100,0,300], 20, 200)).toEqual([38,73,182]);
  });
});
