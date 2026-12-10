#!/usr/bin/env node
/* global console, process */
/**
 * `node scripts/release/publish.mjs --version 4.3.0`
 *
 * The step that leaves this machine: the audit again, the public branch to `master`, the tag, and the GitHub
 * release with the four files. Every step stops the script; nothing is forced.
 */
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { checkSumsAgainst, quoteCmdArg } from "./lib.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
// The hand-off folder sits beside the main checkout, also when this is a worktree inside the repository (.worktrees/<name>).
const commonDir = spawnSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd: root, encoding: "utf8", windowsHide: true }).stdout?.trim();
if (!commonDir) fail("git の共通フォルダが分かりません（lv-handoff の場所を決められません）");
const handoff = resolve(commonDir, "..", "..", "lv-handoff");

function fail(message) {
  console.error(`STOP: ${message}`);
  process.exit(1);
}
function sh(command, args) {
  const line = [command, ...args.map(quoteCmdArg)].join(" ");
  const result = spawnSync(line, [], { cwd: root, encoding: "utf8", windowsHide: true, shell: true });
  if (result.error) fail(`${line} could not start: ${result.error.message}`);
  return { status: result.status, out: `${result.stdout ?? ""}${result.stderr ?? ""}`.trim() };
}
function must(command, args, label = `${command} ${args.join(" ")}`) {
  console.log(`\n## ${label}`);
  const result = sh(command, args);
  if (result.out) console.log(result.out);
  if (result.status !== 0) fail(`${label}\n${result.out}`);
  return result.out;
}
function npm(args) {
  return must(process.platform === "win32" ? "npm.cmd" : "npm", args);
}

/** review #40: the three files hashed again and checked against SHA256SUMS, so a file changed after prepare never goes up. */
function verifyUploads(folder, files) {
  const sums = readFileSync(join(folder, "SHA256SUMS"), "utf8");
  const hashes = files.map((name) => ({ name, hash: createHash("sha256").update(readFileSync(join(folder, name))).digest("hex") }));
  const problems = checkSumsAgainst(sums, hashes);
  if (problems.length) fail(`SHA256SUMS と上げるファイルが合いません: ${problems.join(" / ")}`);
  console.log(`
## SHA256SUMS: ${files.length} files match`);
}

function main() {
  const argv = process.argv.slice(2);
  const version = argv.includes("--version") ? argv[argv.indexOf("--version") + 1] : undefined;
  if (!version || !/^\d+\.\d+\.\d+$/.test(version)) fail("--version 4.3.0 のように版を渡してください");
  const notes = `docs/release/v${version}/release-notes.md`;
  const tag = `v${version}`;
  const branch = `public/${tag}`;
  const folder = join(handoff, "release", `v${version}`);
  for (const name of [`HarmoDeck_${version}_x64-setup.exe`, `HarmoDeck_${version}_x64_ja-JP.msi`, "HarmoDeck.exe", "SHA256SUMS"]) {
    if (!existsSync(join(folder, name))) fail(`${join(folder, name)} がありません（先に prepare を流してください）`);
  }
  const uploads = [`HarmoDeck_${version}_x64-setup.exe`, `HarmoDeck_${version}_x64_ja-JP.msi`, "HarmoDeck.exe"];
  verifyUploads(folder, uploads);

  npm(["run", "validate:docs-layout", "--", "--release", "--text-file", notes, "--text", `HarmoDeck ${tag}`]);
  must("git", ["push", "origin", `${branch}:master`], `git push origin ${branch}:master`);
  must("git", ["push", "origin", tag], `git push origin ${tag}`);
  verifyUploads(folder, uploads);
  must("gh", [
    "release", "create", tag,
    "--repo", "Takuyakou/harmodeck",
    "--title", `HarmoDeck ${tag}`,
    "--notes-file", notes,
    join(folder, `HarmoDeck_${version}_x64-setup.exe`),
    join(folder, `HarmoDeck_${version}_x64_ja-JP.msi`),
    join(folder, "HarmoDeck.exe"),
    join(folder, "SHA256SUMS"),
  ], "gh release create");

  const sums = readFileSync(join(folder, "SHA256SUMS"), "utf8").trim();
  appendFileSync(join(handoff, "done", `release-v${version}.md`), [
    "",
    "## 公開",
    "",
    `- \`git push origin ${branch}:master\` と \`git push origin ${tag}\`: PASS`,
    `- \`gh release create ${tag}\`: PASS（配る 4 つを付けた）`,
    "",
    "```",
    sums,
    "```",
    "",
  ].join("\n"), "utf8");
  console.log(`\nPUBLISH: PASS`);
}

try {
  main();
} catch (error) {
  fail(error instanceof Error ? error.message : String(error));
}
