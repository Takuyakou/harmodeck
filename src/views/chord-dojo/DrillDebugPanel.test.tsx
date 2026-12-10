// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DrillDebugPanel } from "./DrillDebugPanel";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ENTRY = { at: 12, channel: 0, note: 60, on: true, index: 0, phase: "running", passed: false };

async function render(): Promise<HTMLElement> {
  const container = document.createElement("div");
  document.body.append(container);
  await act(async () => createRoot(container).render(<DrillDebugPanel entries={[ENTRY]} />));
  return container;
}

afterEach(() => { vi.unstubAllEnvs(); document.body.innerHTML = ""; });

// V432-U1 (author's decision): 判定の様子 is a developer aid; it shows only in fixture builds.
describe("判定の様子 (the voicing drill's event table)", () => {
  it("is not on the screen in a product build", async () => {
    vi.stubEnv("VITE_P527_E2E_FIXTURE", "");
    const container = await render();
    expect(container.querySelector('[data-testid="drill-debug"]')).toBeNull();
    expect(container.textContent).not.toContain("判定の様子");
  });

  it("is there, with its rows, in a fixture build", async () => {
    vi.stubEnv("VITE_P527_E2E_FIXTURE", "1");
    const container = await render();
    expect(container.querySelector('[data-testid="drill-debug"] summary')?.textContent).toBe("判定の様子");
    expect(container.querySelectorAll('[data-testid="drill-debug-row"]')).toHaveLength(1);
  });
});
