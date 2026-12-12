import { describe, expect, it } from "vitest";
import { isDebugBuild } from "./buildFlags";

/**
 * V434-R1 M-25-1: `TAURI_ENV_DEBUG=0` / `false` used to be truthy, so a production bundle was built unminified
 * with source maps. Only `1` / `true` are debug.
 */
describe("V434-R1 M-25-1 the build flags", () => {
  it("keeps the production bundle minified for 0 and false", () => {
    for (const value of ["0", "false", "no", "", undefined]) {
      expect(isDebugBuild(value), String(value)).toBe(false);
    }
  });

  it("turns minification off only for 1 and true", () => {
    for (const value of ["1", "true", "TRUE", "True"]) {
      expect(isDebugBuild(value), value).toBe(true);
    }
  });
});
