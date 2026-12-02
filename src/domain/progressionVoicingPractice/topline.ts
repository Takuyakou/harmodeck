/**
 * P28 / TL-01: Voicing Loop の「トップライン」— 上の音（トップノート）の線を先に決め、下に和音を添える。
 * The lead's prototype (`handoff/topline/topline-proto.ts`) with the review's three fixes:
 *  1. 広げる + ♭5/♯5/alt/♭13: the left hand is R+7th (never R+♭5), as the design memo says.
 *  2. テンションを足す: when a safe tension exists, every candidate must carry it (a hard requirement).
 *     Only when no candidate can carry it is the chord made without it (and no tension is reported).
 *  3. The fallback (shell) is checked by the same hard rules; a fallback that breaks them is not used.
 * Every returned placement passes notesMatchChord, findLowIntervalViolation and slashBassPlacementOk.
 */
import type { ChordSymbol } from "../types";
import { findLowIntervalViolation } from "../voicingPractice/lowIntervalLimit";
import { optimizeCandidateGroups, type CandidateOptimizationCosts } from "../voicingPractice/optimizeProgression";
import {
  buildShapeVoicing,
  chordMatchSets,
  notesMatchChord,
  placementNotes,
  recChordOf,
  SEMI,
  type ChordMatchSets,
} from "../voicingShapes";
import { slashBassPlacementOk } from "./voicingResolution";

export interface ToplineOptions {
  readonly tension: boolean;
  readonly spread: boolean;
}

export interface ToplineCandidate {
  readonly left: readonly number[];
  readonly right: readonly number[];
  readonly allNotes: readonly number[];
  readonly topNote: number;
  /** The degree on top ("R" "3" "b7" "9" …); "?" only for a fallback note outside the chord's degrees. */
  readonly topDegree: string;
  /** The added tension ("9" "11" "13" …), present only when every note set of this chord carries it. */
  readonly addedTension?: string;
  readonly intrinsicCost: number;
  /** True when no top-line voicing could be made and the shell form is used instead. */
  readonly fellBack?: boolean;
}

const TOP_MIN = 64; // E4
const TOP_MAX = 79; // G5
const TOP_SWEET_LOW = 67; // G4
const TOP_SWEET_HIGH = 76; // E5
const BASS_MIN = 36; // C2
const BASS_MAX = 55; // G3
const LEFT_TOP_MAX = 60; // C4
const MAX_LH_RH_GAP = 20;
const MAX_CANDIDATES = 28;

const mod12 = (n: number): number => ((n % 12) + 12) % 12;
const span = (notes: readonly number[]): number => (notes.length < 2 ? 0 : notes[notes.length - 1]! - notes[0]!);
const uniqSorted = (notes: readonly number[]): number[] => [...new Set(notes)].sort((a, b) => a - b);

/** The one safe tension to add (K5), or undefined when the chord already names its colour. */
export function toplineSafeTension(chord: ChordSymbol): string | undefined {
  try {
    const c = recChordOf(chord);
    const hasExplicit = c.altT.length > 0 || c.alt || c.req.length > 0 || c.nat.length > 0;
    if (hasExplicit) return undefined;
    const existing = new Set(c.tones().map((d) => SEMI[d]));
    return c.safe.find((d) => !existing.has(SEMI[d]));
  } catch {
    return undefined;
  }
}

function degreeMap(chord: ChordSymbol, addedTension?: string): Map<number, string> {
  const map = new Map<number, string>();
  const root = mod12(chord.root);
  try {
    const c = recChordOf(chord);
    for (const degree of c.tones()) {
      const semi = SEMI[degree];
      if (semi === undefined) continue;
      const pc = mod12(root + semi);
      if (!map.has(pc)) map.set(pc, degree);
    }
    if (addedTension !== undefined && SEMI[addedTension] !== undefined) {
      const pc = mod12(root + SEMI[addedTension]!);
      if (!map.has(pc)) map.set(pc, addedTension);
    }
  } catch {
    map.set(root, "R");
  }
  return map;
}

interface LeftHandOption { readonly left: readonly number[]; readonly twoNotes: boolean }

