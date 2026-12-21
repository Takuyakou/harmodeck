import * as Tone from "tone";
import { getAppBus } from "../audio/audioBuses";
import { immediateAudioTime } from "../audio/audibleClock";
import { createVoicingSoftClip, type SoftClip } from "../audio/monitorSoftClip";
import {
  createPreviewInstrument,
  type PreviewInstrument,
  type PreviewSound,
} from "../audio/chordPreview";
import {
  AUDITION_ATTACK_SECONDS,
  AUDITION_FADE_SECONDS,
  AUDITION_RETIRE_MS,
  MAX_FADING_INSTRUMENTS,
  PREVIEW_STOP_FADE_SECONDS,
  PREVIEW_STOP_RETIRE_MS,
  holdGainAt,
  rampOutputGain,
  traceGainRamp,
} from "../audio/outputFade";
import type {
  ProgressionPracticeVoicingPlan,
  ProgressionVoicingPracticeSnapshot,
} from "../domain/progressionVoicingPractice";
import {
  PROGRESSION_VOICING_PRACTICE_PPQ,
  progressionPracticePlaybackNotes,
  progressionPracticeTicksAtBeat,
} from "../domain/progressionVoicingPractice";
import {
  VOICING_CARD_LEVEL_RAMP_SECONDS,
  loadVoicingSamples,
  voicingCardLevel,
  voicingStrikePeakEstimate,
  type VoicingSamples,
  type VoicingStrike,
} from "./voicingCardLevel";

/** The velocity every accompaniment chord is struck at. */
const VOICING_VELOCITY = 0.72;

export interface ProgressionVoicingTransportStartOptions {
  readonly snapshot: ProgressionVoicingPracticeSnapshot;
  readonly plan: ProgressionPracticeVoicingPlan;
  readonly bpm: number;
  readonly countInBars: 0 | 1 | 2;
  readonly metronomeEnabled: boolean;
  readonly referenceSoundEnabled?: boolean;
  /** P29-01: which part of the reference voicing sounds. Absent = "all" (the Voicing Loop behaviour). */
  readonly referencePart?: "all" | "bass" | "upper";
  readonly sound?: PreviewSound;
  readonly startBeat?: number;
  readonly loopBounds?: { readonly startBeat: number; readonly endBeat: number };
  readonly onLoopBoundsActivated?: (bounds: { readonly startBeat: number; readonly endBeat: number } | undefined,
    startBeat: number) => void;
  /** `audioTime` is the context time at which `absoluteBeat` sounds. */
  readonly onTransportBeat: (absoluteBeat: number, audioTime: number) => void;
}

/** V431m: the gains the e2e reads 遯ｶ繝ｻthe reference gate, the audition voices and the body after the instrument. */
export interface ProgressionVoicingOutputGains {
  readonly reference: number;
  readonly auditions: readonly number[];
  readonly body: number;
  readonly activeNotes: number;
}

export interface ProgressionVoicingTransportPort {
  start(options: ProgressionVoicingTransportStartOptions): Promise<void>;
  updatePlan(
    plan: ProgressionPracticeVoicingPlan,
    options?: {
      readonly snapshot?: ProgressionVoicingPracticeSnapshot;
      readonly applyAtBeat?: number;
    },
  ): boolean;
  pause(): boolean;
  resume(): Promise<boolean>;
  restart(): Promise<boolean>;
  stop(): void;
  setBpm(bpm: number): void;
  setMetronomeEnabled(enabled: boolean): void;
  setReferenceSoundEnabled(enabled: boolean): void;
  /** P29-01: the next attack plays only this part of the reference voicing. */
  setReferencePart?(part: "all" | "bass" | "upper"): void;
  audition(midiNotes: readonly number[], sound?: PreviewSound): Promise<void>;
  /** V431u: makes the bank the next audition will strike, so the press itself never waits for an instrument. */
  prepareAudition?(sound?: PreviewSound): Promise<void>;
  readonly supportsSeek?: boolean;
  setLoopBounds?(bounds: { readonly startBeat: number; readonly endBeat: number } | undefined): boolean;
  seek?(eventIndex: number): { readonly status: "running" | "paused" | "count-in"; readonly absoluteBeat: number } | undefined;
  /** P24-01 H-3: a rest card has no chord event, so the pause needs the card's head as a beat. */
  seekBeat?(beat: number): { readonly status: "running" | "paused" | "count-in"; readonly absoluteBeat: number } | undefined;
  /** V431m (fixture builds only): what the three outputs hold now, for the burst measurement. */
  readOutputGains?(): ProgressionVoicingOutputGains;
}


interface AuditionVoice {
  readonly instrument: PreviewInstrument;
  readonly output: Tone.Gain;
  readonly sound: PreviewSound;
}

/**
 * Runtime adapter for P5.27. Tone.Transport is the only musical clock: the
 * same scheduled ticks drive audio and the domain projection shown by React.
 */
export class ProgressionVoicingTransport implements ProgressionVoicingTransportPort {
  private readonly transport = Tone.getTransport();
  private scheduleIds: number[] = [];
  private readonly pendingIds = new Set<number>();
  private readonly activeNotes = new Set<number>();
  private readonly v2: boolean;
  private rollingCursor = 0;
  private rollingLoop = 0;
  private rollingItems: readonly { readonly startBeat: number; readonly eventIndex: number }[] = [];
  private originToneBeat = 0;
  private originProgressionBeat = 0;
  private loopBaseCount = 0;
  private countInBeats = 0;
  private loopBounds?: { readonly startBeat: number; readonly endBeat: number };
  private pendingLoopChange?: { readonly id: number; readonly toneBeat: number };
  private voicingInstrument?: PreviewInstrument;
  // V431m: the body after the instrument, before the reference gate. Always 1; the e2e reads it so a
  // silent picture can say whether the instrument or the gate is the one at zero.
  private voicingOutput?: Tone.Gain;
  /** V433 B1: the card's level after the body: 1, or lower for a card whose chord would pass 0.9 before the soft clip. */
  private cardLevel?: Tone.Gain;
  /** V433 B1: the samples the accompaniment plays, and each card window's estimate already worked out. */
  private cardSamples?: VoicingSamples;
  private readonly cardEstimates = new Map<string, number>();
  // After all instrument effects: release envelopes/reverb must not fill rests.
  private referenceOutput?: Tone.Gain;
  /** V431m: when the last scheduled fade of the reference gate ends (audio time), so the next gate can cut it. */
  private referenceFadeEnd?: number;
  private latestScheduledAudioTime = 0;
  private voicingSound?: PreviewSound;
  /** V431u: the screen's one output (a 0.9 soft shoulder) that the accompaniment and every audition join. */
  private voicingMaster?: Tone.Gain;
  /** V434-R1 H-14: the soft clip and the context the master was made on, so a context switch can dispose both. */
  private voicingSoftClip?: SoftClip;
  private voicingContext?: Tone.BaseContext;
  /**
   * V431u (author's decision): a bank is never struck twice. `activeAudition` is the one sounding and
   * `spareAudition` is made but never struck, so the next press has an instrument ready. A bank that has sounded
   * is faded out and thrown away; it is never used for another chord.
   */
  private activeAudition?: AuditionVoice;
  private spareAudition?: AuditionVoice;
  private auditionSpareBuilding?: PreviewSound;
  private auditionSpareGeneration = 0;
  private auditionGeneration = 0;
  private readonly retiringAuditions: Array<{ voice: AuditionVoice; timer: ReturnType<typeof globalThis.setTimeout> }> = [];
  private clickSynth?: Tone.Synth;
  /** P24-01 H-3: outputs that are fading out before they are thrown away (at most MAX_FADING_INSTRUMENTS). */
  private readonly retiringOutputs: Array<{
    readonly instrument?: PreviewInstrument;
    readonly body?: Tone.Gain;
    readonly level?: Tone.Gain;
    readonly output?: Tone.Gain;
    readonly timer: ReturnType<typeof globalThis.setTimeout>;
  }> = [];
  private resumeRequest?: Promise<boolean>;
  private restartRequest?: Promise<boolean>;
  private generation = 0;
  private projectionEpoch = 0;
  private scheduleEpoch = 0;
  private startingGeneration?: number;
  private ownsTransport = false;
  private running = false;
  private paused = false;
  private metronomeEnabled = true;
  private referenceSoundEnabled = true;
  private referencePart: "all" | "bass" | "upper" = "all";
  private desiredBpm = 120;
  private activeOptions?: ProgressionVoicingTransportStartOptions;
  private pendingSessionUpdate?: {
    readonly snapshot: ProgressionVoicingPracticeSnapshot;
    readonly plan: ProgressionPracticeVoicingPlan;
    readonly applyAtBeat: number;
  };

