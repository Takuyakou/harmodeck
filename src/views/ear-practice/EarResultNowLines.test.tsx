// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { EarResultNowLines } from "./EarRun";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean })
  .IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

function render(resultName: string | undefined, keyName: string, degrees: string) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root.render(<EarResultNowLines resultName={resultName} keyName={keyName} degrees={degrees} />));
  return host;
}

describe("EarResultNowLines (P28-01 S2)", () => {
  it("shows the key and the degrees only when the progression has no name", () => {
    const host = render(undefined, "C", "Ⅱm7 → Ⅴ7 → Ⅰmaj7");
    expect(host.querySelectorAll('[data-testid="ear-result-name"]')).toHaveLength(0);
    expect(host.querySelector(".ear-result-facts")?.textContent).toBe("キー C ・ Ⅱm7 → Ⅴ7 → Ⅰmaj7");
  });

  it("shows the name above the key and the degrees when it has one", () => {
    const host = render("ツーファイブワン", "C", "Ⅱm7 → Ⅴ7 → Ⅰmaj7");
    const name = host.querySelectorAll('[data-testid="ear-result-name"]');
    expect(name).toHaveLength(1);
    expect(name[0]!.textContent).toContain("ツーファイブワン");
    expect(host.querySelector(".ear-result-facts")?.textContent).toBe("キー C ・ Ⅱm7 → Ⅴ7 → Ⅰmaj7");
  });

  it("shows neither line when there is no name, no key and no degree", () => {
    const host = render(undefined, "", "");
    expect(host.querySelectorAll(".ear-result-name")).toHaveLength(0);
    expect(host.querySelectorAll(".ear-result-facts")).toHaveLength(0);
  });
});
