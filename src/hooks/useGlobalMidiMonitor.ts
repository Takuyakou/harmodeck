import { useEffect } from "react";
import { useStore } from "zustand";
import { useMidiMonitorMute } from "../audio/midiMonitorMutePreference";
import { useMidiMonitorClaimed } from "../audio/midiMonitorClaims";
import {
  disposeGlobalMidiMonitor,
  pauseGlobalMidiMonitor,
  resumeGlobalMidiMonitor,
  setGlobalMidiNotifier,
  startGlobalMidiMonitor,
} from "../audio/globalMidiMonitor";
import { useOptionalNotify } from "../components/notifications";
import { defaultLiveMidiStore } from "../liveMidi/defaultLiveMidiStore";
import { hasMidiInput } from "../liveMidi/hasMidiInput";

/**
 * V430-FIX3 §1: keeps the app-wide keyboard sound for the whole window (called once, in `AppShell`), so the notes
 * follow the player from screen to screen. The three conditions of `globalMidiMonitor`: the input is connected and
 * chosen, the header's switch is not off, and no screen sounds the keyboard itself.
 *
 * V431j M3: a mute or another screen's claim is a Standby (the instrument is kept); only a disconnect or the
 * window closing throws it away.
 *
 * The mini window (`LiveMidiWindowRoot`) never renders `AppShell`, so it never builds this monitor.
 */
export function useGlobalMidiMonitor(): void {
  const notify = useOptionalNotify();
  const connected = useStore(defaultLiveMidiStore, (state) => hasMidiInput(state));
  const muted = useMidiMonitorMute();
  const claimed = useMidiMonitorClaimed();

  useEffect(() => {
    setGlobalMidiNotifier(notify === undefined ? undefined : (message) => notify({ message, tone: "info" }));
    return () => setGlobalMidiNotifier(undefined);
  }, [notify]);

  useEffect(() => {
    if (!connected) {
      disposeGlobalMidiMonitor();
      return undefined;
    }
    startGlobalMidiMonitor();
    return () => disposeGlobalMidiMonitor();
  }, [connected]);

  useEffect(() => {
    if (muted || claimed) pauseGlobalMidiMonitor();
    else resumeGlobalMidiMonitor();
  }, [muted, claimed]);
}