  constructor(v2 = false) {
    this.v2 = v2;
    if (import.meta.env.VITE_P527_E2E_FIXTURE === "1" && typeof window !== "undefined") {
      (window as typeof window & { __lvVoicingOutputGains?: () => ProgressionVoicingOutputGains })
        .__lvVoicingOutputGains = () => this.readOutputGains();
      (window as typeof window & { __lvVoicingCardLevels?: () => ReturnType<ProgressionVoicingTransport["readCardLevels"]> })
        .__lvVoicingCardLevels = () => this.readCardLevels();
    }
  }

  /** V431m: the three gains and the notes actually held, read at Tone's now (the scheduler's clock). */
  readOutputGains(): ProgressionVoicingOutputGains {
    const value = (gain: Tone.Gain | undefined) => (gain ? gain.gain.value : 0);
    return {
      reference: value(this.referenceOutput),
      auditions: [value(this.activeAudition?.output), value(this.spareAudition?.output)],
      body: value(this.voicingOutput),
      activeNotes: this.activeNotes.size,
    };
  }

  get supportsSeek(): boolean { return this.v2; }
  get activeNoteCount(): number { return this.activeNotes.size; }

  async start(options: ProgressionVoicingTransportStartOptions): Promise<void> {
    // V434-R1 H-16: an invalid tempo or range used to reach Web Audio as NaN and could spin `refillRolling`.
    if (!Number.isFinite(options.bpm) || options.bpm <= 0) {
      throw new Error("The practice tempo must be a positive finite number.");
    }
    if (!Number.isFinite(options.snapshot.lengthBeats) || options.snapshot.lengthBeats <= 0) {
      throw new Error("The practice length must be a positive finite number.");
    }
    if (options.loopBounds && (!Number.isFinite(options.loopBounds.startBeat)
      || !Number.isFinite(options.loopBounds.endBeat)
      || options.loopBounds.startBeat < 0
      || options.loopBounds.endBeat <= options.loopBounds.startBeat
      || options.loopBounds.endBeat > options.snapshot.lengthBeats)) {
      throw new Error("The practice loop range is invalid.");
    }
    const generation = this.invalidateAndClear();
    this.desiredBpm = options.bpm;
    this.metronomeEnabled = options.metronomeEnabled;
    this.referenceSoundEnabled = options.referenceSoundEnabled ?? true;
    this.referencePart = options.referencePart ?? "all";
    this.startingGeneration = generation;
    this.activeOptions = options;
    try {
      await Tone.start();
    } catch (error) {
      if (generation === this.generation) this.invalidateAndClear();
      throw error;
    }
    if (generation !== this.generation || this.startingGeneration !== generation) return;

    const ppq = this.transport.PPQ;
    try {
      assertCompatibleRuntimePpq(ppq);
    } catch (error) {
      if (generation === this.generation) this.invalidateAndClear();
      throw error;
    }

    const sound = options.sound ?? "electric-piano";
    this.referenceOutput = new Tone.Gain(0);
    this.referenceOutput.connect(this.ensureVoicingMaster());
    this.cardLevel = new Tone.Gain(1).connect(this.referenceOutput);
    this.voicingOutput = new Tone.Gain(1).connect(this.cardLevel);
    const voicingInstrumentPromise = createPreviewInstrument(sound, this.voicingOutput);
    this.startingGeneration = undefined;

    const countInBeats = options.countInBars * (this.v2
      ? options.loopBounds ? options.snapshot.meter.numerator
        : options.snapshot.practiceGroupBeats ?? options.snapshot.meter.numerator
      : options.snapshot.meter.numerator);
    this.loopBounds = this.v2 ? options.loopBounds : undefined;
    const startBeat = Math.max(0, options.startBeat ?? this.loopStart());
    this.ownsTransport = true;
    this.transport.stop();
    this.transport.position = `${Math.round((this.v2 ? 0 : startBeat) * ppq)}i`;
    this.countInBeats = countInBeats;
    this.originToneBeat = countInBeats;
    this.originProgressionBeat = this.v2 ? startBeat : 0;
    this.loopBaseCount = 0;
    this.transport.bpm.value = this.desiredBpm;
    this.voicingSound = sound;
    this.clickSynth = createClickSynth();

    if (this.v2) this.resetRollingCursor(startBeat);
    this.scheduleRuntimeCallbacks(options, generation, ppq, countInBeats);

    this.running = true;
    this.paused = false;
    const startAudioTime = Tone.now() + 0.05;
    const startBeatAtTime = this.v2 && (countInBeats > 0 || this.loopBounds) ? 0 : startBeat;
    if (!this.v2) {
      options.onTransportBeat(startBeat, startAudioTime);
      this.transport.start("+0.05");
    }

    try {
      const voicingInstrument = await voicingInstrumentPromise;
      // Decoded already for the instrument: this reads the same cache.
      const cardSamples = await loadVoicingSamples(sound, VOICING_VELOCITY).catch(() => undefined);
      if (generation !== this.generation || !this.ownsTransport || !this.running) {
        voicingInstrument.dispose();
        return;
      }
      this.voicingInstrument = voicingInstrument;
      this.cardSamples = cardSamples;
      if (this.v2) {
        // A rolling callback at tick zero cannot reliably add another event at
        // that same tick after Tone has begun dispatching it. Prime the first
        // attack while the Transport is still stopped.
        if (countInBeats === 0) this.refillRolling(Tone.now(), ppq, generation);
        options.onTransportBeat(startBeatAtTime, Tone.now() + 0.05);
        this.transport.start("+0.05");
        return;
      }
      const currentBeat = this.transport.ticks / ppq;
      const missedImmediateAttack = countInBeats === 0 && Tone.now() >= startAudioTime;
      if (!this.paused && (
        startBeat > countInBeats
        || currentBeat > startBeat
        || missedImmediateAttack
      )) {
        const time = Tone.now() + 0.05;
        this.attackCurrentVoicing(this.absoluteBeatAtTime(time, ppq), time);
      }
    } catch (error) {
      if (generation === this.generation) this.invalidateAndClear();
      throw error;
    }
  }

  updatePlan(
    plan: ProgressionPracticeVoicingPlan,
    options: {
      readonly snapshot?: ProgressionVoicingPracticeSnapshot;
      readonly applyAtBeat?: number;
    } = {},
  ): boolean {
    const activeOptions = this.activeOptions;
    if (!activeOptions) return false;
    const pending = this.pendingSessionUpdate;
    const nextSnapshot = options.snapshot ?? pending?.snapshot ?? activeOptions.snapshot;
    if (!isCompatibleSessionTiming(activeOptions.snapshot, nextSnapshot)
      || !isCompatiblePlan(nextSnapshot, plan)) return false;
    const applyAtBeat = options.applyAtBeat ?? pending?.applyAtBeat;
    if (applyAtBeat !== undefined && Number.isFinite(applyAtBeat)
      && applyAtBeat > (this.v2 ? this.logicalBeat(this.transport.ticks / this.transport.PPQ) : this.transport.ticks / this.transport.PPQ)) {
      this.pendingSessionUpdate = { snapshot: nextSnapshot, plan, applyAtBeat };
      return true;
    }
    this.pendingSessionUpdate = undefined;
    this.activeOptions = { ...activeOptions, snapshot: nextSnapshot, plan };
    return true;
  }

