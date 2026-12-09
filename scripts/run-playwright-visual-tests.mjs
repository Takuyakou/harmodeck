/* global process */
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { assertBuildMatchesHead, headCommit } from "./build-identity.mjs";
import { visualPlaywrightTestEnvironmentKey } from "./playwright-web-server.js";

export const visualTestBuildDate = "2026-01-01T00:00:00.000Z";

/**
 * V432-R: the bundle used to be stamped `visual-test`, which cannot be compared with anything. It now carries the
 * commit checked out now, so a run can prove which screen it drove (see scripts/build-identity.mjs).
 */
export function visualTestBuildMetadata(root = process.cwd()) {
  return Object.freeze({
    VITE_BUILD_COMMIT: headCommit(root),
    VITE_BUILD_DATE: visualTestBuildDate,
  });
}

export function visualTestEnvironmentOverrides(root = process.cwd()) {
  return Object.freeze({
    ...visualTestBuildMetadata(root),
    VITE_P527_E2E_FIXTURE: "1",
    [visualPlaywrightTestEnvironmentKey]: "1",
  });
}

export function visualTestEnvironment(environment = process.env, root = process.cwd()) {
  return { ...environment, ...visualTestEnvironmentOverrides(root) };
}

export function playwrightArguments(argumentsToForward = []) {
  return ["test", ...argumentsToForward];
}

export function visualTestCommandPlan(argumentsToForward = [], environment = process.env) {
  const alreadyTypechecked = environment.LV_DX_PRECHECKED_TSC === "1";
  // FULL only: the pass before this one in the same run built the same fixture bundle from the same tree.
  const alreadyBuilt = environment.LV_DX_PREBUILT_FIXTURE === "1";
  return [
    ...alreadyTypechecked ? [] : [["node_modules/typescript/bin/tsc"]],
    ...alreadyBuilt ? [] : [["node_modules/vite/bin/vite.js", "build"]],
    ["node_modules/@playwright/test/cli.js", ...playwrightArguments(argumentsToForward)],
  ];
}

function run(args, environment) {
  const result = spawnSync(process.execPath, args, {
    env: environment,
    stdio: "inherit",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exitCode = result.status ?? 1;
  return result.status === 0;
}

export function runPlaywrightVisualTests(argumentsToForward = process.argv.slice(2), root = process.cwd()) {
  const environment = visualTestEnvironment(process.env, root);
  const head = environment.VITE_BUILD_COMMIT;
  for (const args of visualTestCommandPlan(argumentsToForward, environment)) {
    // V432-R: right before Playwright, the bundle on disk has to be the fixture build of this commit. A `dist/`
    // left over from an earlier round would drive an older screen and the result would name the wrong commit.
    if (args[0].includes("@playwright/test/cli.js")) assertBuildMatchesHead(`${root}/dist`, head);
    if (!run(args, environment)) return false;
  }
  return true;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  runPlaywrightVisualTests();
}
