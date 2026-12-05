import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * V420-FIX2: WebView2's autofill offered earlier values under the app's own fields. Every text-like `<input>`
 * (no `type`, or text/number/search/email/url/tel) must turn it off; checkbox/radio/range/file/color are left alone.
 */
const ROOT = join(process.cwd(), "src");
const ELIGIBLE = new Set(["text", "number", "search", "email", "url", "tel"]);

function tsxFiles(directory: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...tsxFiles(path));
    else if (entry.name.endsWith(".tsx") && !entry.name.includes(".test.")) files.push(path);
  }
  return files;
}

function typeOf(tag: string): string | undefined | null {
  const match = /\btype\s*=\s*(?:"([^"]*)"|\{\s*"([^"]*)"\s*\}|\{([^}]*)\})/.exec(tag);
  if (!match) return undefined;
  return match[1] ?? match[2] ?? null;
}

describe("no autofill on the app's own fields", () => {
  it("every text-like input turns autocomplete off", () => {
    const failures: string[] = [];
    let inputs = 0;
    for (const file of tsxFiles(ROOT)) {
      const source = readFileSync(file, "utf8");
      for (const match of source.matchAll(/<input\b[\s\S]*?\/>/g)) {
        const tag = match[0];
        const kind = typeOf(tag);
        // A dynamic `type={...}` is outside the rule (none today); the literals above are what WebView2 fills.
        if (kind === null) continue;
        if (kind !== undefined && !ELIGIBLE.has(kind)) continue;
        inputs += 1;
        if (!/\bautoComplete\s*=\s*["']off["']/.test(tag)) {
          const line = source.slice(0, match.index).split("\n").length;
          failures.push(`${relative(process.cwd(), file)}:${line} <input type=${kind ?? "(none)"}> needs autoComplete="off"`);
        }
      }
    }
    expect(inputs, "the scan found the app's inputs").toBeGreaterThan(25);
    expect(failures, `add autoComplete="off" to:\n${failures.join("\n")}`).toEqual([]);
  });
});