  private scheduleRuntimeCallbacks(
    options: ProgressionVoicingTransportStartOptions, generation: number, ppq: number, countInBeats: number,
  ): void {
    const scheduleEpoch = this.scheduleEpoch;
    const loopTicks = Math.max(1, runtimeTickAtPracticeBeat(options.snapshot.lengthBeats, ppq));
    if (this.v2) {
      this.scheduleIds.push(this.transport.scheduleRepeat((time) => {
        if (scheduleEpoch !== this.scheduleEpoch || !this.acceptsCallback(generation)) return;
        this.refillRolling(time, ppq, generation);
      }, "16n", 0));
    } else {
    options.snapshot.events.forEach((event, eventIndex) => {
      for (const attackBeat of event.attackBeats ?? [event.startBeat]) {
        const startTicks = runtimeTickAtPracticeBeat(countInBeats + attackBeat, ppq);
        this.scheduleIds.push(this.transport.scheduleRepeat((time) => {
          if (scheduleEpoch !== this.scheduleEpoch || !this.acceptsCallback(generation)) return;
          const absoluteBeat = this.absoluteBeatAtTime(time, ppq);
          if (absoluteBeat + 1 / ppq < countInBeats) return;
          this.applyPendingSessionUpdate(absoluteBeat);
          this.attackVoicing(eventIndex, attackBeat - event.startBeat, time);
        }, `${loopTicks}i`, `${startTicks}i`));
      }
    });

    options.snapshot.spans.filter((span) => span.kind === "rest").forEach((span) => {
      const startTicks = runtimeTickAtPracticeBeat(countInBeats + span.startBeat, ppq);
      this.scheduleIds.push(this.transport.scheduleRepeat((time) => {
        if (scheduleEpoch !== this.scheduleEpoch || !this.acceptsCallback(generation)) return;
        this.closeReferenceOutput(time);
        this.releaseVoices(time);
      }, `${loopTicks}i`, `${startTicks}i`));
    });

    }

    this.scheduleIds.push(this.transport.scheduleRepeat((time) => {
      if (scheduleEpoch !== this.scheduleEpoch || !this.acceptsCallback(generation)) return;
      const absoluteBeat = this.absoluteBeatAtTime(time, ppq);
      const beatInBar = this.v2 && this.loopBounds
        ? ((Math.floor(absoluteBeat < countInBeats
          ? this.loopStart() + absoluteBeat - countInBeats
          : this.progressionBeatAtLogical(absoluteBeat)) % options.snapshot.meter.numerator)
          + options.snapshot.meter.numerator) % options.snapshot.meter.numerator
        : Math.floor(absoluteBeat) % (this.v2
          ? options.snapshot.practiceGroupBeats ?? options.snapshot.meter.numerator
          : options.snapshot.meter.numerator);
      const applied = beatInBar === 0 && this.applyPendingSessionUpdate(absoluteBeat);
      if (applied && !this.hasEventAttackAt(absoluteBeat)) {
        this.attackCurrentVoicing(absoluteBeat, time);
      }
      if (this.metronomeEnabled) {
        this.clickSynth?.triggerAttackRelease(beatInBar === 0 ? "C6" : "C5", "32n", time);
      }
    }, "4n", 0));

    this.scheduleIds.push(this.transport.scheduleRepeat((time) => {
      if (scheduleEpoch !== this.scheduleEpoch || !this.acceptsCallback(generation)) return;
      const absoluteBeat = this.absoluteBeatAtTime(time, ppq);
      const projectionEpoch = this.projectionEpoch;
      Tone.getDraw().schedule(() => {
        if (scheduleEpoch === this.scheduleEpoch && projectionEpoch === this.projectionEpoch
          && this.acceptsCallback(generation)) {
          options.onTransportBeat(absoluteBeat, time);
        }
      }, time);
    }, "64n", 0));

  }

  pause(): boolean {
    if (this.startingGeneration !== undefined && !this.ownsTransport) {
      this.generation += 1;
      this.projectionEpoch += 1;
      this.startingGeneration = undefined;
      this.activeOptions = undefined;
      return false;
    }
    if (!this.running || this.paused || !this.ownsTransport) return false;
    this.projectionEpoch += 1;
    if (this.v2) this.clearPending();
    this.paused = true;
    this.transport.pause();
    this.closeReferenceOutput(Tone.now(), true);
    this.releaseVoices();
    return true;
  }

  resume(): Promise<boolean> {
    if (this.resumeRequest) return this.resumeRequest;
    const request = this.resumeOnce().finally(() => { if (this.resumeRequest === request) this.resumeRequest = undefined; });
    this.resumeRequest = request;
    return request;
  }

  private async resumeOnce(): Promise<boolean> {
    if (!this.running || !this.paused || !this.ownsTransport) return false;
    const generation = this.generation;
    await Tone.start();
    if (generation !== this.generation || !this.running || !this.paused || !this.ownsTransport) return false;
    this.projectionEpoch += 1;
    this.paused = false;
    this.fadeAuditions(Tone.now());
    if (this.v2) {
      const inCountIn = this.transport.ticks / this.transport.PPQ < this.countInBeats;
      this.resetRollingCursor(inCountIn ? this.originProgressionBeat : this.currentProgressionBeat());
      if (!inCountIn) this.skipCurrentRollingAttack();
    }
    // VL-14: send the beat and the audio time it plays at, so the view resumes
    // at the sound's position instead of holding the paused beat for a look-ahead.
    const resumeAudioTime = Tone.now();
    const resumeBeat = this.v2
      ? this.logicalBeat(this.transport.ticks / this.transport.PPQ)
      : this.transport.ticks / this.transport.PPQ;
    this.attackCurrentVoicing(resumeBeat, resumeAudioTime);
    this.transport.start();
    this.activeOptions?.onTransportBeat(resumeBeat, resumeAudioTime);
    return true;
  }

  restart(): Promise<boolean> {
    if (this.restartRequest) return this.restartRequest;
    const request = this.restartOnce().finally(() => { if (this.restartRequest === request) this.restartRequest = undefined; });
    this.restartRequest = request;
    return request;
  }

  private async restartOnce(): Promise<boolean> {
    if (this.startingGeneration !== undefined && !this.ownsTransport) {
      this.generation += 1;
      this.projectionEpoch += 1;
      this.startingGeneration = undefined;
      this.activeOptions = undefined;
      return false;
    }
    const options = this.activeOptions;
    if (!this.running || !this.ownsTransport || !options) return false;
    const generation = this.generation;
    await Tone.start();
    if (generation !== this.generation || !this.running || !this.ownsTransport) return false;
    this.projectionEpoch += 1;
    this.scheduleEpoch += 1;
    if (this.pendingLoopChange) this.transport.clear(this.pendingLoopChange.id);
    this.pendingLoopChange = undefined;
    if (this.v2) this.clearPending();
    this.closeReferenceOutput(Tone.now(), true);
    this.fadeAuditions(Tone.now());
    this.releaseVoices();
    if (!this.paused) this.transport.pause();
    for (const id of this.scheduleIds) this.transport.clear(id);
    this.scheduleIds = [];
    this.transport.position = "0i";
    if (this.v2) {
      this.countInBeats = options.countInBars * (this.loopBounds
        ? options.snapshot.meter.numerator
        : options.snapshot.practiceGroupBeats ?? options.snapshot.meter.numerator);
      this.originToneBeat = this.countInBeats;
      this.originProgressionBeat = this.loopStart();
      this.loopBaseCount = 0;
      this.resetRollingCursor(this.loopStart());
    }
    this.scheduleRuntimeCallbacks(options, generation, this.transport.PPQ, this.countInBeats);
    this.paused = false;
    if (this.v2 && this.countInBeats === 0) {
      this.refillRolling(Tone.now(), this.transport.PPQ, generation);
    }
    options.onTransportBeat(0, Tone.now() + 0.05);
    this.transport.start("+0.05");
    return true;
  }

  stop(): void {
    this.invalidateAndClear();
  }

  setBpm(bpm: number): void {
    if (!Number.isFinite(bpm) || bpm < 30 || bpm > 240) return;
    this.desiredBpm = bpm;
    if (this.ownsTransport) {
      // Preserve already queued attack/release/gate times together. Changing
      // tempo before a delivered look-ahead boundary would invalidate only its
      // clock time, not its audio envelope. Start the same Transport's ramp
      // immediately after those committed actions (bounded by its look-ahead).
      const rampStart = Math.max(Tone.now(), this.latestScheduledAudioTime) + 0.001;
      this.transport.bpm.rampTo(bpm, 0.1, rampStart);
    }
  }

  setMetronomeEnabled(enabled: boolean): void {
    this.metronomeEnabled = enabled;
  }

  setReferenceSoundEnabled(enabled: boolean): void {
    this.referenceSoundEnabled = enabled;
    if (!enabled) {
      this.closeReferenceOutput(Tone.now(), true);
      this.releaseVoices();
    }
  }

  /** P29-01: the next chord head sounds with the new part; the chord now sounding is released. */
  setReferencePart(part: "all" | "bass" | "upper"): void {
    this.referencePart = part;
    this.releaseVoices(Tone.now());
  }

