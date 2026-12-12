import { parseKeyName } from "./keyName";

const candidateLabels: Record<"ja", Record<string, string>> = {
  ja: {
    main: "メイン",
    "intro-like": "イントロ向き",
    turnaround: "ターンアラウンド",
    variation: "変化形",
    "chorus-like": "サビ向き",
    "bridge-like": "ブリッジ向き",
  },
};

export function candidateLabel(label: string): string {
  return candidateLabels.ja[label] ?? label;
}

export function candidateLabelList(labels: readonly string[]): string[] {
  return labels.map((label) => candidateLabel(label));
}

export function displayKey(key: string | undefined): string | undefined {
  if (!key) return key;

  // V433 review #37: the shared, case-sensitive key reader (`CM` is C major).
  const parsed = parseKeyName(key);
  if (!parsed) return key;

  return `${parsed.letter}${parsed.accidental}${parsed.mode === "minor" ? "マイナー" : "メジャー"}`;
}

/** V434-RUN E: the key as the Deck's key row writes it (`C`, `E♭`, `F♯`), without major/minor. */
export function keyTonicName(key: string | undefined): string | undefined {
  const parsed = parseKeyName(key);
  if (!parsed) return key;
  return `${parsed.letter}${parsed.accidental === "b" ? "♭" : parsed.accidental}`;
}
