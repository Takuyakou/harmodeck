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

/** The AudioContext time of the sound leaving the speakers now (falls back to `currentTime`). */
export function audibleAudioTime(): number {
  return readAudibleTime().value;
}

/** `fromStamp`: the value is the output timestamp, which already carries the device's output delay. */
function readAudibleTime(): { value: number; fromStamp: boolean } {
  try {
    const raw = rawContext();
    if (!raw) return { value: Tone.now(), fromStamp: false };
    const stamp = raw.getOutputTimestamp?.();
    let value: number;
    let fromStamp = false;
    if (stamp && stamp.contextTime !== undefined && stamp.contextTime > 0) {
      fromStamp = true;
      // V431q B: `contextTime` moves once per render quantum (~10ms). Fill the gap between frames with the
      // performance clock so the line moves every frame instead of stepping.
      value = stamp.performanceTime !== undefined && stamp.performanceTime > 0
        ? stamp.contextTime + (performance.now() - stamp.performanceTime) / 1000
        : stamp.contextTime;
    } else {
      // V431z8 5: the screens' lines are drawn on the render clock, and the raw PCM the measurement records is on
      // that same clock. Taking the output latency off here (V431z3) made every line wait one latency longer than
      // the sound, so the home and playback-timing specs read it 23 ms late. Kept as it was.
      value = raw.currentTime;
    }
    if (raw !== lastContext) {
      lastContext = raw;
      lastReturned = -Infinity;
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
 */
export function audibleDelaySecondsFor(audioStartTime: number | undefined): number {
  if (audioStartTime === undefined) return 0;
  try {
    // review #20: the output timestamp already stands one output delay behind `currentTime`; add it only to `currentTime`.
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
