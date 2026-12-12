import { HeldChordSettler } from "../practice/heldChordSettler";
import type { CellKey, MasterCell } from "./model";
import { DEFAULT_POLICY, modeFor } from "./policy";

/**
 * P29-01: the 2-5-1 loop practice as pure state. One key is 8 beats (ii 2 · V 2 · I 4); the landing window of a
 * chord opens half a beat before its head and closes at the end of its two-beat window (the last two beats of I
 * are the move to the next key). The view tells it where the ear is (audible beat), the keys held now and the
 * time of that look; the loop only judges what was played inside a window and hands one result per key.
 */
export type LoopGuide = "keys" | "chord" | "key";
export type LoopDegree = "ii" | "V" | "I";

export const LOOP_BEATS = 8;
/** The head of a chord may be played this much before it sounds (jazz anticipation). */
export const EARLY_BEATS = 0.5;
/** ii, V and I are judged over two beats each (the rest of I is preparation). */
export const LANDING_BEATS = 2;
/** The previous chord's late key release is forgiven for this long into the next window. */
export const LATE_RELEASE_MS = 220;
const CHORD_STARTS = [0, 2, 4] as const;
const DEGREES: readonly LoopDegree[] = ["ii", "V", "I"];
const SETTLE_MS = DEFAULT_POLICY.settleMs;
const PARTIAL_TIMEOUT_MS = DEFAULT_POLICY.partialTimeoutMs;

export interface LoopKeyTarget {
  readonly cell: CellKey;
  /** ii, V, I: the notes the current 2-5-1 Master answer shows for this cell. */
  readonly notes: readonly [readonly number[], readonly number[], readonly number[]];
}

/** One key's 8 beats, judged. `hit` is per ii/V/I; `answerShown` is the guide's 鍵盤あり or a shown answer. */
export interface LoopLap {
  readonly cell: CellKey;
  readonly keyIndex: number;
  readonly pass: number;
  readonly hit: readonly [boolean, boolean, boolean];
  readonly anyHit: boolean;
  readonly allHit: boolean;
  readonly answerShown: boolean;
  readonly recallSec?: number;
  readonly bpm: number;
  /** review #27 (30): the BPM changed inside this lap's 8 beats, so it is not recorded. */
  readonly bpmChanged?: true;
}

/**
 * The recording table of the instruction (§1-2). Undefined: this lap is not passed to `recordAttempt`.
 * The view builds the Attempt with `quantizeMasterBpm(bpm)`; the mode and the hint flag come from here.
 */
export interface LoopRecordDecision {
  readonly ok: boolean;
  readonly usedHint: boolean;
  readonly mode: "learn" | "recall" | "tempo";
}

export function lapRecordDecision(lap: LoopLap, cell: MasterCell): LoopRecordDecision | undefined {
  if (lap.bpmChanged) return undefined;
  if (lap.answerShown) return lap.allHit ? { ok: true, usedHint: true, mode: "learn" } : undefined;
  if (!lap.anyHit) return undefined;
  return { ok: lap.allHit, usedHint: false, mode: modeFor(cell) };
}

export interface LoopUpdate {
  readonly beat: number;
  readonly pass: number;
  readonly keyIndex: number;
  readonly cell: CellKey;
  readonly degree?: LoopDegree;
  /** The last two beats of I: no chord is judged, the hand moves to the next key. */
  readonly inPreparation: boolean;
  readonly hits: readonly [boolean, boolean, boolean];
  readonly error?: string;
  /** A key whose 8 beats have just finished (undefined when the lap is not to be recorded). */
  readonly lap?: LoopLap;
  readonly answerShown: boolean;
}

interface WindowState {
  settler: HeldChordSettler;
  hit: boolean;
  closed: boolean;
  /** V401-01-fix-1: a key was played inside this window at all. An untouched window (just listening) is not a miss. */
  touched: boolean;
  error?: string;
}

