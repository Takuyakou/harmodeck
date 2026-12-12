import * as Tone from "tone";

/**
 * V431f Track A: the audio clock the ear hears, not the one the scheduler counts from.
 *
 * `Tone.now()` returns `context.currentTime + lookAhead` (0.1s), and `getOutputTimestamp().contextTime` is the
 * time of the sample that is leaving the speakers. The difference between the two is the delay the picture must
 * carry if the cards and the line are to move with the notes.
 */

function rawContext(): AudioContext | undefined {
  try {
    // Tone 15 wraps the native context in `standardized-audio-context`, so `instanceof AudioContext` is false
    // even though every method is there. Check the shape, not the constructor (V431h).
    const raw = Tone.getContext().rawContext as unknown as AudioContext;
    if (!raw || typeof raw.currentTime !== "number" || typeof raw.createAnalyser !== "function") return undefined;
    return raw;
  } catch {
    return undefined;
  }
}

let lastContext: AudioContext | undefined;
let lastReturned = -Infinity;
/** V433 FIX1: the last output timestamp seen, so a frozen one can be told from a live one. */
let lastStampContext = -1;
/** V433 FIX1: the last stamp that moved, to carry a short freeze forward on the same clock. */
let lastValidStamp: { contextTime: number; performanceTime: number } | undefined;
let lastStampAt = 0;

/** The AudioContext time of the sound leaving the speakers now (falls back to `currentTime` minus the delay). */
export function audibleAudioTime(): number {
  return readAudibleTime().value;
}

/**
 * V433 FIX1: read-only, for the hands-on measurement of the real app (`check` EXE) — what the app's own clock
 * sees: the audible time, the raw context time, the output timestamp and the device's latency estimates.
 * It changes nothing and is never read by the app itself.
 */
if (typeof window !== "undefined") {
  (window as unknown as { __lvAudibleProbe?: () => unknown }).__lvAudibleProbe = () => {
    try {
      const raw = rawContext();
      const stamp = raw?.getOutputTimestamp?.();
      return {
        audible: audibleAudioTime(),
        currentTime: raw?.currentTime ?? 0,
        stampContextTime: stamp?.contextTime ?? 0,
        stampPerformanceTime: stamp?.performanceTime ?? 0,
        outputLatency: raw?.outputLatency ?? 0,
        baseLatency: raw?.baseLatency ?? 0,
        performanceNow: performance.now(),
      };
    } catch {
      return undefined;
    }
  };
}

/** `fromStamp`: the value is the output timestamp, which already carries the device's output delay. */
function readAudibleTime(): { value: number; fromStamp: boolean } {
  try {
    const raw = rawContext();
    if (!raw) return { value: Tone.now(), fromStamp: false };
    const now = performance.now();
    // V434-R1 H-12: a new AudioContext starts from a clean slate; the old one's stamps and monotonic guard
    // must not leak into it.
    if (raw !== lastContext) {
      lastContext = raw;
      lastReturned = -Infinity;
      lastStampContext = -1;
      lastValidStamp = undefined;
      lastStampAt = 0;
    }
    const suspended = raw.state !== undefined && raw.state !== "running";
    const stamp = raw.getOutputTimestamp?.();
    let value: number | undefined;
    let fromStamp = false;
    const stampContext = stamp?.contextTime;
    const stampPerformance = stamp?.performanceTime;
    // V433 FIX1: `contextTime` is the one value that must be there; a missing `performanceTime` (some test
    // doubles hand back 0) only means the value cannot be extrapolated to this very frame.
    if (!suspended && stampContext !== undefined && stampContext > 0) {
      const performanceTime = stampPerformance !== undefined && stampPerformance > 0 ? stampPerformance : now;
      if (stampContext !== lastStampContext) {
        lastStampContext = stampContext;
        lastStampAt = now;
      }
      // V433 FIX1: WebView2 can hand back a stamp that stops moving for seconds (the same contextTime while the
      // sound runs on), which the old code then used with the performance gap and left the line behind for the
      // rest of the take. A stamp that has not moved for over a second is carried forward from its last moving
      // value; anything shorter is an ordinary missed quantum and is used exactly as before.
      const frozen = now - lastStampAt > 1_000;
      if (!frozen) {
        fromStamp = true;
        lastValidStamp = { contextTime: stampContext, performanceTime };
        // V431q B: `contextTime` moves once per render quantum (~10ms). Fill the gap between frames with the
        // performance clock so the line moves every frame instead of stepping.
        value = stampContext + (now - performanceTime) / 1000;
      } else if (lastValidStamp) {
        fromStamp = true;
        value = lastValidStamp.contextTime + (now - lastValidStamp.performanceTime) / 1000;
      }
    }
    if (value === undefined) {
      // No usable output timestamp (or the context is suspended): the render clock does not run while suspended,
      // so it is used as it is instead of being extrapolated from the wall clock.
      value = raw.currentTime;
    }
    // A clock the eye follows must not step backwards. While suspended the real clock may be behind the
    // extrapolated value from before; allow it to return to real time so the resume is not a long freeze.
    if (suspended) {
      lastReturned = value;
      return { value, fromStamp: false };
    }
    // The device's latency estimate can step the timestamp backwards; a clock the eye follows must not.
    if (value < lastReturned) value = lastReturned;
    lastReturned = value;
    return { value, fromStamp };
  } catch {
    return { value: 0, fromStamp: false };
  }
}

/** The output delay in seconds (the device's own latency when it reports one). */
export function audibleOutputLatency(): number {
  try {
    const raw = rawContext();
    if (!raw) return 0;
    return Math.max(0, raw.outputLatency ?? raw.baseLatency ?? 0);
  } catch {
    return 0;
  }
}

/**
 * How long after `onStarted` the first note reaches the ear, for a note scheduled at `audioStartTime`.
 * Zero when the moment has already passed (the note is due now).
 *
 * V433 FIX1: the output timestamp already stands one output delay behind `currentTime`, so the device delay
 * is added only on the fallback path — once, never twice.
 */
export function audibleDelaySecondsFor(audioStartTime: number | undefined): number {
  if (audioStartTime === undefined) return 0;
  try {
    const now = readAudibleTime();
    return Math.max(0, (audioStartTime - now.value) + (now.fromStamp ? 0 : audibleOutputLatency()));
  } catch {
    return 0;
  }
}

/** The context's own time, without Tone's scheduling lookahead. */
export function immediateAudioTime(): number {
  try {
    return Tone.immediate();
  } catch {
    return Tone.now();
  }
}