  async audition(midiNotes: readonly number[], sound: PreviewSound = "electric-piano"): Promise<void> {
    if (midiNotes.length === 0 || this.startingGeneration !== undefined || (this.v2 && this.running && !this.paused)) return;
    const generation = ++this.auditionGeneration;
    await Tone.start();
    if (generation !== this.auditionGeneration || this.startingGeneration !== undefined) return;

    // V431u (author's decision): a bank is never struck twice. Reusing one brought the released previous chord
    // back up under the new one (the electric piano releases over 0.25 s, the piano over 1 s), which summed two or
    // three chords and was wrong as an audition, not only as a level. The press takes the spare 遯ｶ繝ｻa bank made but
    // never sounded; if it is not ready yet (a very fast burst) one is made here, in place, never reused.
    let voice = this.spareAudition?.sound === sound ? this.spareAudition : undefined;
    this.trace({ at: "pressed", generation, sound, spare: Boolean(voice), notes: [...midiNotes], clock: this.clockNow() });
    const stale = voice ? undefined : this.spareAudition;
    this.spareAudition = undefined;
    // A spare made for the other sound never sounds: throw it away rather than leave it in the graph.
    if (stale) { this.trace({ at: "dispose-stale-spare", clock: this.clockNow() }); this.disposeAuditionVoiceNow(stale); }
    if (!voice) {
      this.trace({ at: "build-start", clock: this.clockNow() });
      const built = await this.createAuditionVoice(sound);
      this.trace({ at: "build-end", clock: this.clockNow() });
      if (generation !== this.auditionGeneration || this.startingGeneration !== undefined) {
        // V434-R1 H-13: keep the built bank only when nothing is spare (and the session still runs); otherwise
        // it would never sound and would stay connected to the graph for good.
        if (!this.running || this.spareAudition) this.disposeAuditionVoiceNow(built);
        else this.spareAudition = built;
        this.trace({ at: "early-return", keepAsSpare: Boolean(this.spareAudition === built), clock: this.clockNow() });
        return;
      }
      voice = built;
    }
    if (generation !== this.auditionGeneration) {
      // V434-R1 H-13: a stopped session must dispose what it built; a live one may keep it as the next spare.
      if (!this.running || this.spareAudition) this.disposeAuditionVoiceNow(voice);
      else this.spareAudition = voice;
      this.trace({ at: "early-return", keepAsSpare: Boolean(this.spareAudition === voice), clock: this.clockNow() });
      return;
    }
    const now = Tone.now();
    const previous = this.activeAudition;
    this.activeAudition = voice;
    // V431x 1-3: the outgoing chord goes at the same time the new chord is placed, on the same clock 窶・never
    // before it. Until the new one can sound, the old one keeps sounding.
    const chordAt = now + AUDITION_ATTACK_SECONDS;
    if (previous) {
      this.trace({ at: "fade-previous", atTime: chordAt, clock: this.clockNow() });
      this.retireAuditionVoice(previous, chordAt);
    }
    this.trace({ at: "place-chord", sound, generation, atTime: chordAt, clock: this.clockNow() });
    // The bank has never sounded, so its output is still 0: the new chord keeps the same 5 ms attack and 12 ms
    // fade-in as before, and nothing of an earlier chord can come up under it.
    const gain = voice.output.gain;
    // V431z §1: a spare bank has never sounded, but hold its gain where it is all the same — a plain
    // `cancelScheduledValues` on a running ramp puts the value back to where the ramp started (a click).
    holdGainAt(gain, now);
    gain.setValueAtTime(0, now);
    voice.instrument.triggerAttackRelease(
      midiNotes.map(midiToNoteName),
      2,
      chordAt,
      0.72,
    );
    gain.linearRampToValueAtTime(1, chordAt + AUDITION_FADE_SECONDS);
    // The next press must not wait for an instrument.
    void this.prepareAudition(sound);
  }

  /** V431u: makes the bank the next audition will strike (a press, a sound change, or the screen opening). */
  async prepareAudition(sound: PreviewSound = "electric-piano"): Promise<void> {
    if (this.spareAudition?.sound === sound || this.auditionSpareBuilding === sound) return;
    const generation = ++this.auditionSpareGeneration;
    this.auditionSpareBuilding = sound;
    try {
      const voice = await this.createAuditionVoice(sound);
      if (generation !== this.auditionSpareGeneration) {
        this.disposeAuditionVoiceNow(voice);
        return;
      }
      const old = this.spareAudition;
      this.spareAudition = voice;
      if (old) this.disposeAuditionVoiceNow(old);
    } catch {
      // The press builds one in place; nothing to keep here.
    } finally {
      if (this.auditionSpareBuilding === sound) this.auditionSpareBuilding = undefined;
    }
  }

  /** V431x 1-1 (fixture builds only): every turn's times, to line them up with the recording's runs of zeros. */
  private readonly auditionTrace: Record<string, unknown>[] = [];

  private trace(entry: Record<string, unknown>): void {
    if (import.meta.env.VITE_P527_E2E_FIXTURE !== "1" || typeof window === "undefined") return;
    this.auditionTrace.push(entry);
    (window as typeof window & { __lvAuditionTrace?: unknown }).__lvAuditionTrace = this.auditionTrace;
  }

  private clockNow(): number {
    try {
      return Tone.getContext().rawContext.currentTime;
    } catch {
      return 0;
    }
  }

  private async createAuditionVoice(sound: PreviewSound): Promise<AuditionVoice> {
    const output = new Tone.Gain(0);
    output.connect(this.ensureVoicingMaster());
    try {
      const instrument = await createPreviewInstrument(sound, output);
      return { instrument, output, sound };
    } catch (error) {
      output.dispose();
      throw error;
    }
  }

  /** A bank that has never sounded has no wave to cut: it can be thrown away at once. */
  private disposeAuditionVoiceNow(voice: AuditionVoice): void {
    voice.instrument.dispose();
    voice.output.dispose();
  }

  /**
   * V431u ・ゑｽｧ4: one output for the whole screen, after both the accompaniment and the auditions. With the previous
   * chord gone, what is left above 1.0 is the accompaniment and the audition overlapping; a shoulder above 0.9
   * rounds that instead of letting it clip, and leaves everything below 0.9 exactly as it is.
   */
  private ensureVoicingMaster(): Tone.Gain {
    // V434-R1 H-14: a new AudioContext cannot use the old context's nodes; dispose them instead of leaking and
    // throwing InvalidAccessError on the first connection.
    let context: Tone.BaseContext | undefined;
    try {
      // Some test doubles mock Tone without `getContext`; the app always has it.
      context = Tone.getContext();
    } catch {
      context = undefined;
    }
    if (this.voicingMaster && context !== undefined && this.voicingContext !== context) {
      this.voicingMaster.dispose();
      this.voicingSoftClip?.dispose();
      this.voicingMaster = undefined;
      this.voicingSoftClip = undefined;
    }
    if (!this.voicingMaster) {
      const master = new Tone.Gain(1);
      const softClip = createVoicingSoftClip();
      // V433 FIX1 §4: the practice transport is the app's own sound, so it joins the app bus (after the soft clip).
      master.chain(softClip, getAppBus());
      this.voicingMaster = master;
      this.voicingSoftClip = softClip;
      this.voicingContext = context;
      // V431v: the fixture build also taps this node, so clicks and dropouts can be read before the shoulder.
      if (import.meta.env.VITE_P527_E2E_FIXTURE === "1" && typeof window !== "undefined") {
        (window as typeof window & { __lvVoicingPreClip?: Tone.Gain }).__lvVoicingPreClip = master;
      }
    }
    return this.voicingMaster;
  }

  private loopStart(): number { return this.loopBounds?.startBeat ?? 0; }
  private loopEnd(): number { return this.loopBounds?.endBeat ?? this.activeOptions?.snapshot.lengthBeats ?? 1; }
  private loopLength(): number { return this.loopEnd() - this.loopStart(); }

  private progressionBeatAtLogical(absoluteBeat: number): number {
    const elapsed = Math.max(0, absoluteBeat - this.countInBeats);
    return this.loopStart() + elapsed % this.loopLength();
  }