interface LapState {
  readonly id: string;
  readonly keyIndex: number;
  readonly pass: number;
  readonly startBeat: number;
  answerShown: boolean;
  bpmChanged?: true;
  readonly hits: [boolean, boolean, boolean];
  readonly windows: (WindowState | undefined)[];
  readonly errors: (string | undefined)[];
  iiHitBeat?: number;
}

export interface Master251LoopOptions {
  readonly keys: readonly LoopKeyTarget[];
  readonly bpm: number;
  readonly guide?: LoopGuide;
}

const at2 = (value: number) => Math.round(value * 100) / 100;
const cellOf = (keys: readonly LoopKeyTarget[], index: number): CellKey => keys[index]!.cell;

/** Why a held set is not the chord: the same words the one-cell engine uses. */
function mismatch(notes: readonly number[], target: readonly number[]): string {
  const extra = notes.filter((note) => !target.includes(note));
  const missing = target.filter((note) => !notes.includes(note));
  const samePitch = extra.length > 0 && missing.length > 0 && extra.every((note) => missing.some((other) => other % 12 === note % 12));
  return samePitch ? "音域（鍵盤の位置）が違います" : extra.length > 0 ? `余分な音があります（${extra.length}音）` : `不足する音があります（${missing.length}音）`;
}

export class Master251LoopSession {
  private readonly keys: readonly LoopKeyTarget[];
  private bpmValue: number;
  private guideValue: LoopGuide;
  private readonly laps = new Map<string, LapState>();
  private readonly suppressed = new Set<string>();
  private lastPosition?: number;
  private lastRawBeat?: number;
  /** The transport loops the route: a beat that jumps back starts the next pass. */
  private beatBase = 0;

  constructor(options: Master251LoopOptions) {
    if (options.keys.length === 0) throw new Error("a loop needs at least one key");
    this.keys = options.keys;
    this.bpmValue = options.bpm;
    this.guideValue = options.guide ?? "keys";
  }

  get bpm(): number { return this.bpmValue; }
  get guide(): LoopGuide { return this.guideValue; }
  get keyCount(): number { return this.keys.length; }
  /** The whole route in beats (one pass). */
  get passBeats(): number { return this.keys.length * LOOP_BEATS; }

  setBpm(bpm: number): void {
    if (!Number.isFinite(bpm) || bpm <= 0 || bpm === this.bpmValue) return;
    this.bpmValue = bpm;
    // review #27 (30): a lap already under way mixes two tempos; a lap whose head is still ahead is untouched.
    const position = this.lastPosition;
    if (position === undefined) return;
    for (const lap of this.laps.values()) if (lap.startBeat <= position) lap.bpmChanged = true;
  }

  /** A guide change is a setting change for the next judged lap; 鍵盤あり shown now marks the open ones. */
  setGuide(guide: LoopGuide): void {
    this.guideValue = guide;
    if (guide === "keys") this.markAnswerShown();
  }

  /** The answer was shown during this lap (a hint, the staff, the keyboard or a note name). */
  markAnswerShown(): void {
    // V434-R1 H-38: only the lap under way is marked; a future key's lap must not be born with the hint flag.
    const position = this.lastPosition;
    for (const lap of this.laps.values()) {
      if (position === undefined || lap.startBeat <= position) lap.answerShown = true;
    }
    if (position !== undefined) this.lapAt(position).answerShown = true;
  }

  /** Stop / a new route / a range change: nothing is carried over and no lap is emitted. */
  reset(): void {
    this.laps.clear();
    this.suppressed.clear();
    this.lastPosition = undefined;
    this.lastRawBeat = undefined;
    this.beatBase = 0;
  }

  /**
   * Pause, a lost MIDI connection or leaving the screen: the key being played is not passed to the record.
   * Its windows (and the next key's early ii, if it already opened) are dropped.
   */
  abandon(): void {
    for (const [id, lap] of this.laps) if (lap.windows.some(Boolean)) this.suppressed.add(id);
    const position = this.lastPosition;
    if (position !== undefined) this.suppressed.add(this.lapAt(position).id);
    this.laps.clear();
  }

