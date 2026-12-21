import { readFile, stat } from "@tauri-apps/plugin-fs";
import {
  assertMidiByteLength,
  assertMidiFileCount,
  assertMidiTotalBytes,
} from "../security/intakeBudgets";

export async function readBoundedMidiPath(path: string): Promise<Uint8Array> {
  const [bytes] = await readBoundedMidiPaths([path]);
  return bytes;
}

export async function readBoundedMidiPaths(
  paths: readonly string[],
): Promise<Uint8Array[]> {
  assertMidiFileCount(paths.length);
  const metadata = await Promise.all(paths.map((path) => stat(path)));
  assertMidiTotalBytes(metadata.map(({ size }) => size));

  const files:Uint8Array[] = [];
  for (const path of paths) {
    const bytes = await readFile(path);
    assertMidiByteLength(bytes.byteLength);
    files.push(bytes);
    assertMidiTotalBytes(files.map(file => file.byteLength));
  }
  return files;
}