  /** Applies a new session range only after the currently sounding card ends. */
  setLoopBounds(bounds: { readonly startBeat: number; readonly endBeat: number } | undefined): boolean {
    const options = this.activeOptions;
    if (!this.v2 || !options || !this.ownsTransport || !this.running) return false;
    if (bounds && (!Number.isFinite(bounds.startBeat) || !Number.isFinite(bounds.endBeat)
      || bounds.startBeat < 0 || bounds.endBeat > options.snapshot.lengthBeats
      || bounds.endBeat <= bounds.startBeat
      || !options.snapshot.events.some(event => event.startBeat === bounds.startBeat))) return false;
    if (this.pendingLoopChange) this.transport.clear(this.pendingLoopChange.id);
    this.pendingLoopChange = undefined;
    let start = bounds?.startBeat ?? 0;
    const apply = (toneBeat: number, time: number, playFirst: boolean) => {
      this.projectionEpoch += 1;
      this.clearPending();
      this.closeReferenceOutput(time, true);
      this.releaseVoices(time);
      this.loopBounds = bounds;
      this.originToneBeat = toneBeat < this.countInBeats ? this.countInBeats : toneBeat;
      this.originProgressionBeat = start;
      this.loopBaseCount = 0;
      this.resetRollingCursor(start);
      if (playFirst) {
        this.skipCurrentRollingAttack();
        this.attackCurrentVoicing(this.countInBeats + start - this.loopStart(), time);
      }
      options.onLoopBoundsActivated?.(bounds, start);
      options.onTransportBeat(toneBeat < this.countInBeats ? 0
        : this.countInBeats + start - this.loopStart(), time);
    };
    const toneBeat = this.transport.ticks / this.transport.PPQ;
    if (this.paused || toneBeat < this.countInBeats) {
      if (!bounds && toneBeat >= this.countInBeats) start = this.currentProgressionBeat();
      apply(toneBeat, Tone.now(), false);
      return true;
    }
    const current = this.currentProgressionBeat();
    const span = options.snapshot.spans.find(item => current >= item.startBeat
      && current < item.startBeat + item.durationBeats);
    const remaining = span ? span.startBeat + span.durationBeats - current : 0;
    if (!bounds) start = span ? (span.startBeat + span.durationBeats) % options.snapshot.lengthBeats : 0;
    const dueBeat = toneBeat + Math.max(1 / this.transport.PPQ, remaining);
    // Previously queued look-ahead attacks past this boundary belong to the old range.
    this.clearPending();
    this.resetRollingCursor(current);
    this.skipCurrentRollingAttack();
    const generation = this.generation;
    const epoch = this.projectionEpoch;
    const id = this.transport.scheduleOnce((time) => {
      if (!this.acceptsCallback(generation) || this.pendingLoopChange?.id !== id) return;
      // V434-R1 H-15: a seek advanced the projection; the queued change belongs to the old position.
      if (epoch !== this.projectionEpoch) return;
      this.pendingLoopChange = undefined;
      apply(dueBeat, time, true);
    }, `${Math.round(dueBeat * this.transport.PPQ)}i`);
    this.pendingLoopChange = { id, toneBeat: dueBeat };
    this.scheduleIds.push(id);
    return true;
  }

  seek(eventIndex: number): { readonly status: "running" | "paused" | "count-in"; readonly absoluteBeat: number } | undefined {
    const options = this.activeOptions;
    if (!this.v2 || !options || !this.ownsTransport || !Number.isInteger(eventIndex)
      || eventIndex < 0 || eventIndex >= options.snapshot.events.length) return;
    return this.seekToBeat(options.snapshot.events[eventIndex]!.startBeat, eventIndex);
  }

  /**
   * P24-01 H-3: seek to any beat inside the practice. A rest card has no chord event, so pausing in the
   * middle of a rest needs a beat (its card's head), not an event index.
   */
  seekBeat(beat: number): { readonly status: "running" | "paused" | "count-in"; readonly absoluteBeat: number } | undefined {
    const options = this.activeOptions;
    if (!this.v2 || !options || !this.ownsTransport || !Number.isFinite(beat)) return;
    const atEvent = options.snapshot.events.findIndex((event) => Math.abs(event.startBeat - beat) < 1e-6);
    return this.seekToBeat(beat, atEvent >= 0 ? atEvent : undefined);
  }

  private seekToBeat(
    target: number,
    eventIndex?: number,
  ): { readonly status: "running" | "paused" | "count-in"; readonly absoluteBeat: number } | undefined {
    const options = this.activeOptions;
    if (!this.v2 || !options || !this.ownsTransport) return;
    if (!Number.isFinite(target) || target < this.loopStart() || target >= this.loopEnd()) return;
    const wasCountIn = this.transport.ticks / this.transport.PPQ < this.countInBeats;
    const toneBeat = this.transport.ticks / this.transport.PPQ;
    const logical = this.logicalBeat(toneBeat);
    const previousLoop = Math.floor(Math.max(0, logical - this.countInBeats) / this.loopLength());
    // V431m: one press fades the old chord and opens the gate at the new chord's head. The fade has to be
    // over before that head: the old code left a "gain 0 at +30ms" event behind, so the new chord and every
    // chord after it played into a zero output.
    const now = Tone.now();
    const head = now + 0.01;
    this.projectionEpoch += 1;
    // V434-R1 H-15: a range change queued before the seek belongs to the old position; drop it here.
    if (this.pendingLoopChange) this.transport.clear(this.pendingLoopChange.id);
    this.pendingLoopChange = undefined;
    this.clearPending();
    this.fadeReferenceOutputBefore(head);
    this.releaseVoices();
    this.auditionGeneration += 1;
    this.fadeAuditions(now);
    if (wasCountIn) {
      const remainPaused = this.paused;
      this.transport.pause();
      this.transport.position = "0i";
      this.originToneBeat = this.countInBeats;
      this.originProgressionBeat = target;
      this.loopBaseCount = 0;
      this.resetRollingCursor(target);
      this.paused = remainPaused;
      if (!remainPaused) this.transport.start("+0.05");
      options.onTransportBeat(0, remainPaused ? now : now + 0.05);
      return { status: remainPaused ? "paused" : "count-in", absoluteBeat: 0 };
    }
    this.originToneBeat = toneBeat;
    this.originProgressionBeat = target;
    this.loopBaseCount = previousLoop;
    this.resetRollingCursor(target);
    // The direct attack below already owns this beat. Reading the transport
    // again can be one tick later and queue the same attack inside its fade.
    this.skipCurrentRollingAttack(eventIndex, target);
    const absoluteBeat = this.countInBeats + previousLoop * this.loopLength() + target - this.loopStart();
    options.onTransportBeat(absoluteBeat, head);
    if (!this.paused) this.attackCurrentVoicing(absoluteBeat, head);
    return { status: this.paused ? "paused" : "running", absoluteBeat };
  }

  private logicalBeat(toneBeat: number): number {
    const options = this.activeOptions;
    if (!options || toneBeat < this.countInBeats) return toneBeat;
    return this.countInBeats + this.loopBaseCount * this.loopLength()
      + this.originProgressionBeat - this.loopStart() + Math.max(0, toneBeat - this.originToneBeat);
  }

  private currentProgressionBeat(): number {
    const options = this.activeOptions;
    if (!options) return 0;
    return this.progressionBeatAtLogical(this.logicalBeat(this.transport.ticks / this.transport.PPQ));
  }

  private clearPending(): void {
    for (const id of this.pendingIds) this.transport.clear(id);
    this.pendingIds.clear();
  }

  private resetRollingCursor(targetBeat: number): void {
    const options = this.activeOptions;
    if (!options) return;
    this.rollingItems = [
      ...options.snapshot.events.flatMap((event, eventIndex) =>
        (event.attackBeats ?? [event.startBeat]).map(startBeat => ({ startBeat, eventIndex }))),
      ...options.snapshot.spans.filter((span) => span.kind === "rest")
        .map((span) => ({ startBeat: span.startBeat, eventIndex: -1 })),
    ].filter(item => item.startBeat >= this.loopStart() - 1e-9
      && item.startBeat < this.loopEnd() - 1e-9)
      .sort((a, b) => a.startBeat - b.startBeat || a.eventIndex - b.eventIndex);
    if (this.rollingItems.length === 0) return;
    this.rollingCursor = this.rollingItems.findIndex((item) => item.startBeat + 1e-9 >= targetBeat);
    if (this.rollingCursor < 0) this.rollingCursor = 0;
    const currentLoop = Math.floor(Math.max(0, this.logicalBeat(this.transport.ticks / this.transport.PPQ) - this.countInBeats)
      / this.loopLength());
    this.rollingLoop = currentLoop + (this.rollingItems[this.rollingCursor]!.startBeat < targetBeat ? 1 : 0);
  }

