import * as Tone from "tone";
import { getAppBus } from "./audioBuses";
import { audibleDelaySecondsFor, immediateAudioTime } from "./audibleClock";
import { voiceChordForPreview } from "../domain/chordVoicing";
import { previewNotesOfTimelineItem } from "../domain/voicing";
import type { ChordSymbol, ChordTimelineItem } from "../domain/types";
import { createFreepatsBassInstrument } from "../features/bass-practice/application/freepatsBass";
import electricPianoMapping from "./assets/electric-piano/mapping.json";
import { MAX_FADING_INSTRUMENTS, PREVIEW_STOP_FADE_SECONDS, PREVIEW_STOP_RETIRE_MS, rampOutputGain } from "./outputFade";

const bundledPianoSamples = import.meta.glob(
  "./assets/salamander-piano/*.mp3",
  {
    eager: true,
    import: "default",
    query: "?url",
  },
) as Record<string, string>;

const bundledElectricPianoSamples = import.meta.glob(
  "./assets/electric-piano/*.mp3",
  {
    eager: true,
    import: "default",
    query: "?url",
  },
) as Record<string, string>;

export interface PreviewInstrument {
  /** Optional sustained attack for a caller that owns musical release boundaries. */
  triggerAttack?(notes: string | string[], time?: number, velocity?: number): void;
  triggerRelease?(notes: string | string[], time?: number): void;
  triggerAttackRelease(
    notes: string | string[],
    duration: number,
    time?: number,
    velocity?: number,
  ): void;
  releaseAll(time?: number): void;
  dispose(): void;
}

export type PreviewSound = "piano" | "electric-piano";

export async function createPreviewInstrument(sound: PreviewSound, output?: Tone.ToneAudioNode): Promise<PreviewInstrument> {
  return sound === "piano"
    ? createPianoInstrument(output)
    : createElectricPianoInstrument(output);
}

export type MidiPreviewSound = PreviewSound | "clean-bass" | "singing-reference" | "freepats-finger-bass" | "freepats-picked-bass";

export type PreviewEndReason = "completed" | "stopped";

/** V431f Track A: when the first note is due, and how long until the ear hears it. */
export interface PreviewStartInfo {
  readonly audioStartTime?: number;
  readonly audibleDelaySeconds?: number;
}

export interface PreviewLifecycleCallbacks {
  onStarted?(info?: PreviewStartInfo): void;
  onEnded?(reason: PreviewEndReason): void;
}

export interface MidiPreviewNote {
  pitch: number;
  startBeat: number;
  durationBeats: number;
  velocity: number;
}

/** Optional click riding this note audition's own beat clock. No Tone Transport is acquired. */
export interface DynamicPreviewClick {
  enabled(): boolean;
  beatsPerBar: number;
  /** Absolute score beat at note-clock origin, including a seek/pause offset. */
  originBeat: number;
}

export interface PreviewAudioClock {
  now(): number;
  /** The context's own time, without Tone's scheduling lookahead: the first note can start at once. */
  immediate(): number;
}

const PREVIEW_RELEASE_TAIL_MS = 1_100;
/** V431f B-3: above this rate the samples are decoded at 48 kHz, so a 96 kHz device shares one cache. */
const DECODE_SAMPLE_RATE = 48_000;

interface DecodeContext { readonly sampleRate: number; decodeAudioData(bytes: ArrayBuffer): Promise<AudioBuffer> }

function decodeRateFor(context: DecodeContext): number {
  return context.sampleRate > DECODE_SAMPLE_RATE && typeof OfflineAudioContext !== "undefined"
    ? DECODE_SAMPLE_RATE
    : context.sampleRate;
}

async function decodeSample(context: DecodeContext, bytes: ArrayBuffer): Promise<AudioBuffer> {
  const rate = decodeRateFor(context);
  if (rate !== context.sampleRate) {
    const offline = new OfflineAudioContext(2, 1, rate);
    return offline.decodeAudioData(bytes.slice(0));
  }
  return context.decodeAudioData(bytes);
}

let lastPreviewStartInfo: PreviewStartInfo | undefined;

/** V431o: a screen's own playback start, delivered when that playback announces itself. */
type PreviewStartListener = (info: PreviewStartInfo | undefined) => void;
const previewStartListeners = new Set<PreviewStartListener>();

/**
 * V431o: listen for the booking time of each playback as it starts. A screen keeps the info only when its
 * own source is the one starting, so another screen's older start can never be read later.
 */
export function subscribePreviewStart(listener: PreviewStartListener): () => void {
  previewStartListeners.add(listener);
  return () => { previewStartListeners.delete(listener); };
}

/** V431f A-2: the info of the last start, for callers the controller cannot carry it through. */
export function getLastPreviewStartInfo(): PreviewStartInfo | undefined {
  return lastPreviewStartInfo;
}

/**
 * V433 FIX1: read-only, for the hands-on measurement of the real app (`check` EXE): the booked first note and
 * the delay the screen holds the line back by. It exposes nothing that changes a sound or a saved value.
 */
if (typeof window !== "undefined") {
  (window as unknown as {
    __lvPreviewStart?: () => { audioStartTime?: number; audibleDelaySeconds?: number } | undefined;
  }).__lvPreviewStart = () => getLastPreviewStartInfo();
}

/**
 * V431g: is a sound still on its way out? A retiring or fading instrument, or the current one inside its last
 * note plus the release tail, means the next first note must keep the scheduler lookahead so the two do not cut.
 */
export function previewIsSounding(): boolean {
  if (retiringInstruments.size > 0 || fadingInstruments.length > 0) return true;
  if (instrument === undefined || instrumentLastNoteEndSeconds === undefined) return false;
  return immediateAudioTime() < instrumentLastNoteEndSeconds + PREVIEW_RELEASE_TAIL_MS / 1000;
}

/** The booking time of the first note of a playback that starts now. */
function firstNoteStartTime(audioClock: PreviewAudioClock): number {
  if (audioClock !== toneAudioClock || previewIsSounding()) return audioClock.now();
  return immediateAudioTime() + FIRST_NOTE_LEAD_SECONDS;
}

function announceStart(callbacks: PreviewLifecycleCallbacks, audioStartTime?: number): void {
  const info: PreviewStartInfo | undefined = audioStartTime === undefined
    ? undefined
    : { audioStartTime, audibleDelaySeconds: audibleDelaySecondsFor(audioStartTime) };
  lastPreviewStartInfo = info;
  for (const listener of [...previewStartListeners]) listener(info);
  // Fixture builds: a measurement needs to see the booking time the screen follows.
  if (import.meta.env.VITE_P527_E2E_FIXTURE === "1" && typeof window !== "undefined") {
    const scope = window as typeof window & { __lvPreviewStartInfo?: PreviewStartInfo; __lvStartCount?: number; __lvStartAt?: number[] };
    scope.__lvPreviewStartInfo = info;
    // V431z2 §2-1: how many times one ▶ press announces a start (a second play would announce twice).
    scope.__lvStartCount = (scope.__lvStartCount ?? 0) + 1;
    scope.__lvStartAt = [...(scope.__lvStartAt ?? []), audioStartTime ?? -1];
  }
  callbacks.onStarted?.(info);
}

/** V431f B-1: decode the chosen sound while the player is idle (the play path retries on failure). */
export function warmPreviewSound(sound: PreviewSound): void {
  try {
    const context = Tone.getContext();
    const work = sound === "piano" ? getPianoBuffers(context) : getElectricPianoBuffers(context);
    void work.catch(() => undefined);
    if (sound === "electric-piano") ensureElectricLfo(context);
  } catch {
    // The play path reports as before.
  }
}

