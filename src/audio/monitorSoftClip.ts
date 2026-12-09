import * as Tone from "tone";

/**
 * V431k §2: the soft ceiling at the end of the MIDI keyboard's monitor.
 *
 * The e-piano is back at its old output gain so normal playing has its old loudness; a velocity-127
 * eight-note chord then reaches about +5.5 dBFS, so a shoulder above -6 dBFS rounds the peaks instead of
 * letting them clip. Below the knee the curve is the identity, and `oversample: "none"` adds no delay.
 */
const KNEE = 0.5;
const SHOULDER = 0.38;
const CURVE_POINTS = 4097;

export const MONITOR_SOFT_CLIP_KNEE = KNEE;
/** V431u §4: the Voicing Loop's output rounds only above 0.9, where the accompaniment and an audition overlap. */
export const VOICING_SOFT_CLIP_KNEE = 0.9;

/** `y = x` up to the knee, then a tanh shoulder; at full scale the peak is about -1.6 dBFS. */
export function monitorSoftClipCurve(monitorKnee = KNEE): Float32Array {
  const curve = new Float32Array(CURVE_POINTS);
  for (let index = 0; index < CURVE_POINTS; index += 1) {
    const x = (index / (CURVE_POINTS - 1)) * 2 - 1;
    const magnitude = Math.abs(x);
    const rounded = magnitude <= monitorKnee ? magnitude : monitorKnee + SHOULDER * Math.tanh((magnitude - monitorKnee) / SHOULDER);
    curve[index] = (x < 0 ? -1 : 1) * rounded;
  }
  return curve;
}

/** The shaper the monitor puts after its output gain. */
export function createMonitorSoftClip(monitorKnee = KNEE): Tone.WaveShaper {
  const shaper = new Tone.WaveShaper(monitorSoftClipCurve(monitorKnee));
  shaper.oversample = "none";
  return shaper;
}

/** V431u §4: the same shoulder at 0.9, for the Voicing Loop's own output. */
export function createVoicingSoftClip(): Tone.WaveShaper {
  return createMonitorSoftClip(VOICING_SOFT_CLIP_KNEE);
}
