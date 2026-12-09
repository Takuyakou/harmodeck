import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { warmPreviewSound, type PreviewSound } from "../audio/chordPreview";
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
    // V431q A: start the electric piano's shared pan now, not on an idle callback after the first press.
    warmPreviewSound(next);
  }, [controller]);
  // V430-FIX1 §1: the MIDI keyboard's sound follows this switch. A layout effect runs before the screens'
  // effects build their monitor, so a saved 「エレピ」 is in place before the first key.
  useLayoutEffect(() => {
    setMidiMonitorSound(sound);
  }, [sound]);
  // V431f B-1: decode the chosen sound while the player is idle, and again on a switch, so the first ▶
  // does not wait for the samples.
  useEffect(() => {
    const run = () => warmPreviewSound(sound);
    const idle = window.requestIdleCallback?.bind(window);
    if (idle) {
      const id = idle(run, { timeout: 2_000 });
      return () => window.cancelIdleCallback?.(id);
    }
    const timer = globalThis.setTimeout(run, 800);
    return () => globalThis.clearTimeout(timer);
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
