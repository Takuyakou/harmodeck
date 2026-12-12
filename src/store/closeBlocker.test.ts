import { describe, expect, it } from "vitest";
import { registerCloseDialogHost, showCloseDialogInApp } from "./closeBlocker";

/**
 * V434-R1 H-20: a close confirmation whose in-app host goes away (unmount) or is replaced must answer
 * 「閉じない」, so `closeGuard`'s `closeInProgress` is released and the next close request is heard.
 */
describe("V434-R1 H-20 a pending close answer follows its host", () => {
  it("answers false when the host unmounts while the dialog is open", async () => {
    const unregister = registerCloseDialogHost(() => new Promise<boolean>(() => undefined));
    const pending = showCloseDialogInApp({ kind: "error", message: "still here" });
    expect(pending).toBeDefined();
    unregister();
    await expect(pending).resolves.toBe(false);
  });

  it("answers false when another host replaces the one that is waiting", async () => {
    const first = registerCloseDialogHost(() => new Promise<boolean>(() => undefined));
    const pending = showCloseDialogInApp({ kind: "confirm", blocker: {
      title: "閉じますか", message: "まだ保存していません", confirmLabel: "閉じる", cancelLabel: "戻る",
    } });
    const second = registerCloseDialogHost(async () => true);
    await expect(pending).resolves.toBe(false);
    second();
    first();
  });

  it("keeps a host's own answer when it answers before leaving", async () => {
    const unregister = registerCloseDialogHost(async () => true);
    await expect(showCloseDialogInApp({ kind: "error", message: "x" })).resolves.toBe(true);
    unregister();
  });
});
