// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { MidiBassLibraryView } from "./LibraryView";
import { emptyMidiBassLibrary, type MidiBassSong } from "./model";

vi.mock("../../../audio/chordPreview", () => ({ previewMidiNotes: vi.fn(), stopPreview: vi.fn() }));
vi.mock("../ui/BassPracticeHome", () => ({ BassSleeve: () => null }));
vi.mock("./PracticeView", () => ({ MidiBassPractice: () => null }));
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

test("real song deletion: safe focus/cancel with unchanged bytes; explicit confirm removes only the selected song", async () => {
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  const native = vi.spyOn(window, "confirm");
  const key = "loop-vault:bass-midi-library-v1:data";
  const ts = "2026-12-15T00:00:00.000Z";
  const song = (n: number, title: string): MidiBassSong => ({
    id: `00000000-0000-4000-8000-00000000000${n}`, title, favorite: false, createdAt: ts, bpm: 90,
    meter: { numerator: 4, denominator: 4 }, lengthBeats: 16, transposeOctaves: 0,
    bass: [{ pitch: 33, startBeat: 0, durationBeats: 1, velocity: .8 }], accompaniment: [],
    importFacts: { trackCount: 1, mergedSimultaneousNotes: 0, tempoChanges: 0 }, attempts: [],
  });
  const list = { ...emptyMidiBassLibrary(), songs: [song(1, "取り消す用"), song(2, "確認用")] };
  const bytes = JSON.stringify(list);
  localStorage.setItem(key, bytes);
  const host = document.createElement("div"); document.body.append(host);
  const root = createRoot(host);
  const dialog = () => document.querySelector<HTMLElement>('[aria-modal="true"]');
  const open = async (title: string) => {
    const more = host.querySelector<HTMLButtonElement>(`[aria-label="${title} 操作"]`)!;
    await act(async () => more.click());
    const menu = host.querySelector<HTMLElement>(`[aria-label="${title} 操作"][role=dialog]`)!;
    await act(async () => Array.from(menu.querySelectorAll("button")).find(x => x.textContent === "削除")!.click());
    expect(document.activeElement).toBe(dialog()!.querySelector(".lv-dlg-back"));
    expect(document.activeElement?.textContent).toContain("取り消す");
    expect(dialog()!.textContent).toContain("残した録音は削除しません");
    return more;
  };
  try {
    await act(async () => root.render(<MidiBassLibraryView instrument={{ stringCount: 4, handedness: "right", fretRange: { min: 0, max: 12 }, singEnabled: true, singingReferenceMode: "auto" }} />));
    const a = await open("取り消す用");
    expect(localStorage.getItem(key)).toBe(bytes);
    await act(async () => document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(a);
    expect(localStorage.getItem(key)).toBe(bytes);
    await open("取り消す用");
    await act(async () => dialog()!.querySelector<HTMLButtonElement>(".lv-dlg-back")!.click());
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(a);
    expect(localStorage.getItem(key)).toBe(bytes);

    await open("確認用");
    await act(async () => dialog()!.querySelector<HTMLButtonElement>(".lv-dlg-danger-solid")!.click());
    expect(dialog()).toBeNull();
    await vi.waitFor(() => expect(document.activeElement?.textContent).toContain("MIDI を読み込む"));
    const stored = JSON.parse(localStorage.getItem(key)!);
    expect(stored).toEqual({ ...list, revision: 2, songs: [list.songs[0]] });
    expect(native).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    host.remove();
    localStorage.clear();
    vi.unstubAllGlobals();
    native.mockRestore();
  }
});
