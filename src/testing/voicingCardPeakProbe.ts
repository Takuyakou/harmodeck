import * as Tone from "tone";
import { createPreviewInstrument, type PreviewSound } from "../audio/chordPreview";
import { voicingCardLevel, type VoicingStrike } from "../practice/voicingCardLevel";

/**
 * V433 B1, fixture builds only. `__lvVoicingCardPeaks` plays a loop of strikes offline through the app's own
 * instrument, at several points of the electric piano's pan LFO, at the app's sample rate, and returns each strike's
 * largest value on either channel, without and with its level, so a test can hold the Voicing Loop's estimate ≥ played.
 */

export interface CardPeakRow {
  readonly strike: number;
  /** The largest value played offline over the LFO starts, without the card level. */
  readonly played: number;
  /** The same with the card level applied to the strike's whole window. */
  readonly playedLeveled: number;
}

async function cardPeaks(
  sound: PreviewSound,
  strikes: ReadonlyArray<VoicingStrike & { readonly estimate: number }>,
  loopSeconds: number,
  velocity = 0.72,
  starts: readonly number[] = [0.05, 0.1, 0.15, 0.2, 0.25, 0.3],
): Promise<CardPeakRow[]> {
  const name = (midi: number) => Tone.Frequency(midi, "midi").toNote();
  const estimates = strikes.map((strike) => strike.estimate);
  const sampleRate = Tone.getContext().sampleRate;
  const played = strikes.map(() => 0);
  const playedLeveled = strikes.map(() => 0);
  for (const start of starts) {
    // Two loops: the second is read, so the first card has the last one's tail before it.
    const buffer = await Tone.Offline(async () => {
      const instrument = await createPreviewInstrument(sound);
      for (let loop = 0; loop < 2; loop += 1) {
        for (const strike of strikes) {
          const at = start + loop * loopSeconds + strike.atSeconds;
          instrument.releaseAll(at);
          if (strike.notes.length > 0) instrument.triggerAttack?.(strike.notes.map(name), at, velocity);
        }
      }
    }, start + 2 * loopSeconds + 0.05, 2, sampleRate);
    const audio = buffer.get();
    if (!audio) throw new Error("no render");
    const left = audio.getChannelData(0);
    const right = audio.getChannelData(1);
    strikes.forEach((strike, index) => {
      const next = index + 1 < strikes.length ? strikes[index + 1]!.atSeconds : loopSeconds;
      const from = Math.round((start + loopSeconds + strike.atSeconds) * audio.sampleRate);
      const to = Math.min(left.length, Math.round((start + loopSeconds + next) * audio.sampleRate));
      let peak = 0;
      for (let sample = from; sample < to; sample += 1) peak = Math.max(peak, Math.abs(left[sample]!), Math.abs(right[sample]!));
      played[index] = Math.max(played[index]!, peak);
      playedLeveled[index] = Math.max(playedLeveled[index]!, peak * voicingCardLevel(estimates[index]!));
    });
  }
  return strikes.map((_, index) => ({ strike: index, played: played[index]!, playedLeveled: playedLeveled[index]! }));
}

export function installVoicingCardPeakProbe(): void {
  (window as typeof window & { __lvVoicingCardPeaks?: typeof cardPeaks }).__lvVoicingCardPeaks = cardPeaks;
}
