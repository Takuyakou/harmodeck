import * as Tone from "tone";

/**
 * V433 B2: the MIDI keyboard passes everything up to 0.9 through, as the Voicing Loop does (the old knee at 0.5 bent
 * everyday three- to six-note chords and was heard as roughness). The keyboard's level (`monitorLevel`) keeps a strike
 * under 0.9; above it the shoulder rounds toward 0.99, so the output stays under 1.
 */
const KNEE = 0.9;
const SHOULDER = 0.09;
/**
 * V432-VL3: the WaveShaper's curve only covers −1..+1, and an input past that took the curve's end value — a flat
 * top, heard as a click (a strong electric piano chord reaches 1.1, a strong eight-note monitor chord 1.88). The
 * input is scaled down by this before the curve, and the curve is built over −4..+4 in the original scale, so the
 * whole stays the same size and only an input past 4 is clamped.
 */
const INPUT_RANGE = 4;
// The curve covers 4x the old range, so 4x the points keeps the old spacing between them.
const CURVE_POINTS = 16385;
export const MONITOR_SOFT_CLIP_KNEE = KNEE;
/** V431u §4: the Voicing Loop's output rounds only above 0.9, where the accompaniment and an audition overlap. */
export const VOICING_SOFT_CLIP_KNEE = 0.9;
/** V432-VL3: the Voicing Loop's shoulder approaches 1.0 itself, so nothing past it is cut at the output. */
const VOICING_SHOULDER = 1 - VOICING_SOFT_CLIP_KNEE;

/** The curve over −INPUT_RANGE..+INPUT_RANGE: straight up to the knee, then a tanh shoulder approaching knee + shoulder. */
export function monitorSoftClipCurve(monitorKnee = KNEE, shoulder = SHOULDER): Float32Array {
  const curve = new Float32Array(CURVE_POINTS);
  for (let index = 0; index < CURVE_POINTS; index += 1) {
    const x = ((index / (CURVE_POINTS - 1)) * 2 - 1) * INPUT_RANGE;
    const magnitude = Math.abs(x);
    const rounded = magnitude <= monitorKnee ? magnitude : monitorKnee + shoulder * Math.tanh((magnitude - monitorKnee) / shoulder);
    curve[index] = (x < 0 ? -1 : 1) * rounded;
  }
  return curve;
}

/** The input gain and the WaveShaper as one node, so callers connect, chain and dispose it as before. No delay is added. */
export class SoftClip extends Tone.ToneAudioNode {
  readonly name = "SoftClip";
  readonly input: Tone.Gain;
  readonly output: Tone.WaveShaper;

  constructor(knee: number, shoulder: number) {
    super();
    this.input = new Tone.Gain(1 / INPUT_RANGE);
    this.output = new Tone.WaveShaper(monitorSoftClipCurve(knee, shoulder));
    this.output.oversample = "none";
    this.input.connect(this.output);
  }

  override dispose(): this {
    super.dispose();
    this.input.dispose();
    this.output.dispose();
    return this;
  }
}

export function createMonitorSoftClip(monitorKnee = KNEE): SoftClip {
  return new SoftClip(monitorKnee, SHOULDER);
}

export function createVoicingSoftClip(): SoftClip {
  return new SoftClip(VOICING_SOFT_CLIP_KNEE, VOICING_SHOULDER);
}
