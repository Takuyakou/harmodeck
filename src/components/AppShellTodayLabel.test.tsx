// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appCopy } from "../i18n";
import { AppShell } from "./AppShell";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function mockNarrow(narrow: boolean) {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({ matches: narrow && query.includes("max-width"), media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }),
  });
}

beforeEach(() => window.localStorage.clear());
afterEach(() => { document.body.innerHTML = ""; });

async function renderShell(narrow: boolean) {
  mockNarrow(narrow);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(
    <AppShell
      view="home"
      setView={vi.fn()}
      openLiveMidi={vi.fn()}
      openMidiSettings={vi.fn()}
      openVoicingLoop={vi.fn()}
      openSettings={vi.fn()}
      copy={appCopy.ja}
      saveStatus="saved"
      appVolume={100}
      onAppVolumeChange={vi.fn()}
      midiKeyboardVolume={100}
      onMidiKeyboardVolumeChange={vi.fn()}
      bassPracticeAvailable
      pageTitle="ホーム"
    >
      <main>Content</main>
    </AppShell>,
  ));
  return container;
}

const label = (container: HTMLElement, nav: string) => container.querySelector(`[data-nav="${nav}"]`)!.getAttribute("aria-label");

// R6 keeps an explicit accessible name at both widths, even where the compact
// navigation can only show a short mark. The name and visible label must agree.
describe("P23-61 §7: the top navigation has no 今日弾きました mark", () => {
  it.each([true, false])("uses the same accessible and visible names (narrow=%s)", async narrow => {
    const container = await renderShell(narrow);
    for (const [nav, name] of [
      ["voicing-loop", "Voicing Loop"],
      ["bass-practice", "Bass Practice"],
      ["chord-dojo", "Chord Dojo"],
    ] as const) {
      const visibleName = container.querySelector(`[data-nav="${nav}"] .lv-nav-label`)?.textContent;
      expect(visibleName).toBe(name);
      expect(label(container, nav)).toBe(visibleName);
    }
    expect(container.querySelectorAll('[data-testid="nav-today-dot"]')).toHaveLength(0);
    expect(container.textContent).not.toContain("今日弾きました");
  });
});
