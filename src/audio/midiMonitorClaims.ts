import { useEffect, useSyncExternalStore } from "react";

/**
 * V430-FIX3 §2: "this screen sounds the MIDI keyboard itself". While at least one screen holds a claim, the
 * app-wide keyboard sound stays quiet, so the same key never sounds twice. A claim is a function; call it to let go.
 *
 * The registry is deliberately tiny: the dojo's `startDojoPianoInput`, the capture keyboard, the voicing recorder
 * and the Bass practice screen hold one, and `globalMidiMonitor` listens.
 */
const claims = new Set<symbol>();
const listeners = new Set<() => void>();

function publish(): void {
  for (const listener of [...listeners]) listener();
}

/** Takes the keyboard sound for one screen; the returned function hands it back (safe to call twice). */
export function claimMidiMonitor(): () => void {
  const token = Symbol("midi-monitor-claim");
  claims.add(token);
  publish();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (claims.delete(token)) publish();
  };
}

/** True while any screen sounds the keyboard itself. */
export function hasMidiMonitorClaim(): boolean {
  return claims.size > 0;
}

export function subscribeMidiMonitorClaims(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** React binding for the screens that only need to know whether someone else holds the sound. */
export function useMidiMonitorClaimed(): boolean {
  return useSyncExternalStore(subscribeMidiMonitorClaims, hasMidiMonitorClaim, () => false);
}

/** Keeps the claim for as long as the calling component is mounted (the Bass practice screen). */
export function useClaimMidiMonitor(): void {
  useEffect(() => claimMidiMonitor(), []);
}
