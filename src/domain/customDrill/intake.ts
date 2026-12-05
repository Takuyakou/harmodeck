/** V420-CD-5: a chord progression opens in the text intake with its title, key, meter, BPM and memo. */
import type { ProgressionImportV1 } from "./types";

export interface TextIntakeSeed {
  /** The text the intake reads (the same `Key:` / `Time Signature:` / `BPM:` lines it already knows). */
  readonly text: string;
  readonly title: string;
  /** The progression's memo, written with 、 for the Vault (the Vault keeps `; ` separated parts). */
  readonly memo?: string;
}

/** The Vault's memo separator is "; ": the intake's free text joins the parts with 、. */
function memoOf(memo: string | undefined): string | undefined {
  if (memo === undefined) return undefined;
  const text = memo.replace(/[;；]/g, "、").replace(/\s+/g, " ").trim();
  // Separators alone are no memo at all.
  return text === "" || /^[、\s]+$/.test(text) ? undefined : text;
}

export function textIntakeSeedOf(progression: ProgressionImportV1): TextIntakeSeed {
  const text = [
    `Key: ${progression.key}`,
    `Time Signature: ${progression.timeSignature}`,
    `BPM: ${progression.bpm}`,
    progression.chart.trim(),
  ].join("\n") + "\n";
  const memo = memoOf(progression.memo);
  return { text, title: progression.title.trim(), ...(memo === undefined ? {} : { memo }) };
}
