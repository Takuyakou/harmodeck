// @vitest-environment jsdom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeChordSymbol } from "../domain/chords";
import { createLiveChordStabilizerState, createLiveNoteState, emptyLiveChordDetection, type LiveChordDetection, type LiveChordHistoryEntry } from "../domain/liveMidi";
import { appCopy } from "../i18n";
import { defaultLiveMidiStore } from "../liveMidi/defaultLiveMidiStore";
import type { LiveMidiWindowSnapshot } from "../liveMidi/windowProtocol";
import { LiveMidiMiniMode } from "./LiveMidiMiniMode";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean })
  .IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
let host: HTMLDivElement | undefined;

afterEach(async () => {
  if (root) await act(async () => root?.unmount());
  root = undefined;
  host?.remove();
  host = undefined;
  defaultLiveMidiStore.setState({
    devices: [],
    selected: undefined,
    status: "idle",
    error: undefined,
    notes: createLiveNoteState(),
    stabilizer: createLiveChordStabilizerState(),
    instant: emptyLiveChordDetection(),
    provisionalChord: undefined,
    confirmedChord: emptyLiveChordDetection(),
    history: [],
  });
  document.body.replaceChildren();
});

const device = { backendId: "a", name: "Test Piano", index: 0 };
const dm7: LiveChordDetection = {
  kind: "chord",
  chord: makeChordSymbol(2, "min7"),
  alternatives: [],
  label: "Dm7",
  notes: [50, 57, 60, 65],
  noteNames: ["D", "A", "C", "F"],
  bass: 2,
};
const historyEntry = (index: number): LiveChordHistoryEntry => ({
  id: `entry-${index}`,
  chord: makeChordSymbol(0, "maj"),
  label: `C${index}`,
  notes: [60, 64, 67],
  startedAtMs: index,
  committedAtMs: index,
});

function snapshotOf(overrides: Partial<LiveMidiWindowSnapshot> = {}): LiveMidiWindowSnapshot {
  return {
    devices: [device],
    selected: device,
    status: "connected",
    kind: "connected",
    label: "Test Piano に接続しました",
    instant: emptyLiveChordDetection(),
    confirmedChord: emptyLiveChordDetection(),
    history: [],
    showHistory: true,
    ...overrides,
  };
}

async function mount(props: Parameters<typeof LiveMidiMiniMode>[0]) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root?.render(<LiveMidiMiniMode {...props} />));
  return host;
}

const label = (container: HTMLElement) => container.querySelector<HTMLElement>(".lv-live-mini-label");
const badge = (container: HTMLElement) => container.querySelector<HTMLElement>("[data-detection-state]");
const keys = (container: HTMLElement) => [...container.querySelectorAll<HTMLElement>("[data-testid='live-midi-mini-keys'] [data-midi]")];

