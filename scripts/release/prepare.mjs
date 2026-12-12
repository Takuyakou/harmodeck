#!/usr/bin/env node
/* global console, process */
/**
 * `node scripts/release/prepare.mjs --version 4.3.0 [--dry-run]`
 *
 * One release in one script: the clean tree and `origin/master`, the seven light checks, the remapped build,
 * the four files for the hand-off folder and SHA256SUMS, the scan of the three public files, the public commit
 * and its tag, the audit again, and the record. It stops at the first failure — nothing is copied, tagged or
 * written after that. `--dry-run` runs steps 1–2 only (no build, no files, no commit, no tag).
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { checkSumsText, forbiddenWords, msiName, quoteCmdArg, scanArtifact, sha256SumsText } from "./lib.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
// The hand-off folder sits beside the main checkout, also when this is a worktree inside the repository (.worktrees/<name>).
const commonDir = spawnSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd: root, encoding: "utf8", windowsHide: true }).stdout?.trim();
if (!commonDir) fail("git の共通フォルダが分かりません（lv-handoff の場所を決められません）");
const handoff = resolve(commonDir, "..", "..", "lv-handoff");
const identityPath = join(root, ".local", "publish-identity.txt");
const binaryWordsPath = join(root, ".local", "binary-words.txt");
const ARTIFACTS = (version) => [
  `HarmoDeck_${version}_x64-setup.exe`,
  msiName(version),
  "HarmoDeck.exe",
];

function fail(message) {
  console.error(`STOP: ${message}`);
  process.exit(1);
}

/**
 * V434-R1 H-45: a release build must never inherit the test fixture or debug switches from the shell.
 * Returns the reason, or undefined when the environment is clean.
 */
export function releaseEnvironmentProblem(env = process.env) {
  for (const key of ["VITE_P527_E2E_FIXTURE", "VITE_P89_GALLERY"]) {
    if (env[key] !== undefined && env[key] !== "") return `${key} が設定されています（公開ビルドには入れません）`;
  }
  const debug = env.TAURI_ENV_DEBUG?.toLowerCase();
  if (debug === "1" || debug === "true") return "TAURI_ENV_DEBUG がデバッグです（公開ビルドには入れません）";
  return undefined;
}

/** V434-R1 H-45: after the build, the bundle it left has to say it is a production build and carry no source maps. */
export function releaseBuildProblems(distDir) {
  const infoPath = join(distDir, "build-info.json");
  if (!existsSync(infoPath)) return [`${infoPath} がありません`];
  const problems = [];
  try {
    const info = JSON.parse(readFileSync(infoPath, "utf8"));
    if (info.fixture !== false) problems.push("ビルドがテスト用フィクスチャ（fixture=true）です");
  } catch (error) {
    problems.push(`build-info.json が読めません: ${error instanceof Error ? error.message : String(error)}`);
  }
  const maps = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (/\.map$/i.test(entry.name)) maps.push(path);
    }
  };
  if (existsSync(distDir)) walk(distDir);
  if (maps.length > 0) problems.push(`ソースマップがあります: ${maps.join(", ")}`);
  return problems;
}
/** One command through the shell: Windows' npm/npx are `.cmd` files. `quoteCmdArg` quotes cmd.exe's own characters. */
function sh(command, args, extraEnv) {
  const line = [command, ...args.map(quoteCmdArg)].join(" ");
  const result = spawnSync(line, [], {
    cwd: root,
    encoding: "utf8",
    windowsHide: true,
    shell: true,
    env: extraEnv === undefined ? process.env : { ...process.env, ...extraEnv },
  });
  if (result.error) fail(`${line} could not start: ${result.error.message}`);
  return { status: result.status, out: `${result.stdout ?? ""}${result.stderr ?? ""}`.trim() };
}
function must(command, args, label = `${command} ${args.join(" ")}`, extraEnv) {
  const result = sh(command, args, extraEnv);
  if (result.status !== 0) fail(`${label}\n${result.out}`);
  return result.out;
}
function npm(args, label) {
  return must(process.platform === "win32" ? "npm.cmd" : "npm", args, label ?? `npm ${args.join(" ")}`);
}
function npx(args, label, extraEnv) {
  return must(process.platform === "win32" ? "npx.cmd" : "npx", args, label ?? `npx ${args.join(" ")}`, extraEnv);
}
function git(args, label) {
  return must("git", args, label ?? `git ${args.join(" ")}`);
}
function readArgs(argv) {
  const version = argv.includes("--version") ? argv[argv.indexOf("--version") + 1] : undefined;
  if (!version || !/^\d+\.\d+\.\d+$/.test(version)) fail("--version 4.3.0 のように版を渡してください");
  return { version, dryRun: argv.includes("--dry-run") };
}

