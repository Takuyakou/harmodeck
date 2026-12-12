import { emitTo } from "@tauri-apps/api/event";
import type {
  LiveChordDetection,
  LiveChordHistoryEntry,
} from "../domain/liveMidi";
import { connectionController } from "./connectionController";
import { selectMidiConnection, type MidiConnectionControllerView, type MidiConnectionKind } from "./connectionView";
import type { LiveMidiStoreState } from "./liveMidiStore";
import type { LiveMidiConnectionStatus, LiveMidiDevice } from "./types";
import { LIVE_MIDI_WINDOW_LABEL } from "./miniWindowController";

export const LIVE_MIDI_COMMAND_EVENT = "loop-vault://live-midi-command";
export const LIVE_MIDI_SNAPSHOT_EVENT = "loop-vault://live-midi-snapshot";

export type LiveMidiWindowCommand =
  | { type: "ready" }
  | { type: "show-main" }
  | { type: "close" }
  | { type: "refresh-devices" }
  | { type: "select-device"; backendId: string }
  | { type: "set-show-history"; show: boolean }
  | { type: "clear-history" }
  /** V401-01: the × on one chip of the mini window's trail. */
  | { type: "remove-history-entry"; id: string };

export interface LiveMidiWindowSnapshot {
  devices: LiveMidiDevice[];
  selected?: LiveMidiDevice;
  status: LiveMidiConnectionStatus;
  /** P14 §5: the shared state, so the mini window says what the header says. */
  kind: MidiConnectionKind;
  label: string;
  error?: string;
  instant: LiveChordDetection;
  provisionalChord?: LiveChordDetection;
  confirmedChord: LiveChordDetection;
  history: LiveChordHistoryEntry[];
  showHistory: boolean;
  /** V434-RUN E: the Deck's 「度数を出す」 setting, so the mini window draws the same degrees (absent = no degrees). */
  showRomanNumerals?: boolean;
}

export function createLiveMidiWindowSnapshot(
  state: LiveMidiStoreState,
  controller: MidiConnectionControllerView = connectionController.state.getState(),
  showRomanNumerals?: boolean,
): LiveMidiWindowSnapshot {
  const view = selectMidiConnection(state, controller);
  return {
    devices: state.devices,
    selected: state.selected,
    status: state.status,
    kind: view.kind,
    label: view.label,
    error: state.error,
    instant: state.instant,
    provisionalChord: state.provisionalChord,
    confirmedChord: state.confirmedChord,
    history: state.history,
    showHistory: state.preferences.showHistory ?? true,
    ...(showRomanNumerals === undefined ? {} : { showRomanNumerals }),
  };
}

export function sendLiveMidiCommand(command: LiveMidiWindowCommand): Promise<void> {
  return emitTo("main", LIVE_MIDI_COMMAND_EVENT, command);
}

export function sendLiveMidiSnapshot(snapshot: LiveMidiWindowSnapshot): Promise<void> {
  return emitTo(LIVE_MIDI_WINDOW_LABEL, LIVE_MIDI_SNAPSHOT_EVENT, snapshot);
}