  private skipCurrentRollingAttack(eventIndex?: number, currentBeat = this.currentProgressionBeat()): void {
    const options = this.activeOptions;
    if (!options || this.rollingItems.length === 0) return;
    const nextItem = this.rollingItems[this.rollingCursor];
    if (nextItem?.eventIndex !== (eventIndex ?? nextItem?.eventIndex)
      || nextItem.eventIndex < 0 || Math.abs(nextItem.startBeat - currentBeat) > 1e-6) return;
    this.rollingCursor += 1;
    if (this.rollingCursor >= this.rollingItems.length) {
      this.rollingCursor = 0;
      this.rollingLoop += 1;
    }
  }

  private refillRolling(time: number, ppq: number, generation: number): void {
    const options = this.activeOptions;
    if (!options || this.rollingItems.length === 0) return;
    const loopLength = this.loopLength();
    if (!Number.isFinite(loopLength) || loopLength <= 0) return;
    const toneBeat = this.transport.getTicksAtTime(time) / ppq;
    const horizon = toneBeat + Math.max(0.75, this.desiredBpm * 1.5 / 60);
    // V434-R1 H-16: belt and braces around the while loop; a non-advancing cursor cannot spin forever.
    let scheduled = 0;
    while (this.pendingIds.size < 128 && scheduled < 1024) {
      scheduled += 1;
      const item = this.rollingItems[this.rollingCursor]!;
      const logicalDue = this.countInBeats + this.rollingLoop * this.loopLength()
        + item.startBeat - this.loopStart();
      const toneDue = this.originToneBeat + logicalDue
        - (this.countInBeats + this.loopBaseCount * this.loopLength()
          + this.originProgressionBeat - this.loopStart());
      if (toneDue > horizon || this.pendingLoopChange && toneDue >= this.pendingLoopChange.toneBeat - 1e-9) break;
      this.rollingCursor += 1;
      if (this.rollingCursor >= this.rollingItems.length) {
        this.rollingCursor = 0;
        this.rollingLoop += 1;
      }
      if (toneDue < toneBeat - 1 / ppq) continue;
      const epoch = this.projectionEpoch;
      let id = 0;
      id = this.transport.scheduleOnce((scheduledTime) => {
        this.pendingIds.delete(id);
        if (!this.acceptsCallback(generation) || epoch !== this.projectionEpoch) return;
        if (item.eventIndex < 0) {
          this.closeReferenceOutput(scheduledTime);
          this.releaseVoices(scheduledTime);
        } else {
          this.applyPendingSessionUpdate(logicalDue);
          const eventStart = this.activeOptions?.snapshot.events[item.eventIndex]?.startBeat ?? item.startBeat;
          this.attackVoicing(item.eventIndex, item.startBeat - eventStart, scheduledTime);
        }
      }, `${Math.round(toneDue * ppq)}i`);
      this.pendingIds.add(id);
    }
  }

  private invalidateAndClear(): number {
    this.generation += 1;
    this.auditionGeneration += 1;
    this.projectionEpoch += 1;
    this.scheduleEpoch += 1;
    this.pendingLoopChange = undefined;
    this.startingGeneration = undefined;
    if (this.ownsTransport) {
      this.transport.stop();
      for (const id of this.scheduleIds) this.transport.clear(id);
    }
    this.scheduleIds = [];
    this.clearPending();
    this.disposeInstruments();
    this.referenceFadeEnd = undefined;
    this.ownsTransport = false;
    this.running = false;
    this.paused = false;
    this.activeOptions = undefined;
    this.pendingSessionUpdate = undefined;
    return this.generation;
  }

  private acceptsCallback(generation: number): boolean {
    return generation === this.generation && this.ownsTransport && this.running && !this.paused;
  }

  private absoluteBeatAtTime(time: number, ppq: number): number {
    this.latestScheduledAudioTime = Math.max(this.latestScheduledAudioTime, time);
    const toneBeat = Math.max(0, this.transport.getTicksAtTime(time) / ppq);
    return this.v2 ? this.logicalBeat(toneBeat) : toneBeat;
  }

  private disposeInstruments(): void {
    this.releaseVoices();
    // P24-01 H-3: never cut a sounding note in the middle of its wave. The output fades,
    // the instrument is let go of at once (so the next start never mixes with it), and a
    // timer (not the audio clock, which may have stopped) throws it away later.
    this.retireVoicingOutput();
    this.latestScheduledAudioTime = 0;
    this.clickSynth?.dispose();
    this.voicingSound = undefined;
    this.clickSynth = undefined;
    this.disposeAuditionInstrument();
  }

  private retireVoicingOutput(): void {
    const instrument = this.voicingInstrument;
    const body = this.voicingOutput;
    const level = this.cardLevel;
    const output = this.referenceOutput;
    this.voicingInstrument = undefined;
    this.voicingOutput = undefined;
    this.cardLevel = undefined;
    this.referenceOutput = undefined;
    this.voicingSound = undefined;
    this.cardSamples = undefined;
    this.referenceFadeEnd = undefined;
    if (!instrument && !output) {
      body?.dispose();
      level?.dispose();
      return;
    }
    const now = Tone.now();
    if (output) rampOutputGain(output, 0, now, now + PREVIEW_STOP_FADE_SECONDS, true);
    instrument?.releaseAll(now);
    const retirement = {
      ...(instrument === undefined ? {} : { instrument }),
      ...(body === undefined ? {} : { body }),
      ...(level === undefined ? {} : { level }),
      ...(output === undefined ? {} : { output }),
      // V431v: the fade is on the audio clock (Tone.now() is a lookahead ahead of the wall clock), so the retire
      // window starts after the fade has actually run — the same drift V431u fixed for the audition banks.
      timer: globalThis.setTimeout(
        () => this.disposeRetiredOutput(retirement),
        Math.ceil(Math.max(0, (now - immediateAudioTime()) * 1000) + PREVIEW_STOP_RETIRE_MS),
      ),
    };
    this.retiringOutputs.push(retirement);
    // A burst of stops: only so many may be fading at once.
    while (this.retiringOutputs.length > MAX_FADING_INSTRUMENTS) {
      this.disposeRetiredOutput(this.retiringOutputs[0]!);
    }
  }

  private disposeRetiredOutput(retirement: (typeof this.retiringOutputs)[number]): void {
    globalThis.clearTimeout(retirement.timer);
    const index = this.retiringOutputs.indexOf(retirement);
    if (index >= 0) this.retiringOutputs.splice(index, 1);
    retirement.instrument?.dispose();
    retirement.body?.dispose();
    retirement.level?.dispose();
    retirement.output?.dispose();
  }

  private fadeAuditionVoice(voice: AuditionVoice, time: number): void {
    rampOutputGain(voice.output, 0, time, time + AUDITION_FADE_SECONDS, true);
    voice.instrument.releaseAll(time);
  }

  private fadeAuditions(time: number): void {
    const active = this.activeAudition;
    if (!active) return;
    this.activeAudition = undefined;
    this.retireAuditionVoice(active, time);
  }

  private retireAuditionVoice(voice: AuditionVoice, time = Tone.now()): void {
    this.fadeAuditionVoice(voice, time);
    // The fade is scheduled on the audio clock, which runs `Tone.now()`'s lookahead ahead of the wall clock: a plain
    // 24 ms timer would throw the bank away before the fade had even begun (it cut the wave — clicks and dropouts).
    // Wait for the fade in audio time, then the retire window.
    const lookaheadMs = Math.max(0, (time - immediateAudioTime()) * 1000);
    const retirement = {
      voice,
      timer: globalThis.setTimeout(() => {
        this.disposeRetiredAudition(retirement);
      }, Math.ceil(lookaheadMs + AUDITION_RETIRE_MS)),
    };
    this.retiringAuditions.push(retirement);
    // At most two fading banks can survive a burst of stop/seek operations.
    if (this.retiringAuditions.length > 2) this.disposeRetiredAudition(this.retiringAuditions[0]!);
  }