function leftHandOptions(chord: ChordSymbol, spread: boolean): LeftHandOption[] {
  const bassPc = mod12(chord.bass ?? chord.root);
  const isSlash = chord.bass !== undefined && mod12(chord.bass) !== mod12(chord.root);
  const roots: number[] = [];
  for (let m = BASS_MIN; m <= BASS_MAX; m += 1) if (mod12(m) === bassPc) roots.push(m);
  if (isSlash) return roots.map((r) => ({ left: [r], twoNotes: false }));

  // The fifth that may sit next to the root: the perfect fifth, or (without 広げる only) the written ♭5.
  let fifth: number | undefined = 7;
  let naturalFifth = true;
  let seventh: number | undefined;
  try {
    const c = recChordOf(chord);
    if (c.T5 === "b5") { fifth = 6; naturalFifth = false; }
    else if (c.T5 === "#5" || c.alt || c.altT.includes("b13")) { fifth = undefined; naturalFifth = false; }
    if (c.T7 && SEMI[c.T7] !== undefined) seventh = SEMI[c.T7];
  } catch {
    fifth = 7;
  }

  const options: LeftHandOption[] = [];
  for (const r of roots) {
    if (!spread) {
      options.push({ left: [r], twoNotes: false });
      if (fifth !== undefined && r + fifth <= LEFT_TOP_MAX) options.push({ left: [r, r + fifth], twoNotes: true });
      continue;
    }
    // 広げる: R+5. With ♭5/♯5/alt/♭13 the left hand is R+7th; with no seventh, the root alone.
    if (naturalFifth) {
      if (r + 7 <= LEFT_TOP_MAX) options.push({ left: [r, r + 7], twoNotes: true });
    } else if (seventh !== undefined) {
      if (r + seventh <= LEFT_TOP_MAX) options.push({ left: [r, r + seventh], twoNotes: true });
    } else {
      options.push({ left: [r], twoNotes: false });
    }
  }
  return options;
}

interface RightHand { readonly right: readonly number[]; readonly missingDesired: number; readonly minorSecondUnderTop: boolean }

function rightHandsUnderTop(
  topNote: number,
  allowedPcs: readonly number[],
  sets: ChordMatchSets,
  desiredPcs: ReadonlySet<number>,
  leftPcs: ReadonlySet<number>,
  requiredTensionPc: number | undefined,
): RightHand[] {
  const pool: number[] = [];
  for (let n = topNote - 12; n < topNote; n += 1) if (allowedPcs.includes(mod12(n))) pool.push(n);
  const subsets: number[][] = [];
  for (let i = 0; i < pool.length; i += 1) {
    subsets.push([pool[i]!, topNote]);
    for (let j = i + 1; j < pool.length; j += 1) {
      subsets.push([pool[i]!, pool[j]!, topNote]);
      for (let k = j + 1; k < pool.length; k += 1) subsets.push([pool[i]!, pool[j]!, pool[k]!, topNote]);
    }
  }
  const valid: RightHand[] = [];
  for (const right of subsets) {
    if (span(right) > 12) continue;
    if (new Set(right.map(mod12)).size !== right.length) continue;
    const pcs = new Set([...leftPcs, ...right.map(mod12)]);
    if ([...sets.required].some((pc) => !pcs.has(pc))) continue;
    if (requiredTensionPc !== undefined && !pcs.has(requiredTensionPc)) continue;
    let missingDesired = 0;
    for (const pc of desiredPcs) if (!pcs.has(pc)) missingDesired += 1;
    valid.push({ right, missingDesired, minorSecondUnderTop: right.length >= 2 && topNote - right[right.length - 2]! === 1 });
  }
  valid.sort((a, b) => {
    if (a.minorSecondUnderTop !== b.minorSecondUnderTop) return a.minorSecondUnderTop ? 1 : -1;
    if (a.missingDesired !== b.missingDesired) return a.missingDesired - b.missingDesired;
    const size = (n: number) => Math.abs(n - 3);
    if (size(a.right.length) !== size(b.right.length)) return size(a.right.length) - size(b.right.length);
    return b.right[0]! - a.right[0]!;
  });
  return valid.slice(0, 3);
}