  update(input: { readonly beat: number; readonly atMs: number; readonly held: readonly number[] }): LoopUpdate {
    const rawBeat = input.beat;
    if (!Number.isFinite(rawBeat)) throw new Error("beat must be finite");
    if (this.lastRawBeat !== undefined && rawBeat + 2 < this.lastRawBeat) this.beatBase += this.passBeats;
    this.lastRawBeat = rawBeat;
    const beat = rawBeat + this.beatBase;
    const keyCount = this.keys.length;
    const pass = Math.floor(beat / (keyCount * LOOP_BEATS) + 1e-9);
    const inPass = beat - pass * keyCount * LOOP_BEATS;
    const keyIndex = Math.max(0, Math.min(keyCount - 1, Math.floor(inPass / LOOP_BEATS + 1e-9)));
    const position = inPass - keyIndex * LOOP_BEATS;
    const lap = this.lapAt(beat);
    this.lastPosition = beat;

    // 1. Feed every window that holds this beat (the display key's, the next key's early ii, the previous
    // key's late I is closed by then). A window is created the first time the beat is inside it.
    const candidates: Array<{ keyIndex: number; pass: number; startBeat: number }> = [lap];
    const nextKeyIndex = (keyIndex + 1) % keyCount;
    const nextPass = keyIndex + 1 === keyCount ? pass + 1 : pass;
    const nextStart = nextPass * keyCount * LOOP_BEATS + nextKeyIndex * LOOP_BEATS;
    candidates.push({ keyIndex: nextKeyIndex, pass: nextPass, startBeat: nextStart });
    let error: string | undefined;
    for (const candidate of candidates) {
      const result = this.judgeKey(candidate, { beat, atMs: input.atMs, held: input.held });
      if (result.error) error = result.error;
    }

    // 2. A key whose eight beats are over is one lap: close the windows still open and emit the result.
    let emitted: LoopLap | undefined;
    for (const [id, state] of [...this.laps]) {
      if (beat < state.startBeat + LOOP_BEATS - 1e-9) continue;
      emitted = this.finish(state) ?? emitted;
      this.laps.delete(id);
    }

    const degree: LoopDegree | undefined = position < 2 ? "ii" : position < 4 ? "V" : "I";
    const display = this.lapAt(beat);
    const hits: [boolean, boolean, boolean] = [...display.hits] as [boolean, boolean, boolean];
    return {
      beat, pass, keyIndex, cell: cellOf(this.keys, keyIndex), degree,
      inPreparation: position >= 6,
      hits,
      ...(error === undefined ? {} : { error }),
      ...(emitted === undefined ? {} : { lap: emitted }),
      answerShown: display.answerShown,
    };
  }

  private lapAt(beat: number): LapState {
    const keyCount = this.keys.length;
    const pass = Math.floor(beat / (keyCount * LOOP_BEATS) + 1e-9);
    const keyIndex = Math.max(0, Math.min(keyCount - 1, Math.floor((beat - pass * keyCount * LOOP_BEATS) / LOOP_BEATS + 1e-9)));
    return this.lapState(pass, keyIndex);
  }

  private lapState(pass: number, keyIndex: number): LapState {
    const id = `${pass}:${keyIndex}`;
    let state = this.laps.get(id);
    if (!state) {
      state = {
        id, keyIndex, pass,
        startBeat: pass * this.keys.length * LOOP_BEATS + keyIndex * LOOP_BEATS,
        answerShown: this.guideValue === "keys",
        hits: [false, false, false],
        windows: [undefined, undefined, undefined],
        errors: [undefined, undefined, undefined],
      };
      this.laps.set(id, state);
    }
    return state;
  }

