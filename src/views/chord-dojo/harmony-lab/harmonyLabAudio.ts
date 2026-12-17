/**
 * P27-01: the Harmony Lab's playback ownership. `playbackController` is shared by every screen, so this module keeps
 * its own run id: late lifecycle events from an older run are ignored, and the Lab stops only its own sound while the
 * controller plays a `harmony-lab:` source (another screen's sound is never stopped).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { usePreviewSound } from "../../../components/PreviewSoundProvider";
import {
  playbackController,
  type PlaybackController,
  type PlaybackLifecycleCallbacks,
} from "../../../audio/playbackController";
import type { PreviewSound } from "../../../audio/chordPreview";
import { symbol } from "../../../domain/chordDojo/recipes";

export const HARMONY_LAB_SOURCE_PREFIX = "harmony-lab:";

export const harmonyLabSourceId = (id: string): string => `${HARMONY_LAB_SOURCE_PREFIX}${id}`;

/** True only for the Harmony Lab's own audio sources. */
export function ownsHarmonyLabSource(source: { readonly id: string } | undefined): boolean {
  return Boolean(source && source.id.startsWith(HARMONY_LAB_SOURCE_PREFIX));
}

const pitchClass = (midi: number) => ((midi % 12) + 12) % 12;

export interface HarmonyLabPlayOptions {
  /** How long to wait before booking the next chord in a sequence (default 420ms). */
  readonly gapMs?: number;
  /** Called when each chord is booked to sound. */
  readonly onStep?: (index: number) => void;
}

/**
 * Plays chords and chord sequences for the Harmony Lab. Every call takes a new run; a callback of an older run can
 * neither clear the newer run's mark nor stop its sound. Not a React hook: the screen wraps it.
 */
export class HarmonyLabPlayback {
  private run = 0;
  private playing?: string;
  constructor(
    private readonly controller: PlaybackController = playbackController,
    private readonly wait: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    private readonly onPlayingChange: (id: string | undefined) => void = () => {},
  ) {}

  get playingId(): string | undefined {
    return this.playing;
  }

  private setPlaying(id: string | undefined): void {
    if (this.playing === id) return;
    this.playing = id;
    this.onPlayingChange(id);
  }

  private finish(run: number): void {
    if (run !== this.run) return;
    this.run += 1;
    this.setPlaying(undefined);
  }

  private playChord(id: string, notes: readonly number[], sound: PreviewSound, lifecycle: PlaybackLifecycleCallbacks): Promise<void> {
    return this.controller.play(
      { kind: "practice", id: harmonyLabSourceId(id) },
      {
        type: "chord",
        chord: symbol(pitchClass(notes[0] ?? 60), "maj"),
        sound,
        explicitMidiNotes: [...notes],
      },
      lifecycle,
    );
  }

  /** The controller's Promise reports booking; only lifecycle callbacks report sounding and ending. */
  async play(id: string, notes: readonly number[], sound: PreviewSound): Promise<void> {
    const run = ++this.run;
    this.setPlaying(undefined);
    try {
      await this.playChord(id, notes, sound, {
        onStarted: () => { if (run === this.run) this.setPlaying(id); },
        onEnded: () => this.finish(run),
      });
    } catch (error) {
      this.finish(run);
      throw error;
    }
  }

  /** Preserve the preview cadence; wait for the final chord's lifecycle to clear the model's mark. */
  async playSequence(id: string, steps: readonly (readonly number[])[], sound: PreviewSound, options: HarmonyLabPlayOptions = {}): Promise<void> {
    if (steps.length === 0) return;
    const run = ++this.run;
    const gapMs = options.gapMs ?? 420;
    this.setPlaying(id);
    let activeIndex = -1;
    for (const [index, notes] of steps.entries()) {
      if (run !== this.run) return;
      const currentSource = this.controller.getState().source;
      if (index > 0 && currentSource && currentSource.id !== harmonyLabSourceId(id)) {
        this.finish(run);
        return;
      }
      // Booking the next chord replaces the preceding chord on the shared controller. Its late end is not ours.
      activeIndex = index;
      const isCurrent = () => run === this.run && activeIndex === index;
      try {
        await this.playChord(id, notes, sound, {
          onStarted: () => {
            if (!isCurrent()) return;
            this.setPlaying(`${id}:${index}`);
            options.onStep?.(index);
          },
          onEnded: (reason) => {
            if (!isCurrent()) return;
            if (reason === "completed" && index < steps.length - 1) this.setPlaying(id);
            else this.finish(run);
          },
        });
      } catch {
        this.finish(run);
        return;
      }
      if (run !== this.run) return;
      if (index < steps.length - 1) await this.wait(gapMs);
    }
  }

  stop(): void {
    this.finish(this.run);
    if (ownsHarmonyLabSource(this.controller.getState().source)) this.controller.stop();
  }

  /** Leaving the screen: no later callback can touch this view or stop another screen's sound. */
  dispose(): void {
    this.run += 1;
    this.playing = undefined;
    if (ownsHarmonyLabSource(this.controller.getState().source)) this.controller.stop();
  }
}

export interface HarmonyLabAudio {
  /** The id (or `id:step`) of the sound this screen started, undefined when silent. */
  readonly playingId?: string;
  readonly play: (id: string, notes: readonly number[]) => Promise<void>;
  readonly playSequence: (id: string, steps: readonly (readonly number[])[], options?: HarmonyLabPlayOptions) => Promise<void>;
  readonly stop: () => void;
  /** True while this screen's own sequence/chord with this id (or one of its steps) sounds. */
  readonly isPlaying: (id: string) => boolean;
}

/** The stage's one playback seam: a chord, a sequence, and the marks that go with them. */
export function useHarmonyLabAudio(): HarmonyLabAudio {
  const { sound } = usePreviewSound();
  const [playingId, setPlayingId] = useState<string>();
  const player = useRef<HarmonyLabPlayback>();
  if (!player.current) player.current = new HarmonyLabPlayback(playbackController, undefined, setPlayingId);

  const play = useCallback(async (id: string, notes: readonly number[]) => {
    try {
      await player.current!.play(id, notes, sound);
    } catch {
      /* an audio start failure should not crash the practice screen */
    }
  }, [sound]);

  const playSequence = useCallback(
    (id: string, steps: readonly (readonly number[])[], options: HarmonyLabPlayOptions = {}) =>
      player.current!.playSequence(id, steps, sound, options),
    [sound],
  );

  const stop = useCallback(() => { player.current!.stop(); }, []);
  const isPlaying = useCallback((id: string) => playingId === id || Boolean(playingId?.startsWith(`${id}:`)), [playingId]);

  useEffect(() => () => { player.current?.dispose(); }, []);

  return { ...(playingId === undefined ? {} : { playingId }), play, playSequence, stop, isPlaying };
}
