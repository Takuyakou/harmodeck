import { EXTENDED_TEXT_LIMITS } from "./extendedTextBudgets";
import { splitTextProgressionBlocks, TEXT_BATCH_LIMITS, TEXT_BATCH_LIMIT_MESSAGE } from "./textBatch";

/**
 * V433 U20: the one place a dropped text file becomes characters.
 *
 * Both inlets (a Tauri path and a browser `File`) hand their bytes to `decodeTextFile`, so the rule is
 * written once: UTF-8 (BOM allowed), else Shift_JIS, else nothing.
 */
export type TextFileDecodeResult =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly reason: "undecodable" | "too-large" };

export function isTextFileName(fileName: string): boolean {
  return /\.(?:txt|md)$/i.test(fileName.trim());
}

/** The same 1 MiB the batch input allows, for one file. */
export function decodeTextFile(bytes: Uint8Array): TextFileDecodeResult {
  if (bytes.byteLength > TEXT_BATCH_LIMITS.maxFileBytes) return { ok: false, reason: "too-large" };
  // V433 U20: `fatal` makes a wrong guess fail instead of writing U+FFFD into the person's chart.
  try {
    return { ok: true, text: new TextDecoder("utf-8", { fatal: true }).decode(bytes) };
  } catch {
    // A Shift_JIS file is common in Japanese charts; the second try is the last one.
  }
  try {
    return { ok: true, text: new TextDecoder("shift_jis", { fatal: true }).decode(bytes) };
  } catch {
    return { ok: false, reason: "undecodable" };
  }
}

export type DroppedTextResult =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly message: string };

/** V433 U20: file names in the order the OS-independent rule names (a number inside a name counts). */
export function orderDroppedTextFiles<T extends { readonly name: string }>(files: readonly T[]): T[] {
  return [...files].sort((left, right) => left.name.localeCompare(right.name, "ja", { numeric: true }));
}

/** V433 U20: several files become one chart, one block each. */
export function joinDroppedTextFiles(texts: readonly string[]): string {
  return texts.map((text) => text.replace(/^\n+|\n+$/gu, "")).filter((text) => text !== "").join("\n---\n");
}

/** The input's own limit: the batch one while it is split, the single intake's while it is not. */
export function textInputLimitOf(input: string): number {
  // V434-R1 M-16: a Markdown batch (headings + fences, no `---`) is split too, so it gets the batch limit.
  const split = splitTextProgressionBlocks(input);
  return split.hasSeparator || split.hasMarkdown ? TEXT_BATCH_LIMITS.maxInputLength : EXTENDED_TEXT_LIMITS.maxInputCodeUnits;
}

/** The message a drop shows when the input would grow past its limit. */
export function textInputLimitMessage(limit: number): string {
  const size = limit === TEXT_BATCH_LIMITS.maxInputLength ? "1 MiB" : `${limit.toLocaleString("en-US")} 文字`;
  return `長すぎて入れられません（上限 ${size}）。`;
}

/**
 * V433 U20: what the input becomes after a drop, or why it is left alone. `append` puts a `---` line
 * between the two, so the chart becomes a batch even when it was one progression.
 */
export function textAfterDrop(
  current: string,
  incoming: string,
  mode: "replace" | "append",
): DroppedTextResult {
  if (incoming === "") return { ok: true, text: current };
  if (current.trim() === "" || mode === "replace") {
    const limit = textInputLimitOf(incoming);
    if (incoming.length > limit) return { ok: false, message: textInputLimitMessage(limit) };
    return { ok: true, text: incoming };
  }
  const next = `${current.replace(/\s+$/u, "")}\n---\n${incoming.replace(/^\s+/u, "")}`;
  const limit = textInputLimitOf(next);
  if (next.length > limit) return { ok: false, message: textInputLimitMessage(limit) };
  return { ok: true, text: next };
}

/** V433 U20: the batch limit sentence (1,000 blocks / 1 MiB), shared by the screen and the tests. */
export const TEXT_BATCH_OVER_LIMIT = TEXT_BATCH_LIMIT_MESSAGE;
