/* global process, fetch, console */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * V432-R (the four red screens): a browser run must know that the bundle it is about to drive was built from the
 * commit checked out now. A `dist/` left over from an earlier round, or a preview server that is still serving one,
 * makes a green or red result meaningless. The build writes `build-info.json` next to its assets (see vite.config),
 * and every entry point compares that file with `git rev-parse --short=8 HEAD` before the first test starts.
 */

/** The commit checked out now, in the 8-character form the build records. */
export function headCommit(root, exec = execFileSync) {
  const raw = exec("git", ["rev-parse", "--short=8", "HEAD"], { cwd: root, encoding: "utf8" });
  return String(raw).trim();
}

/** What the build in `dist` says about itself, or `undefined` when there is no fixture build there. */
export function readBuildInfo(distDir, read = readFileSync) {
  try {
    return JSON.parse(String(read(join(distDir, "build-info.json"), "utf8")));
  } catch {
    return undefined;
  }
}

/**
 * The reason the run must not start, or `""` when the build in `dist` is the fixture build of this commit.
 * The message names both commits: a skipped run is cheaper than a report that blames the wrong commit.
 */
export function buildMismatch(distDir, head) {
  const info = readBuildInfo(distDir);
  if (!info) return `dist/build-info.json is missing: build the fixture before running the browser tests (HEAD ${head})`;
  if (info.fixture !== true) return `dist was not built as the test fixture (HEAD ${head})`;
  if (info.commit !== head) {
    return `dist was built from ${info.commit}, but HEAD is ${head}: rebuild the fixture (the run would test an older screen)`;
  }
  return "";
}

/** The same check for a server that is already running, so a reused preview cannot hide a stale build. */
export async function fetchBuildMismatch(baseURL, head, fetchImpl = fetch) {
  let info;
  try {
    const response = await fetchImpl(`${baseURL.replace(/\/$/, "")}/build-info.json`, { cache: "no-store" });
    if (!response.ok) return `the server at ${baseURL} has no build-info.json (HTTP ${response.status}); HEAD ${head}`;
    info = await response.json();
  } catch (error) {
    return `the server at ${baseURL} did not answer build-info.json (${error instanceof Error ? error.message : String(error)}); HEAD ${head}`;
  }
  if (info.fixture !== true) return `the server at ${baseURL} is not serving the test fixture; HEAD ${head}`;
  if (info.commit !== head) {
    return `the server at ${baseURL} is serving the build of ${info.commit}, but HEAD is ${head} (a reused server or an old preview)`;
  }
  return "";
}

/** Throws with the message above; used by the runners, where stopping the run is the point. */
export function assertBuildMatchesHead(distDir, head) {
  const mismatch = buildMismatch(distDir, head);
  if (mismatch) throw new Error(mismatch);
}

if (process.argv[1] && process.argv[1].endsWith("build-identity.mjs")) {
  const root = process.cwd();
  const head = headCommit(root);
  const mismatch = buildMismatch(join(root, "dist"), head);
  if (mismatch) {
    console.error(mismatch);
    process.exitCode = 1;
  } else {
    console.log(`build identity: PASS 窶・dist is the fixture build of ${head}`);
  }
}