const PIANO_SAMPLE_FILES = {
  A0: "A0.mp3",
  C1: "C1.mp3",
  C2: "C2.mp3",
  C3: "C3.mp3",
  C4: "C4.mp3",
  C5: "C5.mp3",
  C6: "C6.mp3",
  C7: "C7.mp3",
} as const;

export interface ElectricPianoVelocityPoint {
  readonly velocity: number;
  readonly level_db: number;
}

interface ElectricPianoMapping {
  readonly keys: readonly number[];
  readonly layers: readonly number[];
  readonly velocityTable: readonly ElectricPianoVelocityPoint[];
}

const ELECTRIC_PIANO_MAPPING = electricPianoMapping as ElectricPianoMapping;
/** The layer samples written for this velocity (MIDI velocities 40, 64, 92 and 118). */
export const ELECTRIC_PIANO_LAYERS = ELECTRIC_PIANO_MAPPING.layers;
/** Measured loudness of the instrument at four velocities; the gaps between them are filled in. */
export const ELECTRIC_PIANO_VELOCITY_TABLE = ELECTRIC_PIANO_MAPPING.velocityTable;

/**
 * A MIDI velocity in 1..127. A 0..1 value is what the preview API takes and is scaled; a value
 * above 1 is already MIDI. Both ends are held instead of being allowed out of range.
 */
export function electricPianoVelocity(value: number): number {
  if (!Number.isFinite(value)) return 1;
  const midi = value <= 1 ? Math.round(value * 127) : Math.round(value);
  return Math.min(127, Math.max(1, midi));
}

/**
 * The layer whose samples are played: the nearest layer to the velocity (V431j: so 30 -> 40, 64 -> 64,
 * 100 -> 92 and 127 -> 118). A tie stays with the softer layer.
 */
export function toneLayerFor(
  velocity: number,
  layers: readonly number[] = ELECTRIC_PIANO_LAYERS,
): number {
  const midi = electricPianoVelocity(velocity);
  const ordered = [...layers].sort((left, right) => left - right);
  let best = ordered[0] ?? midi;
  for (const layer of ordered) {
    if (Math.abs(layer - midi) < Math.abs(best - midi)) best = layer;
  }
  return best;
}

/**
 * The instrument's level in dB at a velocity. The `velocityTable` points are joined by straight
 * lines; below the first point the line through the first two points is continued.
 */
export function toneLevelDbFor(
  velocity: number,
  table: readonly ElectricPianoVelocityPoint[] = ELECTRIC_PIANO_VELOCITY_TABLE,
): number {
  const midi = electricPianoVelocity(velocity);
  const points = [...table].sort((left, right) => left.velocity - right.velocity);
  const first = points[0];
  if (!first) return 0;
  if (midi <= first.velocity) {
    const second = points[1];
    if (!second || second.velocity === first.velocity) return first.level_db;
    const slope = (second.level_db - first.level_db) / (second.velocity - first.velocity);
    return first.level_db + (midi - first.velocity) * slope;
  }
  for (let index = 1; index < points.length; index += 1) {
    const upper = points[index]!;
    if (midi <= upper.velocity) {
      const lower = points[index - 1]!;
      const ratio = (midi - lower.velocity) / (upper.velocity - lower.velocity);
      return lower.level_db + ratio * (upper.level_db - lower.level_db);
    }
  }
  return points[points.length - 1]!.level_db;
}

/**
 * The velocity to play a layer at so that the note comes out at the played velocity's level:
 * the difference between the two levels, in dB, turned back into a linear gain. Never above 1.
 */
export function toneGainFor(
  velocity: number,
  layer: number,
  table: readonly ElectricPianoVelocityPoint[] = ELECTRIC_PIANO_VELOCITY_TABLE,
): number {
  const gain = 10 ** ((toneLevelDbFor(velocity, table) - toneLevelDbFor(layer, table)) / 20);
  return Number.isFinite(gain) ? Math.min(1, Math.max(0, gain)) : 1;
}

/**
 * V433 B1: the decoded samples a sound plays (the cache its instrument uses, nothing is decoded again), by MIDI key;
 * the electric piano's at one velocity layer. The Voicing Loop adds them up to know how loud a card's chord will be.
 */
export async function previewSoundSamples(sound: PreviewSound, layer: number): Promise<ReadonlyMap<number, AudioBuffer>> {
  const context = Tone.getContext();
  if (sound === "piano") {
    const buffers = await getPianoBuffers(context);
    return new Map(Object.entries(buffers).map(([note, buffer]) => [Tone.Frequency(note).toMidi(), buffer]));
  }
  const buffers = await getElectricPianoBuffers(context);
  return new Map(ELECTRIC_PIANO_MAPPING.keys.flatMap((key) => {
    const buffer = buffers[`${key}-${layer}`];
    return buffer ? [[key, buffer] as const] : [];
  }));
}

let instrument: PreviewInstrument | undefined;
let instrumentSound: MidiPreviewSound | undefined;
// V431r A: one slow LFO, running for the app's lifetime; each instrument has its own Panner and eases the
// modulation in, so the note's attack starts centred and never lands on a hard-panned gain.
let electricLfo: Tone.LFO | undefined;
let electricLfoContext: ReturnType<typeof Tone.getContext> | undefined;
let electricLfoStartSeconds = 0;
const ELECTRIC_LFO = { frequency: 3.3, depth: 0.4 } as const;
let instrumentHasScheduledAudioEvents = false;
/** V431g: the audio time the last booked note ends, and the instrument it was booked on. */
let instrumentLastNoteEndSeconds: number | undefined;
/** V431g: the first note starts as soon as it can when nothing overlaps it, and keeps the lookahead when something does. */
const FIRST_NOTE_LEAD_SECONDS = 0.015;
/**
 * V431-C: a timeline chord after the first is handed to the instrument this long before its booked time. A timer
 * that woke at the booked time itself reached the audio thread late now and then, and Web Audio then starts the
 * sample part-way in at full gain (a step at the chord change). The booked time does not move.
 */
const TIMELINE_HANDOFF_LEAD_MS = 150;
const retiringInstruments = new Map<
  PreviewInstrument,
  ReturnType<typeof globalThis.setTimeout>
>();
/** The gain at the very end of each instrument's chain (after its effects): what is brought down when the instrument is stopped. */
const instrumentOutputs = new WeakMap<PreviewInstrument, Tone.Gain>();
/** Instruments that have been stopped and are fading out before they are thrown away (at most MAX_FADING_INSTRUMENTS). */
const fadingInstruments: Array<{ instrument: PreviewInstrument; timer: ReturnType<typeof globalThis.setTimeout> }> = [];
let scheduledTimers: ReturnType<typeof globalThis.setTimeout>[] = [];
let previewGeneration = 0;
let activeSession: PreviewSession | undefined;
let activeDynamicTempo: {
  session: PreviewSession;
  setBpm: (bpm: number) => void;
  beatAt: (contextTime: number) => number;
} | undefined;

interface PreviewSession {
  id: number;
  callbacks: PreviewLifecycleCallbacks;
  ended: boolean;
  disposeClick?: () => void;
}

export async function previewChord(
  symbol: ChordSymbol,
  sound: PreviewSound = "electric-piano",
  callbacks: PreviewLifecycleCallbacks = {},
  explicitMidiNotes?: readonly number[],
): Promise<void> {
  const session = beginPreview(callbacks);
  const target = await preparePreviewAudio(sound, session);
  if (!target || !isActive(session)) {
    return;
  }

  const notes = (explicitMidiNotes ?? voiceChordForPreview(symbol).notes).map(midiToNoteName);
  // V431h: the same booking rule as V431g's note playback, so the screens can follow the sound.
  const startedAt = firstNoteStartTime(toneAudioClock);
  announceStart(callbacks, startedAt);
  target.triggerAttackRelease(notes, 1.35, startedAt, 0.72);
  // P26 R8: the note is scheduled, so a stop must fade the output instead of releasing the shared synth.
  instrumentHasScheduledAudioEvents = true;
  scheduledTimers.push(
    globalThis.setTimeout(() => finishPreview(session, "completed"), 1_350 + PREVIEW_RELEASE_TAIL_MS),
  );
}

