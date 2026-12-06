import type { LiveMidiStoreState } from "./liveMidiStore";

/**
 * V430-FIX3 §1: "the MIDI keyboard is connected and chosen" — the condition the dojo's monitor has always used.
 * One definition for the dojo, the global keyboard sound and anything else that listens to the input.
 */
export function hasMidiInput(
  state: Pick<LiveMidiStoreState, "active" | "status" | "selected">,
): boolean {
  return state.active && state.status === "connected" && Boolean(state.selected);
}
