// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { playbackController } from "../audio/playbackController";
import { parseChordLabel } from "../domain/chords";
import { makeIdea } from "../domain/testFactory";
import { textPreviewNotes } from "../domain/textVoicingAvailability";
import type { SavedProgressionBlock } from "../domain/types";
import { appCopy } from "../i18n";
import { PreviewSoundProvider } from "../components/PreviewSoundProvider";
import { setCardPreviewSoundEnabled } from "../storage/cardPreviewSound";
import { ProgressionDetailView } from "./ProgressionDetailView";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** P26 C9g: the quick editor's 試聴 plays the chord being edited. */
const block: SavedProgressionBlock = {
  id: "block",
  summaryText: "Cmaj7 loop",
  memo: "",
  tags: [],
  chords: ["Cmaj7", "Am7"].map((name, index) => ({
    eventId: `e${index}`, bar: index + 1, beat: 1, durationBeats: 4, chord: parseChordLabel(name)!, confidence: 1, alternatives: [], warnings: [],
  })),
  bpm: 92,
  timeSignature: "4/4",
  lengthBars: 2,
  capturedAt: "2026-11-09T03:00:00.000Z",
  analyzerVersion: "synthetic",
};

const roots: Root[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await act(async () => root.unmount());
  vi.restoreAllMocks();
  document.body.replaceChildren();
  localStorage.clear();
});

async function openEditor() {
  const play = vi.spyOn(playbackController, "play").mockResolvedValue();
  vi.spyOn(playbackController, "toggle").mockResolvedValue();
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  roots.push(root);
  await act(async () => root.render(<PreviewSoundProvider><ProgressionDetailView
    idea={makeIdea({ id: "idea", title: "夜", progressionBlocks: [block] })} block={block}
    updateProgressionBlock={vi.fn(() => true)} commitProgressionOverwrite={vi.fn(async (_idea,_block,base,changes)=>({ok:true as const,block:{...base,...changes}}))} duplicateProgressionBlock={vi.fn(() => "copy")}
    openProgression={vi.fn()} openIdea={vi.fn()} openVault={vi.fn()} requestDelete={vi.fn()} openPractice={vi.fn()}
    openVoicingPractice={vi.fn()} openChordDojo={vi.fn()} setToast={vi.fn()} copy={appCopy.ja} /></PreviewSoundProvider>));
  const card = container.querySelector<HTMLElement>(".lv-cw-card[data-card-id]")!;
  await act(async () => card.click());
  // the card's current notes, as a card click with 押したら鳴らす on plays them
  const clicked = play.mock.calls[0]?.[1] as unknown as { explicitMidiNotes: number[] } | undefined;
  await act(async () => card.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })));
  play.mockClear();
  const panel = document.querySelector<HTMLElement>("[role='dialog']")!;
  const audition = () => act(async () => [...panel.querySelectorAll("button")].find((b) => b.textContent?.trim() === "試聴")!.click());
  const arrowRight = () => act(async () => { panel.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })); });
  return { play, audition, arrowRight, clicked };
}

const notesOf = (play: ReturnType<typeof vi.spyOn>) => {
  const request = play.mock.calls[0]![1] as unknown as { chord: { label: string }; explicitMidiNotes: number[] };
  return { label: request.chord.label, notes: request.explicitMidiNotes };
};

describe("P26 C9g quick editor 試聴", () => {
  it("the card's own name plays the card's current notes", async () => {
    const m = await openEditor();
    await m.audition();
    expect(m.play).toHaveBeenCalledOnce();
    const { label, notes } = notesOf(m.play);
    expect(label).toBe("Cmaj7");
    expect(notes.length).toBeGreaterThan(1);
    expect(notes).toEqual(m.clicked!.explicitMidiNotes);
  });

  it("another name plays the notes the text capture preview builds", async () => {
    const m = await openEditor();
    await m.arrowRight();
    m.play.mockClear();
    await m.audition();
    expect(m.play).toHaveBeenCalledOnce();
    const { label, notes } = notesOf(m.play);
    expect(label).not.toBe("Cmaj7");
    expect(notes).toEqual([...textPreviewNotes(parseChordLabel(label)!)]);
  });

  it("plays even when 押したら鳴らす is off", async () => {
    setCardPreviewSoundEnabled(false);
    const m = await openEditor();
    await m.audition();
    expect(m.play).toHaveBeenCalledOnce();
    await m.arrowRight();
    m.play.mockClear();
    await m.audition();
    expect(m.play).toHaveBeenCalledOnce();
  });
});