  private disposeRetiredAudition(retirement: { voice: AuditionVoice; timer: ReturnType<typeof globalThis.setTimeout> }): void {
    globalThis.clearTimeout(retirement.timer);
    const index = this.retiringAuditions.indexOf(retirement);
    if (index >= 0) this.retiringAuditions.splice(index, 1);
    // V431y: which bank goes when. A bank thrown away before its fade has run cuts the wave.
    this.trace({ at: "dispose-retired", clock: this.clockNow() });
    this.disposeAuditionVoiceNow(retirement.voice);
  }

  private disposeAuditionInstrument(): void {
    const active = this.activeAudition;
    this.activeAudition = undefined;
    if (active) {
      // V431y §2: stopping the screen (a sound switch, a re-seek) is read as "how the previous sound stops", so
      // the time its fade starts is on the same trace as the chord times.
      const at = Tone.now();
      this.trace({ at: "stop-audition", atTime: at, clock: this.clockNow() });
      this.retireAuditionVoice(active, at);
    }
    const spare = this.spareAudition;
    this.spareAudition = undefined;
    // The spare never sounded, so it can go at once.
    if (spare) this.disposeAuditionVoiceNow(spare);
    this.auditionSpareGeneration += 1;
    this.auditionSpareBuilding = undefined;
  }

  private attackCurrentVoicing(absoluteBeat: number, time: number): void {
    const current = this.currentSoundingEvent(absoluteBeat);
    if (!current) {
      this.closeReferenceOutput(time, true);
      return;
    }
    this.attackVoicing(current.eventIndex, current.elapsedBeats, time);
  }

  private applyPendingSessionUpdate(absoluteBeat: number): boolean {
    const pending = this.pendingSessionUpdate;
    const activeOptions = this.activeOptions;
    if (!pending || !activeOptions || absoluteBeat + 1 / this.transport.PPQ < pending.applyAtBeat) return false;
    this.pendingSessionUpdate = undefined;
    this.activeOptions = {
      ...activeOptions,
      snapshot: pending.snapshot,
      plan: pending.plan,
    };
    return true;
  }

  private hasEventAttackAt(absoluteBeat: number): boolean {
    const options = this.activeOptions;
    if (!options) return false;
    const countInBeats = this.v2 ? this.countInBeats : options.countInBars * options.snapshot.meter.numerator;
    if (absoluteBeat < countInBeats) return false;
    const progressionBeat = this.v2 ? this.progressionBeatAtLogical(absoluteBeat)
      : (absoluteBeat - countInBeats) % options.snapshot.lengthBeats;
    return options.snapshot.events.some((event) =>
      (event.attackBeats ?? [event.startBeat]).some(beat =>
        Math.abs(beat - progressionBeat) <= 1 / this.transport.PPQ));
  }

  private currentSoundingEvent(absoluteBeat: number): { eventIndex: number; elapsedBeats: number } | undefined {
    const options = this.activeOptions;
    if (!options) return;
    const countInBeats = this.v2 ? this.countInBeats : options.countInBars * options.snapshot.meter.numerator;
    if (absoluteBeat < countInBeats) return;
    const progressionBeat = this.v2 ? this.progressionBeatAtLogical(absoluteBeat)
      : (absoluteBeat - countInBeats) % options.snapshot.lengthBeats;
    const eventIndex = options.snapshot.events.findIndex((event) => progressionBeat >= event.startBeat
      && progressionBeat < event.startBeat + event.durationBeats);
    if (eventIndex < 0) return;
    return { eventIndex, elapsedBeats: progressionBeat - options.snapshot.events[eventIndex]!.startBeat };
  }

  private releaseVoices(time?: number): void {
    this.voicingInstrument?.releaseAll(time);
    this.activeNotes.clear();
  }

  private closeReferenceOutput(time: number, cancel = false): void {
    const output = this.referenceOutput;
    if (!output) return;
    this.latestScheduledAudioTime = Math.max(this.latestScheduledAudioTime, time);
    if (cancel) {
      // P24-01 H-3: read the sounding level before cancelling the schedule, then fade out
      // over the stop window instead of cutting the wave (which is heard as a click).
      rampOutputGain(output, 0, time, time + PREVIEW_STOP_FADE_SECONDS, true);
      this.referenceFadeEnd = time + PREVIEW_STOP_FADE_SECONDS;
      return;
    }
    // A rest or a chord boundary inside the music keeps the short 3ms gate.
    const now = Tone.now();
    const rampStart = Math.max(now, time - 0.003);
    rampOutputGain(output, 0, rampStart, Math.max(time, rampStart + 0.003));
    this.referenceFadeEnd = Math.max(time, rampStart + 0.003);
  }

  /**
   * V431m: fades the old chord to zero *before* `deadline`, so the gate can be 1 at the new chord's head.
   * V431t: the fade now ends *at* the head, not 1 ms before it. The gap that was left there was a run of exact
   * zeros in the output (a dropout) and the step back up at the head was a click on every card press.
   */
  private fadeReferenceOutputBefore(deadline: number): void {
    const output = this.referenceOutput;
    if (!output) return;
    const now = Tone.now();
    const end = Math.max(now + 0.001, deadline);
    this.latestScheduledAudioTime = Math.max(this.latestScheduledAudioTime, end);
    this.referenceFadeEnd = end;
    rampOutputGain(output, 0, now, end, true);
  }

  private scheduleReferenceGate(value: 0 | 1, time: number): void {
    const gain = this.referenceOutput?.gain;
    if (!gain || !this.referenceOutput) return;
    const now = Tone.now();
    this.latestScheduledAudioTime = Math.max(this.latestScheduledAudioTime, time);
    if (value === 0) {
      const rampStart = Math.max(now, time - 0.003);
      rampOutputGain(this.referenceOutput, 0, rampStart, Math.max(time, rampStart + 0.003));
      this.referenceFadeEnd = Math.max(time, rampStart + 0.003);
      return;
    }
    // V431z2 §1: one gain never gets two ramps that meet at the same instant. A fade that ends at the head is
    // already booked down to 0 there; this holds that value (no reading and putting it back) and the gate comes up
    // from it — the fade down and the gate up are one flow. When the fade would still be running at the head, the
    // hold stops it there all the same (a pause then a resume at once).
    const fadeEndsAtHead = this.referenceFadeEnd !== undefined && this.referenceFadeEnd >= time;
    const held = fadeEndsAtHead && holdGainAt(gain, time);
    this.referenceFadeEnd = undefined;
    // V431t: the gate comes up over a few milliseconds, never as a jump. Releasing the old chord leaves a tail
    // that is still sounding: a gain that stepped 0 -> 1 there jumped that tail (a click) on every card press.
    if (held) {
      traceGainRamp(gain, time, time + AUDITION_ATTACK_SECONDS, 1, "ramp");
      gain.linearRampToValueAtTime(1, time + AUDITION_ATTACK_SECONDS);
    } else rampOutputGain(this.referenceOutput, 1, time, time + AUDITION_ATTACK_SECONDS);
  }

  private attackVoicing(eventIndex: number, elapsedBeats: number, time: number): void {
    const options = this.activeOptions;
    if (!options || !this.voicingInstrument || !this.referenceSoundEnabled) return;
    const resolution = options.plan.events[eventIndex];
    if (resolution?.status !== "SUPPORTED") {
      this.closeReferenceOutput(time);
      this.releaseVoices(time);
      return;
    }
    const event = options.snapshot.events[eventIndex]!;
    const midiNotes = this.referenceNotes(eventIndex);
    if (midiNotes.length === 0) {
      this.closeReferenceOutput(time);
      this.releaseVoices(time);
      return;
    }
    this.scheduleReferenceGate(1, time);
    this.setCardLevel(this.cardLevelAt(eventIndex, event.startBeat + elapsedBeats), time);
    if (this.voicingInstrument.triggerAttack) {
      // Release at the next canonical attack/rest, not at a wall-time duration
      // guessed before a BPM change. A held event has only one boundary attack.
      this.releaseVoices(time);
      this.voicingInstrument.triggerAttack(midiNotes.map(midiToNoteName), time, VOICING_VELOCITY);
      for (const note of midiNotes) this.activeNotes.add(note);
      return;
    }
    const currentBeat = event.startBeat + elapsedBeats;
    const nextAttack = event.attackBeats?.find(beat => beat > currentBeat + 1e-6);
    const remainingBeats = Math.max(0.05, (nextAttack ?? event.startBeat + event.durationBeats) - currentBeat);
    const durationSeconds = Math.max(0.05, remainingBeats * 60 / this.desiredBpm);
    if (this.v2) this.releaseVoices(time);
    this.voicingInstrument.triggerAttackRelease(
      midiNotes.map(midiToNoteName),
      durationSeconds,
      time,
      VOICING_VELOCITY,
    );
    for (const note of midiNotes) this.activeNotes.add(note);
  }

