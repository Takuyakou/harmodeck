// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { STANDARD_BASS_TUNINGS } from "../domain/constants";
import { compareBassNotes } from "./analysis";
import { emptyMidiBassLibrary, midiBassSongSchema, midiBassWindow, type MidiBassSong } from "./model";
import { noteName } from "./noteName";
import { recommendFretPositions, StageFretboard } from "../stage/Stage";
import type { JudgedTake, JudgedTakeOptions } from "../stage/useJudgedTake";
import { MidiBassPractice, type MidiBassPracticeProps } from "./PracticeView";

const playback = vi.hoisted(() => ({ prepare: vi.fn(async () => true), start: vi.fn(), stop: vi.fn() }));
vi.mock("./playback", () => ({ MidiBassPlayback: vi.fn(function () { return playback; }) }));
const judgedOptions = vi.fn<(options: JudgedTakeOptions) => void>();
vi.mock("../stage/useJudgedTake", async (original) => ({
  ...await original<typeof import("../stage/useJudgedTake")>(),
  useJudgedTake: (options: JudgedTakeOptions) => { judgedOptions(options); return take; },
}));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const exactNotes = [38, 45, 50, 45, 31, 38, 43, 38];
const expectedTab = ["3弦 5", "2弦 7", "1弦 7", "2弦 7", "4弦 3", "3弦 5", "2弦 5", "3弦 5"];
const fretRange = { min: 0, max: 12 };
const fixture = (pitches: number[] = exactNotes) => midiBassSongSchema.parse({
  id: "d00d0000-00da-4000-9000-0000000000c1", title: "合成の2小節", favorite: false,
  createdAt: "2026-12-10T00:00:00.000Z", bpm: 120, meter: { numerator: 4, denominator: 4 },
  lengthBeats: pitches.length, transposeOctaves: 0,
  bass: pitches.map((pitch, startBeat) => ({ pitch, startBeat, durationBeats: 1, velocity: 0.5 })),
  accompaniment: [], importFacts: { trackCount: 1, mergedSimultaneousNotes: 0, tempoChanges: 0 }, attempts: [],
});
const initialTake = (): JudgedTake => ({
  phase: "idle", count: 1, inputLevel: 0, recorderStatus: "idle", playing: undefined, unavailable: false,
  start: vi.fn(), stop: vi.fn(), reset: vi.fn(), playTarget: vi.fn(), playTake: vi.fn(),
  playOverlay: vi.fn(), stopPlayback: vi.fn(), keep: vi.fn(), recorder: null,
});
let take: JudgedTake;
let root: Root;
let host: HTMLDivElement;
const settings = emptyMidiBassLibrary().settings;
const props = (stringCount: 4 | 5, handedness: "left" | "right" = "right", song: MidiBassSong = fixture()): MidiBassPracticeProps => ({
  instrument: { stringCount, handedness, fretRange, singEnabled: false, singingReferenceMode: "auto" },
  song, settings, onBack: vi.fn(), onSongChange: vi.fn(async () => {}), onSettingsChange: vi.fn(async () => {}),
});
const render = (options: MidiBassPracticeProps) => act(async () => root.render(<MidiBassPractice {...options} />));
const board = () => host.querySelector<HTMLElement>('[data-testid="bp-fretboard"]');
const guideButton = () => host.querySelector<HTMLButtonElement>('[aria-label="弦とフレットを出す"]')!;
const refNotes = () => [...host.querySelectorAll<HTMLElement>('[aria-label="お手本の段"] .bs-note')];
const boardLabel = (index: number) => `${noteName(exactNotes[index])} ${expectedTab[index]}フレット`;
function visibleDots(instrument: MidiBassPracticeProps["instrument"]) {
  return [...board()!.querySelectorAll<HTMLElement>(".bp-fret-string")].flatMap((row, rowIndex) =>
    [...row.querySelectorAll<HTMLElement>(".bp-fret-dot")].map((dot) => {
      const { min, max } = instrument.fretRange;
      const at = Number.parseFloat(dot.style.left);
      const semi = instrument.handedness === "left" ? 100 - at : at;
      const fret = min + Math.floor(semi / 100 * (max - min + 1));
      return { display: `${dot.textContent} ${rowIndex + 1}弦 ${fret}フレット`, at, tone: dot.dataset.tone };
    }));
}

