/* global Buffer */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { checkSumsAgainst, checkSumsText, forbiddenWords, msiName, quoteCmdArg, scanArtifact, sha256SumsLine, sha256SumsText } from "./lib.mjs";

const HASH = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";

test("SHA256SUMS: lowercase hex, two spaces, the name, LF only", () => {
  assert.equal(sha256SumsLine(HASH.toUpperCase(), "HarmoDeck.exe"), `${HASH}  HarmoDeck.exe`);
  const text = sha256SumsText([{ hash: HASH, name: "a b.exe" }, { hash: HASH, name: "c.msi" }]);
  assert.equal(text, `${HASH}  a b.exe\n${HASH}  c.msi\n`);
  assert.deepEqual(checkSumsText(text, ["a b.exe", "c.msi"]), []);
  assert.throws(() => sha256SumsLine("abc", "x"), /not a SHA-256/);
  assert.throws(() => sha256SumsLine(HASH, "x\ny"), /line break/);
});

test("SHA256SUMS: a BOM, a CRLF, a bad line and a missing name are all said", () => {
  const text = `\uFEFF${HASH}  one.exe\r\n${HASH} one.exe\n`;
  const problems = checkSumsText(text, ["one.exe", "two.exe"]);
  assert.ok(problems.some((problem) => problem.includes("BOM")));
  assert.ok(problems.some((problem) => problem.includes("CRLF")));
  assert.ok(problems.some((problem) => problem.includes("書き方")));
  assert.ok(problems.some((problem) => problem.includes("two.exe")));
});

test("the artifact scan reads its own list, never the document list", () => {
  // Sample words only: no real engine name and no user name.
  const documents = ["document-only-sample", "Sample Word"];
  const binaries = ["sample-engine-core", "Sample Engine"];
  const words = forbiddenWords({ identity: "somebody\n", driveRoot: "D:\\dev\\Loop Vault-v430", words: binaries });
  assert.deepEqual(words.filter((word) => binaries.includes(word.text)).map((word) => word.text), binaries);
  assert.equal(words.some((word) => documents.includes(word.text)), false, "the document list stays out of the artifacts");
  const artifact = Buffer.from("built with sample-engine-core", "utf8");
  assert.deepEqual(scanArtifact(artifact, words), ["公開しない言葉（sample-engine-core）"]);
  // A word that lives only on the document list must not stop an artifact (Brotli's dictionary, for one).
  assert.deepEqual(scanArtifact(Buffer.from("document-only-sample", "utf8"), words), []);
});
test("the scan finds the words a public file must not carry, in UTF-8 and in UTF-16LE", () => {
  const words = forbiddenWords({ identity: "somebody\n", driveRoot: "D:\\dev\\Loop Vault-v430", words: ["private-crate", "Sample Word"] });
  const labels = words.map((word) => word.label);
  assert.deepEqual(labels, ["作業ドライブの絶対パス", "公開しない言葉", "公開しない言葉", "個人の名前"]);
  const plain = Buffer.from("HarmoDeck D:\\dev\\Loop Vault-v430", "utf8");
  assert.ok(scanArtifact(plain, words).includes("作業ドライブの絶対パス（D:\\dev\\Loop Vault-v430）"));
  const utf16 = Buffer.from("somebody", "utf16le");
  assert.ok(scanArtifact(utf16, words).includes("個人の名前（somebody）"));
  const engine = Buffer.from("built with private-crate", "utf8");
  assert.ok(scanArtifact(engine, words).includes("公開しない言葉（private-crate）"));
  const wasm = Buffer.from("assets/engine.wasm", "utf8");
  assert.ok(scanArtifact(wasm, words).includes("*.wasm の名前"));
  assert.deepEqual(scanArtifact(Buffer.from("HarmoDeck 4.3.0", "utf8"), words), []);
});

test("a fake file with a name inside stops the scan; the same text without it does not", () => {
  const words = forbiddenWords({ identity: "somebody", driveRoot: "" });
  const fake = Buffer.from(`somebody built this`, "utf8");
  const clean = Buffer.from(`built by the release script`, "utf8");
  assert.notEqual(scanArtifact(fake, words).length, 0);
  assert.equal(scanArtifact(clean, words).length, 0);
});

test("the MSI's name carries the version", () => {
  assert.equal(msiName("4.3.0"), "HarmoDeck_4.3.0_x64_ja-JP.msi");
});