/** Step 1: a clean tree, `origin/master` fetched, and the head it is at now. */
function cleanTreeAndOrigin() {
  const status = git(["status", "--porcelain"]);
  if (status !== "") fail(`作業ツリーがきれいではありません:\n${status}`);
  git(["fetch", "origin"]);
  const originHead = git(["rev-parse", "origin/master"]);
  return originHead;
}

/** Step 2: the seven light checks, in order. The release notes' own words are checked too when that file is there. */
function lightChecks(version, originHead, { dryRun }) {
  const notes = `docs/release/v${version}/release-notes.md`;
  const checks = [
    ["git diff --check", () => git(["diff", "--check", originHead, "HEAD"])],
    ["npx tsc --noEmit", () => npx(["tsc", "--noEmit"])],
    ["npx tsc -p tsconfig.e2e.json --noEmit", () => npx(["tsc", "-p", "tsconfig.e2e.json", "--noEmit"])],
    ["npm run lint", () => npm(["run", "lint"])],
    ["npm run security:scan", () => npm(["run", "security:scan"])],
    ["cargo test (--locked)", () => {
      const cargo = process.platform === "win32" ? "cargo.exe" : "cargo";
      return must(cargo, ["test", "--manifest-path", "src-tauri/Cargo.toml", "--locked"]);
    }],
  ];
  const results = [];
  const validate = () => {
    const args = ["run", "validate:docs-layout", "--", "--release"];
    if (existsSync(join(root, notes))) args.push("--text-file", notes, "--text", `HarmoDeck v${version}`);
    else if (!dryRun) fail(`${notes} がありません（リリースの文書がまだ無いのに、公開の準備はできません）`);
    else console.log(`NOTE: ${notes} がまだ無いので、この ${dryRun ? "dry run" : "回"} は --text-file を外して流します。`);
    return npm(args);
  };
  for (const [label, run] of checks) {
    console.log(`\n## ${label}`);
    const output = run();
    if (output) console.log(output);
    results.push({ label, ok: true });
  }
  console.log("\n## npm run validate:docs-layout -- --release");
  console.log(validate());
  results.push({ label: "docs layout (release)", ok: true });
  return results;
}

/** Step 3: the build with the sources' paths remapped (the REL-05/06 way), then the MSI's name. */
function build(version) {
  const workspace = root;
  const user = process.env.USERPROFILE ?? "";
  const cargo = process.env.CARGO_HOME ?? (user ? join(user, ".cargo") : "");
  const flags = [
    `--remap-path-prefix=${workspace}=/harmodeck`,
    cargo ? `--remap-path-prefix=${cargo}=/cargo` : "",
    user ? `--remap-path-prefix=${user}=/user` : "",
    "-Clink-arg=/PDBALTPATH:%_PDB%",
  ].filter(Boolean);
  console.log(`\n## npx tauri build (CARGO_ENCODED_RUSTFLAGS: ${flags.length} flags)`);
  const startedAt = Date.now();
  npx(["tauri", "build"], null, { CARGO_ENCODED_RUSTFLAGS: flags.join("\u001f") });
  // A worktree inside the repository shares the target folder named by `.cargo/config.toml`; cargo says where it is.
  const metadata = JSON.parse(must("cargo", ["metadata", "--format-version", "1", "--no-deps", "--manifest-path", join(root, "src-tauri", "Cargo.toml")]));
  const release = join(metadata.target_directory, "release");
  const bundle = join(release, "bundle");
  const found = [
    join(bundle, "msi", msiName(version)),
    join(bundle, "nsis", `HarmoDeck_${version}_x64-setup.exe`),
    join(release, "HarmoDeck.exe"),
  ];
  for (const path of found) {
    if (!existsSync(path)) fail(`ビルドの出力がありません: ${path}`);
    // A shared target folder can hold an older build under the same name: only this build's files are taken.
    if (statSync(path).mtimeMs < startedAt) fail(`このビルドで書かれていません: ${path}`);
  }
  return found;
}

/** Step 4: the four files in the hand-off folder, and SHA256SUMS beside them. */
function copyArtifacts(version, built) {
  const target = join(handoff, "release", `v${version}`);
  mkdirSync(target, { recursive: true });
  const entries = [];
  for (const source of built) {
    const name = source.split(/[\\/]/).pop();
    writeFileSync(join(target, name), readFileSync(source));
    const hash = createHash("sha256").update(readFileSync(source)).digest("hex");
    entries.push({ name, hash });
    console.log(`${name}  ${statSync(source).size} bytes  ${hash}`);
  }
  const text = sha256SumsText(entries);
  const problems = checkSumsText(text, entries.map((entry) => entry.name));
  if (problems.length) fail(`SHA256SUMS の書き方: ${problems.join(" / ")}`);
  writeFileSync(join(target, "SHA256SUMS"), text, "utf8");
  return { target, entries };
}

