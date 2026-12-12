import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { releaseBuildProblems, releaseEnvironmentProblem } from "./prepare.mjs";

// V434-R1 H-45: the release build must not inherit the fixture/debug switches, and the dist it leaves
// must be a production bundle with no source maps.

test("refuses the test fixture, the gallery and a debug build in the environment", () => {
  assert.match(releaseEnvironmentProblem({ VITE_P527_E2E_FIXTURE: "1" }), /VITE_P527_E2E_FIXTURE/);
  assert.match(releaseEnvironmentProblem({ VITE_P89_GALLERY: "1" }), /VITE_P89_GALLERY/);
  assert.match(releaseEnvironmentProblem({ TAURI_ENV_DEBUG: "true" }), /TAURI_ENV_DEBUG/);
  assert.match(releaseEnvironmentProblem({ TAURI_ENV_DEBUG: "1" }), /TAURI_ENV_DEBUG/);
});

test("accepts an ordinary production environment", () => {
  assert.equal(releaseEnvironmentProblem({}), undefined);
  assert.equal(releaseEnvironmentProblem({ TAURI_ENV_DEBUG: "false" }), undefined);
});

test("checks the built bundle: fixture=false and no .map", () => {
  const dir = mkdtempSync(join(tmpdir(), "lv434-prepare-"));
  try {
    writeFileSync(join(dir, "build-info.json"), JSON.stringify({ commit: "abc", fixture: false }));
    assert.deepEqual(releaseBuildProblems(dir), []);
    writeFileSync(join(dir, "app.js.map"), "{}");
    assert.match(releaseBuildProblems(dir).join("\n"), /\.map/);
    writeFileSync(join(dir, "build-info.json"), JSON.stringify({ fixture: true }));
    assert.match(releaseBuildProblems(dir).join("\n"), /fixture/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
