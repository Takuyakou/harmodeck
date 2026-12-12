export type ClosePreparation = () => void;

const preparations = new Set<ClosePreparation>();

export function registerClosePreparation(
  preparation: ClosePreparation,
): () => void {
  preparations.add(preparation);
  return () => preparations.delete(preparation);
}

export function runClosePreparations(): void {
  // V434-R1 M-12: one failing preparation must not stop the rest (nor the caller's flush).
  for (const preparation of [...preparations]) {
    try {
      preparation();
    } catch {
      // A preparation is best effort; the close path keeps going.
    }
  }
}
