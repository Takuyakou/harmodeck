// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, test } from "vitest";
import { StageFrame, StageResultHead } from "./Stage";

/**
 * V430-FIX1b §3-3: the result head prints a band above the numbers — 「全部合いました」 for a perfect take,
 * 「よく合っています」 for a good one, and nothing when the practice has no verdict to give.
 */

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | undefined;
afterEach(async () => { await act(async () => root?.unmount()); root = undefined; document.body.replaceChildren(); });

async function mount(element: ReactNode): Promise<HTMLElement> {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(element));
  return container;
}

const facts = [{ text: "合った 4", tone: "ok" as const }];
const band = (container: HTMLElement) => container.querySelector<HTMLElement>("[data-testid='bp-verdict']");

describe("StageResultHead verdict band", () => {
  test("perfect: the green band with its mark, above the numbers", async () => {
    const container = await mount(<StageResultHead big="4 / 4" label="音が合いました" facts={facts} verdict="perfect" />);
    const element = band(container);
    expect(element).not.toBeNull();
    expect(element?.dataset.verdict).toBe("perfect");
    expect(element?.getAttribute("role")).toBe("status");
    expect(element?.textContent).toBe("全部合いました");
    expect(element?.querySelector("svg")).not.toBeNull();
    expect((element?.querySelector("svg"))?.getAttribute("width")).toBe("20");
    const big = container.querySelector("[data-testid='bp-result-big']");
    expect(big?.getAttribute("data-verdict")).toBe("perfect");
    expect(big?.textContent).toBe("4 / 4音が合いました");
  });

  test("good: the outline band and its words", async () => {
    const container = await mount(<StageResultHead big="3 / 4" label="音が合いました" facts={facts} verdict="good" />);
    const element = band(container);
    expect(element?.dataset.verdict).toBe("good");
    expect(element?.textContent).toBe("よく合っています");
    expect(container.querySelector("[data-testid='bp-result-big']")?.getAttribute("data-verdict")).toBe("good");
    // The facts and the numbers stay where they were.
    expect(container.querySelector("[data-testid='bp-result-big']")?.textContent).toBe("3 / 4音が合いました");
    expect(container.querySelectorAll("[data-testid='bp-result-facts'] li")).toHaveLength(1);
  });

  test("no verdict: no band at all (a self-rated result, or an ordinary one)", async () => {
    const container = await mount(<StageResultHead big="答え" label="お手本と比べて、自分で評価してください" facts={facts} />);
    expect(band(container)).toBeNull();
    expect(container.querySelector("[data-testid='bp-result-big']")).not.toBeNull();
    expect(container.querySelector("[data-testid='bp-result-big']")?.getAttribute("data-verdict")).toBeNull();
    expect(container.textContent).not.toContain("全部合いました");
    expect(container.textContent).not.toContain("よく合っています");
  });
});

describe("StageFrame tone", () => {
  test("perfect lights the stage brighter than good", async () => {
    const perfect = await mount(<StageFrame step={2} tone="perfect"><p>結果</p></StageFrame>);
    expect(perfect.querySelector(".bp-stage")?.getAttribute("data-tone")).toBe("perfect");
    await act(async () => root?.unmount());
    root = undefined;
    document.body.replaceChildren();
    const good = await mount(<StageFrame step={2} tone="good"><p>結果</p></StageFrame>);
    expect(good.querySelector(".bp-stage")?.getAttribute("data-tone")).toBe("good");
  });
});
