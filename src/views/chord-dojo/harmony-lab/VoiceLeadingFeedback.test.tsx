// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { VoiceLeadingFeedback } from "./VoiceLeadingFeedback";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = undefined;
  document.body.replaceChildren();
});

describe("VoiceLeadingFeedback badge", () => {
  // V432-1 U4 (author's decision): simpler waiting words.
  it.each(["idle", "waiting"] as const)("%s says 待機", async (status) => {
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(<VoiceLeadingFeedback status={status} instruction="x" />));
    expect(host.querySelector(".hl-feedback-badge")?.textContent).toBe("待機");
  });
});
