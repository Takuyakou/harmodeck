import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

/**
 * V420-UI-3: the app's chips are one shape (`HoverTip`) — the browser's own `title` never appears on an HTML element.
 * A component's own `title` prop (ConfirmDialog's heading, StatusMessage's…) is a screen heading, not a tooltip.
 */
const files = import.meta.glob(["/src/**/*.tsx", "!/src/**/*.test.tsx", "!/src/components/ui/ComponentGallery.tsx"], {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

/** The tag a `title=` belongs to: the nearest `<name` before it on the same element. */
function ownerOf(source: string, index: number): string {
  let depth = 0;
  for (let at = index - 1; at >= 0; at -= 1) {
    const char = source[at]!;
    if (char === "}" ) depth += 1;
    else if (char === "{") depth -= 1;
    else if (char === "<" && depth === 0) {
      const match = /^<([A-Za-z][\w.]*)/.exec(source.slice(at, at + 40));
      return match ? match[1]! : "";
    }
  }
  return "";
}

/** Prose in comments and strings is not a tooltip; blank it out so line numbers stay put. */
function codeOf(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, " "))
    .replace(/"(?:[^"\\\n]|\\.)*"/g, (text) => text.replace(/[^\n]/g, " "))
    .replace(/'(?:[^'\\\n]|\\.)*'/g, (text) => text.replace(/[^\n]/g, " "));
}

describe("no native title tooltips (V420-UI-3)", () => {
  it("keeps title= off HTML elements", () => {
    const offenders: string[] = [];
    for (const [path, raw] of Object.entries(files)) {
      const source = codeOf(raw);
      for (const match of source.matchAll(/(?<![\w-])title=/g)) {
        const owner = ownerOf(source, match.index ?? 0);
        if (!owner) continue;
        if (!/^[a-z]/.test(owner)) continue;
        const line = source.slice(0, match.index).split("\n").length;
        offenders.push(`${path.replace("/src/", "src/")}:${line} <${owner}>`);
      }
    }
    expect(offenders.sort(), offenders.join("\n")).toEqual([]);
  });
});

describe("TruncText", () => {
  it("draws the chip only when the text is cut", async () => {
    const { TruncText } = await import("./components/ui/TruncText");
    // Server rendering measures nothing, so the text is not cut and no chip is drawn.
    const markup = renderToStaticMarkup(<TruncText text="Glass After Rain" />);
    expect(markup).toContain("Glass After Rain");
    expect(markup).not.toContain("lv-tip");
  });
});
