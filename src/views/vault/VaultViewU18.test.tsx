// @vitest-environment jsdom
import { act, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { playbackController } from "../../audio/playbackController";
import { makeChordSymbol, parseChordLabel } from "../../domain/chords";
import { makeIdea } from "../../domain/testFactory";
import type { ChordSymbol, SavedProgressionBlock, VaultFolder } from "../../domain/types";
import { appCopy } from "../../i18n";
import { VaultView } from "../VaultView";

const service = vi.hoisted(() => ({
  writeDeckExport: vi.fn(),
  openLastDeckExportFolder: vi.fn(),
}));
vi.mock("./deckExportService", () => ({
  writeDeckExport: service.writeDeckExport,
  openLastDeckExportFolder: service.openLastDeckExportFolder,
}));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function block(id: string, label: string, chord: ChordSymbol = parseChordLabel(label)!): SavedProgressionBlock {
  return {
    id,
    summaryText: "",
    chords: [{ eventId: `${id}-0`, bar: 1, beat: 1, durationBeats: 4, chord, confidence: 1, alternatives: [], warnings: [] }],
    tags: [],
    capturedAt: "2026-12-01T00:00:00.000Z",
    analyzerVersion: "test",
  };
}

const jazzFolder: VaultFolder = { id: "f1", name: "Jazz", createdAt: "2026-11-01T00:00:00.000Z" };

async function renderVault(props: Partial<ComponentProps<typeof VaultView>>) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(
    <VaultView
      ideas={[]}
      openCapture={vi.fn()}
      updateIdea={vi.fn()}
      updateProgressionBlock={vi.fn()}
      setToast={vi.fn()}
      copy={appCopy.ja}
      showRomanNumerals={false}
      {...props}
    />,
  ));
  return { container, unmount: () => act(async () => root.unmount()) };
}

function typeSearch(container: HTMLElement, value: string) {
  const input = container.querySelector<HTMLInputElement>("#vault-search")!;
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")!.set!;
  act(() => {
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function exportButton(container: HTMLElement) {
  return container.querySelector<HTMLButtonElement>('[data-testid="vault-export"]')!;
}

beforeEach(() => {
  service.writeDeckExport.mockReset();
  service.openLastDeckExportFolder.mockReset();
});

afterEach(() => {
  playbackController.stop();
  window.sessionStorage.clear();
  document.body.replaceChildren();
});

describe("V433 U18 Deck export button", () => {
  it("sits at the toolbar's right end, is named 書き出す and its tip counts the drawn rows", async () => {
    const view = await renderVault({
      ideas: [
        makeIdea({ id: "idea-a", title: "夜のループ", progressionBlocks: [block("a", "Cmaj7")] }),
        makeIdea({ id: "idea-b", title: "朝のループ", progressionBlocks: [block("b", "Dm7")] }),
      ],
    });
    const toolbar = view.container.querySelector(".lv-vault-toolbar")!;
    expect(toolbar.lastElementChild).toBe(exportButton(view.container));
    expect(exportButton(view.container).getAttribute("aria-label")).toBe("書き出す");
    expect(exportButton(view.container).querySelector(".lv-tip")?.getAttribute("data-tip")).toBe("表示中の 2 件を書き出す");
    expect(exportButton(view.container).querySelector("svg")).not.toBeNull();

    typeSearch(view.container, "夜の");
    expect(view.container.querySelectorAll(".lv-vault-row")).toHaveLength(1);
    expect(exportButton(view.container).querySelector(".lv-tip")?.getAttribute("data-tip")).toBe("表示中の 1 件を書き出す");
    await view.unmount();
  });

  it("says 書き出す進行がありません and writes nothing when no row is shown", async () => {
    const setToast = vi.fn();
    const view = await renderVault({ ideas: [], setToast });
    await act(async () => { exportButton(view.container).click(); });

    expect(setToast).toHaveBeenCalledWith("書き出す進行がありません");
    expect(service.writeDeckExport).not.toHaveBeenCalled();
    await view.unmount();
  });

  it("writes one JSON and one MIDI and says how many progressions it wrote", async () => {
    service.writeDeckExport.mockResolvedValue({
      status: "written",
      result: { folderPath: "D:\\out\\HarmoDeck 書き出し 2026-12-10 1200", fileCount: 2, totalBytes: 12 },
    });
    const setToast = vi.fn();
    const view = await renderVault({
      ideas: [makeIdea({ id: "idea-a", title: "夜のループ", progressionBlocks: [block("a", "Cmaj7")] })],
      setToast,
    });
    await act(async () => {
      exportButton(view.container).click();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(service.writeDeckExport).toHaveBeenCalledTimes(1);
    const plan = service.writeDeckExport.mock.calls[0]![0] as {
      files: { relativePath: string; encoding: string }[];
      json: string;
      total: number;
      midiSkipped: number;
    };
    expect(plan.files[0]!.relativePath).toBe("harmodeck-progressions.json");
    expect(plan.files[1]!.relativePath).toBe("midi/未分類/夜のループ.mid");
    expect(plan.total).toBe(1);
    expect(plan.midiSkipped).toBe(0);
    expect(JSON.parse(plan.json)).toMatchObject({ format: "harmodeck.progressions", version: 1 });
    expect(setToast).toHaveBeenCalledWith("1 件を書き出しました");
    await view.unmount();
  });

  it("adds how many MIDIs were skipped", async () => {
    service.writeDeckExport.mockResolvedValue({
      status: "written",
      result: { folderPath: "D:\\out", fileCount: 1, totalBytes: 200 },
    });
    const altered: ChordSymbol = { ...makeChordSymbol(7, "dom7"), altered: true, label: "G7alt" };
    const setToast = vi.fn();
    const view = await renderVault({
      ideas: [makeIdea({ id: "idea-a", title: "オルター", progressionBlocks: [block("a", "G7alt", altered)] })],
      setToast,
    });
    await act(async () => {
      exportButton(view.container).click();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(setToast).toHaveBeenCalledWith("1 件を書き出しました（MIDI にできなかった物 1 件は JSON だけ）");
    await view.unmount();
  });
});

describe("V433 U18 folder menu", () => {
  it("offers このフォルダを書き出す after 名前を変更 and before フォルダを削除", async () => {
    const view = await renderVault({
      ideas: [makeIdea({ id: "idea-a", title: "夜のループ", progressionBlocks: [{ ...block("a", "Cmaj7"), folderId: "f1" }] })],
      folders: [jazzFolder],
    });
    const row = view.container.querySelector<HTMLElement>(".lv-folder-row")!;
    await act(async () => {
      row.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, clientX: 40, clientY: 40 }));
    });
    const labels = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].map((item) => item.textContent ?? "");

    expect(labels.indexOf("このフォルダを書き出す")).toBeGreaterThan(labels.indexOf("名前を変更"));
    expect(labels.indexOf("このフォルダを書き出す")).toBeLessThan(labels.findIndex((label) => label.startsWith("フォルダを削除")));
    await view.unmount();
  });
});
