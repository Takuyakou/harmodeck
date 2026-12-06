import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { PreviewSound } from "../audio/chordPreview";
import { setMidiMonitorSound } from "../audio/midiInputPianoMonitor";
import {
  playbackController,
  type PlaybackController,
} from "../audio/playbackController";
import {
  DEFAULT_PREVIEW_SOUND,
  loadPreviewSound,
  savePreviewSound,
} from "../audio/previewSoundPreference";

interface PreviewSoundValue {
  sound: PreviewSound;
  setSound: (sound: PreviewSound) => void;
}

const PreviewSoundContext = createContext<PreviewSoundValue | null>(null);

export function PreviewSoundProvider({
  children,
  controller = playbackController,
}: {
  children: ReactNode;
  controller?: Pick<PlaybackController, "stop">;
}) {
  const [sound, setStoredSound] = useState(loadPreviewSound);
  const setSound = useCallback((next: PreviewSound) => {
    controller.stop();
    setStoredSound(next);
    savePreviewSound(next);
  }, [controller]);
  // V430-FIX1 §1: the MIDI keyboard's sound follows this switch. A layout effect runs before the screens'
  // effects build their monitor, so a saved 「エレピ」 is in place before the first key.
  useLayoutEffect(() => {
    setMidiMonitorSound(sound);
  }, [sound]);
  const value = useMemo(() => ({ sound, setSound }), [setSound, sound]);

  return (
    <PreviewSoundContext.Provider value={value}>
      {children}
    </PreviewSoundContext.Provider>
  );
}

export function usePreviewSound(): PreviewSoundValue {
  const shared = useContext(PreviewSoundContext);
  const [localSound, setLocalSound] = useState<PreviewSound>(DEFAULT_PREVIEW_SOUND);
  return shared ?? { sound: localSound, setSound: setLocalSound };
}
