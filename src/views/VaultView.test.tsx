// @vitest-environment jsdom
import {dojoStore} from "../domain/chordDojo/runtime";
import {emptyStore,emptyItem} from "../domain/chordDojo/store";
import {vaultKey} from "../domain/chordDojo/collect";

import { act, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { playbackController } from "../audio/playbackController";
import { GlobalPreviewSoundSelector } from "../components/GlobalPreviewSoundSelector";
import { PreviewSoundProvider } from "../components/PreviewSoundProvider";
import { progressionFingerprint } from "../domain/practice";
import { makeIdea } from "../domain/testFactory";
import type { ChordQuality, SavedProgressionBlock } from "../domain/types";
import { appCopy } from "../i18n";
import { VaultView } from "./VaultView";
import { VAULT_LIBRARY_SESSION_KEY } from "./vault/useVaultLibraryFilters";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean })
  .IS_REACT_ACT_ENVIRONMENT = true;

const progressionBlock: SavedProgressionBlock = {
  id: "block-1",
  summaryText: "C major loop",
  chords: [{
    bar: 1,
    beat: 1,
    durationBeats: 4,
    chord: {
      root: 0,
      quality: "maj7",
      tensions: [],
      label: "Cmaj7",
    },
    confidence: 0.9,
    alternatives: [],
    warnings: [],
  }],
  tags: [],
  capturedAt: "2026-07-15T00:00:00.000Z",
  analyzerVersion: "test",
};

const pitch: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
function chordBlock(id: string, labels: string[], extra: Partial<SavedProgressionBlock> = {}): SavedProgressionBlock {
  return {
    ...progressionBlock,
    id,
    chords: labels.map((label, index) => {
      const quality: ChordQuality = label.includes("maj7") ? "maj7" : label.includes("m7") ? "min7" : label.endsWith("7") ? "dom7" : label.endsWith("m") ? "min" : "maj";
      return { ...progressionBlock.chords[0], bar: index + 1, chord: { root: pitch[label[0]], quality, tensions: [], label } };
    }),
    ...extra,
  };
}

type Props = ComponentProps<typeof VaultView>;

async function renderVault(overrides: Partial<Props> = {}) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const props: Props = {
    ideas: [],
    openCapture: vi.fn(),
    updateIdea: vi.fn(),
    updateProgressionBlock: vi.fn(),
    setToast: vi.fn(),
    copy: appCopy.ja,
    showRomanNumerals: false,
    ...overrides,
  };
  await act(async () => root.render(<VaultView {...props} />));
  return {
    container,
    root,
    rerender: async (next: Partial<Props>) => act(async () => root.render(<VaultView {...props} {...next} />)),
    unmount: async () => act(async () => root.unmount()),
  };
}

const buttonByText = (scope: ParentNode, text: string) =>
  [...scope.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent?.includes(text));
/** P23-10 / v5.1: the facet sections live in the 「絞り込み」 panel; open it to reach a facet's values. */
async function openFilters(container: HTMLElement) {
  if (!document.querySelector("[data-testid='vault-facets']")) await act(async () => container.querySelector<HTMLButtonElement>("[data-testid='vault-filter-open']")!.click());
}
/** v5.1: お気に入り is a tab beside すべて and 最近使った, no longer a facet chip. */
const favoriteTab = (container: HTMLElement) => buttonByText(container.querySelector("[data-testid='vault-tabs']")!, "お気に入り")!;
async function facetOption(container: HTMLElement, facet: string, label: string) {
  const menu = () => [...document.querySelectorAll<HTMLElement>(".lv-vault-facet-menu")].find((node) => node.getAttribute("aria-label") === facet);
  // v5.1: the facets moved from chips above the list into the 「絞り込み」 panel, so open the panel first.
  if (!menu()) await openFilters(container);
  return buttonByText(menu()!, label)!;
}
const rowNames = (container: HTMLElement) =>
  [...container.querySelectorAll(".lv-vault-progression-primary")].map((node) => node.textContent);

