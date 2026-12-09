/**
 * V431k: the MIDI velocity a key was struck at, as the 0..1 gain the instruments take.
 *
 * The old monitor always played 0.68; V431j passed `v / 127` through, which made a normal strike
 * (velocity 80) 2.7 dB quieter than before. This curve keeps 80 at the old 0.68, 127 at 1 and 1 at 0.08,
 * and every keyboard path (the app-wide monitor, the dojo, the text keyboard, the voicing recording)
 * uses it.
 */
export function midiVelocityGain(velocity: number): number {
  const midi = Number.isFinite(velocity) ? Math.min(127, Math.max(1, velocity)) : 1;
  return Math.max(0.08, (midi / 127) ** 0.83);
}

/** The velocity a key that came without one (the plain note-set path) is played at. */
export const DEFAULT_KEY_VELOCITY_GAIN = 0.68;
