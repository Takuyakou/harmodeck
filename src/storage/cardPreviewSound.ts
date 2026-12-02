import { getCardClickAudition } from "./cardClickAuditionSettings";

/**
 * P26 R7: 「押したら鳴らす」 for the card clicks and card selection changes. Device-local only; never written to
 * the Vault. Missing/unknown means on. The old P10 key is read as a fallback and written alongside, so an existing
 * 「押して鳴らす」 preference carries over.
 */
const storageKey = "loop-vault:p26-card-preview-sound:v1";
const listeners = new Set<() => void>();

function read(): boolean {
  try {
    if (typeof localStorage === "undefined") return true;
    const stored = localStorage.getItem(storageKey);
    if (stored === "off") return false;
    if (stored === "on") return true;
    return getCardClickAudition();
  } catch {
    return true;
  }
}

export function getCardPreviewSoundEnabled(): boolean {
  return read();
}

export function setCardPreviewSoundEnabled(enabled: boolean): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(storageKey, enabled ? "on" : "off");
  } catch {
    // Storage can be unavailable (private mode); the switch then keeps its default (on).
  }
  for (const listener of listeners) listener();
}

export function subscribeCardPreviewSound(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === storageKey || event.key === "loop-vault:p10-card-click-audition:v1") listener();
  };
  if (typeof window !== "undefined") window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    if (typeof window !== "undefined") window.removeEventListener("storage", onStorage);
  };
}