describe("the small Live MIDI window (P23-18)", () => {
  it("N1 shows the chord, its state and the keyboard picture", async () => {
    const container = await mount({
      copy: appCopy.ja.liveMidi,
      snapshot: snapshotOf({ instant: dm7, confirmedChord: dm7 }),
    });
    expect(label(container)?.textContent).toBe("Dm7");
    expect(badge(container)?.textContent).toBe(appCopy.ja.liveMidi.confirmed);
    expect(container.querySelector(".lv-live-mini-piano")).not.toBeNull();
    expect(container.querySelector("[role='alert']")).toBeNull();
    expect(container.querySelector("[data-testid='live-midi-mini-no-device']")).toBeNull();
  });

  it("N2 lights the sounding keys and keeps the lowest one white", async () => {
    const container = await mount({
      copy: appCopy.ja.liveMidi,
      snapshot: snapshotOf({ instant: dm7, confirmedChord: dm7 }),
    });
    const all = keys(container);
    expect(all).toHaveLength(88);
    expect(all.filter((key) => key.hasAttribute("data-black"))).toHaveLength(36);
    expect(all.filter((key) => !key.hasAttribute("data-black"))).toHaveLength(52);
    const state = (midi: number) => container.querySelector<HTMLElement>(`[data-midi='${midi}']`)?.getAttribute("data-key-state");
    expect(state(50)).toBe("bass");
    expect([57, 60, 65].map(state)).toEqual(["on", "on", "on"]);
    expect(all.filter((key) => key.hasAttribute("data-key-state"))).toHaveLength(4);
  });

  it("N3 names a provisional chord as such", async () => {
    const container = await mount({
      copy: appCopy.ja.liveMidi,
      snapshot: snapshotOf({ instant: dm7, provisionalChord: dm7, confirmedChord: dm7 }),
    });
    expect(badge(container)?.textContent).toBe(appCopy.ja.liveMidi.provisional);
  });

  it("N4 waits for a chord without losing the keyboard picture", async () => {
    const container = await mount({ copy: appCopy.ja.liveMidi, snapshot: snapshotOf() });
    expect(label(container)?.hasAttribute("data-waiting")).toBe(true);
    expect(label(container)?.textContent).toBe("—");
    expect(container.querySelector(".lv-live-mini-piano")).not.toBeNull();
    expect(container.querySelector("[data-testid='live-midi-mini-hint']")?.textContent).toBe("鍵盤を弾くと、コード名が出ます。");
    expect(badge(container)?.textContent).toBe(appCopy.ja.liveMidi.waitingForChord);
  });

  it("N5 says the hand is off the keyboard once the chord is confirmed", async () => {
    const container = await mount({
      copy: appCopy.ja.liveMidi,
      snapshot: snapshotOf({ confirmedChord: dm7 }),
    });
    expect(container.querySelector("[data-testid='live-midi-mini-hint']")?.textContent).toBe("鍵盤から手を離しています。");
  });

  it("N6 asks to connect a keyboard when there is none", async () => {
    const onRefreshDevices = vi.fn();
    const container = await mount({
      copy: appCopy.ja.liveMidi,
      snapshot: snapshotOf({ devices: [], selected: undefined }),
      onRefreshDevices,
    });
    expect(container.querySelector("[data-testid='live-midi-mini-no-device']")?.textContent)
      .toContain("MIDI 機器がつながっていません");
    expect(container.querySelector(".lv-live-mini-piano")).toBeNull();
    expect(label(container)).toBeNull();
    const retry = [...container.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent === "再検出");
    await act(async () => retry?.click());
    expect(onRefreshDevices).toHaveBeenCalledTimes(1);
  });

  it("N7 keeps the failure message and hides the chord", async () => {
    const container = await mount({
      copy: appCopy.ja.liveMidi,
      snapshot: snapshotOf({ error: "Device is busy." }),
    });
    expect(container.querySelector("[role='alert']")).not.toBeNull();
    expect(container.querySelector(".lv-live-mini-piano")).toBeNull();
    expect(container.querySelector("[data-testid='live-midi-mini-no-device']")).toBeNull();
  });

  it("N8 shows every chord in the card column, their count, the clear button and save", async () => {
    const onClearHistory = vi.fn();
    const onSave = vi.fn();
    const container = await mount({
      copy: appCopy.ja.liveMidi,
      snapshot: snapshotOf({ history: Array.from({ length: 11 }, (_, index) => historyEntry(index + 1)) }),
      onClearHistory,
      onSave,
    });
    const cards = [...container.querySelectorAll<HTMLElement>("[data-testid='live-midi-mini-trail'] .lv-live-mini-card")];
    expect(cards.map((card) => card.querySelector(".lv-live-mini-card-face b")?.textContent)).toEqual(["C1", "C2", "C3", "C4", "C5", "C6", "C7", "C8", "C9", "C10", "C11"]);
    const newest = cards[cards.length - 1]!.querySelector<HTMLElement>(".lv-live-mini-card-face")!;
    expect(newest.hasAttribute("data-last")).toBe(true);
    expect(newest.hasAttribute("data-current")).toBe(true);
    expect(cards.filter((card) => card.querySelector("[data-current]"))).toHaveLength(1);
    expect(container.querySelector(".lv-live-mini-count-long")?.textContent).toBe("11 個");
    const trash = container.querySelector<HTMLButtonElement>("[data-testid='live-midi-mini-delete-last']")!;
    expect(trash.getAttribute("aria-label")).toBe("直近の1個を消す");
    const clear = container.querySelector<HTMLButtonElement>("[data-testid='live-midi-mini-reset']")!;
    expect(clear.getAttribute("aria-label")).toBe("弾いた並びをリセット");
    await act(async () => clear.click());
    expect(onClearHistory).toHaveBeenCalledTimes(1);
    const save = container.querySelector<HTMLButtonElement>("[data-testid='live-midi-mini-save']")!;
    // V410-01: 「保存…」 is 「保存」 now, and its explanation is the shared chip.
    expect(save.textContent?.startsWith("保存")).toBe(true);
    expect(save.getAttribute("title")).toBeNull();
    expect(save.querySelector(".lv-tip")?.getAttribute("data-tip")).toBe("窓を閉じて、保存の窓を開きます");
    expect(save.disabled).toBe(false);
    await act(async () => save.click());
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it("N9 starts with an empty trail and a disabled save", async () => {
    const container = await mount({ copy: appCopy.ja.liveMidi, snapshot: snapshotOf() });
    expect(container.querySelector("[data-testid='live-midi-mini-trail']")?.textContent).toBe("弾いたコードが、ここに並びます。");
    expect(container.querySelector("[data-testid='live-midi-mini-count']")).toBeNull();
    expect(container.querySelector("[data-testid='live-midi-mini-reset']")).toBeNull();
    expect(container.querySelector("[data-testid='live-midi-mini-delete-last']")).toBeNull();
    expect(container.querySelector(".lv-live-mini-card-remove")).toBeNull();
    expect(container.querySelector<HTMLButtonElement>("[data-testid='live-midi-mini-save']")?.disabled).toBe(true);
    // V434-RUN E: no played chord keeps the old 32px row.
    expect(container.querySelector(".lv-live-mini-foot")?.hasAttribute("data-empty")).toBe(true);
  });

  it("N10 has no history toggle and one status line", async () => {
    const container = await mount({ copy: appCopy.ja.liveMidi, snapshot: snapshotOf({ history: [historyEntry(1)] }) });
    // V432-1 U9 (author's decision): the one pressed-state button is the play toggle beside 保存, not a history toggle.
    const pressable = [...container.querySelectorAll("[aria-pressed]")];
    expect(pressable.map((node) => node.getAttribute("aria-label"))).toEqual(["弾いたコードを聴く"]);
    const statuses = container.querySelectorAll("[role='status']");
    expect(statuses).toHaveLength(1);
    expect(statuses[0]?.textContent).toBe("Test Piano に接続しました");
  });

  it("N11 goes back to the main screen", async () => {
    const onShowMain = vi.fn();
    const container = await mount({ copy: appCopy.ja.liveMidi, snapshot: snapshotOf(), onShowMain });
    const back = [...container.querySelectorAll<HTMLButtonElement>("button")]
      .find((button) => button.getAttribute("aria-label") === appCopy.ja.liveMidi.showMain);
    await act(async () => back?.click());
    expect(onShowMain).toHaveBeenCalledTimes(1);
  });

  it("N12 shows the connection state and the devices", async () => {
    const container = await mount({ copy: appCopy.ja.liveMidi, snapshot: snapshotOf() });
    expect(container.querySelector(".lv-live-mini-device")?.getAttribute("data-status")).toBe("connected");
    const options = [...container.querySelectorAll<HTMLOptionElement>(".lv-live-mini-device select option")];
    expect(options).toHaveLength(2);
    expect(options.map((option) => option.textContent)).toEqual([appCopy.ja.liveMidi.chooseDevice, "Test Piano"]);
  });

  it("N13 empties this window's own store when no clear handler is given", async () => {
    defaultLiveMidiStore.setState({ history: [historyEntry(1), historyEntry(2)] });
    const container = await mount({ copy: appCopy.ja.liveMidi });
    const clear = container.querySelector<HTMLButtonElement>("[data-testid='live-midi-mini-reset']");
    expect(clear).not.toBeNull();
    await act(async () => clear?.click());
    expect(defaultLiveMidiStore.getState().history).toHaveLength(0);
  });

  it("N14 drops one chord with the × of its card and keeps the rest", async () => {
    const onRemoveHistoryEntry = vi.fn();
    const container = await mount({
      copy: appCopy.ja.liveMidi,
      snapshot: snapshotOf({ history: [historyEntry(1), historyEntry(2), historyEntry(3)] }),
      onRemoveHistoryEntry,
    });
    const cards = [...container.querySelectorAll<HTMLElement>(".lv-live-mini-card")];
    const remove = cards[1]!.querySelector<HTMLButtonElement>(".lv-live-mini-card-remove")!;
    expect(remove.getAttribute("aria-label")).toBe("C2 を消す");
    expect(remove.querySelector(".lv-tip")?.getAttribute("data-tip")).toBe("C2 を消す");
    // The card keeps its name beside the ×, so the column is still readable while the pointer is on it.
    expect(cards[1]!.querySelector(".lv-live-mini-card-face b")?.textContent).toBe("C2");
    await act(async () => remove.click());
    expect(onRemoveHistoryEntry).toHaveBeenCalledWith("entry-2");
    expect(onRemoveHistoryEntry).toHaveBeenCalledTimes(1);
  });

  it("N15 drops one chord from this window's own store when no handler is given", async () => {
    const history = [historyEntry(1), historyEntry(2)];
    defaultLiveMidiStore.setState({ history, historyState: { entries: history } });
    const container = await mount({ copy: appCopy.ja.liveMidi });
    const cards = [...container.querySelectorAll<HTMLElement>(".lv-live-mini-card")];
    await act(async () => cards[0]!.querySelector<HTMLButtonElement>(".lv-live-mini-card-remove")?.click());
    expect(defaultLiveMidiStore.getState().history.map((entry) => entry.label)).toEqual(["C2"]);
  });

  it("N16 drops only the newest chord from the trash button", async () => {
    const onRemoveHistoryEntry = vi.fn();
    const container = await mount({
      copy: appCopy.ja.liveMidi,
      snapshot: snapshotOf({ history: [historyEntry(1), historyEntry(2), historyEntry(3)] }),
      onRemoveHistoryEntry,
    });
    const trash = container.querySelector<HTMLButtonElement>("[data-testid='live-midi-mini-delete-last']")!;
    await act(async () => trash.click());
    expect(onRemoveHistoryEntry).toHaveBeenCalledTimes(1);
    expect(onRemoveHistoryEntry).toHaveBeenLastCalledWith("entry-3");
  });

  it("N17 takes the newest chord off the store one at a time when no handler is given", async () => {
    const history = [historyEntry(1), historyEntry(2), historyEntry(3)];
    defaultLiveMidiStore.setState({ history, historyState: { entries: history } });
    const container = await mount({ copy: appCopy.ja.liveMidi });
    const trash = container.querySelector<HTMLButtonElement>("[data-testid='live-midi-mini-delete-last']")!;
    await act(async () => trash.click());
    expect(defaultLiveMidiStore.getState().history.map((entry) => entry.label)).toEqual(["C1", "C2"]);
    await act(async () => trash.click());
    expect(defaultLiveMidiStore.getState().history.map((entry) => entry.label)).toEqual(["C1"]);
  });

  it("N18 resolves the key from the played order and shows each card's degree and function", async () => {
    const turn = [
      [2, "min7", "Dm7"], [7, "dom7", "G7"], [0, "maj7", "Cmaj7"], [9, "min7", "Am7"],
      [2, "min7", "Dm7"], [7, "dom7", "G7"], [0, "maj7", "Cmaj7"], [9, "min7", "Am7"],
    ] as const;
    const history: LiveChordHistoryEntry[] = turn.map(([root, quality, label], index) => ({
      id: `turn-${index}`, chord: makeChordSymbol(root, quality), label, notes: [], startedAtMs: index, committedAtMs: index,
    }));
    const container = await mount({ copy: appCopy.ja.liveMidi, showDegrees: true, snapshot: snapshotOf({ history }) });
    // 3+ chords, 3+ kinds and the automatic fit: the 2-5-1-6 played twice settles C major.
    expect(container.querySelector(".lv-live-mini-count-long")?.textContent).toBe("8 個 · キー C");
    const cards = [...container.querySelectorAll<HTMLElement>(".lv-live-mini-card-face")];
    expect(cards).toHaveLength(8);
    expect(cards[0]!.querySelector("small")?.textContent).toBe("Ⅱm7");
    expect(cards[1]!.querySelector("small")?.textContent).toBe("Ⅴ7");
    expect(cards[2]!.querySelector("small")?.textContent).toBe("Ⅰmaj7");
    expect(cards[3]!.querySelector("small")?.textContent).toBe("Ⅵm7");
    expect(cards.map((card) => card.getAttribute("data-fn"))).toEqual(["SD", "D", "T", "T", "SD", "D", "T", "T"]);
    expect(cards[7]!.hasAttribute("data-current")).toBe(true);
  });

  it("N19 leaves the degree row empty until the key settles, and follows the degree setting", async () => {
    const container = await mount({
      copy: appCopy.ja.liveMidi,
      showDegrees: true,
      snapshot: snapshotOf({ history: [historyEntry(1), historyEntry(2)] }),
    });
    // Two chords are too few for the automatic key: no key word, no function colour, no degree.
    expect(container.querySelector(".lv-live-mini-count-long")?.textContent).toBe("2 個");
    const cards = [...container.querySelectorAll<HTMLElement>(".lv-live-mini-card-face")];
    expect(cards.every((card) => card.getAttribute("data-fn") === null)).toBe(true);
    expect(cards[0]!.querySelector("small")?.textContent).toBe("\u00a0");
    await act(async () => root?.unmount());
    root = undefined;
    host?.remove();
    host = undefined;

    const turn = [
      [2, "min7", "Dm7"], [7, "dom7", "G7"], [0, "maj7", "Cmaj7"], [9, "min7", "Am7"],
    ] as const;
    const history: LiveChordHistoryEntry[] = turn.map(([rootPc, quality, label], index) => ({
      id: `off-${index}`, chord: makeChordSymbol(rootPc, quality), label, notes: [], startedAtMs: index, committedAtMs: index,
    }));
    const off = await mount({ copy: appCopy.ja.liveMidi, showDegrees: false, snapshot: snapshotOf({ history }) });
    const offCards = [...off.querySelectorAll<HTMLElement>(".lv-live-mini-card-face")];
    // The key still colours the card's line; the setting only hides the degree text.
    expect(offCards[0]!.getAttribute("data-fn")).toBe("SD");
    expect(offCards[0]!.querySelector("small")?.textContent).toBe("\u00a0");
  });
});