export async function previewChordTimeline(
  timeline: readonly ChordTimelineItem[],
  bpm = 96,
  sound: PreviewSound = "electric-piano",
  callbacks: PreviewLifecycleCallbacks = {},
  beatsPerBar = 4,
  explicitMidiNotesByEventId?: Readonly<Record<string, readonly number[]>>,
): Promise<void> {
  // V434-R1 H-17: a bad tempo or meter turns every delay into NaN/Infinity and starts every chord at once.
  if (!Number.isFinite(bpm) || bpm <= 0 || !Number.isFinite(beatsPerBar) || beatsPerBar <= 0) return;
  const ordered = [...timeline].sort(
    (left, right) =>
      absoluteBeat(left.bar, left.beat, beatsPerBar) - absoluteBeat(right.bar, right.beat, beatsPerBar),
  );
  const session = beginPreview(callbacks);
  if (ordered.length === 0) {
    finishPreview(session, "completed");
    return;
  }

  const target = await preparePreviewAudio(sound, session);
  if (!target || !isActive(session)) {
    return;
  }

  const beatSeconds = 60 / bpm;
  // V431h: one booking time for the whole timeline; every later chord is placed from it (not `Tone.now()`,
  // which would add the scheduler's lookahead again at each timer).
  const startedAt = firstNoteStartTime(toneAudioClock);
  instrumentHasScheduledAudioEvents = true;

  const firstBeat = absoluteBeat(ordered[0].bar, ordered[0].beat, beatsPerBar);
  let completionDelayMs = 0;
  for (const item of ordered) {
    const delayMs = Math.max(
      0,
      (absoluteBeat(item.bar, item.beat, beatsPerBar) - firstBeat) * beatSeconds * 1000,
    );
    // V420-UI-3: each chord sounds to the next one (no 10% gap).
    const durationSeconds = Math.max(0.4, item.durationBeats * beatSeconds);
    completionDelayMs = Math.max(completionDelayMs, delayMs + durationSeconds * 1000);
    const notes = previewNotesOfTimelineItem(item, explicitMidiNotesByEventId).map(midiToNoteName);
    // V431-B: the first chord is booked at once. Through a timer it reached the audio thread up to 15 ms late, after
    // its booking time, and Web Audio then starts the sample part-way in at full gain: a step.
    if (delayMs === 0) {
      target.triggerAttackRelease(notes, durationSeconds, startedAt, 0.7);
      continue;
    }
    scheduledTimers.push(
      globalThis.setTimeout(() => {
        if (isActive(session)) {
          target.triggerAttackRelease(notes, durationSeconds, startedAt + delayMs / 1000, 0.7);
        }
      }, Math.max(0, delayMs - TIMELINE_HANDOFF_LEAD_MS)),
    );
  }
  // V431-B: the screens are told after the first chord is booked, so their work never delays it.
  announceStart(callbacks, startedAt);
  scheduledTimers.push(
    globalThis.setTimeout(
      () => finishPreview(session, "completed"),
      completionDelayMs + PREVIEW_RELEASE_TAIL_MS,
    ),
  );
}

export async function previewMidiNotes(
  notes: readonly MidiPreviewNote[],
  bpm = 96,
  sound: MidiPreviewSound = "electric-piano",
  callbacks: PreviewLifecycleCallbacks = {},
  audioClock: PreviewAudioClock = toneAudioClock,
  options: { readonly dynamicTempo?: boolean; readonly click?: DynamicPreviewClick } = {},
): Promise<void> {
  // V432 review #19: a BPM that is not a finite number cannot be made playable; nothing is played (its window
  // timer never reached the notes and ran for ever).
  const ordered = (Number.isFinite(bpm) ? [...notes] : [])
    .filter((note) =>
      Number.isFinite(note.startBeat)
      && Number.isFinite(note.durationBeats)
      && note.durationBeats > 0)
    .sort((left, right) =>
      left.startBeat - right.startBeat
      || left.pitch - right.pitch
      || left.durationBeats - right.durationBeats);
  const session = beginPreview(callbacks);
  if (!ordered.length) {
    finishPreview(session, "completed");
    return;
  }
  const target = await preparePreviewAudio(sound, session);
  if (!target || !isActive(session)) return;
  if (options.dynamicTempo) {
    scheduleDynamicMidiNotes(ordered, bpm, target, session, callbacks, audioClock, options.click);
    return;
  }

  const beatSeconds = 60 / Math.max(1, bpm);
  // V431g: nothing sounding -> soon; a sound being replaced -> the scheduler's lookahead, as before.
  const startedAt = firstNoteStartTime(audioClock);
  instrumentLastNoteEndSeconds = startedAt
    + Math.max(...ordered.map((note) => note.startBeat * beatSeconds + Math.max(0.05, note.durationBeats * beatSeconds)));
  const lookAheadSeconds = 1.5;
  const schedulerIntervalMs = 200;
  let nextIndex = 0;
  announceStart(callbacks, startedAt);

  const scheduleWindow = () => {
    if (!isActive(session)) return;
    const elapsedSeconds = Math.max(0, audioClock.now() - startedAt);
    const horizonSeconds = elapsedSeconds + lookAheadSeconds;
    while (
      nextIndex < ordered.length
      && ordered[nextIndex].startBeat * beatSeconds <= horizonSeconds
    ) {
      const note = ordered[nextIndex];
      nextIndex += 1;
      target.triggerAttackRelease(
        midiToNoteName(note.pitch),
        Math.max(0.05, note.durationBeats * beatSeconds),
        startedAt + note.startBeat * beatSeconds,
        normalizeMidiVelocity(note.velocity),
      );
      instrumentHasScheduledAudioEvents = true;
    }
    if (nextIndex < ordered.length) {
      scheduledTimers.push(globalThis.setTimeout(
        scheduleWindow,
        schedulerIntervalMs,
      ));
      return;
    }
    const lastEndSeconds = ordered.reduce(
      (maximum, note) => Math.max(
        maximum,
        (note.startBeat + note.durationBeats) * beatSeconds,
      ),
      0,
    );
    scheduledTimers.push(globalThis.setTimeout(
      () => finishPreview(session, "completed"),
      Math.max(0, (startedAt + lastEndSeconds - audioClock.now()) * 1000) + PREVIEW_RELEASE_TAIL_MS,
    ));
  };
  scheduleWindow();
}

/** Live BPM changes preserve the current instrument and sounding notes. */
export function setPreviewMidiNotesBpm(bpm: number): boolean {
  if (!Number.isFinite(bpm) || bpm <= 0 || !activeDynamicTempo
    || !isActive(activeDynamicTempo.session)) return false;
  activeDynamicTempo.setBpm(bpm);
  return true;
}

/** Read the active scheduler with the output device's clock, which can lag behind a recent BPM edit. */
export function getPreviewMidiNotesBeatAt(contextTime: number): number | undefined {
  if (!Number.isFinite(contextTime) || !activeDynamicTempo || !isActive(activeDynamicTempo.session)) return undefined;
  return activeDynamicTempo.beatAt(contextTime);
}

