import * as Tone from "tone";

/**
 * V433 FIX1 §4: the app's output is split into two buses. Everything the app itself plays (previews, the practice
 * transports, the metronome, the text transport, the chord previews, bass practice and the custom drill) goes through
 * the app bus; only the app's own piano for notes played on a MIDI keyboard (`midiInputPianoMonitor`) goes through the
 * MIDI keyboard bus. Both are one `Gain` each and meet at `Tone.getDestination()`, whose own volume stays at 0 dB, so
 * the two knobs in the header are the only volume controls.
 *
 * The MIDI keyboard bus is placed after the keyboard's soft clip (`midiInputPianoMonitor`), so how strongly a hard
 * strike is held back does not depend on the knob's position.
 *
 * One pair belongs to one audio context: the fixture probes render the same chain inside `Tone.Offline`, and a bus
 * built there must not become the online bus afterwards.
 */

interface BusPair {
  app?: Tone.Gain;
  midi?: Tone.Gain;
}

const pairs = new WeakMap<object, BusPair>();
/** Unit tests that replace the whole `tone` module may offer no context at all. */
let fallbackPair: BusPair | undefined;

function pairForCurrentContext(): BusPair {
  let context: object | undefined;
  try {
    // A test replaces the whole `tone` module and may not offer `getContext` at all.
    const getContext = (Tone as unknown as { getContext?: () => object }).getContext;
    context = typeof getContext === "function" ? getContext.call(Tone) : undefined;
  } catch {
    context = undefined;
  }
  if (!context) {
    fallbackPair ??= {};
    return fallbackPair;
  }
  let pair = pairs.get(context);
  if (!pair) {
    pair = {};
    pairs.set(context, pair);
  }
  return pair;
}

/** The two buses meet at a fixed 0 dB destination: the header's two knobs are the only place a volume is applied. */
function fixDestinationLevel(): void {
  const destination = Tone.getDestination() as unknown as {
    volume?: { value: number };
    mute?: boolean;
  };
  if (destination.volume) destination.volume.value = 0;
  destination.mute = false;
}

function createBus(): Tone.Gain {
  const bus = new Tone.Gain(1);
  bus.connect(Tone.getDestination());
  fixDestinationLevel();
  return bus;
}

/** The bus every app sound goes through (the one the 「アプリの音」 knob controls). */
export function getAppBus(): Tone.Gain {
  const pair = pairForCurrentContext();
  pair.app ??= createBus();
  return pair.app;
}

/** The bus the MIDI keyboard's own piano goes through (the one the 「MIDI 鍵盤の音」 knob controls). */
export function getMidiKeyboardBus(): Tone.Gain {
  const pair = pairForCurrentContext();
  pair.midi ??= createBus();
  return pair.midi;
}
