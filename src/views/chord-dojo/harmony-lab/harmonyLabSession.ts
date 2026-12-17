import type { HarmonyQueue } from "../../../domain/harmonyLab/progress";
/**
 * P27-01/P27-02/P27-03: the Harmony Lab's shared entry vocabulary. `enterUnitFresh` is the one way a drill is opened
 * (from the home card, from the map or from the remembered practice): always the head card and always a self attempt.
 * P27-03 reads the words from `curriculum/allUnits.ts`, so all four tracks (17 units / 56 drills) behave the same.
 */
import { useEffect, useState } from "react";
import { symbol } from "../../../domain/chordDojo/recipes";
import { getDrillMeta, nextHarmonyStep } from "../../../domain/harmonyLab/curriculum/allUnits";
import { HARMONY_LAB_UNIT_CATALOG, unitNumber } from "../../../domain/harmonyLab/curriculum/catalog";
import { harmonyKeyName } from "../../../domain/harmonyLab/spelling";
import type { ChordQuality, ChordSymbol, Tension } from "../../../domain/types";
import { progressionFunctions, type FunctionResult } from "../../../domain/harmony/chordFunction";
import type { HarmonyDrillState } from "../../../domain/harmonyLab/progress";
import type {
  HarmonyDrillMeta, HarmonyKey, HarmonyLabFile, HarmonyLabResumeTarget, HarmonyMode, HarmonyPhase, HarmonyStepSpec,
} from "../../../domain/harmonyLab/types";

/** One fresh attempt of one drill: the unit/drill/key/mode the screen was opened with, and a new attempt id. */
export interface HarmonyLabEntry {
  readonly unitId: string;
  readonly drillId: string;
  readonly key: HarmonyKey;
  readonly mode: HarmonyMode;
  readonly attemptId: string;
  readonly phase?: HarmonyPhase;
  readonly queue?: HarmonyQueue;
  /** Always true for an entry: `enterUnitFresh` starts at the head card with the answer hidden. */
  readonly stepIndex: number;
  readonly assisted: boolean;
  readonly revealed: boolean;
}

