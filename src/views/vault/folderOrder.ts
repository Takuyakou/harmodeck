import type { VaultFolder } from "../../domain/types";

const FOLDER_ORDER_KEY = "loop-vault:vault-folder-order:v1";

/** Only stable folder IDs. The preference never enters the Vault file, exports or backups. */
export function parseFolderOrder(raw: string | null): readonly string[] {
  if (raw === null) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? [...new Set(parsed.filter((id): id is string => typeof id === "string" && id.trim() !== ""))] : [];
  } catch {
    return [];
  }
}

export function loadFolderOrder(): readonly string[] {
  try { return parseFolderOrder(localStorage.getItem(FOLDER_ORDER_KEY)); }
  catch { return []; }
}

export function saveFolderOrder(ids: readonly string[]): boolean {
  try {
    localStorage.setItem(FOLDER_ORDER_KEY, JSON.stringify(ids));
    return true;
  } catch {
    return false;
  }
}

/** Existing libraries keep their alphabetical order until the person actually moves a folder.
 * After a move, append newly seen folders alphabetically; stale IDs affect no visible group. */
export function orderedVaultFolders(folders: readonly VaultFolder[], order: readonly string[]): VaultFolder[] {
  const ranks = new Map(order.map((id, i) => [id, i]));
  return [...folders].sort((a, b) => (ranks.get(a.id) ?? Infinity) - (ranks.get(b.id) ?? Infinity)
    || a.name.localeCompare(b.name, "ja"));
}

export function moveVaultFolder(folders: readonly VaultFolder[], id: string, direction: -1 | 1): string[] | undefined {
  const from = folders.findIndex(folder => folder.id === id);
  const to = from + direction;
  if (from < 0 || to < 0 || to >= folders.length) return undefined;
  const ids = folders.map(folder => folder.id);
  [ids[from], ids[to]] = [ids[to]!, ids[from]!];
  return ids;
}
