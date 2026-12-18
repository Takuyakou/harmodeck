/* global Buffer */
/**
 * The release scripts' parts that can be checked without building anything: the SHA256SUMS text and the scan
 * for words that must never reach a public file. Node only (no dependencies), pure functions only.
 */

/** The line for `SHA256SUMS`: lowercase hex, two spaces, the file's name (no BOM, LF at the end). */
export function sha256SumsLine(hash, name) {
  const hex = String(hash).toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(hex)) throw new Error(`not a SHA-256: ${hash}`);
  if (/[\r\n]/.test(String(name))) throw new Error(`a name with a line break: ${name}`);
  return `${hex}  ${name}`;
}

/** The whole file: one line per entry, LF only, no BOM. */
export function sha256SumsText(entries) {
  return `${entries.map((entry) => sha256SumsLine(entry.hash, entry.name)).join("\n")}\n`;
}

/** Every complaint about a SHA256SUMS text; an empty list means it is written the way the release expects. */
export function checkSumsText(text, names = []) {
  const problems = [];
  if (text.startsWith("\uFEFF")) problems.push("BOM があります");
  if (text.includes("\r")) problems.push("CRLF があります");
  if (text.length > 0 && !text.endsWith("\n")) problems.push("最後に改行がありません");
  const lines = text.split("\n").filter((line) => line !== "");
  const seen = [];
  for (const line of lines) {
    const match = /^([0-9a-f]{64}) {2}(.+)$/.exec(line);
    if (!match) problems.push(`書き方が違います: ${line}`);
    // V5.0.1 review D6-H02: a second line for a name would hide the first line's hash from the check.
    else if (seen.includes(match[2])) problems.push(`${match[2]} の行が 2 つあります`);
    else seen.push(match[2]);
  }
  for (const name of names) if (!seen.includes(name)) problems.push(`${name} の行がありません`);
  return problems;
}

/**
 * review #40: every complaint about the files about to be uploaded against SHA256SUMS. `files` are the hashes
 * computed again just before the upload; each must have its line, with the same hash, and no other line may be there.
 */
export function checkSumsAgainst(text, files) {
  const problems = checkSumsText(text, files.map((file) => file.name));
  const listed = new Map(text.split("\n").map((line) => /^([0-9a-f]{64}) {2}(.+)$/.exec(line)).filter(Boolean)
    .map((match) => [match[2], match[1]]));
  for (const file of files) {
    const hash = String(file.hash).toLowerCase();
    if (listed.has(file.name) && listed.get(file.name) !== hash) problems.push(`${file.name} の SHA256 が SHA256SUMS と違います`);
  }
  for (const name of listed.keys()) if (!files.some((file) => file.name === name)) problems.push(`${name} は上げるファイルにありません`);
  return problems;
}

/**
 * The words a public file must not carry (a release's own names, the drive's absolute path, and every line of
 * `.local/publish-words.txt`). `identity` is the one line of `.local/publish-identity.txt`.
 */
export function forbiddenWords({ identity, driveRoot, words: publicWords = [] }) {
  const words = [
    { label: "作業ドライブの絶対パス", text: String(driveRoot ?? "") },
    ...publicWords.map((word) => ({ label: "公開しない言葉", text: String(word).trim() })),
  ].filter((word) => word.text.length >= 3);
  for (const word of String(identity ?? "").split(/\r?\n/)) {
    const trimmed = word.trim();
    if (trimmed.length >= 3) words.push({ label: "個人の名前", text: trimmed });
  }
  return words;
}

/** The windows the scan reads: the bytes as they are, and every other byte (UTF-16LE's text). */
export function scanText(buffer, word) {
  if (word.length === 0) return false;
  const needle = Buffer.from(word, "utf8");
  if (needle.length > 0 && buffer.includes(needle)) return true;
  const utf16 = Buffer.from(word, "utf16le");
  if (utf16.length > 0 && buffer.includes(utf16)) return true;
  // ASCII text inside UTF-16LE data keeps every other byte zero: build that form too.
  const spaced = Buffer.alloc(needle.length * 2);
  for (let index = 0; index < needle.length; index += 1) spaced[index * 2] = needle[index];
  return buffer.includes(spaced);
}

/** Everything wrong with one artifact's bytes. */
export function scanArtifact(buffer, words) {
  const problems = [];
  for (const word of words) if (scanText(buffer, word.text)) problems.push(`${word.label}（${word.text}）`);
  if (/[\w.-]+\.wasm/i.test(buffer.toString("utf8"))) problems.push("*.wasm の名前");
  return problems;
}

/** The check that a build's MSI carries the version in its name. */
export function msiName(version) {
  return `HarmoDeck_${version}_x64_ja-JP.msi`;
}

/**
 * The quoting one shell command line needs on Windows: `spawnSync(..., { shell: true })` goes through cmd.exe,
 * which takes `^ & | < > ( ) % !` as its own even when they sit in an argument (`HEAD^{tree}` would arrive as
 * `HEAD{tree}`). An argument carrying any of them, a space or a quote goes in double quotes, with `"` escaped.
 * prepare and publish share this one copy.
 */
export function quoteCmdArg(part) {
  const text = String(part);
  return /[\s"^&|<>%!()]/.test(text) ? `"${text.replace(/"/g, '\\"')}"` : text;
}