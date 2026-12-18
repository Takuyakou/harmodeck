import assert from "node:assert/strict";
import { test } from "node:test";
import { blockedReason, stagedFiles, violationsFor } from "./check-staged-files.mjs";

// V434-R1 H-45: a quoted non-ASCII path must not slip past the staged-file check, and recordings,
// environment files and keys are part of the blocked set.

test("reads the NUL-separated names Git prints for non-ASCII paths", () => {
  const exec = () => "資料/私の録音.wav\u0000test/fixtures/a.mid\u0000";
  assert.deepEqual(stagedFiles(exec), ["資料/私の録音.wav", "test/fixtures/a.mid"]);
});

test("blocks a Japanese audio file name", () => {
  assert.match(blockedReason("資料/私の録音.wav"), /audio/);
  assert.equal(violationsFor(["資料/私の録音.wav"]).length, 1);
});

test("blocks environment files, keys and the local folder", () => {
  for (const path of [".env", ".env.local", "config/.env.production", "keys/server.pem", ".local/notes.txt"]) {
    assert.ok(blockedReason(path), path);
  }
});

test("keeps synthetic fixtures and ordinary source files", () => {
  for (const path of ["test/fixtures/a.mid", "src/App.tsx", "docs/README.md"]) {
    assert.equal(blockedReason(path), undefined, path);
  }
});

test("still blocks private MIDI outside the fixture folder", () => {
  assert.match(blockedReason("assets/song.mid"), /synthetic fixture/);
});

test("blocks mixed-case local folders and more key files (V5.0.1 review D6-M03)", () => {
  for (const path of [".LOCAL/notes.txt", ".Local-Evaluation/x.json", "Test/Private-Midi/a.mid", ".ENV", "keys/AuthKey.p8", "putty.ppk", "home/id_ed25519", ".npmrc"]) {
    assert.ok(blockedReason(path), path);
  }
});
