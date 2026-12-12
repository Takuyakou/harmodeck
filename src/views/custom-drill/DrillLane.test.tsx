// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DrillChartChord, DrillPackV1 } from "../../domain/customDrill/types";
import type { DrillChordVoicing } from "../../domain/customDrill/voicing";
import { ChartCards, DrillMini, MINI_BARS } from "./DrillLane";

/**
 * V420-UI-1: a chart card plays the chord's own model voicing (`[bass, ...rh]`) — the tone the
 * lane judges — and a disabled card plays nothing.
 */

const { preview } = vi.hoisted(() => ({ preview: vi.fn(async () => undefined) }));
vi.mock("../../audio/chordPreview", () => ({ previewChord: preview }));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const pack = {
  schemaVersion: 1, kind: "comping", title: "テスト", goal: "", focus: "", key: "C", timeSignature: "4/4",
  bpm: 100, slotsPerBeat: 2, chart: "| Dm7 | G7 |", pattern: { rh: ["X.X.|X..X"], lh: ["B...|B..."] },
} as DrillPackV1;
const chords: readonly DrillChartChord[] = [
  { chord: { root: 2, quality: "min7", tensions: [], label: "Dm7" }, label: "Dm7", startSlot: 0, endSlot: 4 },
  { chord: { root: 7, quality: "dom7", tensions: [], label: "G7" }, label: "G7", startSlot: 4, endSlot: 8 },
];
const sets = { required: new Set<number>(), allowed: new Set<number>(), tones: new Set<number>(), tensions: new Set<number>() };
const voicings: readonly DrillChordVoicing[] = [
  { rh: [60, 65, 69], bass: 38, fifth: 45, split: 60, rhSets: sets },
  { rh: [59, 65, 67], bass: 43, fifth: 50, split: 59, rhSets: sets },
];
let host: HTMLDivElement;

afterEach(() => { host?.remove(); preview.mockClear(); });

interface RenderOverrides {
  readonly disabled?: boolean;
  readonly current?: number;
  readonly done?: number;
  readonly page?: number;
  readonly chords?: readonly DrillChartChord[];
  readonly voicings?: readonly DrillChordVoicing[];
}

function render(overrides: RenderOverrides = {}) {
  host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(
    <ChartCards pack={pack} chords={overrides.chords ?? chords} voicings={overrides.voicings ?? voicings}
      sound="electric-piano" disabled={overrides.disabled} current={overrides.current} done={overrides.done} page={overrides.page} />,
  ));
  return { root, cards: () => host.querySelectorAll<HTMLButtonElement>(".cd-chart .cd-chart-card") };
}

/** V433 U21: the list's small staff — four bars, the resting bed plus the brighter copy the hover's line clips. */
describe("DrillMini (V433 U21)", () => {
  const longComping = {
    ...pack, pattern: { rh: ["X.X.|X..X", "X.X.|X..X", "X.X.|X..X", "X.X.|X..X", "X.X.|X..X"], lh: ["B...|B..."] },
  } as DrillPackV1;

  function renderMini(value: DrillPackV1) {
    host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    act(() => root.render(<DrillMini pack={value} />));
    return root;
  }

  it("draws the first four bars once in the resting colours and once for the line", () => {
    renderMini(longComping);
    expect(MINI_BARS).toBe(4);
    const rows = [...host.querySelectorAll<HTMLElement>(".cd-mini-base .cd-mini-row")];
    // Eight 4/4 bars' worth of cells would be 5 bars here: the fifth bar is cut.
    expect(rows[0]!.querySelectorAll("i")).toHaveLength(4 * 8);
    expect(host.querySelectorAll(".cd-mini-lit .cd-mini-row")).toHaveLength(rows.length);
    expect(host.querySelector(".cd-mini-head")).not.toBeNull();
  });

  it("runs the four bars at the drill's BPM, within 1.6 to 4 seconds", () => {
    renderMini(longComping);
    expect(host.querySelector<HTMLElement>(".cd-mini-wrap")!.style.getPropertyValue("--cd-mini-dur")).toBe("4s");
    renderMini({ ...longComping, bpm: 300 } as DrillPackV1);
    expect(host.querySelector<HTMLElement>(".cd-mini-wrap")!.style.getPropertyValue("--cd-mini-dur")).toBe("3.2s");
    renderMini({ ...longComping, bpm: 30 } as DrillPackV1);
    expect(host.querySelector<HTMLElement>(".cd-mini-wrap")!.style.getPropertyValue("--cd-mini-dur")).toBe("4s");
  });
});

describe("ChartCards (V420-UI-1 item 15)", () => {
  it("plays the card's model voicing when it is pressed", () => {
    const { cards } = render();
    expect(cards()).toHaveLength(2);
    act(() => cards()[0]!.click());
    expect(preview).toHaveBeenCalledTimes(1);
    expect(preview.mock.calls[0]).toEqual([chords[0]!.chord, "electric-piano", {}, [38, 60, 65, 69]]);
    act(() => cards()[1]!.click());
    expect(preview.mock.calls[1]).toEqual([chords[1]!.chord, "electric-piano", {}, [43, 59, 65, 67]]);
  });

  it("plays nothing while the cards are disabled", () => {
    const { cards } = render({ disabled: true });
    act(() => cards()[0]!.click());
    expect(preview).not.toHaveBeenCalled();
  });
});

/** V430-FIX1b 2-2: a page of eight — the practice screen only draws the page that holds `current`. */
const LONG_CHORDS: readonly DrillChartChord[] = Array.from({ length: 10 }, (_, index) => ({
  chord: { root: (index + 2) % 12, quality: "min7", tensions: [], label: `C${index}m7` },
  label: `C${index}m7`, startSlot: index * 4, endSlot: index * 4 + 4,
}));
const LONG_VOICINGS: readonly DrillChordVoicing[] = LONG_CHORDS.map((_, index) => ({
  rh: [60 + index, 65, 69], bass: 38, fifth: 45, split: 60, rhSets: sets,
}));

describe("ChartCards page (V430-FIX1b 2-2)", () => {
  it("draws the eight cards of the first page, with current and done counted inside it", () => {
    const { cards } = render({ chords: LONG_CHORDS, voicings: LONG_VOICINGS, current: 4, done: 4, page: 8 });
    expect(cards()).toHaveLength(8);
    expect([...cards()].map((card) => card.getAttribute("data-state")))
      .toEqual(["done", "done", "done", "done", "current", "todo", "todo", "todo"]);
    expect([...cards()].map((card) => card.getAttribute("data-current"))).toEqual([null, null, null, null, "true", null, null, null]);
  });

  it("moves to the page that holds current and counts from its head", () => {
    const { cards } = render({ chords: LONG_CHORDS, voicings: LONG_VOICINGS, current: 9, done: 9, page: 8 });
    expect(cards()).toHaveLength(2);
    expect([...cards()].map((card) => card.getAttribute("data-state"))).toEqual(["done", "current"]);
    expect([...cards()].map((card) => card.getAttribute("data-current"))).toEqual([null, "true"]);
  });

  it("keeps every card when no page is given", () => {
    const { cards } = render({ chords: LONG_CHORDS, voicings: LONG_VOICINGS, current: 9 });
    expect(cards()).toHaveLength(10);
    expect(cards()[9]!.getAttribute("data-state")).toBe("current");
  });
});