  private judgeKey(where: { readonly keyIndex: number; readonly pass: number; readonly startBeat: number },
    input: { readonly beat: number; readonly atMs: number; readonly held: readonly number[] }): { error?: string } {
    const key = this.keys[where.keyIndex]!;
    let error: string | undefined;
    for (let degree = 0; degree < 3; degree += 1) {
      const start = where.startBeat + CHORD_STARTS[degree]! - EARLY_BEATS;
      const end = where.startBeat + CHORD_STARTS[degree]! + LANDING_BEATS;
      // V434-R1 H-38: a window that has not opened yet must not create the lap (that early lap was marked as
      // having seen the answer, and the next key never counted as unassisted).
      if (input.beat < start) continue;
      const state = this.lapState(where.pass, where.keyIndex);
      if (this.suppressed.has(state.id)) continue;
      const target = key.notes[degree]!;
      let window = state.windows[degree];
      if (input.beat >= end) {
        if (window && !window.closed) {
          window.closed = true;
          // V401-01-fix-1: nothing was played in this window, so the player was just listening — not a miss.
          if (!window.hit && window.touched) {
            window.error ??= "2拍の中で和音がそろいませんでした";
            state.errors[degree] = window.error;
            error = window.error;
          }
        }
        continue;
      }
      if (!window) {
        window = { settler: new HeldChordSettler(target, SETTLE_MS, PARTIAL_TIMEOUT_MS), hit: false, closed: false, touched: false };
        state.windows[degree] = window;
      }
      if (window.closed) continue;
      // The previous chord's keys released a little late are forgiven for LATE_RELEASE_MS into this window.
      const previous = degree > 0 ? key.notes[degree - 1]!
        : this.keys[(where.keyIndex - 1 + this.keys.length) % this.keys.length]!.notes[2]!;
      const late = new Set(previous.filter((note) => !target.includes(note)));
      const msPerBeat = 60000 / this.bpmValue;
      const windowStartMs = input.atMs - (input.beat - start) * msPerBeat;
      const held = input.atMs - windowStartMs < LATE_RELEASE_MS ? input.held.filter((note) => !late.has(note)) : input.held;
      if (held.length > 0) window.touched = true;
      window.settler.observe(held, input.atMs, false);
      const settled = window.settler.poll(input.atMs);
      if (!settled) continue;
      if (settled.exact) {
        window.hit = true;
        window.closed = true;
        state.hits[degree] = true;
        if (degree === 0 && state.iiHitBeat === undefined) state.iiHitBeat = input.beat;
        state.errors[degree] = undefined;
      } else {
        // The window stays open: a corrected chord inside the same two beats can still be the one.
        window.error = mismatch(settled.notes, target);
        state.errors[degree] = window.error;
        error = window.error;
        window.settler = new HeldChordSettler(target, SETTLE_MS, PARTIAL_TIMEOUT_MS);
      }
    }
    return { ...(error === undefined ? {} : { error }) };
  }

  private finish(state: LapState): LoopLap | undefined {
    for (let degree = 0; degree < 3; degree += 1) {
      const window = state.windows[degree];
      if (window && !window.closed && !window.hit) {
        window.closed = true;
        state.errors[degree] ??= "2拍の中で和音がそろいませんでした";
      }
    }
    if (this.suppressed.has(state.id)) { this.suppressed.delete(state.id); return undefined; }
    const hit = [...state.hits] as [boolean, boolean, boolean];
    const allHit = hit.every(Boolean);
    const anyHit = hit.some(Boolean);
    const msPerBeat = 60000 / this.bpmValue;
    const recallSec = state.iiHitBeat === undefined ? undefined : at2(Math.max(0, (state.iiHitBeat - state.startBeat) * msPerBeat / 1000));
    return {
      cell: cellOf(this.keys, state.keyIndex),
      keyIndex: state.keyIndex,
      pass: state.pass,
      hit,
      anyHit,
      allHit,
      answerShown: state.answerShown,
      ...(recallSec === undefined ? {} : { recallSec }),
      bpm: this.bpmValue,
      ...(state.bpmChanged ? { bpmChanged: true as const } : {}),
    };
  }
}

/** The degree a chord card shows at a position inside the key's eight beats. */
export function degreeAtPosition(position: number): LoopDegree {
  return position < 2 ? "ii" : position < 4 ? "V" : "I";
}

export { DEGREES as LOOP_DEGREES };
