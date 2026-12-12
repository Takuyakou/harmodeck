const openableExtensions = new Set([
  ".flp",
  ".mid",
  ".midi",
  ".wav",
  ".mp3",
  ".flac",
  ".zip",
]);

function normalizedPath(path: string): string {
  return path.trim().replace(/\\/g, "/");
}

export function assetExtension(path: string): string {
  const fileName = normalizedPath(path).split("/").pop() ?? "";
  const dotIndex = fileName.lastIndexOf(".");
  return dotIndex >= 0 ? fileName.slice(dotIndex).toLowerCase() : "";
}

/**
 * V434-R1 H-22: a value that leaves this app must be a plain local file path. URLs (`https:`, `file:`), UNC / `//`
 * paths, `..` segments, an alternate data stream (`a.exe:stream.mid`), drive-relative paths (`C:Loops/...`),
 * control characters and surrounding padding are all refused before the extension is looked at.
 */
export function canOpenAssetPath(path: string | undefined): boolean {
  if (!path) return false;
  // The stored value must be exactly what the user chose; padding hides a different name from the reader.
  if (path !== path.trim()) return false;
  // Control characters (including NUL) are never part of a chosen file name.
  for (const character of path) {
    const code = character.codePointAt(0) ?? 0;
    if (code < 0x20 || code === 0x7f) return false;
  }
  const normalized = path.replace(/\\/g, "/");
  if (/^[\s]*$/.test(normalized)) return false;
  // UNC (`//server/share`) and the protocol-relative form.
  if (normalized.startsWith("//")) return false;
  // `C:/...` is the only place a colon may be; anything else is a URL scheme or an NTFS stream.
  const drive = /^[A-Za-z]:\//.test(normalized);
  const rest = drive ? normalized.slice(3) : normalized;
  if (rest.includes(":")) return false;
  if (!drive && normalized.includes(":")) return false;
  // `..` as a whole segment climbs out of the chosen folder; `a..b.mid` is an ordinary name.
  if (normalized.split("/").some((segment) => segment === "..")) return false;
  return openableExtensions.has(assetExtension(normalized));
}

export function openableAssetExtensions(): string[] {
  return [...openableExtensions].sort();
}
