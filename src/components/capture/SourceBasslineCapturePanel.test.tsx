// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AnalysisSessionVoice } from "../../domain/midi/preAnalysis/types";
import type { SourceBasslineCaptureAssessment } from "../../domain/sourceBassline";
import { SourceBasslineCapturePanel } from "./SourceBasslineCapturePanel";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean })
  .IS_REACT_ACT_ENVIRONMENT = true;

const voice = {
  id: "voice-a",
  displayName: "Bass candidate 1",
} as AnalysisSessionVoice;
/** V420-UI-1: no range to pick any more — the assessment either has a snapshot or says why not. */
const available = {
  bars: 2,
  noteCount: 4,
  hasSimultaneousNotes: true,
  hasOverlappingNotes: true,
  rangeKey: "candidate:1:2",
  snapshot: {} as SourceBasslineCaptureAssessment["snapshot"],
} satisfies SourceBasslineCaptureAssessment;
let host: HTMLDivElement;

afterEach(() => host?.remove());

function render(overrides: Partial<React.ComponentProps<typeof SourceBasslineCapturePanel>> = {}) {
  host = document.createElement("div");
  host.style.width = "320px";
  document.body.append(host);
  const onVoiceChange = vi.fn();
  const onOptInChange = vi.fn();
  const root = createRoot(host);
  act(() => root.render(
    <SourceBasslineCapturePanel
      voices={[voice]}
      selectedVoiceId={voice.id}
      assessment={available}
      optedIn={false}
      onVoiceChange={onVoiceChange}
      onOptInChange={onOptInChange}
      {...overrides}
    />,
  ));
  return { onVoiceChange, onOptInChange, root };
}

describe("SourceBasslineCapturePanel (V420-UI-1: one switch row)", () => {
  it("names the only part and shows its notes and bars from the start", () => {
    render();
    expect(host.querySelector("select")).toBeNull();
    expect(host.textContent).toContain("Bass candidate 1");
    expect(host.querySelector('[data-testid="source-bassline-summary"]')?.textContent).toBe("· 4 音 · 2 小節");
    expect(host.querySelector('[data-testid="source-bassline-sub"]')?.textContent)
      .toBe("Bass Practice で、この曲のベースを練習できます");
  });

  it("turns on with the switch alone", () => {
    const events = render();
    const toggle = host.querySelector<HTMLButtonElement>('[data-testid="source-bassline-switch"]')!;
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    expect(toggle.disabled).toBe(false);
    act(() => toggle.click());
    expect(events.onOptInChange).toHaveBeenCalledWith(true);
  });

  it("cannot be turned on when the meter changes, and says why", () => {
    render({ assessment: { ...available, snapshot: undefined, reason: "meter-ineligible" } });
    const toggle = host.querySelector<HTMLButtonElement>('[data-testid="source-bassline-switch"]')!;
    expect(toggle.disabled).toBe(true);
    expect(host.querySelector('[data-testid="source-bassline-sub"]')?.textContent)
      .toBe("元のベースラインを保存できるのは、最初から最後まで 4/4 の MIDI です");
    expect(host.querySelector('[data-testid="source-bassline-summary"]')).toBeNull();
    expect(host.querySelector("section")?.hasAttribute("data-available")).toBe(false);
  });

  it("lets a second part be chosen, and shows the voice selector only then", () => {
    const second = { id: "voice-b", displayName: "Bass candidate 2" } as AnalysisSessionVoice;
    const events = render({ voices: [voice, second], selectedVoiceId: voice.id });
    const select = host.querySelector<HTMLSelectElement>('[data-testid="source-bassline-voice"]')!;
    expect([...select.options].map((option) => option.value)).toEqual(["voice-a", "voice-b"]);
    act(() => {
      select.value = "voice-b";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(events.onVoiceChange).toHaveBeenCalledWith("voice-b");
  });

  it("shows the reason and no parts row when the song has no eligible part", () => {
    render({ voices: [], selectedVoiceId: "", assessment: { ...available, snapshot: undefined, reason: "select-voice" } });
    expect(host.querySelector('[data-testid="source-bassline-voice"]')).toBeNull();
    expect(host.querySelector('[data-testid="source-bassline-sub"]')?.textContent)
      .toBe("ベースのパートを選んでください");
    expect(host.querySelector<HTMLButtonElement>('[data-testid="source-bassline-switch"]')!.disabled).toBe(true);
  });
});