afterEach(() => {
  playbackController.stop();
  window.localStorage.clear();
  window.sessionStorage.clear();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe("VaultView", () => {
  it("hides the Chord Dojo progress and legacy level coverage in the Vault preview (R19)", async () => {
    const practiced: SavedProgressionBlock = {
      ...progressionBlock,
      detectedKey: "C major",
      practice: {
        schemaVersion: 1,
        progressionFingerprint: progressionFingerprint({ ...progressionBlock, detectedKey: "C major" }),
        confirmedLevel: 3,
        transposition: { schemaVersion: 1, clearedKeyPitchClasses: [2, 5, 7, 9], updatedAt: "2026-07-24T00:00:00.000Z" },
      },
    };
    const dojo=emptyStore();dojo.progressions[vaultKey(practiced)]={...emptyItem(),state:"provisional"};dojoStore.setState({file:dojo,ready:true});
    const idea = makeIdea({ id: "idea-coverage", progressionBlocks: [practiced] });
    const view = await renderVault({ ideas: [idea] });
    expect(view.container.querySelector("[data-practice-state]")).toBeNull();
    const preview = view.container.querySelector<HTMLElement>("[data-testid='vault-preview']")!;
    expect(preview.textContent).not.toContain("仮の合格");
    expect(preview.textContent).not.toContain("L4");
    expect(preview.textContent).toContain("今週");

    const changed={...practiced,chords:practiced.chords.map(c=>({...c,chord:{...c.chord,root:2}}))};
    await view.rerender({ideas:[{...idea,progressionBlocks:[changed]}]});
    expect(view.container.querySelector('[data-practice-state]')).toBeNull();
    await view.unmount();
  });

  it.each([undefined, "2026-07-15T09:00:00.000Z", "2026-07-20T03:00:00.000Z"])(
    "R6 preview shows weekly practice and chord count without save dates (updated %s)",
    async (updatedAt) => {
      const block = chordBlock("dated", ["C", "G"], {
        capturedAt: "2026-07-15T03:00:00.000Z", ...(updatedAt ? { updatedAt } : {}),
      });
      const view = await renderVault({ ideas: [makeIdea({ id: "dated", progressionBlocks: [block] })] });
      const preview = view.container.querySelector("[data-testid='vault-preview']")!;
      expect(preview.querySelector("[data-testid='vault-preview-dates']")).toBeNull();
      expect(preview.textContent).not.toMatch(/保存 2026|更新 2026/);
      expect(preview.querySelector(".lv-vault-preview-week")?.textContent).toMatch(/^今週 [0-9]+回$/);
      expect(preview.querySelector(".lv-vault-preview-meta")?.textContent).toContain("2 コード");
      await view.unmount();
    },
  );

  it("lists progressions only — an Idea without a progression has no row of its own", async () => {
    const view = await renderVault({
      ideas: [
        makeIdea({ id: "with", title: "With progression", progressionBlocks: [progressionBlock] }),
        makeIdea({ id: "memo-1", title: "Memo only", progressionBlocks: [] }),
        makeIdea({ id: "memo-2", title: "Another memo" }),
      ],
    });
    expect(view.container.querySelectorAll(".lv-vault-row")).toHaveLength(1);
    expect(view.container.querySelector("[role='group'][aria-label='Vault']")).toBeNull();
    // V410-01: the 進行のない曲 panel is gone; only progressions are listed.
    expect(view.container.querySelector("[data-testid='vault-orphan-ideas']")).toBeNull();
    expect(view.container.textContent).not.toContain("Memo only");
    await view.unmount();
  });

  it("guides an empty Vault to capture", async () => {
    const openCapture = vi.fn();
    const openTextCapture = vi.fn();
    const view = await renderVault({ openCapture, openTextCapture });
    // P8.9-08: the same first-capture guide as Home.
    expect(view.container.textContent).toContain("最初の進行を取り込む");
    await act(async () => buttonByText(view.container, "MIDI から取り込む")!.click());
    expect(openCapture).toHaveBeenCalled();
    await act(async () => buttonByText(view.container, "コード譜のテキストを貼り付け")!.click());
    expect(openTextCapture).toHaveBeenCalled();
    expect(view.container.querySelectorAll(".lv-button-primary")).toHaveLength(1);
    await view.unmount();
  });

  it("filters with counted options: OR inside a section, AND across sections, and clears all", async () => {
    const view = await renderVault({
      ideas: [
        makeIdea({ id: "a", title: "Alpha", progressionBlocks: [chordBlock("a", ["C", "G"], { detectedKey: "C", lengthBars: 4, pinned: true })] }),
        makeIdea({ id: "b", title: "Bravo", progressionBlocks: [chordBlock("b", ["Am", "F"], { detectedKey: "Am", lengthBars: 8, origin: "live-midi" })] }),
        makeIdea({ id: "c", title: "Charlie", progressionBlocks: [chordBlock("c", ["D", "A"], { detectedKey: "D", lengthBars: 16, textSource: {} as SavedProgressionBlock["textSource"] })] }),
      ],
    });
    const option = (section: string, label: string) => facetOption(view.container, section, label);
    expect((await option("取り込み元", "MIDI")).textContent).toContain("1");

    const pick1 = await option("取り込み元", "Live MIDI");
    await act(async () => pick1.click());
    const pick2 = await option("取り込み元", "テキスト");
    await act(async () => pick2.click());
    expect(new Set(rowNames(view.container))).toEqual(new Set(["Bravo", "Charlie"]));
    expect((await option("取り込み元", "MIDI")).getAttribute("aria-pressed")).toBe("false");

    const pick3 = await option("長さ", "5〜8小節");
    await act(async () => pick3.click());
    expect(rowNames(view.container)).toEqual(["Bravo"]);
    expect(view.container.querySelector("[role='status']")?.textContent).toBe("1 / 3件");
    expect((await option("長さ", "〜4小節")).disabled).toBe(true);

    await openFilters(view.container);
    // v5.1: 条件をリセット sits in the conditions row above the list (with a chip per condition).
    await act(async () => buttonByText(document, "条件をリセット")!.click());
    expect(view.container.querySelectorAll(".lv-vault-row")).toHaveLength(3);
    expect(view.container.querySelector("[role='status']")?.textContent).toBe("3件");

    await act(async () => favoriteTab(view.container).click());
    expect(rowNames(view.container)).toEqual(["Alpha"]);
    await view.unmount();
  });

  it("finds a degree flow from each progression's key and highlights the match", async () => {
    const view = await renderVault({
      ideas: [
        makeIdea({ id: "two-five", title: "Two five", progressionBlocks: [chordBlock("tf", ["Em", "Dm7", "G7", "Cmaj7"], { detectedKey: "C" })] }),
        makeIdea({ id: "keyless", title: "Keyless", progressionBlocks: [chordBlock("kl", ["Dm7", "G7", "Cmaj7"])] }),
      ],
    });
    const search = view.container.querySelector<HTMLInputElement>("#vault-search")!;
    // v5.1: the progression menu's search names everything it finds (title, chord and degree).
    expect(search.placeholder).toBe("タイトル、コード、度数（2-5-1）で検索");
    await setInputValue(search, "2-5-1");
    expect(rowNames(view.container)).toEqual(["Two five"]);
    expect(view.container.querySelector("[data-testid='vault-degree-match']")?.textContent).toContain("Ⅱm7 → Ⅴ7 → Ⅰmaj7（2〜4番目のコード）");
    expect([...view.container.querySelectorAll(".lv-vault-chip")].map((chip) => chip.getAttribute("data-match")))
      .toEqual(["false", "true", "true", "true"]);

    await setInputValue(search, "Dm7");
    expect(rowNames(view.container)).toEqual(["Two five", "Keyless"]);
    await view.unmount();
  });

  it("sorts by the five orders and keeps filters for the session and the sort within the launch", async () => {
    const ideas = [
      makeIdea({ id: "long", title: "Bee", progressionBlocks: [chordBlock("l", ["C"], { lengthBars: 16, capturedAt: "2026-07-01T00:00:00.000Z", practice: { schemaVersion: 1, progressionFingerprint: "x", lastPracticedAt: "2026-07-20T00:00:00.000Z" } })] }),
      makeIdea({ id: "short", title: "Ant", progressionBlocks: [chordBlock("s", ["G"], { lengthBars: 4, capturedAt: "2026-07-10T00:00:00.000Z", pinned: true })] }),
    ];
    const view = await renderVault({ ideas });
    const sort = view.container.querySelector<HTMLSelectElement>("#vault-sort")!;
    expect([...sort.options].map((option) => option.textContent)).toEqual(["新しい順", "古い順", "名前順", "長さ順", "最近練習した順", "自分で並べた順"]);
    expect(rowNames(view.container)).toEqual(["Ant", "Bee"]);
    await setSelectValue(sort, "oldest");
    expect(rowNames(view.container)).toEqual(["Bee", "Ant"]);
    await setSelectValue(sort, "practiced");
    expect(rowNames(view.container)).toEqual(["Bee", "Ant"]);
    await setSelectValue(sort, "length");
    expect(rowNames(view.container)).toEqual(["Ant", "Bee"]);
    await act(async () => favoriteTab(view.container).click());
    await view.unmount();

    expect(JSON.parse(window.sessionStorage.getItem(VAULT_LIBRARY_SESSION_KEY)!)).toMatchObject({ filters: { favorite: true } });
    const again = await renderVault({ ideas });
    const againSort = again.container.querySelector<HTMLSelectElement>("#vault-sort")!;
    expect(againSort.value).toBe("length");
    expect(rowNames(again.container)).toEqual(["Ant"]);
    await setSelectValue(againSort, "newest");
    await again.unmount();
  });

  it("starts every launch at 新しい順 even after another sort was chosen (P8.9-08)", async () => {
    const ideas = [
      makeIdea({ id: "old", title: "Aardvark", progressionBlocks: [chordBlock("o", ["C"], { capturedAt: "2026-07-01T00:00:00.000Z" })] }),
      makeIdea({ id: "new", title: "Zebra", progressionBlocks: [chordBlock("n", ["G"], { capturedAt: "2026-07-10T00:00:00.000Z" })] }),
    ];
    const launch = async () => {
      vi.resetModules();
      const { VaultView: Fresh } = await import("./VaultView");
      const container = document.createElement("div");
      document.body.append(container);
      const root = createRoot(container);
      await act(async () => root.render(
        <Fresh ideas={ideas} openCapture={vi.fn()} updateIdea={vi.fn()} updateProgressionBlock={vi.fn()} setToast={vi.fn()} copy={appCopy.ja} showRomanNumerals={false} />,
      ));
      return { container, root };
    };
    const first = await launch();
    const select = first.container.querySelector<HTMLSelectElement>("#vault-sort")!;
    expect(select.value).toBe("newest");
    await setSelectValue(select, "name");
    expect(rowNames(first.container)).toEqual(["Aardvark", "Zebra"]);
    await act(async () => first.root.unmount());

    const second = await launch();
    expect(second.container.querySelector<HTMLSelectElement>("#vault-sort")!.value).toBe("newest");
    expect(rowNames(second.container)).toEqual(["Zebra", "Aardvark"]);
    await act(async () => second.root.unmount());
  });

  it("pins from the stored block array while another block is pending deletion", async () => {
    const pendingBlock = { ...progressionBlock, id: "pending-block" };
    const visibleBlock = { ...progressionBlock, id: "visible-block", pinned: false };
    const visibleIdea = makeIdea({ progressionBlocks: [visibleBlock] });
    const storedIdea = makeIdea({ id: visibleIdea.id, progressionBlocks: [pendingBlock, visibleBlock] });
    const updateIdea = vi.fn();
    const updateProgressionBlock = vi.fn();
    const view = await renderVault({ ideas: [visibleIdea], storedIdeas: [storedIdea], updateIdea, updateProgressionBlock });
    await act(async () => {
      view.container.querySelector<HTMLButtonElement>(`[aria-label="${appCopy.ja.library.addFavorite}"]`)?.click();
    });
    expect(updateProgressionBlock).toHaveBeenCalledWith(visibleIdea.id, visibleBlock.id, { pinned: true });
    expect(updateIdea).not.toHaveBeenCalled();
    await view.unmount();
  });

  it("pins and unpins from the preview head with the list row's toggle", async () => {
    const block = { ...progressionBlock, id: "preview-pin-block", pinned: false };
    const idea = makeIdea({ id: "idea-preview-pin", progressionBlocks: [block] });
    const updateProgressionBlock = vi.fn(() => true);
    const view = await renderVault({ ideas: [idea], updateProgressionBlock });
    const pin = view.container.querySelector<HTMLButtonElement>("[data-testid='vault-preview-pin']")!;
    expect(pin.getAttribute("aria-pressed")).toBe("false");
    expect(pin.getAttribute("aria-label")).toBe(appCopy.ja.library.addFavorite);
    await act(async () => pin.click());
    expect(updateProgressionBlock).toHaveBeenCalledWith(idea.id, block.id, { pinned: true });
    await view.unmount();
  });

  it("keeps an already open folder shown without replaying its opening motion", async () => {
    window.localStorage.setItem("loop-vault:vault-folders-open:v1", JSON.stringify(["folder-open"]));
    const idea = makeIdea({
      id: "idea-folder",
      progressionBlocks: [{ ...chordBlock("block-folder", ["C"]), folderId: "folder-open" }],
    });
    const view = await renderVault({
      ideas: [idea],
      folders: [{ id: "folder-open", name: "夜のフォルダ", createdAt: "2026-07-15T00:00:00.000Z" } as never],
    });
    const drawer = view.container.querySelector<HTMLElement>(".lv-folder-drawer");
    expect(drawer).not.toBeNull();
    // V410-01: returning to the Vault with this folder open shows it as it is, without the entering motion.
    expect(drawer!.dataset.presence).toBe("shown");
    await view.unmount();
  });

  it("opens from the localized chevron without changing keyboard selection", async () => {
    const openProgression = vi.fn();
    const view = await renderVault({
      openProgression,
      ideas: [
        makeIdea({ id: "idea-first", title: "First", progressionBlocks: [{ ...progressionBlock, id: "block-first", capturedAt: "2026-07-16T00:00:00.000Z" }] }),
        makeIdea({ id: "idea-second", title: "Second", progressionBlocks: [{ ...progressionBlock, id: "block-second" }] }),
      ],
    });
    // V411-02 §2-2: the row's own open button is the pencil now (the date moved to the preview).
    const openButtons = view.container.querySelectorAll<HTMLButtonElement>('[aria-label="開いて編集"]');
    expect(openButtons).toHaveLength(2);
    await act(async () => openButtons[1].click());
    expect(openProgression).toHaveBeenLastCalledWith("idea-second", "block-second");

    await act(async () => {
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(openProgression).toHaveBeenCalledTimes(2);
    expect(openProgression).toHaveBeenLastCalledWith("idea-first", "block-first");
    await view.unmount();
  });

  it("opens from the name, Enter, double-click and the chevron without duplicate activation", async () => {
    const idea = makeIdea({ id: "idea-shortcuts", progressionBlocks: [progressionBlock] });
    const openProgression = vi.fn();
    const view = await renderVault({ ideas: [idea], openProgression });

    const name = view.container.querySelector<HTMLButtonElement>(".lv-vault-progression")!;
    await act(async () => name.click());
    expect(openProgression).toHaveBeenCalledTimes(1);
    expect(openProgression).toHaveBeenLastCalledWith(idea.id, progressionBlock.id);

    openProgression.mockClear();
    name.focus();
    await act(async () => {
      name.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(openProgression).toHaveBeenCalledTimes(1);

    openProgression.mockClear();
    await act(async () => {
      view.container.querySelector(".lv-vault-row")!.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    });
    expect(openProgression).toHaveBeenCalledTimes(1);

    openProgression.mockClear();
    const openButton = view.container.querySelector<HTMLButtonElement>('[aria-label="開いて編集"]')!;
    await act(async () => {
      openButton.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      openButton.click();
      openButton.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 2 }));
    });
    expect(openProgression).toHaveBeenCalledTimes(1);

    openProgression.mockClear();
    await act(async () => {
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(openProgression).toHaveBeenCalledTimes(1);
    await view.unmount();
  });

  it("R6: 開いて編集 → ♥ → メニュー の順で、鉛筆は行を選ばずに進行の詳細を開く", async () => {
    const first = makeIdea({ id: "idea-c9i-first", progressionBlocks: [{ ...progressionBlock, id: "block-c9i-first" }] });
    const second = makeIdea({ id: "idea-c9i-second", progressionBlocks: [{ ...progressionBlock, id: "block-c9i-second" }] });
    const openProgression = vi.fn();
    const view = await renderVault({ ideas: [first, second], openProgression });
    const row = view.container.querySelectorAll<HTMLElement>(".lv-vault-row")[1]!;
    const buttons = [...row.querySelectorAll<HTMLButtonElement>(".lv-vault-actions button")];
    expect(buttons.map((button) => button.getAttribute("aria-label")))
      .toEqual(["開いて編集", appCopy.ja.library.addFavorite, `「${row.querySelector(".lv-vault-progression-primary")!.textContent}」のメニュー`]);
    expect(row.getAttribute("data-selected")).not.toBe("true");
    await act(async () => buttons[0]!.click());
    expect(openProgression).toHaveBeenCalledTimes(1);
    expect(openProgression).toHaveBeenCalledWith("idea-c9i-second", "block-c9i-second");
    expect(row.getAttribute("data-selected")).not.toBe("true");
    await view.unmount();
  });

  it("labels row actions in Japanese and keeps selection when favorite and copy are clicked", async () => {
    const firstIdea = makeIdea({ id: "idea-selected", progressionBlocks: [{ ...progressionBlock, id: "block-selected", capturedAt: "2026-07-16T00:00:00.000Z" }] });
    const secondIdea = makeIdea({ id: "idea-actions", progressionBlocks: [{ ...progressionBlock, id: "block-actions", pinned: false }] });
    const openProgression = vi.fn();
    const updateProgressionBlock = vi.fn();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const view = await renderVault({ ideas: [firstIdea, secondIdea], openProgression, updateProgressionBlock });

    expect(view.container.querySelector('label[for="vault-search"]')?.textContent).toContain("進行を検索");
    expect(view.container.querySelector('label[for="vault-sort"]')?.textContent).toContain("並び順");
    expect(view.container.querySelector('[role="status"][aria-live="polite"]')?.textContent).toBe("2件");
    const favorite = view.container.querySelectorAll<HTMLButtonElement>(`[aria-label="${appCopy.ja.library.addFavorite}"]`)[1]!;
    // V410-01: the Windows title is gone; the shared hover chip carries the same words.
    expect(favorite.getAttribute("title")).toBeNull();
    expect(favorite.querySelector(".lv-tip")?.getAttribute("data-tip")).toBe(appCopy.ja.library.addFavorite);
    // R6: a row has edit, favorite and the named menu; copying is the chosen progression's 「コードをコピー」 (and C).
    const rows = view.container.querySelectorAll<HTMLElement>(".lv-vault-row");
    for (const row of rows) {
      expect([...row.querySelectorAll(".lv-vault-actions button")].map((button) => button.getAttribute("aria-label")))
        .toEqual(["開いて編集", appCopy.ja.library.addFavorite, `「${row.querySelector(".lv-vault-progression-primary")!.textContent}」のメニュー`]);
    }
    const copyButton = buttonByText(view.container.querySelector("[data-testid='vault-preview']")!, "コードをコピー")!;
    await act(async () => {
      favorite.click();
      copyButton.click();
    });
    expect(updateProgressionBlock).toHaveBeenCalledWith(secondIdea.id, "block-actions", { pinned: true });
    expect(writeText).toHaveBeenCalledWith("| Cmaj7 |");

    await act(async () => {
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(openProgression).toHaveBeenLastCalledWith(firstIdea.id, "block-selected");
    await view.unmount();
  });

  it("shows the name, key, BPM, bars, source, chord count and tags across row and preview", async () => {
    const idea = makeIdea({
      id: "idea-metadata",
      title: "Night bridge",
      key: "C major",
      bpm: 108,
      progressionBlocks: [{ ...progressionBlock, id: "block-metadata", detectedKey: "D minor", bpm: 124, lengthBars: 4, tags: ["bridge", "bright"] }],
    });
    const view = await renderVault({ ideas: [idea], showRomanNumerals: true });
    const row = view.container.querySelector<HTMLElement>(".lv-vault-row")!;
    expect(row.getAttribute("data-selected")).toBe("true");
    expect(row.querySelector(".lv-vault-progression")?.getAttribute("aria-current")).toBe("true");
    expect(row.querySelector(".lv-vault-progression-primary")?.textContent).toBe("Night bridge");
    // v5.1: the row shows key, BPM and bars in the menu's order; the source (MIDI) moved to the detail's meta line below.
    expect(row.querySelector(".lv-vault-progression-secondary")?.textContent).toBe("Dマイナー · 124 BPM · 4小節");
    const preview = view.container.querySelector<HTMLElement>("[data-testid='vault-preview']")!;
    expect(preview.querySelector(".lv-vault-preview-meta")?.textContent).toBe("Dマイナー · 124 BPM · 4小節 · 1 コード · MIDI");
    expect(preview.textContent).toContain("bridge");
    expect(preview.textContent).toContain("bright");
    expect(row.querySelector(".lv-vault-chip")?.textContent).toBe("Cmaj7 ♭Ⅶmaj7");
    expect(row.querySelector(".lv-vault-chip")?.getAttribute("aria-label")).toBe("Cmaj7 ♭Ⅶmaj7 を試聴");
    await view.unmount();
  });

  it("merges repeated chords into one frame and auditions a frame on click", async () => {
    const labels = ["Dm7", "Dm7", "Dm7", "G7", "Cmaj7", "HiddenChord6"];
    const longProgression = {
      ...progressionBlock,
      id: "block-long-preview",
      chords: labels.map((label, index) => ({
        ...progressionBlock.chords[0],
        bar: index + 1,
        chord: { ...progressionBlock.chords[0].chord, label },
      })),
    };
    const view = await renderVault({ ideas: [makeIdea({ id: "idea-long-preview", progressionBlocks: [longProgression] })] });
    const chips = () => [...view.container.querySelectorAll<HTMLButtonElement>(".lv-vault-chip")];
    expect(chips().map((chip) => chip.textContent)).toEqual(["Dm7×3", "G7", "Cmaj7", "HiddenChord6"]);
    expect(chips()[0]?.getAttribute("aria-label")).toBe("Dm7×3 を試聴");
    // V411-01 §2-3: the card's Windows title is gone; the aria-label still names the audition.
    expect(chips()[3]?.hasAttribute("title")).toBe(false);
    expect(chips()[0]?.hasAttribute("title")).toBe(false);

    const toggle = vi.spyOn(playbackController, "toggle").mockResolvedValue(undefined);
    await act(async () => chips()[1]?.click());
    expect(toggle).toHaveBeenCalledWith(
      { kind: "vault", id: expect.stringContaining("vault-chord:") },
      expect.objectContaining({ type: "chord", chord: expect.objectContaining({ label: "G7" }) }),
    );
    toggle.mockRestore();

    await setInputValue(view.container.querySelector<HTMLInputElement>("#vault-search")!, "HiddenChord6");
    expect(view.container.querySelectorAll(".lv-vault-row")).toHaveLength(1);
    await view.unmount();
  });

  it("uses the shared preview sound for Vault playback", async () => {
    const toggle = vi.spyOn(playbackController, "toggle").mockResolvedValue(undefined);
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(
        <PreviewSoundProvider>
          <GlobalPreviewSoundSelector copy={appCopy.ja} />
          <VaultView
            ideas={[makeIdea({ progressionBlocks: [progressionBlock] })]}
            openCapture={vi.fn()}
            updateIdea={vi.fn()}
            updateProgressionBlock={vi.fn()}
            setToast={vi.fn()}
            copy={appCopy.ja}
            showRomanNumerals={false}
          />
        </PreviewSoundProvider>,
      );
    });
    await act(async () => container.querySelector<HTMLButtonElement>('button[data-value="electric-piano"]')?.click());
    await act(async () => container.querySelector<HTMLButtonElement>('button[aria-label="試聴"]')?.click());
    expect(toggle).toHaveBeenCalledWith(expect.objectContaining({ kind: "vault" }), expect.objectContaining({ sound: "electric-piano" }));
    await act(async () => root.unmount());
  });

  it("uses localized copy failure text when the Clipboard API is unavailable", async () => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined });
    const setToast = vi.fn();
    const view = await renderVault({ ideas: [makeIdea({ progressionBlocks: [progressionBlock] })], setToast });
    await act(async () => {
      buttonByText(view.container.querySelector("[data-testid='vault-preview']")!, "コードをコピー")?.click();
    });
    expect(setToast).toHaveBeenLastCalledWith(appCopy.ja.library.copyFailed);
    await view.unmount();
  });

  it("keeps the search while filtering by a Smart Library tag", async () => {
    const plain = { ...progressionBlock, id: "plain", sourceFileName: "plain.mid" };
    const slash = {
      ...progressionBlock,
      id: "slash",
      sourceFileName: "slash.mid",
      chords: [{ ...progressionBlock.chords[0], chord: { ...progressionBlock.chords[0].chord, bass: 4, label: "Cmaj7/E" } }],
    };
    const view = await renderVault({ ideas: [makeIdea({ id: "idea-library", title: "Library search", progressionBlocks: [plain, slash] })] });
    const search = view.container.querySelector<HTMLInputElement>("#vault-search")!;
    await setInputValue(search, "Library");
    expect(view.container.querySelectorAll(".lv-vault-row")).toHaveLength(2);
    const fraction = await facetOption(view.container, "タグ", "分数コード");
    await act(async () => fraction.click());
    expect(search.value).toBe("Library");
    expect(view.container.querySelectorAll(".lv-vault-row")).toHaveLength(1);
    expect(view.container.querySelector(".lv-vault-chip")?.textContent).toBe("Cmaj7/E");
    await view.unmount();
  });

  it("virtualizes 1000 progression rows without mounting every card", async () => {
    const blocks = Array.from({ length: 1000 }, (_, index) => ({ ...progressionBlock, id: `block-${index}` }));
    const view = await renderVault({ ideas: [makeIdea({ id: "idea-large", progressionBlocks: blocks })] });
    // v5.1: every row is 74px so the jacket fits (was 58px); still one fixed height, so the window knows every offset.
    expect(view.container.querySelector("[data-virtualized='true']")?.getAttribute("data-row-height")).toBe("74");
    const compactRow = view.container.querySelector<HTMLElement>(".lv-vault-row")!;
    expect(compactRow.parentElement?.style.height).toBe("74px");
    // V411-02 §2-2: the row's name no longer carries the chords as a native title.
    expect(compactRow.querySelector(".lv-vault-progression")?.hasAttribute("title")).toBe(false);
    expect(view.container.querySelectorAll(".lv-vault-row").length).toBeLessThan(100);
    expect(view.container.textContent).toContain("1000件");
    await view.unmount();
  });
});

async function setInputValue(input: HTMLInputElement, value: string) {
  await act(async () => {
    const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    valueSetter?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function setSelectValue(select: HTMLSelectElement, value: string) {
  await act(async () => {
    const valueSetter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set;
    valueSetter?.call(select, value);
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
}
