// @vitest-environment jsdom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { playbackController } from "../../audio/playbackController";
import { createNotificationStore, NotificationProvider } from "../../components/notifications";
import { emptyItem, emptyStore } from "../../domain/chordDojo/store";
import { dojoStore } from "../../domain/chordDojo/runtime";
import { makeIdea } from "../../domain/testFactory";
import type { ChordSymbol, SavedProgressionBlock, SongIdea } from "../../domain/types";
import { MIDI_EXPORT_FEATURE_STORAGE_KEY } from "../../midiExport/featureFlag";
import { HomeView, type HomeViewProps } from "../HomeView";
import { PRACTICE_OPENS_KEY } from "./practiceOpens";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const roots: Root[] = [];
const NOW = new Date(2026, 10, 13, 12, 0);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  window.localStorage.clear();
  dojoStore.setState({ file: emptyStore(), ready: true, error: undefined });
});

afterEach(async () => {
  playbackController.stop();
  await act(async () => roots.splice(0).forEach((root) => root.unmount()));
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

const QUALITY: Record<string, ChordSymbol["quality"]> = { maj7: "maj7", m7: "min7", "7": "dom7", "": "maj", m: "min", m7b5: "min7b5" };
const ROOTS: Record<string, number> = { C: 0, "C#": 1, Db: 1, D: 2, Eb: 3, E: 4, F: 5, "F#": 6, G: 7, Ab: 8, A: 9, Bb: 10, B: 11 };

/** The browser writes a colour back in its own notation, so compare the colour itself: channels and opacity. */
function fillColor(style: string | null | undefined): { r: number; g: number; b: number; alpha: number } | null {
  const match = /fill:\s*rgba?\(([^)]+)\)/.exec(style ?? "");
  if (!match) return null;
  const [red, green, blue, alpha = "1"] = match[1]!.split(/[\s,/]+/).filter(Boolean);
  const channel = (value: string) => (value.endsWith("%") ? Math.round(Number(value.slice(0, -1)) * 2.55) : Number(value));
  const opacity = (value: string) => (value.endsWith("%") ? Number(value.slice(0, -1)) / 100 : Number(value));
  return { r: channel(red!), g: channel(green!), b: channel(blue!), alpha: opacity(alpha) };
}

function chord(label: string, bar: number) {
  const match = /^([A-G][#b]?)(.*)$/.exec(label)!;
  return {
    bar, beat: 1, durationBeats: 4, confidence: 0.9, alternatives: [], warnings: [],
    chord: { root: ROOTS[match[1]!]!, quality: QUALITY[match[2]!] ?? "maj", tensions: [], label },
  };
}

function block(id: string, labels: string[], extra: Partial<SavedProgressionBlock> = {}, day = 1): SavedProgressionBlock {
  return {
    id,
    summaryText: id,
    chords: labels.map((label, index) => chord(label, index + 1)) as SavedProgressionBlock["chords"],
    detectedKey: "C major",
    bpm: 100,
    tags: [],
    capturedAt: new Date(2026, 10, day).toISOString(),
    analyzerVersion: "p23-09-test",
    ...extra,
  };
}

/** One Idea per progression so each name is its title. */
function ideasOf(...blocks: SavedProgressionBlock[]): SongIdea[] {
  return blocks.map((item) => makeIdea({ id: `idea-${item.id}`, title: `進行 ${item.id}`, key: undefined, updatedAt: new Date(2026, 9, 1).toISOString(), progressionBlocks: [item] }));
}

const eight = () => ideasOf(...Array.from({ length: 8 }, (_, index) => block(`p${index + 1}`, ["Dm7", "G7", "Cmaj7", "A7"], {}, index + 1)));

async function renderHome(ideas: SongIdea[], overrides: Partial<HomeViewProps> = {}) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  roots.push(root);
  await act(async () => {
    root.render(
      <NotificationProvider store={createNotificationStore()}>
        <HomeView
          ideas={ideas}
          bassPracticeAvailable
          showRomanNumerals
          openProgression={vi.fn()}
          openCapture={vi.fn()}
          openVault={vi.fn()}
          openChordDojo={vi.fn()}
          openBassPractice={vi.fn()}
          openVoicingLoop={vi.fn()}
          openVoicingLoopHome={vi.fn()}
          resumeChordDojo={vi.fn()}
          updateProgressionBlock={vi.fn(() => true as const)}
          {...overrides}
        />
      </NotificationProvider>,
    );
  });
  return container;
}

const section = (container: Element, label: string) => container.querySelector<HTMLElement>(`section[aria-label='${label}']`)!;
const buttonNamed = (scope: Element, text: string) => {
  const found = [...scope.querySelectorAll<HTMLButtonElement>("button")].find((item) => item.textContent?.trim() === text);
  if (!found) throw new Error(`button not found: ${text}`);
  return found;
};
const click = (element: Element) => act(async () => (element as HTMLElement).click());
/** 「キーで聴く」 is the shelf link that opens the key dialog (the drawer and its tabs are gone); the dialog sits on document.body. */
const openKeys = async (container: Element) => {
  await click(buttonNamed(container.querySelector("[aria-label='レコード棚']")!, "キーで聴く"));
  return document.querySelector<HTMLElement>("[role='dialog'] [data-testid='home-drawer-keys']")!;
};

function seedOpens(opens: { id: string; via?: string; at: Date }[]) {
  window.localStorage.setItem(PRACTICE_OPENS_KEY, JSON.stringify({
    version: 1,
    opens: opens.map(({ id, via = "voicing-loop", at }) => ({ ideaId: `idea-${id}`, blockId: id, via, at: at.toISOString() })),
  }));
}

describe("R6 Needle Drop Home", () => {
  it("keeps the record and chord transport in the hero, and resume, practice, and real record shelf in the lower liner", async () => {
    const container = await renderHome(eight());
    const feature = container.querySelector("[data-testid=home-feature]")!;
    const liner = container.querySelector("[data-testid=home-liner]")!;
    expect(feature.querySelector(".lv-home-loop-record")).not.toBeNull();
    expect(feature.querySelector("[data-home-loop-chord]")).not.toBeNull();
    expect(liner.querySelector("[aria-label='続きから']")).not.toBeNull();
    expect(liner.querySelector("[aria-label='練習']")).not.toBeNull();
    expect(liner.querySelector("[aria-label='レコード棚'] button[data-side]")).not.toBeNull();
    // The liner no longer folds 最近入れた進行の詳細 or the 自分の引き出し drawer (よく開く); the shelf is the record list.
    expect(liner.querySelector("[aria-label='最近入れた進行']")).toBeNull();
    expect(liner.querySelector("[aria-label='自分の引き出し']")).toBeNull();
  });

  it("uses the first-record cover without losing the actual capture entry points", async () => {
    const openCapture = vi.fn();
    const onAddSamples = vi.fn();
    const container = await renderHome([makeIdea({ id: "empty", progressionBlocks: [] })], { openCapture, onAddSamples });
    expect(container.querySelector(".lv-home-board")).toBeNull();
    expect(container.querySelector("h1")?.textContent).toBe("最初の進行を、棚に一枚。");
    const [midi, text, samples] = container.querySelectorAll("[data-testid=first-capture-guide] button");
    await click(midi!); await click(text!); await click(samples!);
    expect(openCapture.mock.calls).toEqual([["midi"], ["text"]]);
    expect(onAddSamples).toHaveBeenCalledOnce();
  });
});

describe("P23-09 今日のループ (T1–T4)", () => {
  it("T1: the record plays a live-tempo note plan; an idle chord still previews that chord", async () => {
    const start = vi.spyOn(playbackController, "play").mockResolvedValue();
    const toggle = vi.spyOn(playbackController, "toggle").mockResolvedValue();
    const container = await renderHome(ideasOf(block("a", ["Dm7", "G7", "Cmaj7"])));
    const loop = section(container, "今日のループ");
    await click(loop.querySelector("[aria-label='今日のループを再生']")!);
    expect(start).toHaveBeenLastCalledWith(expect.objectContaining({ kind: "home", id: "today-loop:idea-a:a" }),
      expect.objectContaining({ type: "notes", dynamicTempo: true }), expect.objectContaining({ onEnded: expect.any(Function) }));
    await click(loop.querySelector("[data-home-loop-chord='1']")!);
    expect(toggle).toHaveBeenLastCalledWith(expect.objectContaining({ kind: "home" }), expect.objectContaining({ type: "chord", chord: expect.objectContaining({ label: "G7" }) }));
  });

  it("T1: the chord boxes take the role colours only when the key is known", async () => {
    const known = await renderHome(ideasOf(block("a", ["Dm7", "G7", "Cmaj7"])));
    expect([...known.querySelectorAll("[data-home-loop-chord]")].map((item) => item.getAttribute("data-fn"))).toEqual(["SD", "D", "T"]);
    await act(async () => roots.splice(0).forEach((root) => root.unmount()));
    const unknown = await renderHome(ideasOf(block("b", ["Dm7", "G7", "Cmaj7"], { detectedKey: undefined })));
    expect([...unknown.querySelectorAll("[data-home-loop-chord]")].map((item) => item.getAttribute("data-fn"))).toEqual([null, null, null]);
  });

  it("R6 keeps practice and editing routes plus the outlined main action", async () => {
    const openVoicingLoop = vi.fn();
    const openChordDojo = vi.fn();
    const openProgression = vi.fn();
    const container = await renderHome(ideasOf(block("a", ["Dm7", "G7"])), { openVoicingLoop, openChordDojo, openProgression });
    const loop = section(container, "今日のループ");
    const actions = [
      loop.querySelector<HTMLButtonElement>('[aria-label="Voicing Loop で弾く"]')!,
      loop.querySelector<HTMLButtonElement>('[aria-label="Chord Dojo で覚える"]')!,
      loop.querySelector<HTMLButtonElement>(".lv-home-edit")!,
    ];
    expect(actions.map((item) => item.textContent?.trim())).toEqual(["弾く", "覚える", "開いて編集"]);
    expect(actions.slice(0, 2).map(item => item.getAttribute("aria-label"))).toEqual(["Voicing Loop で弾く", "Chord Dojo で覚える"]);
    expect(actions.every((item) => item.classList.contains("lv-button-neutral"))).toBe(true);
    expect(loop.querySelector("[data-testid=home-feature-play]")?.classList.contains("lv-button-neutral")).toBe(true);
    expect(loop.querySelector(".lv-home-feature-metadata .lv-home-edit")).toBe(actions[2]);
    expect(loop.querySelector(".lv-home-vinyl-brand")?.textContent).toBe("HarmoDeck");
    expect(loop.querySelectorAll(".lv-home-vinyl-groove").length).toBeGreaterThan(0);
    expect(actions[2]!.querySelector("svg")).not.toBeNull();
    expect(loop.textContent).not.toContain("Deck で開く"); // V432-2 U16: the screen word is Deck now (was Vault)
    expect([...loop.querySelectorAll("button, span, i")].some((item) => item.textContent?.trim() === "V")).toBe(false);
    await click(actions[0]!);
    expect(openVoicingLoop).toHaveBeenCalledWith({ ideaId: "idea-a", blockId: "a" });
    await click(actions[1]!);
    expect(openChordDojo).toHaveBeenCalledWith({ ideaId: "idea-a", blockId: "a" });
    await click(actions[2]!);
    expect(openProgression).toHaveBeenCalledWith("idea-a", "a");
  });

  it("T3: 「MIDI を DAW へ」 sits in 今日のループ only while the export is enabled; N4: nowhere else on the Home", async () => {
    const shown = await renderHome(eight());
    const control = section(shown, "今日のループ").querySelector("[data-midi-export-control]");
    expect(control?.textContent).toContain("MIDI を DAW へ");
    expect(control?.querySelector("button")?.getAttribute("aria-label")).toBe("MIDI を DAW へ。ドラッグで追加、クリックでこのコード進行をMIDIとして保存");
    // The 最近入れた進行 list is gone from the Home; the single control below still keeps the export out of every other place.
    expect(shown.querySelectorAll("[data-midi-export-control]")).toHaveLength(1);
    await act(async () => roots.splice(0).forEach((root) => root.unmount()));
    window.localStorage.setItem(MIDI_EXPORT_FEATURE_STORAGE_KEY, "false");
    const hidden = await renderHome(eight());
    expect(hidden.querySelector("[data-midi-export-control]")).toBeNull();
  });
});

describe("P23-09 続きから (R2)", () => {
  it("R2: the strip writes ♯ and ♭ with the chord-name parts; the spoken name stays plain", async () => {
    const container = await renderHome(ideasOf(block("a", ["C#m7b5", "Bb7"])));
    const strip = section(container, "続きから").querySelector(".lv-home-strip")!;
    const chords = [...strip.querySelectorAll(".lv-home-strip-chord")];
    expect(chords.map((item) => item.textContent)).toEqual(["C♯m7♭5", "B♭7"]);
    expect(chords[0]!.querySelector(".lv-chordname-acc")?.textContent).toBe("♯");
    expect(chords.map((item) => item.getAttribute("aria-label"))).toEqual(["試聴: C♯m7♭5", "試聴: B♭7"]);
  });
});

// The Home's 最近入れた進行 list (N1/N2: source marks, small chords, row opens) is gone; only C7 for 今日のループ remains.
describe("P23-09 chord preview (C7)", () => {
  it("C7: a 今日のループ chord plays and does not open the progression page", async () => {
    const toggle = vi.spyOn(playbackController, "toggle").mockResolvedValue();
    const openProgression = vi.fn();
    const container = await renderHome(eight(), { openProgression });
    await click(section(container, "今日のループ").querySelector("[data-home-loop-chord='0']")!);
    expect(toggle).toHaveBeenCalledWith(expect.objectContaining({ kind: "home" }), expect.objectContaining({ type: "chord" }));
    expect(openProgression).not.toHaveBeenCalled();
  });
});

// Home no longer has the 取り込む row (I1/I2); import is reached from the nav and the shelf's ＋取り込む.
describe("P23-09 練習 (P1–P3)", () => {
  it("P1/C5: a Voicing Loop open 3 days ago marks only the 4th of the 7 days", async () => {
    const ideas = eight();
    seedOpens([{ id: "p1", at: new Date(2026, 10, 10, 9) }]);
    const container = await renderHome(ideas);
    const marks = (kind: string) => [...section(container, "練習").querySelectorAll(`[data-practice-kind='${kind}'] [data-testid='home-practice-week'] i`)]
      .map((item) => item.getAttribute("data-practised"));
    expect(marks("voicing-loop")).toEqual(["false", "false", "false", "true", "false", "false", "false"]);
    expect(marks("chord-dojo")).toEqual(Array(7).fill("false"));
    expect(marks("bass-practice")).toEqual(Array(7).fill("false"));
  });

  it("P2: the old 5-day dots and the round counts are gone; the rows say 前回 … / 今日 n 回 / 今日はまだ", async () => {
    window.localStorage.setItem("loop-vault:voicing-loop-last:v1", JSON.stringify({ version: 1, reference: { ideaId: "idea-p2", blockId: "p2" }, at: new Date(2026, 10, 12, 21).toISOString() }));
    const dojo = emptyStore();
    dojo.shapes["preset:x"] = { ...emptyItem(), recent: [{ at: new Date(2026, 10, 13, 9).toISOString(), ok: true }] };
    dojoStore.setState({ file: dojo });
    const container = await renderHome(eight());
    const practice = section(container, "練習");
    expect(practice.querySelector("[data-testid='home-practice-streak']")).toBeNull();
    expect(practice.querySelector("[aria-label='今日の回数']")).toBeNull();
    const rows = [...practice.querySelectorAll("[data-testid='home-practice-row']")];
    expect(rows[1]!.textContent).toContain("前回 進行 p2 ・ 昨日");
    expect(rows[0]!.textContent).toContain("今日 1 回");
    expect(rows[2]!.textContent).toContain("今日はまだ");
  });

  it("P3: Bass Practice only while it can be used, opening the Bass Practice", async () => {
    const openBassPractice = vi.fn();
    const shown = await renderHome(eight(), { openBassPractice });
    await click(shown.querySelector("[data-practice-kind='bass-practice']")!);
    expect(openBassPractice).toHaveBeenCalledWith();
    await act(async () => roots.splice(0).forEach((root) => root.unmount()));
    const hidden = await renderHome(eight(), { bassPracticeAvailable: false });
    expect(hidden.querySelector("[data-practice-kind='bass-practice']")).toBeNull();
    expect(hidden.querySelectorAll("[data-testid='home-practice-row']")).toHaveLength(2);
  });
});

// The 自分の引き出し drawer is gone: よく開く (D1/D2/C4) and its tab keys (C9) were removed, and the key wheel (D3–D6)
// is reached through the shelf's 「キーで聴く」 dialog.
describe("P23-09 キーで聴く (D3–D6)", () => {
  it("D3–D6/C6: C major 3 and A minor 1 open on C; minor then A shows one row", async () => {
    const ideas = ideasOf(
      block("c1", ["C"], {}, 1), block("c2", ["C"], {}, 2), block("c3", ["C"], {}, 3),
      block("a1", ["Am"], { detectedKey: "A minor" }, 4),
      block("none", ["C"], { detectedKey: undefined }, 5),
    );
    const container = await renderHome(ideas);
    const keys = await openKeys(container);
    const wheel = [...keys.querySelectorAll("[data-key-slot]")];
    expect(wheel).toHaveLength(12);
    expect(wheel.map((item) => item.querySelector("text")?.textContent)).toEqual(["C", "G", "D", "A", "E", "B", "F♯", "D♭", "A♭", "E♭", "B♭", "F"]);
    expect(keys.querySelector("[data-selected='true']")?.getAttribute("data-key-slot")).toBe("0");
    expect(keys.querySelector(".lv-home-wheel-name")?.textContent).toBe("C");
    expect(keys.querySelector(".lv-home-wheel-mode")?.textContent).toBe("メジャー");
    expect(keys.querySelector(".lv-home-legend")?.textContent).toBe("濃いほど多い");
    expect(keys.querySelector("[data-testid='home-key-count']")?.textContent).toBe("C メジャーの進行 ・ 3 件");
    expect([...keys.querySelectorAll(".lv-home-key-row")].map((row) => row.textContent)).toEqual(["進行 c31小節", "進行 c21小節", "進行 c11小節"]);
    expect(wheel[0]!.getAttribute("data-count")).toBe("3");
    expect(wheel.filter((item) => item.getAttribute("data-count") !== "0")).toHaveLength(1);

    await act(async () => keys.querySelector("[aria-label='マイナーに切り替える']")!.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    const minor = [...keys.querySelectorAll("[data-key-slot]")];
    expect(minor.map((item) => item.querySelector("text")?.textContent)).toEqual(["A", "E", "B", "F♯", "C♯", "G♯", "E♭", "B♭", "F", "C", "G", "D"]);
    await act(async () => minor[0]!.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(keys.querySelector("[data-testid='home-key-count']")?.textContent).toBe("A マイナーの進行 ・ 1 件");
    expect(keys.querySelectorAll(".lv-home-key-row")).toHaveLength(1);
    expect(keys.querySelector(".lv-home-wheel-name")?.textContent).toBe("A");
    expect(keys.querySelector(".lv-home-wheel-mode")?.textContent).toBe("マイナー");
    expect(keys.querySelector("[aria-label='メジャーに切り替える']")).not.toBeNull();
  });

  it("D3: denser for more; the chosen key is filled; Enter on a key chooses it; a key with none says so", async () => {
    const ideas = ideasOf(block("c1", ["C"], {}, 1), block("c2", ["C"], {}, 2), block("g1", ["G"], { detectedKey: "G major" }, 3));
    const container = await renderHome(ideas);
    const keys = await openKeys(container);
    const slot =(index: number) => keys.querySelector<SVGGElement>(`[data-key-slot='${index}']`)!;
    expect(slot(0).getAttribute("data-selected")).toBe("true");
    expect(slot(0).querySelector("path")?.getAttribute("style")).toBeNull();
    expect(fillColor(slot(1).querySelector("path")?.getAttribute("style"))).toEqual({ r: 66, g: 216, b: 198, alpha: 0.51 });
    expect(slot(2).querySelector("path")?.getAttribute("style")).toBeNull();
    await act(async () => slot(1).dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
    expect(slot(1).getAttribute("aria-pressed")).toBe("true");
    expect(fillColor(slot(0).querySelector("path")?.getAttribute("style"))).toEqual({ r: 66, g: 216, b: 198, alpha: 0.8 });
    expect(keys.querySelector("[data-testid='home-key-count']")?.textContent).toBe("G メジャーの進行 ・ 1 件");
    await act(async () => slot(2).dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(keys.querySelector("[data-testid='home-key-count']")?.textContent).toBe("D メジャー");
    expect(keys.textContent).toContain("このキーの進行はまだありません。");
  });

  it("D4: four or more in a key shows 3 rows and ほか n 件を Vault で見る, which opens the Vault; a row plays", async () => {
    const toggle = vi.spyOn(playbackController, "toggle").mockResolvedValue();
    const openVault = vi.fn();
    const container = await renderHome(eight(), { openVault });
    const keys = await openKeys(container);
    expect(keys.querySelector("[data-testid='home-key-count']")?.textContent).toBe("C メジャーの進行 ・ 8 件");
    expect(keys.querySelectorAll(".lv-home-key-row")).toHaveLength(3);
    await click(keys.querySelector(".lv-home-key-row")!);
    expect(toggle).toHaveBeenCalledWith(expect.objectContaining({ id: "key:idea-p8:p8" }), expect.objectContaining({ type: "timeline" }));
    await click(buttonNamed(keys, "ほか 5 件を Deck で見る")); // V432-2 U16: the screen word is Deck now (was Vault)
    expect(openVault).toHaveBeenCalledOnce();
  });

  it("the キーで聴く dialog comes in with the shared motion and goes on a backdrop click", async () => {
    const container = await renderHome(eight());
    const shelf = container.querySelector("[aria-label='レコード棚']")!;
    const transpose = buttonNamed(shelf, "移調");
    expect(buttonNamed(shelf, "キーで聴く").getAttribute("aria-haspopup")).toBe("dialog");
    await openKeys(container);
    const dialog = document.querySelector<HTMLElement>("[role='dialog'][aria-labelledby='home-key-dialog-title']")!;
    expect(dialog.querySelector("#home-key-dialog-title")?.textContent).toBe("キーで聴く");
    expect(transpose.getAttribute("aria-pressed")).toBe("false");
    await act(async () => { vi.advanceTimersByTime(50); });
    expect(dialog.getAttribute("data-presence")).toBe("shown");
    const backdrop = dialog.closest<HTMLElement>("[data-modal-backdrop]")!;
    await act(async () => backdrop.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })));
    expect(dialog.getAttribute("data-presence")).toBe("exit");
    expect(transpose.getAttribute("aria-pressed")).toBe("true");
    await act(async () => { vi.advanceTimersByTime(120 + 80); });
    expect(document.querySelector("[role='dialog']")).toBeNull();
  });
});

describe("P23-09 one progression (C3)", () => {
  // The recent row and the よく開く empty line are gone from the Home; the key wheel is reached through the dialog.
  it("C3: 今日のループ is that one, only its key is dense", async () => {
    const container = await renderHome(ideasOf(block("solo", ["Dm7", "G7"], { detectedKey: "D minor" })));
    expect(section(container, "今日のループ").getAttribute("data-progression-id")).toBe("idea-solo:solo");
    const keys = await openKeys(container);
    const dense = [...keys.querySelectorAll("[data-key-slot]")].filter((item) => item.getAttribute("data-count") !== "0");
    expect(dense.map((item) => item.querySelector("text")?.textContent)).toEqual(["D"]);
    expect(dense[0]!.getAttribute("data-selected")).toBe("true");
    expect(keys.querySelector("[data-testid='home-key-count']")?.textContent).toBe("D マイナーの進行 ・ 1 件");
  });
});

// §1-1 (3 or 4 最近入れた進行 rows by window height) went with the Home's 最近入れた進行 list.
describe("V411-01 S1: 再生／停止の見た目", () => {
  // The recent row's round play button went with the 最近入れた進行 list; the record, 続きから and key rows remain.
  it("R6: the record has no tooltip; buttons with words and the key rows have no native title", async () => {
    const container = await renderHome(eight());
    const loopPlay = section(container, "今日のループ").querySelector<HTMLElement>(".lv-home-loop-play")!;
    expect(loopPlay.hasAttribute("title")).toBe(false);
    expect(loopPlay.querySelector(".lv-tip")).toBeNull();
    expect(loopPlay.getAttribute("aria-label")).toBe("今日のループを再生");
    expect(loopPlay.parentElement!.querySelector(".lv-home-vinyl-face")?.getAttribute("aria-hidden")).toBe("true");
    expect(loopPlay.querySelector(".lv-home-key-play svg")?.getAttribute("fill")).toBe("currentColor");
    // Buttons with words drop the native title instead of gaining a chip.
    const continuePlay = section(container, "続きから").querySelector<HTMLElement>(".lv-button-neutral")!;
    expect(continuePlay.hasAttribute("title")).toBe(false);
    expect(continuePlay.querySelector(".lv-tip")).toBeNull();
    const keyRow = (await openKeys(container)).querySelector<HTMLElement>(".lv-home-key-row")!;
    expect(keyRow.hasAttribute("title")).toBe(false);
    expect(keyRow.querySelector("svg")?.getAttribute("fill")).toBe("currentColor");
  });

  it("§1-2: no equalizer while the loop is idle", async () => {
    const container = await renderHome(eight());
    expect(section(container, "今日のループ").querySelector("[data-testid='home-loop-eq']")).toBeNull();
  });
});