beforeEach(() => {
  vi.clearAllMocks();
  take = initialTake();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

describe("a single target guide per section", () => {
  test.each([{ stringCount: 4, handedness: "right" }, { stringCount: 5, handedness: "left" }] as const)(
    "$stringCount strings, $handedness hand: both rows of the guide agree for all eight real note events, also as each one plays",
    async ({ stringCount, handedness }) => {
      const options = props(stringCount, handedness);
      await render(options);
      const laneBefore = refNotes().map((note) => note.style.left);
      expect(board()).not.toBeNull();
      await act(async () => guideButton().click());
      expect(board()).toBeNull();
      await act(async () => guideButton().click());
      expect(refNotes().map(note=>note.textContent)).toEqual(expectedTab.map(t=>t.split(" ")[1]));
      expect(refNotes().map((note) => note.getAttribute("aria-label")))
        .toEqual(exactNotes.map((pitch, index) => `${noteName(pitch)} ${expectedTab[index]}`));
      expect(board()?.getAttribute("aria-label")).toBe("指板: " + [0,1].map(boardLabel).join("、"));

      const fullBoard = visibleDots(options.instrument);
      expect(fullBoard.map((dot) => dot.display).sort()).toEqual([0,1].map(boardLabel).sort());
      expect(board()?.querySelectorAll(".bp-fret-string")).toHaveLength(stringCount);
      await act(async () => host.querySelector<HTMLButtonElement>('[data-testid="midi-listen"]')!.click());
      const call = playback.start.mock.calls[0];
      expect(call[0]).toEqual(midiBassWindow(options.song, 1, 2, 100).bass);
      const onBeat = call[5] as (beat: number) => void;
      for (const [index] of exactNotes.entries()) {
        await act(async () => onBeat(index + 0.25));
        const pair = exactNotes.slice(index,index+2).map((_,j)=>boardLabel(index+j));
        expect(board()?.getAttribute("aria-label")).toBe("指板: " + pair.join("、"));
        expect(visibleDots(options.instrument).find(dot=>!dot.tone)?.display).toBe(boardLabel(index));
        expect(visibleDots(options.instrument).find(dot=>dot.tone==="next")?.display).toBe(pair[1]);
        expect(refNotes().map((note) => note.style.left)).toEqual(laneBefore);
      }
      await act(async () => (call[6] as () => void)());
      expect(visibleDots(options.instrument)).toEqual(fullBoard);
      expect(judgedOptions).toHaveBeenLastCalledWith(expect.objectContaining({
        mode: "midi-bassline", target: call[0], pitchRule: "octave", bpm: 120, lengthBeats: 8,
      }));
      expect(take.start).not.toHaveBeenCalled();
      expect(options.onSettingsChange).not.toHaveBeenCalled();
      expect(options.onSongChange).not.toHaveBeenCalled();
    },
  );

  test("an actual necessary shift, inclusive fret bounds, lowest B and no fake four-string B", () => {
    const notes = [23, 28, 55, 23];
    const t5 = STANDARD_BASS_TUNINGS[5];
    const shifted = recommendFretPositions(notes, t5, fretRange);
    expect(shifted.map((p) => [p?.stringIndex, p?.fret])).toEqual([[0, 0], [1, 0], [4, 12], [0, 0]]);
    expect(shifted.every((p, i) => p && t5[p.stringIndex] + p.fret === notes[i])).toBe(true);
    expect(recommendFretPositions(notes, STANDARD_BASS_TUNINGS[4], fretRange).map((p) => p?.fret))
      .toEqual([undefined, 0, 12, undefined]);
    expect(recommendFretPositions([38, 55], t5, { min: 5, max: 17 }).map((p) => p?.fret)).toEqual([10, 12]);
  });

  test("an unplayable event has no fabricated tab/place, and selecting another bar computes a new section", async () => {
    const options = props(4, "right", fixture([23, 28, 55, 23, 38, 45, 50, 45]));
    await render(options);
    expect(refNotes().map(n=>n.getAttribute("aria-label")?.match(/\d弦 \d+/)?.[0]).slice(0, 4))
      .toEqual([undefined, "4弦 0", "1弦 12", undefined]);
    expect(refNotes()[0].getAttribute("aria-label")).toBe("B0");
    expect(board()?.getAttribute("aria-label")).not.toContain("B0");
    await act(async () => host.querySelector<HTMLButtonElement>('[data-testid="midi-bass-window-summary"]')!.click());
    await act(async () => {
      const select = document.querySelector<HTMLSelectElement>('select[aria-label="開始小節"]')!;
      select.value="2";
      select.dispatchEvent(new Event("change",{bubbles:true}));
    });
    expect(refNotes().map(n=>n.getAttribute("aria-label")?.match(/\d弦 \d+/)?.[0])).toEqual(["3弦 5", "2弦 7", "1弦 7", "2弦 7"]);
    // The first four pitches no longer drive the recommendations; storage and pitch input remain separate.
    expect(judgedOptions.mock.lastCall?.[0].target.map((note) => note.pitch)).toEqual([38, 45, 50, 45]);
    expect(options.onSongChange).not.toHaveBeenCalled();
  });

  test("the real comparison keeps pitch/timing and changes warning by note event, not repeated pitch", async () => {
    const options = props(4);
    await render(options);
    const target = midiBassWindow(options.song, 1, 2, 100).bass;
    const result = compareBassNotes(target, 120, target.map((n, i) => ({
      pitch: i === 5 ? n.pitch + 1 : n.pitch,
      onsetMs: i * 500 + (i === 1 ? 100 : 0),
      offsetMs: i * 500 + 430 + (i === 1 ? 100 : 0),
    })), { ...settings, timingToleranceMs:70, autoLatencyCorrection: false });
    expect(result.marks.map((mark) => mark.kind)).toEqual(["ok", "late", "ok", "ok", "ok", "pitch", "ok", "ok"]);
    take = { ...take, phase: "done", result, playing: "target", beat: 0.25 };
    await render(options);
    expect(visibleDots(options.instrument)).toEqual([expect.objectContaining({ display: "D2 3弦 5フレット", tone: undefined })]);
    take = { ...take, beat: 5.25 };
    await render(options);
    expect(visibleDots(options.instrument)).toEqual([expect.objectContaining({ display: "D2 3弦 5フレット", tone: "warn" })]);
    const playing = host.querySelector('[aria-label="自分の段"]');
    expect(playing?.querySelector(".bp-note[data-kind='late'] small")?.textContent).toBe("100ms");
    expect(playing?.querySelector(".bp-note[data-kind='pitch']")?.getAttribute("aria-label")).toMatch(/音が違う E♭2$/);
    expect(options.onSongChange).toHaveBeenCalledTimes(1);
    expect(take.keep).not.toHaveBeenCalled();
  });

  test("other StageFretboard consumers still receive their default common-hand positions", async () => {
    await act(async () => root.render(<StageFretboard dots={exactNotes.map((midiNote) => ({ midiNote, label: noteName(midiNote) }))}
      stringCount={4} fretRange={fretRange} handedness="right" />));
    expect(board()?.getAttribute("aria-label")).toBe("指板: " + exactNotes.map((_, i) => boardLabel(i)).join("、"));
  });
});
