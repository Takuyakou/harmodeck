import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildMismatch, fetchBuildMismatch, headCommit, readBuildInfo } from "./build-identity.mjs";

/**
 * V432-R: the four red screens were compared with an afternoon run, and one possible cause was a `dist/` built from a
 * different commit kept by an earlier round. These check the guard that now stops such a run before its first test.
 */
function distWith(info) {
  const dir = mkdtempSync(join(tmpdir(), "lv-build-identity-"));
  if (info !== undefined) writeFileSync(join(dir, "build-info.json"), JSON.stringify(info));
  return dir;
}

const HEAD = "9af92b11";

test("a fixture build of this commit passes", () => {
  assert.equal(buildMismatch(distWith({ commit: HEAD, fixture: true }), HEAD), "");
});

test("a build of another commit stops the run and names both commits", () => {
  const mismatch = buildMismatch(distWith({ commit: "b1b23756", fixture: true }), HEAD);
  assert.match(mismatch, /b1b23756/u);
  assert.match(mismatch, new RegExp(HEAD, "u"));
});

test("a production build (not the fixture) stops the run", () => {
  assert.match(buildMismatch(distWith({ commit: HEAD, fixture: false }), HEAD), /not built as the test fixture/u);
});

test("a missing build-info.json stops the run", () => {
  assert.match(buildMismatch(distWith(undefined), HEAD), /build-info\.json is missing/u);
});

test("readBuildInfo returns undefined when the file cannot be read", () => {
  assert.equal(readBuildInfo(distWith(undefined)), undefined);
});

test("headCommit asks git for the short form of HEAD", () => {
  let asked;
  const value = headCommit("D:/root", (command, args, options) => {
    asked = { command, args, options };
    return "abc12345\n";
  });
  assert.equal(value, "abc12345");
  assert.deepEqual(asked.args, ["rev-parse", "--short=8", "HEAD"]);
});

test("the served build is checked too, so a reused server cannot hide a stale preview", async () => {
  const response = (body, ok = true, status = 200) => ({ ok, status, json: async () => body });
  assert.equal(await fetchBuildMismatch("http://127.0.0.1:4174", HEAD, async () => response({ commit: HEAD, fixture: true })), "");
  assert.match(
    await fetchBuildMismatch("http://127.0.0.1:4174", HEAD, async () => response({ commit: "b1b23756", fixture: true })),
    /reused server or an old preview/u,
  );
  assert.match(
    await fetchBuildMismatch("http://127.0.0.1:4174", HEAD, async () => response({}, false, 404)),
    /no build-info\.json/u,
  );
  assert.match(
    await fetchBuildMismatch("http://127.0.0.1:4174", HEAD, async () => { throw new Error("ECONNREFUSED"); }),
    /did not answer/u,
  );
});