/**
 * Step 5: the words the public files must not carry, and no tracked WASM.
 *
 * The artifact scan reads `.local/binary-words.txt`, not `.local/publish-words.txt` (the document audit's
 * list): a general English word lands in a library's static dictionary (Brotli's, for one), so the document
 * list would stop a build for a word that is not ours. The artifact list carries only the names and paths a
 * shipped binary must never show.
 */
function scanPublic(version, folder) {
  if (!existsSync(identityPath)) fail(".local/publish-identity.txt がありません（実の名前を知らないまま公開はできません）");
  if (!existsSync(binaryWordsPath)) fail(".local/binary-words.txt がありません（配布ファイルに入れてはいけない言葉を知らないまま公開はできません）");
  const identity = readFileSync(identityPath, "utf8");
  const binaryWords = readFileSync(binaryWordsPath, "utf8").split(/\r?\n/).map((word) => word.trim()).filter(Boolean);
  const driveRoot = /^[A-Za-z]:[\\/]/.test(root) ? root : "";
  const words = forbiddenWords({ identity, driveRoot, words: binaryWords });
  const three = ARTIFACTS(version);
  for (const name of three) {
    const problems = scanArtifact(readFileSync(join(folder, name)), words);
    if (problems.length) fail(`${name} に入れてはいけない物があります: ${problems.join(" / ")}`);
  }
  const tracked = git(["ls-files"]).split("\n").filter((path) => /\.wasm$/i.test(path));
  if (tracked.length) fail(`追跡しているファイルに *.wasm があります: ${tracked.join(", ")}`);
  return { words: words.length, scanned: three };
}

/** Steps 6–8: the public commit, its branch and tag, the audit again, and the record. */
function publicCommit(version, originHead) {
  const tag = `v${version}`;
  const branch = `public/${tag}`;
  const tree = git(["rev-parse", "HEAD^{tree}"]);
  const commit = git(["commit-tree", tree, "-p", originHead, "-m", `HarmoDeck ${tag}`]);
  git(["update-ref", `refs/heads/${branch}`, commit]);
  if (sh("git", ["rev-parse", "-q", "--verify", `refs/tags/${tag}`]).status === 0) fail(`ローカルにタグ ${tag} がもうあります`);
  git(["tag", "-a", tag, "-m", `HarmoDeck ${tag}`, commit]);
  const between = Number(git(["rev-list", "--count", `${originHead}..${branch}`]));
  if (between !== 1) fail(`${branch} が ${originHead} の上に 1 つだけではありません（${between}）`);
  const difference = git(["diff", "HEAD", branch]);
  if (difference !== "") fail(`公開コミットと HEAD の木が違います:\n${difference}`);
  return { commit, branch, tag, tree };
}

function main() {
  const { version, dryRun } = readArgs(process.argv.slice(2));
  const environmentProblem = releaseEnvironmentProblem();
  if (environmentProblem) fail(environmentProblem);
  console.log(`prepare v${version}${dryRun ? " (dry run)" : ""}`);
  const originHead = cleanTreeAndOrigin();
  console.log(`origin/master: ${originHead}`);
  const checks = lightChecks(version, originHead, { dryRun });
  if (dryRun) {
    console.log(`\nDRY RUN: 1〜2 まで通しました（ビルド・配る物・公開コミット・タグは作りません）。`);
    return;
  }
  const built = build(version);
  const buildProblems = releaseBuildProblems(join(root, "dist"));
  if (buildProblems.length > 0) fail(`ビルドの中身が公開用ではありません:\n${buildProblems.join("\n")}`);
  const { target, entries } = copyArtifacts(version, built);
  const scan = scanPublic(version, target);
  const published = publicCommit(version, originHead);
  console.log("\n## 監査（もう 1 回）");
  npm(["run", "validate:docs-layout", "--", "--release", "--text-file", `docs/release/v${version}/release-notes.md`, "--text", `HarmoDeck v${version}`]);
  const record = [
    `# release v${version}`,
    "",
    `- origin/master: \`${originHead}\``,
    `- 公開コミット: \`${published.commit}\`（親は ${originHead} だけ）`,
    `- ブランチ: \`${published.branch}\` / タグ: \`${published.tag}\``,
    `- 軽い確かめ: ${checks.length} すべて PASS`,
    `- 文字の検査: 3 つとも 0 件（${scan.words} 語を見ました）`,
    "",
    "| ファイル | SHA-256 |",
    "|---|---|",
    ...entries.map((entry) => `| ${entry.name} | \`${entry.hash}\` |`),
    "",
  ].join("\n");
  const done = join(handoff, "done");
  mkdirSync(done, { recursive: true });
  writeFileSync(join(done, `release-v${version}.md`), record, "utf8");
  console.log(`\n記録: ${join(done, `release-v${version}.md`)}`);
  console.log(`PREPARE: PASS`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main();
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
  }
}