export function newHarmonyAttemptId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `harmony-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** The head card, a new attempt id, `assisted = false`, `revealed = false`. The map and the home both come through here. */
export function enterUnitFresh(input: {
  readonly unitId: string;
  readonly drillId: string;
  readonly key: HarmonyKey;
  readonly mode: HarmonyMode;
  readonly phase?: HarmonyPhase;
  readonly queue?: HarmonyQueue;
}): HarmonyLabEntry {
  return { ...input, attemptId: newHarmonyAttemptId(), stepIndex: 0, assisted: false, revealed: false };
}

/** The remembered practice of the file, opened as a fresh attempt (the end position of a Recall is never carried). */
export function harmonyResumeEntry(file: HarmonyLabFile | undefined): HarmonyLabEntry | undefined {
  const target = file?.lastResume;
  if (!target) return undefined;
  // A remembered unit/drill that this version does not have is not a place the screen can open.
  if (!getDrillMeta(target.unitId, target.drillId)) return undefined;
  return enterUnitFresh({ unitId: target.unitId, drillId: target.drillId, key: target.key, mode: target.mode });
}

/** All 17 units' public titles (every track is open now). */
export const HARMONY_UNIT_TITLES: Readonly<Record<string, string>> = Object.fromEntries(
  HARMONY_LAB_UNIT_CATALOG.map((unit) => [unit.unitId, unit.title]),
);

export function harmonyUnitLabel(unitId: string): string {
  const number = unitNumber(unitId);
  return number > 0 ? `Unit ${number}` : "ユニット";
}

export function harmonyUnitTitle(unitId: string): string {
  return HARMONY_UNIT_TITLES[unitId] ?? unitId;
}

export function harmonyModeLabel(mode: HarmonyMode): string {
  return mode === "recall" ? "記憶で弾く" : "ガイド";
}

export function harmonyTrackLabel(trackId: string): string {
  const number = trackId.replace(/^T/, "");
  return `Track ${number}`;
}

/** `Unit 2 ドミナントセブンスの解決・キー G・記憶で弾く` — the one text the home and the stage both read. */
export function harmonyPracticeLabel(target: Pick<HarmonyLabResumeTarget, "unitId" | "key" | "mode">): string {
  return `${harmonyUnitLabel(target.unitId)} ${harmonyUnitTitle(target.unitId)}・キー ${harmonyKeyName(target.key)}・${harmonyModeLabel(target.mode)}`;
}

/** The stage's H1: Unit 2's six forms read as 「…（メジャー 形 1）」, the other units by their own drill title. */
export function harmonyDrillTitle(unitId: string, drillId: string): string {
  const meta = getDrillMeta(unitId, drillId);
  if (!meta) return harmonyUnitTitle(unitId);
  const form = /^(major|minor)-form([1-3])$/.exec(drillId);
  if (form) return `${harmonyUnitTitle(unitId)}（${form[1] === "major" ? "メジャー" : "マイナー"} 形 ${form[2]}）`;
  return meta.title;
}

/** The drill tab's short words: the title without its parenthetical (「1. I – IV – I の連結」). */
export function harmonyDrillTabLabel(meta: HarmonyDrillMeta): string {
  return meta.title.replace(/（.*$/, "").trim();
}

/** Kept for the stage that grew up on Track 1: the next small task now crosses all 17 units. */
export { nextHarmonyStep };
/** @deprecated P27-03 name — use `nextHarmonyStep`. */
export const nextTrack1Step = nextHarmonyStep;

const LETTER_PCS: Readonly<Record<string, number>> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** The pitch class a written note name carries (`A♭` 8, `F♯` 6, `E♯` 5). */
function pitchClassOfNote(text: string): number | undefined {
  const match = /^([A-G])([♯♭#b]{0,2})/.exec(text);
  if (!match) return undefined;
  const letter = LETTER_PCS[match[1]!];
  if (letter === undefined) return undefined;
  const alter = [...(match[2] ?? "")].reduce((sum, mark) => sum + (mark === "♯" || mark === "#" ? 1 : mark === "𝄪" ? 2 : mark === "𝄫" ? -2 : -1), 0);
  return ((letter + alter) % 12 + 12) % 12;
}

/** One suffix's reading: a real `ChordQuality` plus the written colour tones (design §4-2). */
interface SuffixReading {
  readonly quality: ChordQuality;
  readonly tensions?: readonly Tension[];
  readonly altered?: true;
}

/**
 * Every suffix the curriculum writes (Tracks 1–4). `6/9` and `m6/9` are whole suffixes here — the chord symbol is
 * only split at a slash when a note letter follows it (`C/E`), never at the 9 of `C6/9`.
 */
const SUFFIX_READINGS: Readonly<Record<string, SuffixReading>> = {
  "": { quality: "maj" },
  maj: { quality: "maj" },
  m: { quality: "min" },
  "7": { quality: "dom7" },
  m7: { quality: "min7" },
  maj7: { quality: "maj7" },
  "6": { quality: "six" },
  m6: { quality: "min6" },
  "6/9": { quality: "sixNine" },
  "m6/9": { quality: "min6", tensions: ["9"] },
  sus2: { quality: "sus2" },
  sus4: { quality: "sus4" },
  "9sus4": { quality: "dom7sus4", tensions: ["9"] },
  "7sus4": { quality: "dom7sus4" },
  "9": { quality: "dom9" },
  m9: { quality: "min9" },
  maj9: { quality: "maj9" },
  "13": { quality: "dom13" },
  "13♭9": { quality: "dom13", tensions: ["b9"] },
  "7♭9": { quality: "dom7", tensions: ["b9"] },
  "7♯9": { quality: "dom7", tensions: ["#9"] },
  "7♭13": { quality: "dom7", tensions: ["b13"] },
  "7♯9♭13": { quality: "dom7", tensions: ["#9", "b13"] },
  "7alt": { quality: "dom7", tensions: ["b9", "#9", "b13"], altered: true },
  "7♯5": { quality: "dom7", tensions: ["#5"] },
  "9♯5": { quality: "dom9", tensions: ["#5"] },
  "maj7♯5": { quality: "maj7", tensions: ["#5"] },
  "maj7♯11": { quality: "maj7", tensions: ["#11"] },
  dim: { quality: "dim" },
  dim7: { quality: "dim7" },
  "m7♭5": { quality: "min7b5" },
  "ø7": { quality: "min7b5" },
  "m(maj7)": { quality: "minMaj7" },
};

/** `C/E` → `{ head: "C", bassText: "E" }`; `C6/9`, `Cm6/9` → the whole symbol, no slash bass. */
function splitChordSymbol(text: string): { readonly head: string; readonly bassText?: string } {
  const slash = text.lastIndexOf("/");
  if (slash < 0) return { head: text };
  const behind = text.slice(slash + 1).trim();
  return /^[A-G]/.test(behind) ? { head: text.slice(0, slash), bassText: behind } : { head: text };
}

/**
 * The chord symbol a step is drawn with by the staff's spelling source. All four tracks write `Am`, `E7`, `F/C`,
 * `D♭7♯9`, `C6/9`, `Cm(maj7)` and so on; the root and the quality are read off the symbol (not off the bass note),
 * the slash bass is kept, and `6/9` is never mistaken for a slash chord.
 */
export function chordSymbolOfStep(step: HarmonyStepSpec): ChordSymbol {
  const { head, bassText } = splitChordSymbol(step.chordSymbol);
  const match = /^([A-G][♯♭#b]{0,2})(.*)$/.exec(head);
  const rootPc = match ? pitchClassOfNote(match[1]!) : undefined;
  const reading = SUFFIX_READINGS[(match?.[2] ?? "").trim()] ?? { quality: "maj" as const };
  const bassPc = bassText === undefined ? undefined : pitchClassOfNote(bassText);
  const root = rootPc ?? step.requiredBassPc ?? 0;
  const chord = symbol(root, reading.quality, [...(reading.tensions ?? [])], bassPc);
  // Keep the curriculum's own spelling as the label: the staff reads its letters, so D♯ stays D♯ in F♯ major.
  return {
    ...chord,
    root,
    ...(bassPc === undefined ? {} : { bass: bassPc }),
    ...(reading.altered ? { altered: true as const } : {}),
    label: step.chordSymbol,
  };
}

/** A low window (760px or less) drops the stage to its compact heights so nothing scrolls. */
export function useLowWindow(media = "(max-height: 760px)"): boolean {
  const [low, setLow] = useState(() => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(media).matches);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return undefined;
    const query = window.matchMedia(media);
    const update = () => setLow(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, [media]);
  return low;
}

/**
 * CARD-01: the function (T / SD / SDm / D) of each card, read from the chords themselves the way Voicing Loop reads
 * them (`progressionFunctions`), not from the degree text.
 * - A label `I/X` or `i/X` without a written bass is the tonic of the key the drill modulates to (「I/G」「I/♭II」):
 *   that chord, and every other bass-less chord written `…/X` (「V7/G」「V7/♭II」), is read in that key.
 * - Any other `…/X` without a bass (「V7/vi」) stays in the drill's key: an applied dominant (drawn dashed).
 * Chords the key cannot place (a passing dim7, a modal i in a major drill) get no function, as everywhere else.
 */
export function harmonyStepFunctions(
  steps: readonly HarmonyStepSpec[],
  keyPc: number,
  tonality: "major" | "minor",
): readonly FunctionResult[] {
  const chords = steps.map(chordSymbolOfStep);
  const target = (label: string) => /^[^/]+\/(.+)$/.exec(label)?.[1];
  const newKeys = new Map<string, { tonicPc: number; mode: "major" | "minor" }>();
  steps.forEach((step, index) => {
    const of = target(step.degreeLabel);
    if (of !== undefined && /^[iI]\//.test(step.degreeLabel) && chords[index]!.bass === undefined) {
      newKeys.set(of, { tonicPc: chords[index]!.root, mode: step.degreeLabel.startsWith("i") ? "minor" : "major" });
    }
  });
  return progressionFunctions(steps.map((step, index) => {
    const chord = chords[index]!;
    const of = target(step.degreeLabel);
    const key = of !== undefined && chord.bass === undefined ? newKeys.get(of) : undefined;
    return {
      rootPc: chord.root,
      quality: chord.quality,
      tensions: chord.tensions,
      ...(chord.bass === undefined ? {} : { bassPc: chord.bass }),
      ...(key ? { key } : {}),
    };
  }), { tonicPc: keyPc, mode: tonality });
}

/**
 * V410-01: keys still held from the card just passed. While every held key is one of them, the next card is neither
 * judged nor shown red; a new key (not in the carry) starts judging again.
 */
export function isCarryRelease(held: readonly number[], carry: ReadonlySet<number>): boolean {
  return held.length > 0 && held.every((note) => carry.has(note));
}

/** V420 2-2: which controls the stage offers in a phase (the table of the instruction, in one place). */
export interface HarmonyStageButtons {
  /** The 12 keys, the ガイド / 記憶で弾く pair: 自由練習 only. */
  readonly keys: boolean;
  readonly modes: boolean;
  readonly reveal: boolean;
  readonly restart: boolean;
  readonly free: boolean;
  readonly backToFlow: boolean;
}

export function harmonyStageButtons(input: {
  readonly phase: HarmonyPhase | undefined;
  readonly mode: HarmonyMode;
  readonly inQueue: boolean;
  /** `entry.key === sameDayKeys(...)[0]`: the first of the day's two keys. */
  readonly firstKey: boolean;
  readonly state: HarmonyDrillState["id"];
}): HarmonyStageButtons {
  const phase = input.phase;
  const testPhase = phase === "delay" || phase === "check";
  return {
    keys: phase === "free",
    modes: phase === "free",
    reveal: input.mode === "recall",
    restart: !testPhase,
    free: phase !== undefined && phase !== "free" && !testPhase && !input.inQueue,
    backToFlow: phase === "free" && (input.state === "open" || input.state === "active" || input.state === "review"),
  };
}

/**
 * V420 2-6: the only two words a no-model lap may show. Numbers and note names never appear here; `idle` shows the
 * stage's own instruction line instead.
 */
export function harmonyConcealedFeedback(miss: "wrong" | "voice-hint" | undefined): {
  readonly status: "idle" | "wrong" | "voice-hint";
  readonly message?: string;
} {
  if (miss === undefined) return { status: "idle" };
  return miss === "voice-hint"
    ? { status: "voice-hint", message: "和音は合っています。配置がちがいます" }
    : { status: "wrong", message: "音がちがいます" };
}
