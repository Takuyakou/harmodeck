import * as Tone from "tone";
import { getAppBus } from "../../../audio/audioBuses";
import type { RhythmPracticeExercise } from "../domain";
import { createFreepatsBassInstrument, type BassPreviewInstrument } from "./freepatsBass";
import { buildRhythmPlaybackPlan } from "./rhythmPlayback";

export interface RhythmPlaybackCallbacks { onPlayhead?(beat: number): void; onEnded?(): void; }
export interface RhythmPlaybackOptions { readonly metronomeEnabled: boolean; readonly callbacks?: RhythmPlaybackCallbacks; }

export class RhythmPlaybackController {
  private readonly transport = Tone.getTransport();
  private ids: number[] = [];
  private click?: Tone.Synth;
  private pickedBass?: BassPreviewInstrument;
  private generation = 0;

  async start(exercise: RhythmPracticeExercise, options: RhythmPlaybackOptions): Promise<void> {
    const generation = this.clear();
    await Tone.start();
    if (generation !== this.generation) return;
    const plan = buildRhythmPlaybackPlan(exercise, { metronomeEnabled: options.metronomeEnabled });
    const ppq = this.transport.PPQ;
    this.transport.stop(); this.transport.position = 0; this.transport.bpm.value = exercise.tempo;
    this.click = new Tone.Synth({ oscillator: { type: "sine" }, envelope: { attack: .001, decay: .03, sustain: 0, release: .01 } }).connect(getAppBus());
    this.click.volume.value = -18;
    // V434-R1 H-42: hold the new instrument locally until the generation check; writing `this.pickedBass`
    // first let an older start replace and then clear the newer one (silence plus a leaked graph).
    const pickedBass = await createFreepatsBassInstrument("pick");
    if (generation !== this.generation) { pickedBass.dispose(); return; }
    this.pickedBass = pickedBass;
    for (const event of plan.events) {
      const ticks = Math.round(event.beat * ppq);
      this.ids.push(this.transport.schedule((time) => {
        if (generation !== this.generation) return;
        if (event.kind === "target") this.pickedBass?.triggerAttackRelease("C2", 0.08, time, event.accent ? .88 : .7);
        else this.click?.triggerAttackRelease(event.accent ? "C6" : "C5", "32n", time);
        Tone.getDraw().schedule(() => { if (generation === this.generation) options.callbacks?.onPlayhead?.(event.beat); }, time);
      }, `${ticks}i`));
    }
    this.ids.push(this.transport.schedule((time) => Tone.getDraw().schedule(() => { if (generation === this.generation) { options.callbacks?.onEnded?.(); this.stop(); } }, time), `${Math.round(plan.totalBeats * ppq)}i`));
    this.transport.start("+0.05");
  }

  stop(): void { this.clear(); }
  dispose(): void { this.clear(); }

  private clear(): number {
    if (typeof this.transport.stop !== "function" || typeof this.transport.clear !== "function") return this.generation;
    this.generation += 1;
    this.transport.stop();
    for (const id of this.ids) this.transport.clear(id);
    this.ids = [];
    this.click?.dispose(); this.click = undefined;
    this.pickedBass?.releaseAll(); this.pickedBass?.dispose(); this.pickedBass = undefined;
    return this.generation;
  }
}