function scheduleDynamicMidiNotes(
  ordered: readonly MidiPreviewNote[], initialBpm: number, target: PreviewInstrument,
  session: PreviewSession, callbacks: PreviewLifecycleCallbacks, audioClock: PreviewAudioClock,
  click?: DynamicPreviewClick,
): void {
  let bpm = Math.max(1, initialBpm);
  // The dynamic tempo re-anchors on every change; its tests keep the scheduler clock.
  let anchorSeconds = audioClock.now();
  instrumentLastNoteEndSeconds = anchorSeconds + Math.max(0, ordered.reduce(
    (latest, note) => Math.max(latest, note.startBeat + note.durationBeats), 0)) * 60 / Math.max(1, initialBpm);
  let anchorBeat = 0;
  let nextIndex = 0;
  const canReleaseByNote = Boolean(target.triggerAttack && target.triggerRelease);
  const events = canReleaseByNote ? ordered.flatMap(note => [
    { beat: note.startBeat, kind: "attack" as const, note },
    { beat: note.startBeat + note.durationBeats, kind: "release" as const, note },
  ]).sort((left, right) => left.beat - right.beat
    || (left.kind === "release" ? -1 : 1) - (right.kind === "release" ? -1 : 1)
    || left.note.pitch - right.note.pitch) : ordered.map(note => ({
      beat: note.startBeat, kind: "attack" as const, note,
    }));
  const lastEndBeat = ordered.reduce((latest, note) => Math.max(latest,
    note.startBeat + note.durationBeats), 0);
  const beatAt = (seconds: number) => anchorBeat + Math.max(0, seconds - anchorSeconds) * bpm / 60;
  // Playback schedules ahead of the device. Historical anchors keep the display on the
  // audible side of a change until the output timestamp crosses it.
  const anchors = [{ seconds: anchorSeconds, beat: anchorBeat, bpm }];
  activeDynamicTempo = {
    session,
    beatAt(seconds) {
      let low = 0;
      let high = anchors.length;
      while (low + 1 < high) {
        const middle = (low + high) >>> 1;
        if (anchors[middle]!.seconds <= seconds) low = middle;
        else high = middle;
      }
      const anchor = anchors[low]!;
      return anchor.beat + Math.max(0, seconds - anchor.seconds) * anchor.bpm / 60;
    },
    setBpm(next) {
      if (next === bpm) return;
      const seconds = Math.max(anchorSeconds, audioClock.now());
      anchorBeat = beatAt(seconds);
      anchorSeconds = seconds;
      bpm = Math.max(1, next);
      const anchor = { seconds, beat: anchorBeat, bpm };
      if (anchors[anchors.length - 1]!.seconds === seconds) anchors[anchors.length - 1] = anchor;
      else anchors.push(anchor);
    },
  };
  let clickInstrument: Tone.Synth | undefined;
  let nextClick = click ? Math.ceil(click.originBeat - 1e-8) - click.originBeat : 0;
  if (click) session.disposeClick = () => clickInstrument?.dispose();
  announceStart(callbacks, anchorSeconds);
  const scheduleWindow = () => {
    if (!isActive(session)) return;
    const seconds = audioClock.now();
    const currentBeat = beatAt(seconds);
    const horizonBeat = currentBeat + 0.09 * bpm / 60;
    while (nextIndex < events.length && events[nextIndex]!.beat <= horizonBeat) {
      const event = events[nextIndex++]!;
      const scheduledSeconds = anchorSeconds + (event.beat - anchorBeat) * 60 / bpm;
      const noteName = midiToNoteName(event.note.pitch);
      if (event.kind === "release") {
        target.triggerRelease?.(noteName, scheduledSeconds);
      } else if (canReleaseByNote) {
        target.triggerAttack?.(noteName, scheduledSeconds, normalizeMidiVelocity(event.note.velocity));
        instrumentHasScheduledAudioEvents = true;
      } else {
        target.triggerAttackRelease(noteName,
          Math.max(0.05, event.note.durationBeats * 60 / bpm), scheduledSeconds,
          normalizeMidiVelocity(event.note.velocity));
        instrumentHasScheduledAudioEvents = true;
      }
    }
    if (click) {
      while (nextClick < lastEndBeat && nextClick <= horizonBeat) {
        const at = nextClick++;
        if (!click.enabled() || at < currentBeat - 0.12) continue;
        if (!clickInstrument) {
          clickInstrument = new Tone.Synth({
            oscillator: { type: "sine" },
            envelope: { attack: 0.001, decay: 0.035, sustain: 0, release: 0.015 },
          }).connect(getAppBus());
          clickInstrument.volume.value = -18;
        }
        const inBar = (click.originBeat + at) % click.beatsPerBar;
        const time = anchorSeconds + (at - anchorBeat) * 60 / bpm;
        clickInstrument.triggerAttackRelease(Math.abs(inBar) < 1e-7 ? "C6" : "C5", 0.04, time);
      }
    }
    if (currentBeat >= lastEndBeat) {
      scheduledTimers.push(globalThis.setTimeout(
        () => finishPreview(session, "completed"), PREVIEW_RELEASE_TAIL_MS));
      return;
    }
    const timer = globalThis.setTimeout(() => {
      const index = scheduledTimers.indexOf(timer);
      if (index >= 0) scheduledTimers.splice(index, 1);
      scheduleWindow();
    }, 30);
    scheduledTimers.push(timer);
  };
  scheduleWindow();
}

export function stopPreview(fadeSeconds = PREVIEW_STOP_FADE_SECONDS): void {
  activeDynamicTempo = undefined;
  previewGeneration += 1;
  clearScheduledTimers();
  if (instrumentHasScheduledAudioEvents) {
    fadeOutPreviewInstrument(fadeSeconds);
  } else {
    releasePreviewInstrument();
  }
  if (activeSession) {
    finishPreview(activeSession, "stopped", true);
  }
}

function beginPreview(callbacks: PreviewLifecycleCallbacks): PreviewSession {
  stopPreview();
  const session = { id: previewGeneration, callbacks, ended: false };
  activeSession = session;
  return session;
}

function isActive(session: PreviewSession): boolean {
  return activeSession === session
    && previewGeneration === session.id
    && !session.ended;
}

function finishPreview(
  session: PreviewSession,
  reason: PreviewEndReason,
  forced = false,
): void {
  if (session.ended || (!forced && !isActive(session))) {
    return;
  }
  if (activeDynamicTempo?.session === session) activeDynamicTempo = undefined;
  session.disposeClick?.();
  if (reason === "completed") {
    clearScheduledTimers();
    disposePreviewInstrument();
  }
  session.ended = true;
  if (activeSession === session) {
    activeSession = undefined;
  }
  session.callbacks.onEnded?.(reason);
}

function clearScheduledTimers(): void {
  for (const timer of scheduledTimers) {
    globalThis.clearTimeout(timer);
  }
  scheduledTimers = [];
}

function disposePreviewInstrument(): void {
  if (!instrument) return;
  cancelInstrumentRetirement(instrument);
  instrument.releaseAll();
  disposeWithOutput(instrument);
  instrument = undefined;
  instrumentSound = undefined;
  instrumentHasScheduledAudioEvents = false;
}

/** The instrument and the gain at the end of its chain, which this module made for it. */
function disposeWithOutput(target: PreviewInstrument): void {
  target.dispose();
  instrumentOutputs.get(target)?.dispose();
  instrumentOutputs.delete(target);
}

function ensureElectricLfo(context: ReturnType<typeof Tone.getContext>): Tone.LFO {
  if (electricLfo && electricLfoContext === context) return electricLfo;
  electricLfo?.dispose();
  electricLfoStartSeconds = Tone.immediate();
  electricLfo = new Tone.LFO({ frequency: ELECTRIC_LFO.frequency, min: -ELECTRIC_LFO.depth, max: ELECTRIC_LFO.depth }).start(electricLfoStartSeconds);
  electricLfoContext = context;
  return electricLfo;
}

/**
 * V433 B2: where the electric piano's pan is at an audio time of the current context (the shared LFO's sine; an
 * instrument's first 0.1 s eases in, so it is nearer the centre then). Undefined before the LFO runs.
 */