test("a shell argument carrying cmd.exe's own characters is quoted", () => {
  assert.equal(quoteCmdArg("HEAD^{tree}"), `"HEAD^{tree}"`);
  assert.equal(quoteCmdArg("a&b"), `"a&b"`);
  assert.equal(quoteCmdArg("x|y"), `"x|y"`);
  assert.equal(quoteCmdArg("a b"), `"a b"`);
  assert.equal(quoteCmdArg(`a"b`), `"a\\"b"`);
  assert.equal(quoteCmdArg("a%b!c(d)"), `"a%b!c(d)"`);
  assert.equal(quoteCmdArg("a<b>c"), `"a<b>c"`);
  // Nothing special: the argument stays as it is.
  assert.equal(quoteCmdArg("HEAD"), "HEAD");
  assert.equal(quoteCmdArg("refs/heads/public/v4.3.0"), "refs/heads/public/v4.3.0");
});

/* The scripts' own git/gh lines: checked against `git <cmd> -h` and `gh <cmd> --help`, so a switch the tool
   does not take cannot reach a release again. */
const here = dirname(fileURLToPath(import.meta.url));
const prepareSource = readFileSync(join(here, "prepare.mjs"), "utf8");
const publishSource = readFileSync(join(here, "publish.mjs"), "utf8");

test("prepare's ref, tag and commit commands use switches git really takes", () => {
  // `git update-ref` has no -f (it creates or overwrites the ref on its own).
  assert.doesNotMatch(prepareSource, /"update-ref",\s*"-f"/);
  assert.match(prepareSource, /git\(\["update-ref", `refs\/heads\/\$\{branch\}`, commit\]\)/);
  assert.match(prepareSource, /git\(\["commit-tree", tree, "-p", originHead, "-m", `HarmoDeck \$\{tag\}`\]\)/);
  assert.match(prepareSource, /git\(\["tag", "-a", tag, "-m", `HarmoDeck \$\{tag\}`, commit\]\)/);
  assert.match(prepareSource, /sh\("git", \["rev-parse", "-q", "--verify", `refs\/tags\/\$\{tag\}`\]\)/);
  assert.match(prepareSource, /git\(\["rev-list", "--count", `\$\{originHead\}\.\.\$\{branch\}`\]\)/);
});

test("publish pushes the branch and the tag, and creates the release with its four files", () => {
  assert.match(publishSource, /must\("git", \["push", "origin", `\$\{branch\}:master`\]/);
  assert.match(publishSource, /must\("git", \["push", "origin", tag\]/);
  assert.match(publishSource, /"release", "create", tag,/);
  for (const flag of ["--repo", "--title", "--notes-file"]) assert.ok(publishSource.includes(flag), flag);
  for (const name of ["_x64-setup.exe", "_x64_ja-JP.msi", "HarmoDeck.exe", "SHA256SUMS"]) assert.ok(publishSource.includes(name), name);
});
test("review #40: the files about to be uploaded are checked against SHA256SUMS", () => {
  const other = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
  const text = sha256SumsText([{ hash: HASH, name: "a.exe" }, { hash: HASH, name: "b.msi" }]);
  assert.deepEqual(checkSumsAgainst(text, [{ name: "a.exe", hash: HASH.toUpperCase() }, { name: "b.msi", hash: HASH }]), []);
  const changed = checkSumsAgainst(text, [{ name: "a.exe", hash: other }, { name: "b.msi", hash: HASH }]);
  assert.deepEqual(changed, ["a.exe の SHA256 が SHA256SUMS と違います"]);
  assert.ok(checkSumsAgainst(text, [{ name: "a.exe", hash: HASH }]).some((problem) => problem.includes("b.msi")));
  assert.ok(checkSumsAgainst(text, [{ name: "a.exe", hash: HASH }, { name: "b.msi", hash: HASH }, { name: "c.exe", hash: HASH }])
    .some((problem) => problem.includes("c.exe")));
});

test("review #40: publish hashes the three files again before the first push and right before the upload", () => {
  const firstPush = publishSource.indexOf('must("git", ["push"');
  const upload = publishSource.indexOf('must("gh", [');
  const checks = [...publishSource.matchAll(/verifyUploads\(/g)].map((match) => match.index);
  assert.ok(publishSource.includes("checkSumsAgainst("), "uses the shared check");
  assert.ok(checks.some((index) => index > publishSource.indexOf("function main") && index < firstPush), "before the first push");
  assert.ok(checks.some((index) => index > publishSource.lastIndexOf('must("git", ["push"') && index < upload), "right before gh release create");
});

test("SHA256SUMS: a second line for the same name is said (V5.0.1 review D6-H02)", () => {
  const other = "b".repeat(64);
  assert.ok(checkSumsText(`${HASH}  one.exe\n${other}  one.exe\n`, ["one.exe"]).some((problem) => problem.includes("2 つ")));
});
