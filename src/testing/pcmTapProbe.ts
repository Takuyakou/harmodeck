/// <reference types="vite/client" />
import * as Tone from "tone";
import { analyzeSamples, quantumBreak, type DropoutRun } from "./pcmAnalysis";
import workletSource from "./pcmTapWorklet.js?raw";

/**
 * V431t §2 / V431v §1: an e2e-only tap that records the raw PCM the app sends out.
 *
 * V431q recorded the master bus with MediaRecorder's lossless PCM WebM and decoded it again, so a packet boundary
 * could look like a step of its own. This tap has no codec: `pcmTapWorklet.js` copies every render quantum straight
 * off the graph and posts it with the buffers transferred; the main thread joins the quanta (L and R apart) and
 * counts them.
 *
 * Two places are tapped (V431v):
 *  - `start` / `stop`: the destination, i.e. after the Voicing Loop's soft shoulder. The loudest value is read here.
 *  - `startPre` / `stopPre`: the Voicing Loop's own output, just before that shoulder. Clicks and dropouts are read
 *    here: the shoulder is a smooth function that rounds a peak but never makes a step, and measuring after it
 *    counted its curvature as a click.
 *
 * The count is checked against (stop - start) x sampleRate / 128 and against the worklet's own render count; a
 * recording that does not line up fails the measurement instead of reading as no clicks.
 *
 * Loaded only when the fixture build asks for it (`VITE_P527_E2E_FIXTURE=1`); never part of a production build.
 */

const WORKLET_NAME = "lv-pcm-tap";
/** The Web Audio render quantum; one message per quantum is what the tap counts. */
const QUANTUM_FRAMES = 128;
/** A measurement never needs more than this; a longer recording stops keeping quanta and fails loudly instead. */
const MAX_RECORDED_SECONDS = 30;

export interface PcmQuanta {
  readonly received: number;
  readonly expected: number;
  readonly delta: number;
  readonly rendered: number;
  readonly clockJump: string;
  readonly sampleRate: number;
  readonly startedAt: number;
  readonly stoppedAt: number;
  /** V431y §2: the audio frame of the first recorded sample, so trace times can be turned into sample offsets. */
  readonly firstFrame: number;
  /** The frames the worklet reported for the start and the stop messages, to check the recording against them. */
  readonly startFrame: number;
  readonly stopFrame: number;
  readonly skipped: number;
  /**
   * V432-R H: "" when the recorded quanta follow each other by the worklet's render count and `currentFrame`
   * (`quantumBreak`); otherwise what broke. A recording with a break is invalid: neither "no clicks" nor a failure,
   * it is taken again.
   */
  readonly gap: string;
}

export interface PcmMetrics {
  readonly sampleRate: number;
  readonly ms: number;
  readonly peak: number;
  readonly samples: number;
  readonly clicks: { readonly t002: number; readonly t005: number; readonly t01: number; readonly t02: number };
  readonly maxSecondDiff: number;
  readonly maxSecondDiffAtMs: number;
  readonly maxChannel: "L" | "R" | "L-R";
  readonly aroundMax: readonly number[];
  readonly p999SecondDiff: number;
  readonly dropouts: number;
  readonly maxZeroRun: number;
  /** V431w §1: each run of zeros, with what is on either side of it. */
  readonly dropoutRuns: readonly DropoutRun[];
  readonly firstClicks: readonly number[];
  readonly quanta: PcmQuanta;
  readonly error?: string;
}

export interface PcmTap {
  start(): Promise<boolean>;
  stop(): Promise<PcmMetrics>;
  /** V431v: the same recording on the Voicing Loop's output, before its soft shoulder. */
  startPre(): Promise<boolean>;
  stopPre(): Promise<PcmMetrics>;
  /** The raw mono samples of the last `stop`, for a measurement that needs to look at the wave itself. */
  raw(): readonly number[];
  /** V431y: the same samples of the last `startPre` recording, for the spectrum of one part of it. */
  rawPre(fromMs?: number, toMs?: number): readonly number[];
  /** V431y: a part of the last `stop` recording, in ms from its first sample. */
  rawWindow(fromMs?: number, toMs?: number): readonly number[];
  /**
   * V431y §2: the same counting over a part of the last recording only, in ms from its first sample. Used to read
   * the burst that follows a sound switch from the chord the trace says it starts at, not from the wave.
   */
  readWindow(fromMs: number, toMs?: number): PcmMetrics;
  readWindowPre(fromMs: number, toMs?: number): PcmMetrics;
  /** V432-VL3: one channel of the last recording before ("pre") or after ("post") the soft clip, in ms from its first sample. */
  rawChannel(tap: "pre" | "post", channel: "L" | "R", fromMs: number, toMs: number): readonly number[];
  debug(): Record<string, unknown>;
}

