// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { parseChordLabel } from "../../domain/chords";
import type { CorrectionCard } from "../../domain/correction/correctionModel";
import { CorrectionCandidateDialog } from "./CorrectionCandidateDialog";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("offers generated audition notes, keeps Apply separate, and restores opener focus after Esc", async () => {
  const current = parseChordLabel("Cmaj7")!;
  const alternate = parseChordLabel("Dm7")!;
  const notes = [38, 53, 57, 60];
  const onPreview = vi.fn();
  const onApply = vi.fn();
  const card = { id: "actual", name: current, bar: 2, beat: 1 } as CorrectionCard;
  function Harness() {
    const [open, setOpen] = useState(false);
    return <>
      <button type="button" data-opener onClick={() => setOpen(true)}>コード候補を聴く</button>
      {open ? <CorrectionCandidateDialog card={card} choices={[{ chord: alternate, notes }]}
        playing={() => false} onPreview={onPreview} onApply={chord => { onApply(chord); setOpen(false); }}
        onClose={() => setOpen(false)} /> : null}
    </>;
  }
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const click = async (button: HTMLButtonElement) => act(async () => button.click());
  const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');
  try {
    await act(async () => root.render(<Harness />));
    const opener = host.querySelector<HTMLButtonElement>("[data-opener]")!;
    opener.focus();
    await click(opener);
    expect(dialog()?.querySelector("h2")?.textContent).toBe("コードの候補");
    expect(document.activeElement?.textContent).toBe("やめる");
    const preview = dialog()!.querySelector<HTMLButtonElement>("[data-testid=correction-candidate-preview]")!;
    expect(dialog()?.textContent).toContain("D2　F3　A3　C4");
    await click(preview);
    expect(onPreview).toHaveBeenCalledWith(alternate, notes);
    expect(onApply).not.toHaveBeenCalled();
    await act(async () => document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(opener);
    await click(opener);
    await click(dialog()!.querySelector<HTMLButtonElement>("[data-testid=correction-candidate-apply]")!);
    expect(onApply).toHaveBeenCalledExactlyOnceWith(alternate);
    expect(dialog()).toBeNull();
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
