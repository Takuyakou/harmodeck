const FOLDER_OPEN_KEY = "loop-vault:vault-folders-open:v1";

/** P26 C5 R18: which folders are open is this machine's memory, never part of the Vault file. */
export function loadOpenFolders(): ReadonlySet<string> {
  try {
    const raw = localStorage.getItem(FOLDER_OPEN_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    return new Set(Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : []);
  } catch {
    return new Set();
  }
}

export function saveOpenFolders(open: ReadonlySet<string>): void {
  try {
    localStorage.setItem(FOLDER_OPEN_KEY, JSON.stringify([...open]));
  } catch {
    // A device preference must never block the Vault.
  }
}