export function electricPianoPanAt(seconds: number): number | undefined {
  if (!electricLfo || electricLfoContext !== Tone.getContext()) return undefined;
  return ELECTRIC_LFO.depth * Math.sin(2 * Math.PI * ELECTRIC_LFO.frequency * (seconds - electricLfoStartSeconds));
}

/**
 * A stop that has to throw the instrument away (notes are scheduled for later, and nothing but disposing cancels them) must not
 * cut a sounding note in the middle of its wave: that is heard as a click. The output gain is brought to zero over
 * PREVIEW_STOP_FADE_SECONDS, the instrument is let go of at once (the next preview starts with a new one), and a timer
 * (not the audio clock, which may have stopped) throws the old one away PREVIEW_STOP_RETIRE_MS later.
 */
function fadeOutPreviewInstrument(fadeSeconds: number): void {
  if (!instrument) return;
  const retired = instrument;
  cancelInstrumentRetirement(retired);
  instrument = undefined;
  instrumentSound = undefined;
  instrumentHasScheduledAudioEvents = false;
  const output = instrumentOutputs.get(retired);
  if (!output) {
    retired.releaseAll();
    disposeWithOutput(retired);
    return;
  }
  const now = Tone.immediate();
  // V450-REL: the audio thread can advance a render quantum between reading
  // currentTime and receiving the ramp. A late ramp skips its first samples
  // and steps the gain. Book two quanta ahead, keeping the original end time.
  const duration = Math.max(0.005, fadeSeconds);
  const lead = Math.min(2 * output.blockTime, duration / 2);
  const start = now + lead;
  rampOutputGain(output, 0, start, now + duration, true);
  retired.releaseAll(start);
  const fading = {
    instrument: retired,
    timer: globalThis.setTimeout(() => disposeFadingInstrument(fading), PREVIEW_STOP_RETIRE_MS),
  };
  fadingInstruments.push(fading);
  // a burst of stops: only so many may be fading at once
  while (fadingInstruments.length > MAX_FADING_INSTRUMENTS) disposeFadingInstrument(fadingInstruments[0]!);
}

function disposeFadingInstrument(fading: { instrument: PreviewInstrument; timer: ReturnType<typeof globalThis.setTimeout> }): void {
  globalThis.clearTimeout(fading.timer);
  const index = fadingInstruments.indexOf(fading);
  if (index >= 0) fadingInstruments.splice(index, 1);
  disposeWithOutput(fading.instrument);
}

function releasePreviewInstrument(): void {
  if (!instrument || retiringInstruments.has(instrument)) return;
  const releasedInstrument = instrument;
  releasedInstrument.releaseAll();
  retiringInstruments.set(
    releasedInstrument,
    globalThis.setTimeout(() => {
      retiringInstruments.delete(releasedInstrument);
      disposeWithOutput(releasedInstrument);
      if (instrument === releasedInstrument) {
        instrument = undefined;
        instrumentSound = undefined;
        instrumentHasScheduledAudioEvents = false;
      }
    }, PREVIEW_RELEASE_TAIL_MS),
  );
}

function cancelInstrumentRetirement(target: PreviewInstrument): void {
  const timer = retiringInstruments.get(target);
  if (timer === undefined) return;
  globalThis.clearTimeout(timer);
  retiringInstruments.delete(target);
}

async function preparePreviewAudio(
  sound: MidiPreviewSound,
  session: PreviewSession,
): Promise<PreviewInstrument | undefined> {
  try {
    await Tone.start();
    if (!isActive(session)) {
      return undefined;
    }

    if (instrument && instrumentSound === sound && sound !== "piano") {
      cancelInstrumentRetirement(instrument);
      return instrument;
    }


    // V433 FIX1 §4: the preview's own output gain feeds the app bus (never the destination directly).
    const output = new Tone.Gain(1).connect(getAppBus());
    let nextInstrument: PreviewInstrument;
    try {
      nextInstrument = sound === "piano" || sound === "electric-piano"
        ? await createPreviewInstrument(sound, output)
        : sound === "clean-bass"
          ? createCleanBassInstrument(output)
          : sound === "singing-reference"
            ? createSingingReferenceInstrument(output)
            : sound === "freepats-finger-bass"
              ? await createFreepatsBassInstrument("finger", { output })
              : sound === "freepats-picked-bass"
                ? await createFreepatsBassInstrument("pick", { output })
                : await createElectricPianoInstrument(output);
    } catch (error) {
      output.dispose();
      throw error;
    }
    if (!isActive(session)) {
      nextInstrument.dispose();
      output.dispose();
      return undefined;
    }

    instrumentOutputs.set(nextInstrument, output);
    instrument = nextInstrument;
    instrumentLastNoteEndSeconds = undefined;
    instrumentSound = sound;
    instrumentHasScheduledAudioEvents = false;
    return instrument;
  } catch (error) {
    if (isActive(session)) {
      stopPreview();
    }
    throw error;
  }
}

// The module owns one immutable decoded sample set, not an idle instrument. A
// stopped view may finish warming it; it cannot adopt a cancelled preview session.
const PIANO_CACHE_MAX_BYTES = 50 * 1024 * 1024;
type PianoBuffers = Record<string, AudioBuffer>;
type PianoContext = ReturnType<typeof Tone.getContext>;
let pianoCache: { context: PianoContext; key: string; buffers: PianoBuffers } | undefined;
let pianoLoading: {
  context: PianoContext;
  key: string;
  result: Promise<PianoBuffers>;
  settled: Promise<void>;
} | undefined;
let pianoCacheContext: PianoContext | undefined;

function clearClosedPianoCache(): void {
  if (pianoCacheContext?.state === "closed") pianoCache = undefined;
}

async function getPianoBuffers(context: PianoContext): Promise<PianoBuffers> {
  const urls = Object.fromEntries(
    Object.entries(PIANO_SAMPLE_FILES).map(([note, fileName]) => {
      const url = bundledPianoSamples[`./assets/salamander-piano/${fileName}`];
      if (!url) {
        throw new Error(`Bundled Salamander piano sample is missing: ${fileName}`);
      }
      return [note, url];
    }),
  );
  // Vite's asset URLs include the content version in production. Context identity
  // and rate are explicit: never publish a decode from a replaced context.
  const key = JSON.stringify([decodeRateFor(context), urls]);
  const isCurrent = () => Tone.getContext() === context && context.state !== "closed";
  if (!isCurrent()) throw new Error("Piano audio context changed during loading.");
  if (pianoCacheContext !== context) {
    pianoCacheContext?.off("statechange", clearClosedPianoCache);
    pianoCacheContext = context;
    context.on("statechange", clearClosedPianoCache);
    pianoCache = undefined;
  }
  if (pianoCache?.context === context && pianoCache.key === key) return pianoCache.buffers;
  if (pianoLoading) {
    if (pianoLoading.context === context && pianoLoading.key === key) return pianoLoading.result;
    // decodeAudioData is not abortable. Serialize replacement/retry against the
    // actual work, including work remaining after a public timeout.
    await waitForPianoLoadRetirement(pianoLoading.settled);
    return getPianoBuffers(context);
  }
  const controller = new AbortController();
  let expired = false;
  let timer: ReturnType<typeof globalThis.setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = globalThis.setTimeout(() => {
      expired = true;
      controller.abort();
      reject(new Error("Piano samples did not load before timeout."));
    }, 6_000);
  });
  const work = (async () => {
    // allSettled prevents a failed sample from releasing the single-flight slot
    // while other decodes are still in progress.
    const results = await Promise.allSettled(Object.entries(urls).map(async ([note, url]) => {
      const response = await fetch(url, { signal: controller.signal });
      if (!response.ok) throw new Error("Bundled piano sample could not be loaded.");
      const bytes = await response.arrayBuffer();
      if (controller.signal.aborted) throw new Error("Piano sample loading cancelled.");
      return [note, await decodeSample(context, bytes)] as const;
    }));
    const buffers: PianoBuffers = {};
    for (const result of results) {
      if (result.status === "rejected") throw result.reason;
      buffers[result.value[0]] = result.value[1];
    }
    if (expired || !isCurrent()) throw new Error("Piano audio context changed during loading.");
    const bytes = Object.values(buffers).reduce((sum, buffer) =>
      sum + buffer.length * buffer.numberOfChannels * Float32Array.BYTES_PER_ELEMENT, 0);
    // At 48 kHz the existing assets use 47.2 MiB. Higher-rate contexts may
    // exceed the cache budget: keep legacy playback working without retaining
    // an oversized idle cache. Active Sampler memory is separately owned.
    if (bytes <= PIANO_CACHE_MAX_BYTES) pianoCache = { context, key, buffers };
    return buffers;
  })();
  const result = Promise.race([work, timeout]);
  const loading = { context, key, result, settled: Promise.resolve() };
  // V434-R1 M-08: a timed-out load frees the single-flight slot at once; a decode that never settles must not
  // keep every later attempt waiting on retired work.
  void result.catch(() => {
    if (pianoLoading === loading) pianoLoading = undefined;
  });
  loading.settled = work.then(() => {}, () => {}).finally(() => {
    globalThis.clearTimeout(timer);
    if (pianoLoading === loading) pianoLoading = undefined;
  });
  pianoLoading = loading;
  return result;
}

