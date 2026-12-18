import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import process from "node:process";

/**
 * Blocks private audio and generated output from entering a commit.
 *
 * Phase 4.0 pushed a folder of personal MIDI to the remote because a broad
 * `git add -A` swept it in. Ignore rules alone did not stop it: the folder was
 * untracked but not yet ignored at that moment. This checks what is actually
 * staged, which is the last point where the mistake is still cheap to undo.
 */

/** MIDI is only ever committable as a synthetic fixture kept under this path. */
const MIDI_ALLOWLIST = [/^test\/fixtures\//];

const BLOCKED_PATHS = [
  // V5.0.1 review D6-M03: a case-insensitive file system lets .LOCAL/ name the same folder.
  { pattern: /^\.local-evaluation\//i, reason: "local evaluation input is never committed" },
  { pattern: /^\.local\//i, reason: "local-only material is never committed" },
  { pattern: /^test\/private-midi\//i, reason: "private MIDI is never committed" },
  { pattern: /^src-tauri\/gen\//, reason: "generated Tauri schemas are not committed" },
  { pattern: /^src-tauri\/target/, reason: "build output is not committed" },
  // V434-R1 H-45: recordings and secrets were outside the checked set.
  { pattern: /\.(wav|mp3|flac|ogg|m4a|aac|aiff|aif|wma|opus)$/i, reason: "audio is never committed" },
  { pattern: /(^|\/)\.env(\.|$)/i, reason: "an environment file is never committed" },
  { pattern: /\.(pem|key|pfx|p12|p8|ppk)$/i, reason: "a private key or certificate is never committed" },
  { pattern: /(^|\/)id_(rsa|dsa|ecdsa|ed25519)$/i, reason: "an SSH private key is never committed" },
  { pattern: /(^|\/)\.npmrc$/i, reason: "an npm settings file can carry a token and is never committed" },
];

const MIDI_PATTERN = /\.(mid|midi)$/i;

/**
 * V434-R1 H-45: `-z` keeps Git from quoting a non-ASCII path. The old newline parse turned
 * `"資料/録音.wav"` (with its quotes and escapes) into a name no pattern matched.
 */
export function stagedFiles(exec = execFileSync) {
  const output = exec(
    "git",
    ["diff", "--cached", "--name-only", "-z", "--diff-filter=ACMR"],
    { encoding: "utf8" },
  );
  return String(output).split("\u0000").filter((path) => path !== "");
}

export function blockedReason(file) {
  const blocked = BLOCKED_PATHS.find(({ pattern }) => pattern.test(file));
  if (blocked) return blocked.reason;
  if (MIDI_PATTERN.test(file) && !MIDI_ALLOWLIST.some((pattern) => pattern.test(file))) {
    return "MIDI may only be committed as a synthetic fixture under test/fixtures/";
  }
  return undefined;
}

export function violationsFor(files) {
  return files
    .map((file) => ({ file, reason: blockedReason(file) }))
    .filter((entry) => entry.reason !== undefined)
    .map((entry) => `${entry.file} — ${entry.reason}`);
}

function main() {
  const violations = violationsFor(stagedFiles());
  if (violations.length > 0) {
    process.stderr.write("\nStaged files rejected:\n\n");
    for (const violation of violations) process.stderr.write(`  ${violation}\n`);
    process.stderr.write(
      "\nUnstage them with `git restore --staged <file>`."
      + " If a MIDI file really is synthetic and safe to publish, move it under"
      + " test/fixtures/ first.\n\n",
    );
    process.exit(1);
  }
  process.stdout.write("Staged files are clear of private audio and generated output.\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
