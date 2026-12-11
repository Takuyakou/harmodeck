import * as Tone from "tone";
import { getAppBus } from "../../../audio/audioBuses";
import { createPreviewInstrument, type PreviewInstrument, type PreviewSound } from "../../../audio/chordPreview";
import { playbackController } from "../../../audio/playbackController";
import { contextToEpochMs } from "../../../domain/customDrill/clock";
import type { DrillSound, DrillTimeline } from "../../../domain/customDrill/timeline";
import { createAudioToPerformance, type OutputTimestampSource } from "../../../domain/earPractice/earClock";

export interface DrillAudioRun {
  readonly timeline: DrillTimeline;
  /** Beats of click before bar 1 of the first lap (one bar). */
  readonly countInBeats: number;
  /** Laps to play; "loop" repeats the lap until stop(). */
  readonly laps: number | "loop";
  /** Which model sounds are heard (comping practice: none; sequence practice: the pad; listening: all). */
  readonly sounds: ReadonlySet<DrillSound["part"]>;
  /** False for the bars whose click is silent (comping stage 5). The count-in always clicks. */
  readonly clickInBar: (bar: number) => boolean;
  readonly sound: PreviewSound;
}

export interface DrillAudio {
  /** Schedules the run. Resolves with the epoch time (ms) bar 1 beat 1 of the first lap is heard at. */
  start(run: DrillAudioRun): Promise<{ firstLapEpochMs: number }>;
  stop(): void;
  dispose(): void;
}

const midiName = (pitch: number) => Tone.Frequency(pitch, "midi").toNote();

/**
 * V420-CD: Custom Drill's own player on Tone's Transport (the shape of Bass Practice's RhythmPlaybackController).
 * Times are scheduled in seconds; a looped run loops the Transport over the lap after the count-in.
 */
export class ToneDrillAudio implements DrillAudio {
  private readonly transport = Tone.getTransport();
  private ids: number[] = [];
  private click?: Tone.Synth;
  private instrument?: PreviewInstrument;
  private generation = 0;

  async start(run: DrillAudioRun): Promise<{ firstLapEpochMs: number }> {
    const generation = this.clear();
    // One sound at a time: a preview playing elsewhere in the app stops first.
    playbackController.stop();
    await Tone.start();
    const instrument = run.sounds.size ? await createPreviewInstrument(run.sound) : undefined;
    if (generation !== this.generation) { instrument?.dispose(); throw new Error("stopped"); }
    this.instrument = instrument;
    this.click = new Tone.Synth({ oscillator: { type: "sine" }, envelope: { attack: 0.001, decay: 0.03, sustain: 0, release: 0.01 } }).connect(getAppBus());
    this.click.volume.value = -16;
    const { timeline } = run;
    const countInSec = run.countInBeats * timeline.beatMs / 1000;
    const lapSec = timeline.lapMs / 1000;
    const laps = run.laps === "loop" ? 1 : run.laps;
    this.transport.stop(); this.transport.position = 0; this.transport.loop = false;
    for (let beat = 0; beat < run.countInBeats; beat += 1) {
      this.ids.push(this.transport.schedule((time) => this.click?.triggerAttackRelease(beat === 0 ? "C6" : "C5", "32n", time), beat * timeline.beatMs / 1000));
    }
    for (let lap = 0; lap < laps; lap += 1) {
      const lapStart = countInSec + lap * lapSec;
      for (const click of timeline.clicks) {
        if (!run.clickInBar(click.bar)) continue;
        this.ids.push(this.transport.schedule((time) => this.click?.triggerAttackRelease(click.accent ? "C6" : "C5", "32n", time), lapStart + click.atMs / 1000));
      }
      for (const sound of timeline.sounds) {
        if (!run.sounds.has(sound.part)) continue;
        const names = sound.notes.map(midiName);
        this.ids.push(this.transport.schedule((time) => this.instrument?.triggerAttackRelease(names, sound.durationMs / 1000, time, sound.velocity), lapStart + sound.atMs / 1000));
      }
    }
    if (run.laps === "loop") {
      this.transport.loopStart = countInSec;
      this.transport.loopEnd = countInSec + lapSec;
      this.transport.loop = true;
    }
    const mapping = await createAudioToPerformance(Tone.getContext().rawContext as unknown as OutputTimestampSource);
    if (generation !== this.generation) throw new Error("stopped");
    const startAt = Tone.now() + 0.12;
    this.transport.start(startAt);
    return { firstLapEpochMs: contextToEpochMs(mapping, startAt + countInSec, performance.timeOrigin) };
  }

  stop(): void { this.clear(); }
  dispose(): void { this.clear(); }

  private clear(): number {
    this.generation += 1;
    this.transport.stop();
    this.transport.loop = false;
    for (const id of this.ids) this.transport.clear(id);
    this.ids = [];
    this.click?.dispose(); this.click = undefined;
    this.instrument?.releaseAll(); this.instrument?.dispose(); this.instrument = undefined;
    return this.generation;
  }
}