async function waitForPianoLoadRetirement(settled: Promise<void>): Promise<void> {
  let timer: ReturnType<typeof globalThis.setTimeout> | undefined;
  try {
    await Promise.race([settled, new Promise<never>((_, reject) => {
      timer = globalThis.setTimeout(() => reject(new Error("Previous piano decode did not finish before timeout.")), 6_000);
    })]);
  } finally {
    globalThis.clearTimeout(timer);
  }
}

// The same shape as the piano's cache: one immutable decoded set for the context it was
// decoded on. At 48 kHz the 100 samples (25 keys x 4 layers) use 113.2 MiB, so the budget is
// 128 MiB: an idle set is kept at the normal rate and an oversized one is not retained.
const ELECTRIC_PIANO_CACHE_MAX_BYTES = 128 * 1024 * 1024;
const ELECTRIC_PIANO_LOAD_TIMEOUT_MS = 15_000;
// Each task owns one fetch through one complete decode. The 100-sample set must
// not compete with itself for browser requests or native decode resources.
const ELECTRIC_PIANO_CONCURRENT_SAMPLES = 6;
type ElectricPianoBuffers = Record<string, AudioBuffer>;
type ElectricPianoContext = ReturnType<typeof Tone.getContext>;
let electricPianoCache: { context: ElectricPianoContext; key: string; buffers: ElectricPianoBuffers } | undefined;
let electricPianoLoading: {
  context: ElectricPianoContext;
  key: string;
  result: Promise<ElectricPianoBuffers>;
  settled: Promise<void>;
} | undefined;
let electricPianoCacheContext: ElectricPianoContext | undefined;

function clearClosedElectricPianoCache(): void {
  if (electricPianoCacheContext?.state === "closed") electricPianoCache = undefined;
}

function electricPianoSampleUrls(): Record<string, string> {
  const urls: Record<string, string> = {};
  for (const key of ELECTRIC_PIANO_MAPPING.keys) {
    for (const layer of ELECTRIC_PIANO_LAYERS) {
      const fileName = `${key}-${layer}.mp3`;
      const url = bundledElectricPianoSamples[`./assets/electric-piano/${fileName}`];
      if (!url) {
        throw new Error(`Bundled electric piano sample is missing: ${fileName}`);
      }
      urls[`${key}-${layer}`] = url;
    }
  }
  return urls;
}

async function getElectricPianoBuffers(context: ElectricPianoContext): Promise<ElectricPianoBuffers> {
  const urls = electricPianoSampleUrls();
  // Vite's asset URLs include the content version in production. Context identity
  // and rate are explicit: never publish a decode from a replaced context.
  const key = JSON.stringify([decodeRateFor(context), urls]);
  const isCurrent = () => Tone.getContext() === context && context.state !== "closed";
  if (!isCurrent()) throw new Error("Electric piano audio context changed during loading.");
  if (electricPianoCacheContext !== context) {
    electricPianoCacheContext?.off("statechange", clearClosedElectricPianoCache);
    electricPianoCacheContext = context;
    context.on("statechange", clearClosedElectricPianoCache);
    electricPianoCache = undefined;
  }
  if (electricPianoCache?.context === context && electricPianoCache.key === key) return electricPianoCache.buffers;
  if (electricPianoLoading) {
    if (electricPianoLoading.context === context && electricPianoLoading.key === key) {
      return electricPianoLoading.result;
    }
    // decodeAudioData is not abortable. Serialize replacement/retry against the
    // actual work, including work remaining after a public timeout.
    await waitForElectricPianoLoadRetirement(electricPianoLoading.settled);
    return getElectricPianoBuffers(context);
  }
  const controller = new AbortController();
  let expired = false;
  let timer: ReturnType<typeof globalThis.setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = globalThis.setTimeout(() => {
      expired = true;
      controller.abort();
      reject(new Error("Electric piano samples did not load before timeout."));
    }, ELECTRIC_PIANO_LOAD_TIMEOUT_MS);
  });
  const work = (async () => {
    const entries = Object.entries(urls);
    const decoded: Array<AudioBuffer | undefined> = new Array(entries.length);
    const failures = new Map<number, unknown>();
    let nextIndex = 0;
    async function loadSamples(): Promise<void> {
      while (!controller.signal.aborted && nextIndex < entries.length) {
        const index = nextIndex++;
        const [, url] = entries[index]!;
        try {
          const response = await fetch(url, { signal: controller.signal });
          if (!response.ok) throw new Error("Bundled electric piano sample could not be loaded.");
          const bytes = await response.arrayBuffer();
          if (controller.signal.aborted) break;
          decoded[index] = await decodeSample(context, bytes);
        } catch (error) {
          failures.set(index, error);
        }
      }
    }
    // Wait for live decodes even after one fails; the existing cache/single-flight
    // policy must never publish an incomplete or stale sample set.
    await Promise.all(Array.from({ length: Math.min(entries.length, ELECTRIC_PIANO_CONCURRENT_SAMPLES) }, loadSamples));
    if (controller.signal.aborted) throw new Error("Electric piano sample loading cancelled.");
    const buffers: ElectricPianoBuffers = {};
    for (const [index, [sample]] of entries.entries()) {
      if (failures.has(index)) throw failures.get(index);
      const buffer = decoded[index];
      if (!buffer) throw new Error("Bundled electric piano sample could not be decoded.");
      buffers[sample] = buffer;
    }
    if (expired || !isCurrent()) throw new Error("Electric piano audio context changed during loading.");
    const bytes = Object.values(buffers).reduce((sum, buffer) =>
      sum + buffer.length * buffer.numberOfChannels * Float32Array.BYTES_PER_ELEMENT, 0);
    // Higher-rate contexts may exceed the cache budget: playback still works with
    // the decoded set of this instrument, but an oversized idle set is not retained.
    if (bytes <= ELECTRIC_PIANO_CACHE_MAX_BYTES) electricPianoCache = { context, key, buffers };
    return buffers;
  })();
  const result = Promise.race([work, timeout]);
  const loading = { context, key, result, settled: Promise.resolve() };
  // V434-R1 M-08: same as the piano: a timeout frees the slot immediately.
  void result.catch(() => {
    if (electricPianoLoading === loading) electricPianoLoading = undefined;
  });
  loading.settled = work.then(() => {}, () => {}).finally(() => {
    globalThis.clearTimeout(timer);
    if (electricPianoLoading === loading) electricPianoLoading = undefined;
  });
  electricPianoLoading = loading;
  return result;
}

