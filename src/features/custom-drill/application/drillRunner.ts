import { judgeDrillLap, type DrillLapResult, type DrillMark, type DrillNoteOn, type JudgeOptions } from "../../../domain/customDrill/judge";
import type { DrillTimeline } from "../../../domain/customDrill/timeline";
import type { DrillAudio, DrillAudioRun } from "./drillAudio";
import type { DrillInputNote } from "./drillInput";

export interface DrillRunnerOptions {
  readonly audio: DrillAudio;
  readonly subscribe: (onNote: (note: DrillInputNote) => void) => () => void;
  readonly run: DrillAudioRun;
  /** Judged runs: the calibration offset (ms) taken off every note. Absent: nothing is judged (listening). */
  readonly judge?: { readonly offsetMs: number; readonly sequence: boolean; readonly options?: JudgeOptions };
  /**
   * Called when a lap has been heard to its end (and the notes of its last slot had time to arrive), with the lap's
   * note-ons relative to its start (calibration taken off). The calibration screen reads its taps from `notes`.
   */
  readonly onLap?: (lapIndex: number, result: DrillLapResult | undefined, notes: readonly DrillNoteOn[]) => void;
  /** Called when a counted run (laps: n) has finished. */
  readonly onDone?: () => void;
  readonly now?: () => number;
  readonly setTimeout?: (callback: () => void, ms: number) => unknown;
  readonly clearTimeout?: (handle: unknown) => void;
}

/** How long after a lap's end the lap is judged: half a slot for a late last strike, and 40ms for the MIDI batch. */
export function lapGraceMs(timeline: DrillTimeline): number {
  return timeline.slotMs / 2 + 40;
}

/**
 * V420-CD: one run of a stage. Plays through `DrillAudio`, keeps the note-ons, judges each lap when it has been heard,
 * and gives the marks of the running lap for the lane (the targets already passed, and the extras so far).
 */
export class DrillRunner {
  private notes: DrillInputNote[] = [];
  private firstLapEpochMs?: number;
  private unsubscribe?: () => void;
  private timer?: unknown;
  private judgedLaps = 0;
  private stopped = false;
  private readonly now: () => number;
  private readonly schedule: (callback: () => void, ms: number) => unknown;
  private readonly cancel: (handle: unknown) => void;

  constructor(private readonly options: DrillRunnerOptions) {
    this.now = options.now ?? (() => performance.timeOrigin + performance.now());
    this.schedule = options.setTimeout ?? ((callback, ms) => globalThis.setTimeout(callback, ms));
    this.cancel = options.clearTimeout ?? ((handle) => globalThis.clearTimeout(handle as ReturnType<typeof globalThis.setTimeout>));
  }

  async start(): Promise<void> {
    this.unsubscribe = this.options.subscribe((note) => { if (!this.stopped) this.notes.push(note); });
    const { firstLapEpochMs } = await this.options.audio.start(this.options.run);
    if (this.stopped) return;
    this.firstLapEpochMs = firstLapEpochMs;
    this.armNextLap();
  }

  stop(): void {
    this.stopped = true;
    if (this.timer !== undefined) this.cancel(this.timer);
    this.timer = undefined;
    this.unsubscribe?.();
    this.options.audio.stop();
  }

  /** Epoch ms of bar 1 beat 1 of a lap (undefined before the audio has started). */
  lapStartEpochMs(lapIndex: number): number | undefined {
    return this.firstLapEpochMs === undefined ? undefined : this.firstLapEpochMs + lapIndex * this.options.run.timeline.lapMs;
  }

  /** The lap being heard now and the position in it (ms); negative during the count-in. */
  position(): { lapIndex: number; elapsedMs: number } | undefined {
    if (this.firstLapEpochMs === undefined) return undefined;
    const elapsed = this.now() - this.firstLapEpochMs;
    const lapMs = this.options.run.timeline.lapMs;
    if (elapsed < 0) return { lapIndex: 0, elapsedMs: elapsed };
    return { lapIndex: Math.floor(elapsed / lapMs), elapsedMs: elapsed % lapMs };
  }

  /** The lap's note-ons relative to its start, the calibration taken off. */
  lapNotes(lapIndex: number): DrillNoteOn[] {
    const start = this.lapStartEpochMs(lapIndex);
    if (start === undefined) return [];
    const offset = this.options.judge?.offsetMs ?? 0;
    return this.notes.map((note) => ({ atMs: note.epochMs - start - offset, pitch: note.pitch, velocity: note.velocity }));
  }

  /** Marks to draw now: judged targets already passed by half a slot, and extras already played. */
  liveMarks(): readonly DrillMark[] {
    const judge = this.options.judge;
    const position = this.position();
    if (!judge || !position || position.elapsedMs < 0) return [];
    const timeline = this.options.run.timeline;
    const result = judgeDrillLap(timeline, this.lapNotes(position.lapIndex), judge.sequence, judge.options);
    const half = timeline.slotMs / 2;
    return result.marks.filter((mark) => {
      if (mark.kind === "extra") return true;
      const target = mark.targetIndex === undefined ? undefined : timeline.targets[mark.targetIndex];
      return target !== undefined && (mark.kind !== "miss" || target.atMs + half < position.elapsedMs);
    });
  }

  private armNextLap(): void {
    const start = this.lapStartEpochMs(this.judgedLaps);
    if (start === undefined || this.stopped) return;
    const timeline = this.options.run.timeline;
    const due = start + timeline.lapMs + lapGraceMs(timeline);
    this.timer = this.schedule(() => this.finishLap(), Math.max(0, due - this.now()));
  }

  private finishLap(): void {
    if (this.stopped) return;
    const lapIndex = this.judgedLaps;
    const judge = this.options.judge;
    const notes = this.lapNotes(lapIndex);
    const result = judge ? judgeDrillLap(this.options.run.timeline, notes, judge.sequence, judge.options) : undefined;
    this.judgedLaps += 1;
    // Notes older than the lap just judged are not needed again.
    const keepFrom = (this.lapStartEpochMs(this.judgedLaps) ?? 0) - this.options.run.timeline.slotMs;
    this.notes = this.notes.filter((note) => note.epochMs >= keepFrom);
    this.options.onLap?.(lapIndex, result, notes);
    if (this.stopped) return;
    if (this.options.run.laps !== "loop" && this.judgedLaps >= this.options.run.laps) {
      this.stop();
      this.options.onDone?.();
      return;
    }
    this.armNextLap();
  }
}
