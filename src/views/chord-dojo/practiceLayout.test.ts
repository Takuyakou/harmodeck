import { describe, expect, it } from "vitest";
import { practiceLayout, steadyRoom, type RoomHold } from "./practiceLayout";

const KEYS = 29;
const WIDE = { width: 1008, height: 900 };   // stacked
const NARROW = { width: 998, height: 900 };  // compact
const kindOf = (hold: RoomHold) => practiceLayout(hold.room!.width, hold.room!.height, KEYS).kind;

describe("steadyRoom (V432-U1 U2: the practice layout does not go back and forth)", () => {
  it("takes the first room and any room of the same layout", () => {
    let hold = steadyRoom({}, WIDE, KEYS, 0);
    expect(kindOf(hold)).toBe("stacked");
    hold = steadyRoom(hold, { width: 1200, height: 900 }, KEYS, 10);
    expect(hold.room).toEqual({ width: 1200, height: 900 });
  });

  it("changes back once, then holds the layout while the room keeps flipping between the same two sizes", () => {
    let hold = steadyRoom({}, WIDE, KEYS, 0);
    const kinds = [kindOf(hold)];
    for (let frame = 1; frame < 60; frame += 1) {
      hold = steadyRoom(hold, frame % 2 ? NARROW : WIDE, KEYS, frame * 16);
      kinds.push(kindOf(hold));
    }
    const changes = kinds.filter((kind, index) => index > 0 && kind !== kinds[index - 1]).length;
    expect(changes).toBe(2);
    expect(kindOf(steadyRoom(hold, NARROW, KEYS, 5000))).toBe(kinds[kinds.length - 1]);
  });

  it("still follows the window: there and back once (even quickly), or to another size, is taken", () => {
    let hold = steadyRoom({}, WIDE, KEYS, 0);
    hold = steadyRoom(hold, NARROW, KEYS, 16);
    expect(kindOf(steadyRoom(hold, WIDE, KEYS, 20))).toBe("stacked");
    expect(kindOf(steadyRoom(hold, WIDE, KEYS, 2000))).toBe("stacked");
    expect(kindOf(steadyRoom(hold, { width: 1400, height: 1000 }, KEYS, 40))).toBe("stacked");
  });
});

it("uses the side-by-side staff room for the wide studio keyboard without changing the compact frame", () => {
  const wide = practiceLayout(1208, 808, 29, true);
  expect(wide.kind).toBe("stacked");
  expect(wide.keyHeight).toBeGreaterThanOrEqual(205);
  expect(wide.keyHeight).toBeGreaterThan(practiceLayout(1208, 808, 29).keyHeight);
  expect(practiceLayout(1048, 640, 29, true).keyHeight).toBe(128);
});
