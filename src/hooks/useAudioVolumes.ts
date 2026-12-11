import { useCallback, useEffect, useState } from "react";
import { getAppBus, getMidiKeyboardBus } from "../audio/audioBuses";
import { useAppMuted } from "../audio/audioMutePreference";
import {
  applyMasterVolume,
  applyVolumeLevel,
  loadMasterVolume,
  normalizeMasterVolume,
  saveMasterVolume,
} from "../audio/masterVolume";
import { loadMidiKeyboardVolumeAtStartup, saveMidiKeyboardVolume } from "../audio/midiKeyboardVolume";
import { useMidiMonitorMute } from "../audio/midiMonitorMutePreference";

/**
 * V433 FIX1 §4: the two header volumes and their buses. 「アプリの音」 keeps the existing
 * `loop-vault:master-volume:v1` value; 「MIDI 鍵盤の音」 has its own new preference (whose first value is the app's
 * current volume). The mutes come from `audioMutePreference`, so the header's icons and this hook agree.
 */
export function useAudioVolumes() {
  const [masterVolume, setMasterVolume] = useState(() => loadMasterVolume());
  const [midiKeyboardVolume, setMidiKeyboardVolume] = useState(() => loadMidiKeyboardVolumeAtStartup());
  const appMuted = useAppMuted();
  const midiKeyboardMuted = useMidiMonitorMute();

  useEffect(() => {
    applyMasterVolume(masterVolume, getAppBus(), appMuted);
  }, [masterVolume, appMuted]);

  useEffect(() => {
    applyVolumeLevel(midiKeyboardVolume, midiKeyboardMuted, getMidiKeyboardBus());
  }, [midiKeyboardVolume, midiKeyboardMuted]);

  const changeMasterVolume = useCallback((value: number) => {
    const normalized = normalizeMasterVolume(value);
    setMasterVolume(normalized);
    saveMasterVolume(normalized);
  }, []);

  const changeMidiKeyboardVolume = useCallback((value: number) => {
    const normalized = normalizeMasterVolume(value);
    setMidiKeyboardVolume(normalized);
    saveMidiKeyboardVolume(normalized);
  }, []);

  return { masterVolume, changeMasterVolume, midiKeyboardVolume, changeMidiKeyboardVolume };
}
