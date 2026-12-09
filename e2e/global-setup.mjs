/* global process, console */
import { execFileSync } from "node:child_process";
import { fetchBuildMismatch, headCommit } from "../scripts/build-identity.mjs";

/**
 * V432-R: before any test runs, the server that Playwright will drive has to be serving the fixture build of this
 * commit. A preview left over from an earlier round, or a reused server, would otherwise be read as "this commit is
 * red". The check is one small fetch; when it fails the whole run stops with the two commits named.
 */
export default async function globalSetup() {
  const root = process.cwd();
  const head = headCommit(root, execFileSync);
  const baseURL = `http://127.0.0.1:${process.env.LOOP_VAULT_PLAYWRIGHT_PORT ?? 4174}`;
  const mismatch = await fetchBuildMismatch(baseURL, head);
  if (mismatch) throw new Error(`build identity: ${mismatch}`);
  console.log(`build identity: PASS 窶・the server serves the fixture build of ${head}`);
}
