import { useSyncExternalStore } from "react";
import {
  getCardPreviewSoundEnabled,
  setCardPreviewSoundEnabled,
  subscribeCardPreviewSound,
} from "../storage/cardPreviewSound";

/** P26 R7: the one device-local 「押したら鳴らす」 switch for the text screen and the progression page. */
export function useCardPreviewSound(): readonly [boolean, (enabled: boolean) => void] {
  const enabled = useSyncExternalStore(
    subscribeCardPreviewSound,
    getCardPreviewSoundEnabled,
    () => true,
  );
  return [enabled, setCardPreviewSoundEnabled] as const;
}