  /** The notes an event's accompaniment plays (none for an unsupported card), with the part chosen. */
  private referenceNotes(eventIndex: number): number[] {
    const resolution = this.activeOptions?.plan.events[eventIndex];
    if (resolution?.status !== "SUPPORTED") return [];
    const allNotes = [...progressionPracticePlaybackNotes(resolution.voicing)].sort((a, b) => a - b);
    return this.referencePart === "bass" ? allNotes.slice(0, 1)
      : this.referencePart === "upper" ? allNotes.slice(1)
        : allNotes;
  }

  /** V433 B1: every attack of the loop being played, in order, at the BPM now (a rest releases, so it is one too). */
  private loopStrikes(): { strikes: VoicingStrike[]; beats: number[]; loopSeconds: number } {
    const options = this.activeOptions;
    if (!options) return { strikes: [], beats: [], loopSeconds: 0 };
    const secondsPerBeat = 60 / this.desiredBpm;
    const start = this.v2 ? this.loopStart() : 0;
    const end = this.v2 ? this.loopEnd() : options.snapshot.lengthBeats;
    const items = [
      ...options.snapshot.events.flatMap((event, eventIndex) =>
        (event.attackBeats ?? [event.startBeat]).map((beat) => ({ beat, eventIndex }))),
      ...options.snapshot.spans.filter((span) => span.kind === "rest").map((span) => ({ beat: span.startBeat, eventIndex: -1 })),
    ].filter((item) => item.beat >= start - 1e-9 && item.beat < end - 1e-9)
      .sort((a, b) => a.beat - b.beat || a.eventIndex - b.eventIndex);
    return {
      strikes: items.map((item) => ({
        atSeconds: (item.beat - start) * secondsPerBeat,
        notes: item.eventIndex < 0 ? [] : this.referenceNotes(item.eventIndex),
      })),
      beats: items.map((item) => item.beat),
      loopSeconds: (end - start) * secondsPerBeat,
    };
  }

  /** V433 B1: the level of the card struck at `beat` (the strike at or before it, for a start part-way into a card). */
  private cardLevelAt(eventIndex: number, beat: number): number {
    const { strikes, beats, loopSeconds } = this.loopStrikes();
    let index = -1;
    beats.forEach((strikeBeat, at) => { if (strikeBeat <= beat + 1e-6) index = at; });
    if (index < 0) index = beats.findIndex((_, at) => strikes[at]!.notes.length > 0);
    if (index < 0 || eventIndex < 0) return 1;
    return voicingCardLevel(this.cardEstimate(strikes, index, loopSeconds));
  }

  /** The estimate of one strike's window, worked out once per notes, times and sound (a loop repeats them). */
  private cardEstimate(strikes: readonly VoicingStrike[], index: number, loopSeconds: number): number {
    const samples = this.cardSamples;
    if (!samples) return 0;
    const key = JSON.stringify([samples.sound, index, loopSeconds, strikes]);
    let estimate = this.cardEstimates.get(key);
    if (estimate === undefined) {
      estimate = voicingStrikePeakEstimate(samples, strikes, index, loopSeconds);
      if (this.cardEstimates.size >= 256) this.cardEstimates.clear();
      this.cardEstimates.set(key, estimate);
    }
    return estimate;
  }

  /**
   * V433 B1: moves the card gain to `level` at a head. Down: over the last few ms of the old chord, so the new one
   * starts at its level. Up: over the first few ms of the new one, so nothing of either card is above its own level.
   */
  private setCardLevel(level: number, time: number): void {
    const gain = this.cardLevel?.gain;
    if (!gain) return;
    const current = gain.getValueAtTime(time);
    if (Math.abs(current - level) < 1e-6) return;
    // The context's own clock: Tone.now() is a lookahead ahead, past most heads by the time they are booked.
    const start = level < current ? Math.max(immediateAudioTime(), time - VOICING_CARD_LEVEL_RAMP_SECONDS) : time;
    const end = level < current ? Math.max(time, start + 0.001) : time + VOICING_CARD_LEVEL_RAMP_SECONDS;
    if (!holdGainAt(gain, start)) gain.setValueAtTime(gain.getValueAtTime(start), start);
    gain.linearRampToValueAtTime(level, end);
  }

  /** V433 B1, fixture builds: each strike of the loop with its estimate and level, for the e2e's table. */
  readCardLevels(): { loopSeconds: number; strikes: Array<VoicingStrike & { estimate: number; level: number }> } | undefined {
    if (!this.cardSamples) return;
    const { strikes, loopSeconds } = this.loopStrikes();
    return {
      loopSeconds,
      strikes: strikes.map((strike, index) => {
        const estimate = this.cardEstimate(strikes, index, loopSeconds);
        return { ...strike, estimate, level: voicingCardLevel(estimate) };
      }),
    };
  }
}

/** P24-01 H-2: `applyOctaveShift` appends the shift to the fingerprint, so compare without it. */
const OCTAVE_FINGERPRINT_SUFFIX = /:octave:-?\d+$/;

function isCompatiblePlan(
  snapshot: ProgressionVoicingPracticeSnapshot,
  plan: ProgressionPracticeVoicingPlan,
): boolean {
  return plan.snapshotFingerprint.replace(OCTAVE_FINGERPRINT_SUFFIX, "") === snapshot.fingerprint
    && plan.selection === snapshot.selection
    && plan.events.length === snapshot.events.length
    && plan.events.every((event, index) => event.eventId === snapshot.events[index]?.id);
}

function isCompatibleSessionTiming(
  active: ProgressionVoicingPracticeSnapshot,
  next: ProgressionVoicingPracticeSnapshot,
): boolean {
  return active.selection === next.selection
    && active.meter.numerator === next.meter.numerator
    && active.meter.denominator === next.meter.denominator
    && active.lengthBeats === next.lengthBeats
    && active.events.length === next.events.length
    && active.events.every((event, index) => {
      const candidate = next.events[index];
      return candidate?.id === event.id
        && candidate.startBeat === event.startBeat
        && candidate.durationBeats === event.durationBeats
        && JSON.stringify(candidate.attackBeats ?? [candidate.startBeat])
          === JSON.stringify(event.attackBeats ?? [event.startBeat]);
    })
    && active.spans.length === next.spans.length
    && active.spans.every((span, index) => {
      const candidate = next.spans[index];
      return candidate?.kind === span.kind
        && candidate.startBeat === span.startBeat
        && candidate.durationBeats === span.durationBeats
        && (span.kind !== "chord"
          || candidate.kind === "chord" && candidate.eventIndex === span.eventIndex);
    });
}

function createClickSynth(): Tone.Synth {
  const synth = new Tone.Synth({
    oscillator: { type: "sine" },
    envelope: { attack: 0.001, decay: 0.04, sustain: 0, release: 0.02 },
  }).connect(getAppBus());
  synth.volume.value = -18;
  return synth;
}

function midiToNoteName(note: number): string {
  const names = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  const normalized = Math.max(0, Math.min(127, Math.round(note)));
  return `${names[normalized % 12]}${Math.floor(normalized / 12) - 1}`;
}

function runtimeTickAtPracticeBeat(beat: number, runtimePpq: number): number {
  const practiceTicks = progressionPracticeTicksAtBeat(beat);
  return Math.round(practiceTicks * runtimePpq / PROGRESSION_VOICING_PRACTICE_PPQ);
}

function assertCompatibleRuntimePpq(runtimePpq: number): void {
  if (!Number.isInteger(runtimePpq)
    || runtimePpq <= 0
    || runtimePpq % PROGRESSION_VOICING_PRACTICE_PPQ !== 0) {
    throw new RangeError("Voicing Loop requires a Tone PPQ that exactly represents its practice grid.");
  }
}

/** Candidate transport with bounded chord scheduling; legacy constructor remains the rollback path. */
export class ProgressionVoicingTransportV2 extends ProgressionVoicingTransport {
  constructor() { super(true); }
}
