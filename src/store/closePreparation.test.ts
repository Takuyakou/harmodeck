import { afterEach, describe, expect, it, vi } from "vitest";
import { registerClosePreparation, runClosePreparations } from "./closePreparation";

/** V434-R1 M-12: every close preparation runs (and the caller's flush follows) even when one throws. */
const cleanups: Array<() => void> = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});

describe("V434-R1 M-12 the close preparations", () => {
  it("runs the rest after one throws, and does not throw itself", () => {
    const calls: string[] = [];
    cleanups.push(registerClosePreparation(() => { calls.push("first"); }));
    cleanups.push(registerClosePreparation(() => { calls.push("boom"); throw new Error("no"); }));
    cleanups.push(registerClosePreparation(() => { calls.push("last"); }));
    expect(() => runClosePreparations()).not.toThrow();
    expect(calls).toEqual(["first", "boom", "last"]);
  });

  it("does not swallow the following preparation's work when the first fails", () => {
    const later = vi.fn();
    cleanups.push(registerClosePreparation(() => { throw new Error("no"); }));
    cleanups.push(registerClosePreparation(later));
    runClosePreparations();
    expect(later).toHaveBeenCalledOnce();
  });
});
