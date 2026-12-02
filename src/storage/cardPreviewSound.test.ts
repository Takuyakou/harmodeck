// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getCardPreviewSoundEnabled,
  setCardPreviewSoundEnabled,
  subscribeCardPreviewSound,
} from "./cardPreviewSound";

describe("P26 R7 card preview sound", () => {
  afterEach(() => localStorage.clear());

  it("is on by default and writes on/off", () => {
    expect(getCardPreviewSoundEnabled()).toBe(true);
    setCardPreviewSoundEnabled(false);
    expect(localStorage.getItem("loop-vault:p26-card-preview-sound:v1")).toBe("off");
    expect(getCardPreviewSoundEnabled()).toBe(false);
    setCardPreviewSoundEnabled(true);
    expect(localStorage.getItem("loop-vault:p26-card-preview-sound:v1")).toBe("on");
    expect(getCardPreviewSoundEnabled()).toBe(true);
  });

  it("carries the old P10 preference over when the new key is absent", () => {
    localStorage.setItem("loop-vault:p10-card-click-audition:v1", "off");
    expect(getCardPreviewSoundEnabled()).toBe(false);
  });

  it("notifies subscribers on a change", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeCardPreviewSound(listener);
    setCardPreviewSoundEnabled(false);
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    setCardPreviewSoundEnabled(true);
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