/** The hard rules every placement must pass (the same four the review checked). */
export function toplinePlacementOk(chord: ChordSymbol, left: readonly number[], right: readonly number[]): boolean {
  if (left.length === 0 || right.length === 0) return false;
  const all = uniqSorted([...left, ...right]);
  if (all.length !== left.length + right.length) return false;
  if (span(left) > 12 || span(right) > 12) return false;
  if (findLowIntervalViolation(all) !== undefined) return false;
  if (!slashBassPlacementOk(chord, left, right)) return false;
  return notesMatchChord(chordMatchSets(chord), all);
}

function candidatesWith(chord: ChordSymbol, options: ToplineOptions, addedTension: string | undefined): ToplineCandidate[] {
  const sets = chordMatchSets(chord);
  const addedPc = addedTension === undefined ? undefined : mod12(chord.root + SEMI[addedTension]!);
  const degrees = degreeMap(chord, addedTension);
  let c: ReturnType<typeof recChordOf> | undefined;
  try { c = recChordOf(chord); } catch { c = undefined; }
  const rootPc = mod12(chord.root);
  const tonePcs = [...sets.tones].filter((pc) => sets.allowed.has(pc));
  const allowedPcs = [...new Set([...tonePcs, ...sets.required, ...(addedPc === undefined ? [] : [addedPc])])];
  const desiredPcs = new Set([...sets.required, ...tonePcs, ...(addedPc === undefined ? [] : [addedPc])]);
  const lefts = leftHandOptions(chord, options.spread);
  const out: ToplineCandidate[] = [];
  const seen = new Set<string>();
  for (let topNote = TOP_MIN; topNote <= TOP_MAX; topNote += 1) {
    const topPc = mod12(topNote);
    if (!allowedPcs.includes(topPc)) continue;
    for (const option of lefts) {
      const left = option.left;
      const leftTop = left[left.length - 1]!;
      for (const hand of rightHandsUnderTop(topNote, allowedPcs, sets, desiredPcs, new Set(left.map(mod12)), addedPc)) {
        const right = hand.right;
        if (right[0]! <= leftTop) continue;
        const gap = right[0]! - leftTop;
        if (gap > MAX_LH_RH_GAP) continue;
        if (!toplinePlacementOk(chord, left, right)) continue;
        const key = `${left.join(",")}|${right.join(",")}`;
        if (seen.has(key)) continue;
        seen.add(key);
        let cost = 0;
        if (hand.minorSecondUnderTop) cost += 6.5;
        if (c && (c.T7 !== null || c.nat.length > 0 || c.req.length > 0) && topPc === rootPc) cost += 1.4;
        cost += hand.missingDesired * 1.8;
        if (c && c.T7 !== null && right.length < 3 && left.length === 1) cost += 0.8;
        cost += Math.abs(left[0]! - 45) * 0.14;
        if (gap > 14) cost += (gap - 14) * 1.1;
        if (topNote < TOP_SWEET_LOW) cost += (TOP_SWEET_LOW - topNote) * 0.55;
        if (topNote > TOP_SWEET_HIGH) cost += (topNote - TOP_SWEET_HIGH) * 0.55;
        if (option.twoNotes && !options.spread) cost += 0.35;
        out.push({
          left: [...left], right: [...right], allNotes: uniqSorted([...left, ...right]), topNote,
          topDegree: degrees.get(topPc) ?? "?",
          ...(addedTension === undefined ? {} : { addedTension }),
          intrinsicCost: cost,
        });
      }
    }
  }
  return out;
}

function fallbackCandidate(chord: ChordSymbol, options: ToplineOptions): ToplineCandidate | undefined {
  const tries: ToplineOptions[] = [options, { ...options, spread: false }, { tension: false, spread: false }];
  for (const attempt of tries) {
    const built = buildShapeVoicing(chord, { shape: "shell", tension: attempt.tension, spread: attempt.spread, rootlessOrder: "auto" });
    for (const form of built.forms) {
      for (const placement of [form.staticChoice, ...form.candidates]) {
        if (!toplinePlacementOk(chord, placement.left, placement.right)) continue;
        const allNotes = placementNotes(placement);
        const topNote = allNotes[allNotes.length - 1]!;
        return {
          left: [...placement.left], right: [...placement.right], allNotes, topNote,
          topDegree: degreeMap(chord, built.addedTension).get(mod12(topNote)) ?? "?",
          ...(built.addedTension === undefined ? {} : { addedTension: built.addedTension }),
          intrinsicCost: 0, fellBack: true,
        };
      }
    }
  }
  return undefined;
}

