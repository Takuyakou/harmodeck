import assert from "node:assert/strict";
import test from "node:test";
import { Buffer } from "node:buffer";
import { scanBytes, scanText } from "./trackedSecurityScan.mjs";

test("checks UTF-16 text in both byte orders while excluding ordinary binary data", () => {
  const text = Buffer.from(["\ufeffexample\n","home","synthetic-internal","profile",""].join("/"), "utf16le");
  for (const bytes of [text, Buffer.from(text).swap16()]) {
    assert.deepEqual(scanBytes(bytes, "fixture.txt"), [{file:"fixture.txt",line:2,kind:"unix-user-path"}]);
  }
  assert.deepEqual(scanBytes(Buffer.from([0,1,2]), "binary"), []);
});

test("detects personal paths without returning the matched value", () => {
  const source = ["C:", "Users", "actual-account", "project"].join("\\");
  const findings = scanText(source, "fixture.txt");
  assert.deepEqual(findings, [{ file: "fixture.txt", line: 1, kind: "windows-user-path" }]);
  assert.equal(JSON.stringify(findings).includes("actual-account"), false);
});

test("allows documented placeholders and negative-test usernames", () => {
  assert.deepEqual(scanText("C:\\Users\\<username>\\project\n/home/test-user/project/"), []);
});

test("detects high-signal credentials without returning their value", () => {
  const token = ["gh", "p_", "A".repeat(24)].join("");
  const findings = scanText(token, "fixture.txt");
  assert.deepEqual(findings, [{ file: "fixture.txt", line: 1, kind: "github-token" }]);
  assert.equal(JSON.stringify(findings).includes(token), false);
});