async function waitForElectricPianoLoadRetirement(settled: Promise<void>): Promise<void> {
  let timer: ReturnType<typeof globalThis.setTimeout> | undefined;
  try {
    await Promise.race([settled, new Promise<never>((_, reject) => {
      timer = globalThis.setTimeout(
        () => reject(new Error("Previous electric piano decode did not finish before timeout.")),
        ELECTRIC_PIANO_LOAD_TIMEOUT_MS,
      );
    })]);
  } finally {
    globalThis.clearTimeout(timer);
  }
}

/** The 25 key samples of one layer, as a Sampler's note-name -> buffer map. */
function electricPianoLayerBuffers(
  buffers: ElectricPianoBuffers,
  layer: number,
): Record<string, AudioBuffer> {
  const urls: Record<string, AudioBuffer> = {};
  for (const key of ELECTRIC_PIANO_MAPPING.keys) {
    const buffer = buffers[`${key}-${layer}`];
    if (!buffer) {
      throw new Error(`Bundled electric piano sample is missing: ${key}-${layer}.mp3`);
    }
    urls[midiToNoteName(key)] = buffer;
  }
  return urls;
}

async function createPianoInstrument(output?: Tone.ToneAudioNode): Promise<PreviewInstrument> {
  return createCachedPianoInstrument(output, { release: 1 });
}

/**
 * V431j M2: a Sampler built from the already decoded piano (the same cache the previews use), for the MIDI
 * keyboard monitor as well. The monitor keeps its own release and filters; the decoded samples are shared.
 */
export async function createCachedPianoInstrument(
  output?: Tone.ToneAudioNode,
  options: { readonly release?: number } = {},
): Promise<PreviewInstrument> {
  const context = Tone.getContext();
  const buffers = await getPianoBuffers(context);
  if (Tone.getContext() !== context || context.state === "closed") {
    throw new Error("Piano audio context changed during loading.");
  }
  return wrapInstrument(createSamplerSet(() => {
    const sampler = new Tone.Sampler({
      context,
      urls: buffers,
      release: options.release ?? 1,
    });
    try {
      if (output) sampler.connect(output);
      else sampler.connect(getAppBus());
      return sampler;
    } catch (error) {
      sampler.dispose();
      throw error;
    }
  }));
}

/** The calls the instruments make on one Sampler. */
interface SamplerVoice {
  triggerAttack(notes: string | string[], time?: number, velocity?: number): unknown;
  triggerRelease(notes: string | string[], time?: number): unknown;
  triggerAttackRelease(notes: string | string[], duration: number, time?: number, velocity?: number): unknown;
  releaseAll(time?: number): unknown;
  dispose(): unknown;
}

/** One sound's Samplers, played as one: a release lets go of the oldest strike of that pitch only. */
interface SamplerSet {
  triggerAttack(notes: string | string[], time?: number, velocity?: number): void;
  triggerRelease(notes: string | string[], time?: number): void;
  triggerAttackRelease(notes: string | string[], duration: number, time?: number, velocity?: number): void;
  releaseAll(time?: number): void;
  dispose(): void;
}

/**
 * V431-C: a Tone Sampler's release lets go of every sounding copy of a pitch. A common tone struck again before the
 * old chord's release (a legato change, a re-struck key, a held note in Text playback) was cut with the old one.
 * Here each held strike of a pitch is on a Sampler that holds no other strike of it, and a release lets go of the
 * oldest strike only. A second Sampler is made only when one pitch is held twice; the decoded samples are shared.
 */
export function createSamplerSet(make: () => SamplerVoice): SamplerSet {
  const voices: SamplerVoice[] = [make()];
  /** Per Sampler, the pitches it holds (struck and not yet released). */
  const holding = new Map<SamplerVoice, Set<string>>([[voices[0]!, new Set()]]);
  /** Per pitch, the Samplers of its held strikes, oldest first. */
  const held = new Map<string, SamplerVoice[]>();
  const list = (notes: string | string[]): string[] => (typeof notes === "string" ? [notes] : notes);
  /** The same shape the caller gave: one note stays a string. */
  const shaped = (notes: string | string[], group: string[]): string | string[] => (typeof notes === "string" ? group[0]! : group);
  const free = (note: string): SamplerVoice => {
    const found = voices.find((voice) => !holding.get(voice)!.has(note));
    if (found) return found;
    const voice = make();
    voices.push(voice);
    holding.set(voice, new Set());
    return voice;
  };
  const grouped = (notes: string[], pick: (note: string) => SamplerVoice | undefined): Map<SamplerVoice, string[]> => {
    const groups = new Map<SamplerVoice, string[]>();
    for (const note of notes) {
      const voice = pick(note);
      if (!voice) continue;
      const group = groups.get(voice);
      if (group) group.push(note);
      else groups.set(voice, [note]);
    }
    return groups;
  };
  return {
    triggerAttack(notes, time, velocity) {
      for (const [voice, group] of grouped(list(notes), (note) => {
        const voice = free(note);
        holding.get(voice)!.add(note);
        const queue = held.get(note);
        if (queue) queue.push(voice);
        else held.set(note, [voice]);
        return voice;
      })) voice.triggerAttack(shaped(notes, group), time, velocity);
    },
    triggerRelease(notes, time) {
      for (const [voice, group] of grouped(list(notes), (note) => {
        const voice = held.get(note)?.shift();
        if (voice) holding.get(voice)!.delete(note);
        return voice;
      })) voice.triggerRelease(shaped(notes, group), time);
    },
    triggerAttackRelease(notes, duration, time, velocity) {
      // Never on a Sampler that holds the pitch: its own release would let go of that held strike too.
      for (const [voice, group] of grouped(list(notes), free)) voice.triggerAttackRelease(shaped(notes, group), duration, time, velocity);
    },
    releaseAll(time) {
      for (const voice of voices) voice.releaseAll(time);
      held.clear();
      for (const notes of holding.values()) notes.clear();
    },
    dispose() {
      for (const voice of voices) voice.dispose();
      held.clear();
      holding.clear();
    },
  };
}

/**
 * V431z6 §1 (fixture builds only): every note the preview instrument is asked to play, with the audio time it was
 * asked for. A measurement lines these up with the raw PCM's onsets, so "the app asked for five chords but the
 * recording has four heads" can be told apart from "the app asked for four and the recording has five".
 */
function traceAttack(kind: "attack" | "attackRelease", notes: string | string[], time?: number): void {
  if (import.meta.env.VITE_P527_E2E_FIXTURE !== "1" || typeof window === "undefined") return;
  const scope = window as typeof window & { __lvAttackTrace?: Array<{ kind: string; at: number; notes: string[] }> };
  if (scope.__lvAttackTrace === undefined) scope.__lvAttackTrace = [];
  scope.__lvAttackTrace.push({
    kind,
    at: typeof time === "number" ? time : -1,
    notes: (Array.isArray(notes) ? notes : [notes]).slice(0, 8),
  });
}

function wrapInstrument(source: {
  triggerAttack?(notes: string | string[], time?: number, velocity?: number): unknown;
  triggerRelease?(notes: string | string[], time?: number): unknown;
  triggerAttackRelease(
    notes: string | string[],
    duration: number,
    time?: number,
    velocity?: number,
  ): unknown;
  releaseAll?(time?: number): unknown;
  dispose(): unknown;
}): PreviewInstrument {
  return {
    triggerAttack: source.triggerAttack
      ? (notes, time, velocity) => { traceAttack("attack", notes, time); source.triggerAttack!(notes, time, velocity); }
      : undefined,
    triggerRelease: source.triggerRelease ? (notes, time) => { source.triggerRelease!(notes, time); } : undefined,
    triggerAttackRelease(notes, duration, time, velocity) {
      traceAttack("attackRelease", notes, time);
      source.triggerAttackRelease(notes, duration, time, velocity);
    },
    releaseAll(time) {
      source.releaseAll?.(time);
    },
    dispose() {
      source.dispose();
    },
  };
}