/** Stage 1: the candidates for one chord (at most 28; empty only when not even the fallback can be made). */
export function generateToplineCandidates(chord: ChordSymbol, options: ToplineOptions): ToplineCandidate[] {
  const tension = options.tension ? toplineSafeTension(chord) : undefined;
  let candidates = candidatesWith(chord, options, tension);
  if (candidates.length === 0 && tension !== undefined) candidates = candidatesWith(chord, options, undefined);
  if (candidates.length === 0) {
    const fallback = fallbackCandidate(chord, options);
    return fallback === undefined ? [] : [fallback];
  }
  candidates.sort((a, b) => a.intrinsicCost - b.intrinsicCost || a.topNote - b.topNote || a.left[0]! - b.left[0]!);
  const byTop = new Map<number, ToplineCandidate[]>();
  for (const candidate of candidates) {
    const list = byTop.get(candidate.topNote) ?? [];
    list.push(candidate);
    byTop.set(candidate.topNote, list);
  }
  const picked: ToplineCandidate[] = [];
  for (const [, list] of [...byTop.entries()].sort((a, b) => a[0] - b[0])) picked.push(...list.slice(0, 2));
  if (picked.length <= MAX_CANDIDATES) return picked;
  return picked
    .sort((a, b) => a.intrinsicCost - b.intrinsicCost)
    .slice(0, MAX_CANDIDATES)
    .sort((a, b) => a.topNote - b.topNote || a.intrinsicCost - b.intrinsicCost);
}

const TOPLINE_COSTS: CandidateOptimizationCosts<ToplineCandidate> = {
  start: (candidate) => candidate.intrinsicCost,
  transition: (prev, curr) => {
    const leap = Math.abs(curr.topNote - prev.topNote);
    const topCost = leap === 0 ? 0.6 : leap <= 2 ? leap * 1.1 : leap <= 4 ? 2.2 + (leap - 2) * 3.2 : 8.6 + (leap - 4) * 6.0;
    const shared = curr.allNotes.filter((n) => prev.allNotes.includes(n)).length;
    let rightMotion = 0;
    for (let i = 0; i < Math.min(prev.right.length, curr.right.length); i += 1) rightMotion += Math.abs(prev.right[i]! - curr.right[i]!);
    const bassLeap = Math.abs(prev.left[0]! - curr.left[0]!);
    const bassCost = bassLeap * 0.22 + (bassLeap > 7 ? (bassLeap - 7) * 1.4 : 0);
    const countDiff = Math.abs(prev.allNotes.length - curr.allNotes.length) * 0.9;
    const registerShift = Math.abs((prev.right[0]! + prev.topNote) / 2 - (curr.right[0]! + curr.topNote) / 2) * 0.35;
    return topCost + rightMotion * 0.55 + bassCost + countDiff + registerShift - shared * 2.2;
  },
  compare: (a, b) => a.intrinsicCost - b.intrinsicCost || a.topNote - b.topNote || a.left[0]! - b.left[0]!
    || a.right.join(",").localeCompare(b.right.join(",")),
};

/**
 * Stage 2: the whole progression's top line (the loop's last → first included).
 * The result has one entry per chord; `undefined` marks a chord nothing can be made for.
 */
export function optimizeToplineChords(chords: readonly ChordSymbol[], options: ToplineOptions): (ToplineCandidate | undefined)[] {
  const groups = chords.map((chord) => generateToplineCandidates(chord, options));
  const playable = groups.map((group, index) => ({ group, index })).filter((entry) => entry.group.length > 0);
  const path = optimizeCandidateGroups(playable.map((entry) => entry.group), TOPLINE_COSTS);
  const out: (ToplineCandidate | undefined)[] = chords.map(() => undefined);
  playable.forEach((entry, i) => { out[entry.index] = path[i]; });
  return out;
}
