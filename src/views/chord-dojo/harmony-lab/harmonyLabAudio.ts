/**
 * P27-01: the Harmony Lab's playback ownership. `playbackController` is shared by every screen, so this module keeps
 * its own run id: a late `onEnded` of an older run is ignored, and leaving the screen stops the sound only while the
 * controller still plays a `harmony-lab:` source (another screen's sound is never stopped).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { usePreviewSound } from "../../../components/PreviewSoundProvider";
import {
  playbackController,
  type PlaybackController,
  type PlaybackEndReason,
} from "../../../audio/playbackController";
import type { PreviewSound } from "../../../audio/chordPreview";
import { symbol } from "../../../domain/chordDojo/recipes";

export const HARMONY_LAB_SOURCE_PREFIX = "harmony-lab:";

export const harmonyLabSourceId = (id: string): string => `${HARMONY_LAB_SOURCE_PREFIX}${id}`;

/** True only for this screen's own sound: the one test before leaving calls `stop()`. */
export function ownsHarmonyLabSource(source: { readonly id: string } | undefined): boolean {
  return Boolean(source && source.id.startsWith(HARMONY_LAB_SOURCE_PREFIX));
}

const pitchClass = (midi: number) => ((midi % 12) + 12) % 12;

export interface HarmonyLabPlayOptions {
  /** The silence between two chords of a sequence (default 420ms). */
  readonly gapMs?: number;
  /** Called before each chord sounds, so the screen can light the chord. */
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
  ) {}

  get playingId(): string | undefined {
    return this.playing;
  }

  private playChord(id: string, notes: readonly number[], sound: PreviewSound, run: number): Promise<void> {
    return this.controller.play(
      { kind: "practice", id: harmonyLabSourceId(id) },
      {
        type: "chord",
        chord: symbol(pitchClass(notes[0] ?? 60), "maj"),
        sound,
        explicitMidiNotes: [...notes],
      },
      {
        onEnded: (_reason: PlaybackEndReason) => {
          if (run !== this.run) return;
          this.playing = undefined;
        },
      },
    );
  }

  /** One chord. A newer call (or `stop`) wins over this one. */
  async play(id: string, notes: readonly number[], sound: PreviewSound): Promise<void> {
    const run = ++this.run;
    this.playing = id;
    try {
      await this.playChord(id, notes, sound, run);
    } catch (error) {
      if (run === this.run) this.playing = undefined;
      throw error;
    }
  }

  /** Chords one after another, with a short silence between them. */
  async playSequence(id: string, steps: readonly (readonly number[])[], sound: PreviewSound, options: HarmonyLabPlayOptions = {}): Promise<void> {
    const run = ++this.run;
    const gapMs = options.gapMs ?? 420;
    for (let index = 0; index < steps.length; index += 1) {
      if (run !== this.run) return;
      this.playing = `${id}:${index}`;
      options.onStep?.(index);
      try {
        await this.playChord(id, steps[index]!, sound, run);
      } catch {
        if (run === this.run) this.playing = undefined;
        return;
      }
      if (index < steps.length - 1) await this.wait(gapMs);
    }
    if (run === this.run) this.playing = undefined;
  }

  stop(): void {
    this.run += 1;
    this.playing = undefined;
    this.controller.stop();
  }

  /** Leaving the screen: only this screen's own sound is stopped, never another screen's. */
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
  const player = useRef<HarmonyLabPlayback>();
  if (!player.current) player.current = new HarmonyLabPlayback();
  const uiRun = useRef(0);
  const [playingId, setPlayingId] = useState<string>();

  const play = useCallback(async (id: string, notes: readonly number[]) => {
    const run = ++uiRun.current;
    setPlayingId(id);
    try {
      await player.current!.play(id, notes, sound);
    } catch {
      /* the screen keeps its words; a silent failure is not a crash */
    }
    if (uiRun.current === run) setPlayingId(undefined);
  }, [sound]);

  const playSequence = useCallback(async (id: string, steps: readonly (readonly number[])[], options: HarmonyLabPlayOptions = {}) => {
    const run = ++uiRun.current;
    setPlayingId(id);
    try {
      await player.current!.playSequence(id, steps, sound, {
        ...options,
        onStep: (index) => {
          if (uiRun.current !== run) return;
          setPlayingId(`${id}:${index}`);
          options.onStep?.(index);
        },
      });
    } catch {
      /* as above */
    }
    if (uiRun.current === run) setPlayingId(undefined);
  }, [sound]);

  const stop = useCallback(() => {
    uiRun.current += 1;
    setPlayingId(undefined);
    player.current!.stop();
  }, []);

  const isPlaying = useCallback((id: string) => playingId === id || Boolean(playingId?.startsWith(`${id}:`)), [playingId]);

  useEffect(() => () => { player.current?.dispose(); }, []);

  return { ...(playingId === undefined ? {} : { playingId }), play, playSequence, stop, isPlaying };
}
