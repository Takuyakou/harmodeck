import { useSyncExternalStore } from "react";
import { playbackController, samePlaybackSource, type PlayingSource } from "../audio/playbackController";

/**
 * P26 C4 R15: the Vault rows subscribe to only what changes for them — a source starts or stops, or its
 * start time changes — instead of the whole playback state on every playhead step.
 */
export function useSourcePlaying(source: PlayingSource): boolean {
  return useSyncExternalStore(
    playbackController.subscribe,
    () => playbackController.isPlaying(source),
    () => false,
  );
}

export function useSourceStartedAt(source: PlayingSource): number | undefined {
  return useSyncExternalStore(
    playbackController.subscribe,
    () => {
      const state = playbackController.getState();
      return state.status === "playing" && samePlaybackSource(state.source, source) ? state.startedAt : undefined;
    },
    () => undefined,
  );
}

/** The playing source as `kind:id`, or undefined; a primitive, so rows only re-render when it changes. */
export function usePlayingSourceKey(): string | undefined {
  return useSyncExternalStore(
    playbackController.subscribe,
    () => {
      const state = playbackController.getState();
      if (state.status === "idle" || !state.source) return undefined;
      return `${state.source.kind}:${state.source.id}`;
    },
    () => undefined,
  );
}