interface Quantum {
  readonly left: Float32Array;
  readonly right: Float32Array;
  /** V432-R H: the worklet's render count and `currentFrame` for this quantum (`quantumBreak`). */
  readonly call?: number;
  readonly frame?: number;
}

type WorkletMessage =
  | { type: "started"; call: number; sampleRate: number; frame: number }
  | { type: "stopped"; call: number; frame: number }
  | { type: "quantum"; call: number; frame?: number; left: Float32Array; right: Float32Array };

interface TapState {
  node?: AudioWorkletNode;
  source?: unknown;
  accepting: boolean;
  sampleRate: number;
  quanta: Quantum[];
  skipped: number;
  gap: string;
  firstCall: number;
  lastCall: number;
  startedAt: number;
  stoppedAt: number;
  lastRaw: Float32Array;
  lastChannel: PcmMetrics["maxChannel"];
  firstFrame: number;
  startFrame: number;
  stopFrame: number;
  error: string;
  startedWaiter?: () => void;
  stoppedWaiter?: () => void;
  expected: number;
  delta: number;
  rendered: number;
  clockJump: string;
}

export function installPcmTapProbe(): void {
  const scope = window as typeof window & { __lvPcmTap?: PcmTap };
  let moduleContext: ReturnType<typeof Tone.getContext> | undefined;

  const newState = (): TapState => ({
    accepting: false,
    sampleRate: 48_000,
    quanta: [],
    skipped: 0,
    gap: "",
    firstCall: 0,
    lastCall: 0,
    startedAt: 0,
    stoppedAt: 0,
    lastRaw: new Float32Array(0),
    lastChannel: "L",
    firstFrame: -1,
    startFrame: -1,
    stopFrame: -1,
    error: "",
    expected: 0,
    delta: 0,
    rendered: 0,
    clockJump: "",
  });

  const clockNow = (): number => {
    try {
      return Tone.getContext().rawContext.currentTime;
    } catch {
      return 0;
    }
  };

  const handle = (state: TapState, message: WorkletMessage): void => {
    if (message.type === "started") {
      if (typeof message.sampleRate === "number" && message.sampleRate > 0) state.sampleRate = message.sampleRate;
      state.startedAt = clockNow();
      state.startFrame = typeof message.frame === "number" ? message.frame : -1;
      state.firstCall = message.call;
      state.lastCall = message.call;
      state.accepting = true;
      state.startedWaiter?.();
      state.startedWaiter = undefined;
      return;
    }
    if (message.type === "stopped") {
      state.accepting = false;
      state.stoppedAt = clockNow();
      state.stopFrame = typeof message.frame === "number" ? message.frame : -1;
      state.lastCall = message.call;
      state.stoppedWaiter?.();
      state.stoppedWaiter = undefined;
      return;
    }
    if (message.type !== "quantum") return;
    if (!state.accepting) return;
    state.lastCall = message.call;
    if (state.quanta.length === 0 && typeof message.frame === "number" && message.frame >= 0) {
      state.firstFrame = message.frame;
    }
    if (state.quanta.length * QUANTUM_FRAMES >= state.sampleRate * MAX_RECORDED_SECONDS) {
      state.skipped += 1;
      return;
    }
    state.quanta.push({ left: message.left, right: message.right, call: message.call, frame: message.frame });
  };

  /** The node is made once per context and per source; the module is added once. */
  const ensureNode = async (state: TapState, source: () => unknown): Promise<AudioWorkletNode> => {
    const context = Tone.getContext();
    const from = source();
    if (!from) throw new Error("the source of this tap is not on the graph");
    if (state.node && state.source === from) return state.node;
    if (moduleContext !== context) {
      const url = URL.createObjectURL(new Blob([workletSource], { type: "application/javascript" }));
      try {
        await context.addAudioWorkletModule(url);
      } finally {
        URL.revokeObjectURL(url);
      }
      moduleContext = context;
    }
    const created = context.createAudioWorkletNode(WORKLET_NAME, {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      channelCount: 2,
      channelCountMode: "explicit",
      channelInterpretation: "speakers",
      outputChannelCount: [2],
    });
    created.port.onmessage = (event: MessageEvent<WorkletMessage>) => handle(state, event.data);
    Tone.getDestination().mute = false;
    Tone.connect(from as Tone.ToneAudioNode, created);
    // A node whose output goes nowhere is not rendered; the zero gain keeps the tap in the graph and adds no sound.
    const silent = new Tone.Gain(0);
    Tone.connect(created, silent);
    Tone.connect(silent, context.rawContext.destination as unknown as Tone.InputNode);
    state.node = created;
    state.source = from;
    return created;
  };

  const analyze = (state: TapState, samples: Float32Array, channel: PcmMetrics["maxChannel"]): PcmMetrics => {
    const counted = analyzeSamples(samples, state.sampleRate, channel);
    let mono = samples;
    let firstSound = 0;
    while (firstSound < mono.length && Math.abs(mono[firstSound]!) <= 0.001) firstSound += 1;
    const lead = firstSound < mono.length
      ? Math.max(0, firstSound - Math.round(state.sampleRate * 0.002))
      : Math.round(state.sampleRate * 0.012);
    if (mono.length > lead) mono = mono.subarray(lead);
    let peak = 0;
    for (const value of mono) peak = Math.max(peak, Math.abs(value));
    const diffs = new Float32Array(Math.max(0, mono.length - 2));
    const absDiffs: number[] = [];
    for (let index = 2; index < mono.length; index += 1) {
      const diff = Math.abs(mono[index]! - 2 * mono[index - 1]! + mono[index - 2]!);
      diffs[index - 2] = diff;
      absDiffs.push(diff);
    }
    absDiffs.sort((left, right) => left - right);
    const p999 = absDiffs[Math.floor(absDiffs.length * 0.999)] ?? 0;
    let maxSecondDiff = 0;
    let maxSecondDiffAt = 0;
    for (let index = 0; index < diffs.length; index += 1) {
      if (diffs[index]! > maxSecondDiff) { maxSecondDiff = diffs[index]!; maxSecondDiffAt = index; }
    }
    const countAbove = (threshold: number): number => {
      let count = 0;
      let lastAt = -Infinity;
      const gap = Math.max(1, Math.round(state.sampleRate * 0.003));
      for (let index = 0; index < diffs.length; index += 1) {
        if (diffs[index]! <= threshold) continue;
        if (index - lastAt < gap) continue;
        count += 1;
        lastAt = index;
      }
      return count;
    };
    const firstClicks: number[] = [];
    {
      let lastAt = -Infinity;
      const gap = Math.max(1, Math.round(state.sampleRate * 0.003));
      for (let index = 0; index < diffs.length; index += 1) {
        if (diffs[index]! <= 0.015 || index - lastAt < gap) continue;
        if (firstClicks.length < 8) firstClicks.push((index / state.sampleRate) * 1000);
        lastAt = index;
      }
    }
    return {
      sampleRate: state.sampleRate,
      ms: (mono.length / state.sampleRate) * 1000,
      peak,
      samples: mono.length,
      clicks: { t002: countAbove(0.02), t005: countAbove(0.05), t01: countAbove(0.1), t02: countAbove(0.2) },
      maxSecondDiff,
      maxSecondDiffAtMs: (maxSecondDiffAt / state.sampleRate) * 1000,
      maxChannel: channel,
      aroundMax: Array.from(mono.slice(Math.max(0, maxSecondDiffAt + 2 - 10), maxSecondDiffAt + 2 + 10)),
      p999SecondDiff: p999,
      // V431w §1: counted on the original samples with the shared rule (sound on both sides of the zeros).
      dropouts: counted.dropouts,
      maxZeroRun: counted.maxZeroRun,
      dropoutRuns: counted.dropoutRuns,
      firstClicks,
      quanta: {
        received: state.quanta.length,
        expected: state.expected,
        delta: state.delta,
        rendered: state.rendered,
        clockJump: state.clockJump,
        sampleRate: state.sampleRate,
        startedAt: state.startedAt,
        stoppedAt: state.stoppedAt,
        firstFrame: state.firstFrame,
        startFrame: state.startFrame,
        stopFrame: state.stopFrame,
        skipped: state.skipped,
        gap: state.gap,
      },
    };
  };

  const emptyMetrics = (state: TapState, error: string): PcmMetrics => ({
    ...analyze(state, new Float32Array(0), "L"),
    error,
  });

  /** V431t: a recording is at most 30 s; the parts read here are a few hundred ms. */
  const rawSlice = (state: TapState, fromMs?: number, toMs?: number): readonly number[] => {
    const total = state.lastRaw.length;
    if (total === 0 || state.sampleRate <= 0) return [];
    const first = Math.max(0, Math.min(total - 1, Math.round(((fromMs ?? 0) / 1000) * state.sampleRate)));
    const requested = toMs === undefined ? total : Math.round((toMs / 1000) * state.sampleRate);
    const last = Math.max(first + 1, Math.min(total, requested));
    return Array.from(state.lastRaw.subarray(first, Math.min(last, first + 48_000)));
  };

  /**
   * V431y §2: a part of the last recording, read with the same counting as the whole of it. The window is given in
   * ms from the recording's first sample; no threshold changes, and a window that reaches past the recording is
   * cut at its end (the counting itself never looks outside the window).
   */
  const windowMetrics = (state: TapState, fromMs: number, toMs?: number): PcmMetrics => {
    const total = state.lastRaw.length;
    if (total === 0 || state.sampleRate <= 0) {
      return emptyMetrics(state, "the PCM tap has no recording to read a window from");
    }
    const first = Math.max(0, Math.min(total - 1, Math.round((fromMs / 1000) * state.sampleRate)));
    const last = Math.max(first + 1, Math.min(total, toMs === undefined ? total : Math.round((toMs / 1000) * state.sampleRate)));
    return analyze(state, state.lastRaw.subarray(first, last), state.lastChannel);
  };

  const waitForWorklet = (store: (resolve: () => void) => void): Promise<boolean> => new Promise<boolean>((resolve) => {
    const timer = globalThis.setTimeout(() => { resolve(false); }, 4_000);
    store(() => { globalThis.clearTimeout(timer); resolve(true); });
  });

  const makeTap = (source: () => unknown) => {
    const state = newState();
    return {
      async start(): Promise<boolean> {
        try {
          try {
            await Tone.start();
          } catch {
            // The play that follows starts the context in a real run.
          }
          const active = await ensureNode(state, source);
          state.accepting = false;
          state.quanta = [];
          state.skipped = 0;
          state.gap = "";
          state.lastRaw = new Float32Array(0);
          state.firstFrame = -1;
          state.error = "";
          const acknowledged = waitForWorklet((resolve) => { state.startedWaiter = resolve; });
          active.port.postMessage({ type: "start" });
          if (!(await acknowledged)) {
            state.error = "the PCM tap's worklet did not answer (is the audio context running?)";
            return false;
          }
          return true;
        } catch (error) {
          state.accepting = false;
          state.error = error instanceof Error ? error.message : String(error);
          return false;
        }
      },
      async stop(): Promise<PcmMetrics> {
        const active = state.node && state.accepting ? state.node : undefined;
        if (!active) {
          state.expected = 0;
          state.delta = 0;
          state.rendered = 0;
          return emptyMetrics(state, state.error || "the PCM tap was not recording");
        }
        const acknowledged = waitForWorklet((resolve) => { state.stoppedWaiter = resolve; });
        active.port.postMessage({ type: "stop" });
        const answered = await acknowledged;
        state.rendered = Math.max(0, state.lastCall - state.firstCall);
        state.expected = state.sampleRate > 0
          ? Math.round(((state.stoppedAt - state.startedAt) * state.sampleRate) / QUANTUM_FRAMES)
          : 0;
        state.delta = Math.abs(state.quanta.length - state.expected);
        state.clockJump = "";
        state.gap = quantumBreak(state.quanta, QUANTUM_FRAMES);
        if (!answered) return emptyMetrics(state, "the PCM tap's worklet did not answer when it was stopped");
        if (state.quanta.length === 0) return emptyMetrics(state, "the PCM tap received no render quanta");
        if (state.delta > 1) {
          state.clockJump = `the audio clock stepped ${state.delta} quanta past the ${state.quanta.length} rendered`;
        }
        const frames = state.quanta.length * QUANTUM_FRAMES;
        const left = new Float32Array(frames);
        const right = new Float32Array(frames);
        for (let index = 0; index < state.quanta.length; index += 1) {
          left.set(state.quanta[index]!.left, index * QUANTUM_FRAMES);
          right.set(state.quanta[index]!.right, index * QUANTUM_FRAMES);
        }
        const difference = new Float32Array(frames);
        for (let index = 0; index < frames; index += 1) difference[index] = (left[index]! - right[index]!) / 2;
        const candidates: Array<[PcmMetrics["maxChannel"], PcmMetrics]> = [
          ["L", analyze(state, left, "L")],
          ["R", analyze(state, right, "R")],
          ["L-R", analyze(state, difference, "L-R")],
        ];
        const worst = candidates.reduce((best, entry) => entry[1].maxSecondDiff > best[1].maxSecondDiff ? entry : best);
        state.lastRaw = worst[0] === "L" ? left : worst[0] === "R" ? right : difference;
        state.lastChannel = worst[0];
        if (Math.abs(state.quanta.length - state.rendered) > 1) {
          return { ...worst[1], error: `the PCM tap lost messages: ${state.quanta.length} arrived, the worklet rendered ${state.rendered}` };
        }
        return worst[1];
      },
      raw(): readonly number[] {
        return Array.from(state.lastRaw.slice(0, Math.min(state.lastRaw.length, 48_000)));
      },
      rawWindow(fromMs?: number, toMs?: number): readonly number[] {
        return rawSlice(state, fromMs, toMs);
      },
      readWindow(fromMs: number, toMs?: number): PcmMetrics {
        return windowMetrics(state, fromMs, toMs);
      },
      rawChannel(channel: "L" | "R", fromMs: number, toMs: number): readonly number[] {
        const first = Math.max(0, Math.round((fromMs / 1000) * state.sampleRate));
        const last = Math.min(state.quanta.length * QUANTUM_FRAMES, Math.round((toMs / 1000) * state.sampleRate));
        const out: number[] = [];
        for (let frame = first; frame < last; frame += 1) {
          const quantum = state.quanta[Math.floor(frame / QUANTUM_FRAMES)]!;
          out.push((channel === "L" ? quantum.left : quantum.right)[frame % QUANTUM_FRAMES]!);
        }
        return out;
      },
      debug(): Record<string, unknown> {
        return {
          quanta: state.quanta.length,
          expected: state.expected,
          delta: state.delta,
          rendered: state.rendered,
          clockJump: state.clockJump,
          skipped: state.skipped,
          gap: state.gap,
          startedAt: state.startedAt,
          stoppedAt: state.stoppedAt,
          sampleRate: state.sampleRate,
          error: state.error,
          connected: Boolean(state.node),
        };
      },
    };
  };

  const destination = makeTap(() => Tone.getDestination());
  const preClip = makeTap(() => (window as typeof window & { __lvVoicingPreClip?: unknown }).__lvVoicingPreClip);

  scope.__lvPcmTap = {
    start: () => destination.start(),
    stop: () => destination.stop(),
    startPre: () => preClip.start(),
    stopPre: () => preClip.stop(),
    raw: () => destination.raw(),
    readWindow: (fromMs: number, toMs?: number) => destination.readWindow(fromMs, toMs),
    readWindowPre: (fromMs: number, toMs?: number) => preClip.readWindow(fromMs, toMs),
    rawPre: (fromMs?: number, toMs?: number) => preClip.rawWindow(fromMs, toMs),
    rawWindow: (fromMs?: number, toMs?: number) => destination.rawWindow(fromMs, toMs),
    rawChannel: (tap: "pre" | "post", channel: "L" | "R", fromMs: number, toMs: number) =>
      (tap === "pre" ? preClip : destination).rawChannel(channel, fromMs, toMs),
    debug: () => destination.debug(),
  };
}

declare global {
  interface Window {
    __lvPcmTap?: PcmTap;
    __lvVoicingPreClip?: unknown;
  }
}
