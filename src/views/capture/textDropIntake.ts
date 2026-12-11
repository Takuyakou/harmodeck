import { readFile, stat } from "@tauri-apps/plugin-fs";
import {
  decodeTextFile,
  isTextFileName,
  joinDroppedTextFiles,
  orderDroppedTextFiles,
} from "../../domain/textFileDecode";
import { textFromDroppedFile, TEXT_BATCH_LIMITS } from "../../domain/textBatch";

/**
 * V433 U20: the one path from a dropped file to characters.
 *
 * Both inlets (a Tauri path and a browser `File`) come here: the extension and the 1 MiB size are checked
 * before the bytes are read, the bytes are never decoded as UTF-8 by the Rust side, and the one decoder in
 * the domain turns them into text. Nothing is saved here; the screen shows the text and waits.
 */
export interface DroppedTextSourceFile {
  readonly name: string;
  readonly text: string;
}

export interface DroppedTextRead {
  readonly ok: true;
  readonly files: readonly DroppedTextSourceFile[];
  /** One joined chart (each file's own name as its block's `#` line, files in name order). */
  readonly text: string;
}

export interface DroppedTextFailure {
  readonly ok: false;
  readonly message: string;
}

export type DroppedTextOutcome = DroppedTextRead | DroppedTextFailure;

function tooLargeMessage(name: string): string {
  return `「${name}」は長すぎて入れられません（1 ファイル 1 MiB まで）。`;
}

function undecodableMessage(name: string): string {
  return `「${name}」は文字として読めませんでした（UTF-8 か Shift_JIS で保存してください）。`;
}

async function fileText(file: File): Promise<{ name: string; text: string } | { name: string; error: string }> {
  if (file.size > TEXT_BATCH_LIMITS.maxFileBytes) return { name: file.name, error: tooLargeMessage(file.name) };
  const decoded = decodeTextFile(new Uint8Array(await file.arrayBuffer()));
  return decoded.ok ? { name: file.name, text: decoded.text } : { name: file.name, error: undecodableMessage(file.name) };
}

/**
 * V433 U20: read dropped paths as bytes (the size is checked before the read), decode them with the one
 * decoder, and order them by file name so the OS's drop order never decides the chart's order.
 */
export async function readDroppedTextSources(
  source:
    | { readonly kind: "paths"; readonly paths: readonly string[] }
    | { readonly kind: "files"; readonly files: readonly File[] },
): Promise<DroppedTextOutcome> {
  const entries: { name: string; text?: string; error?: string }[] = [];
  if (source.kind === "paths") {
    for (const path of source.paths) {
      const name = path.replace(/\\/g, "/").split("/").pop() ?? path;
      if (!isTextFileName(name)) continue;
      try {
        const metadata = await stat(path);
        if (metadata.size > TEXT_BATCH_LIMITS.maxFileBytes) {
          entries.push({ name, error: tooLargeMessage(name) });
          continue;
        }
        const bytes = await readFile(path);
        const decoded = decodeTextFile(bytes);
        if (!decoded.ok) entries.push({ name, error: decoded.reason === "too-large" ? tooLargeMessage(name) : undecodableMessage(name) });
        else entries.push({ name, text: decoded.text });
      } catch {
        entries.push({ name, error: undecodableMessage(name) });
      }
    }
  } else {
    for (const file of await Promise.all(source.files.filter((entry) => isTextFileName(entry.name)).map(fileText))) {
      entries.push(file);
    }
  }
  const failure = entries.find((entry) => entry.error !== undefined);
  if (failure?.error !== undefined) return { ok: false, message: failure.error };
  const files = orderDroppedTextFiles(entries.flatMap((entry) =>
    entry.text === undefined ? [] : [{ name: entry.name, text: entry.text }]));
  if (files.length === 0) return { ok: false, message: "テキスト（.txt・.md）か MIDI を落としてください。" };
  // V433 U20: each dropped file is one block; the file's name becomes its `#` line when it has none.
  return { ok: true, files, text: joinDroppedTextFiles(files.map((file) => textFromDroppedFile(file.name, file.text))) };
}