/**
 * V430-FIX1 §1: the electric piano — four velocity layers through one slow auto-pan — made once and
 * shared with the MIDI keyboard monitor, so the keyboard and the previews sound the same and decode the samples
 * once (the decoded set is cached above).
 */
export async function createElectricPianoInstrument(output?: Tone.ToneAudioNode): Promise<PreviewInstrument> {
  const context = Tone.getContext();
  const buffers = await getElectricPianoBuffers(context);
  if (Tone.getContext() !== context || context.state === "closed") {
    throw new Error("Electric piano audio context changed during loading.");
  }

  // V431r A: one shared LFO, one Panner per instrument; the modulation eases in while the first note attacks.
  // V431t §4: no fade on the first attack. A 60 ms ramp on the instrument's first note made the electric piano's
  // attack round (the first chord of a play and the first key of the keyboard), which is a different sound; the
  // sample's own head is kept as it is, and every note goes through the same chain.
  const lfo = ensureElectricLfo(context);
  const panner = new Tone.Panner({ channelCount: 1 });
  const panDepth = new Tone.Gain(0);
  lfo.connect(panDepth);
  panDepth.connect(panner.pan);
  panDepth.gain.linearRampToValueAtTime(1, Tone.immediate() + 0.1);
  const layers = [...ELECTRIC_PIANO_LAYERS].sort((left, right) => left - right);
  const samplers: SamplerSet[] = [];
  try {
    for (const layer of layers) {
      samplers.push(createSamplerSet(() => {
        const sampler = new Tone.Sampler({
          context,
          urls: electricPianoLayerBuffers(buffers, layer),
          // V431-B: the samples begin part-way up their wave (up to 0.2 in the first 32 samples); 2 ms brings every note in from 0.
          attack: 0.002,
          release: 0.25,
        });
        try {
          sampler.connect(panner);
        } catch (error) {
          sampler.dispose();
          throw error;
        }
        return sampler;
      }));
    }
    if (output) panner.connect(output);
    else panner.connect(getAppBus());
  } catch (error) {
    for (const sampler of samplers) sampler.dispose();
    lfo.disconnect(panDepth);
    panDepth.dispose();
    panner.dispose();
    throw error;
  }

  /** V431-C: the layers a note's held strikes were played on, oldest first, so each release goes to its own. */
  const noteLayers = new Map<string, number[]>();
  const noteList = (notes: string | string[]): string[] => (typeof notes === "string" ? [notes] : notes);
  const layerIndexFor = (velocity: number): number => {
    const layer = toneLayerFor(velocity, layers);
    return layers.indexOf(layer);
  };
  const gainFor = (velocity: number, layer: number): number =>
    toneGainFor(velocity, layer, ELECTRIC_PIANO_VELOCITY_TABLE);

  return {
    triggerAttack(notes, time, velocity) {
      const playedAt = velocity ?? 1;
      const index = layerIndexFor(playedAt);
      for (const note of noteList(notes)) {
        const queue = noteLayers.get(note);
        if (queue) queue.push(index);
        else noteLayers.set(note, [index]);
      }
      samplers[index]!.triggerAttack(notes, time, gainFor(playedAt, layers[index]!));
    },
    triggerRelease(notes, time) {
      const byLayer = new Map<number, string[]>();
      for (const note of noteList(notes)) {
        const index = noteLayers.get(note)?.shift();
        if (index === undefined) continue;
        const group = byLayer.get(index);
        if (group) group.push(note);
        else byLayer.set(index, [note]);
      }
      for (const [index, releasedNotes] of byLayer) {
        samplers[index]!.triggerRelease(typeof notes === "string" ? releasedNotes[0]! : releasedNotes, time);
      }
    },
    triggerAttackRelease(notes, duration, time, velocity) {
      const playedAt = velocity ?? 1;
      const index = layerIndexFor(playedAt);
      samplers[index]!.triggerAttackRelease(
        notes,
        duration,
        time,
        gainFor(playedAt, layers[index]!),
      );
    },
    releaseAll(time) {
      noteLayers.clear();
      for (const sampler of samplers) sampler.releaseAll(time);
    },
    dispose() {
      noteLayers.clear();
      for (const sampler of samplers) sampler.dispose();
      lfo.disconnect(panDepth);
      panDepth.dispose();
      panner.dispose();
    },
  };
}

function createCleanBassInstrument(output?: Tone.ToneAudioNode): PreviewInstrument {
  const highpass = new Tone.Filter({ frequency: 32, type: "highpass" });
  const lowpass = new Tone.Filter({
    frequency: 1700,
    type: "lowpass",
    Q: 0.8,
    rolloff: -24,
  });
  const compressor = new Tone.Compressor({ threshold: -20, ratio: 4 });
  const synth = new Tone.PolySynth(Tone.FMSynth, {
    harmonicity: 1,
    modulationIndex: 0.8,
    oscillator: { type: "sine" },
    modulation: { type: "triangle" },
    envelope: {
      attack: 0.004,
      decay: 0.18,
      sustain: 0.58,
      release: 0.22,
    },
    modulationEnvelope: {
      attack: 0.002,
      decay: 0.1,
      sustain: 0.12,
      release: 0.12,
    },
  }).chain(highpass, lowpass, compressor, output ?? getAppBus());
  synth.volume.value = -6;

  return {
    triggerAttackRelease(notes, duration, time, velocity) {
      synth.triggerAttackRelease(notes, duration, time, velocity);
    },
    releaseAll() {
      synth.releaseAll();
    },
    dispose() {
      synth.dispose();
      highpass.dispose();
      lowpass.dispose();
      compressor.dispose();
    },
  };
}

function createSingingReferenceInstrument(output?: Tone.ToneAudioNode): PreviewInstrument {
  const highpass = new Tone.Filter({ frequency: 110, type: "highpass" });
  const lowpass = new Tone.Filter({
    frequency: 4200,
    type: "lowpass",
    Q: 0.45,
    rolloff: -24,
  });
  const synth = new Tone.PolySynth(Tone.Synth, {
    oscillator: { type: "sine" },
    envelope: {
      attack: 0.025,
      decay: 0.12,
      sustain: 0.72,
      release: 0.18,
    },
  }).chain(highpass, lowpass, output ?? getAppBus());
  synth.volume.value = -10;

  return {
    triggerAttackRelease(notes, duration, time, velocity) {
      synth.triggerAttackRelease(notes, duration, time, velocity);
    },
    releaseAll() {
      synth.releaseAll();
    },
    dispose() {
      synth.dispose();
      highpass.dispose();
      lowpass.dispose();
    },
  };
}

function midiToNoteName(note: number): string {
  const names = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  // V434-R1 H-17: a non-finite or out-of-range pitch is clamped, never passed on as "undefinedNaN".
  const safe = Number.isFinite(note) ? Math.max(0, Math.min(127, Math.trunc(note))) : 60;
  const pc = ((safe % 12) + 12) % 12;
  const octave = Math.floor(safe / 12) - 1;
  return `${names[pc]}${octave}`;
}

function normalizeMidiVelocity(value: number): number {
  // V434-R1 H-17: NaN used to pass through and throw in Web Audio.
  if (!Number.isFinite(value)) return 0.8;
  return Math.max(0.05, Math.min(1, value > 1 ? value / 127 : value));
}

const toneAudioClock: PreviewAudioClock = {
  now: () => Tone.now(),
  immediate: () => Tone.immediate(),
};

function absoluteBeat(bar: number, beat: number, beatsPerBar: number): number {
  return (bar - 1) * beatsPerBar + (beat - 1);
}
